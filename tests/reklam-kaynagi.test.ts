// Click-to-WhatsApp referral: mesaja ve kayda yazılır; ilk reklamda etiket ve not bir kez; güvensiz adres bağlantı olmaz.
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { leads, sohbetMesajlari, sohbetler } from "@/server/db/schema";
import { guvenliBaglanti } from "@/lib/reklam-kaynagi";
import { NOT_AZAMI } from "@/lib/kayit-birlestirme";
import { kayitGetir, kayitlariListele, kisileriEkle } from "@/server/repo/kayitlar";
import { ilkReklamNotunuYaz, reklamBilgisiYaz, whatsappKisisiGetir } from "@/server/repo/whatsapp-kisileri";
import { sohbetAyrintisi } from "@/server/servisler/gelen-kutusu";
import { POST } from "@/app/api/whatsapp/webhook/[kimlik]/route";
import { createHmac } from "node:crypto";
import { baglantiGetir } from "@/server/repo/whatsapp-baglantilari";
import { iletiAyarlariGuncelle } from "@/server/repo/ileti-ayarlari";
import * as wa from "@/server/servisler/whatsapp-api";
import { kiraciOlustur } from "./yardimci/fabrika";
import { tekNumara } from "./yardimci/numara";

describe("güvenli bağlantı", () => {
  it("yalnızca http ve https", () => {
    expect(guvenliBaglanti("https://reklam.ornek.test/ilan")).toBe("https://reklam.ornek.test/ilan");
    expect(guvenliBaglanti("http://reklam.ornek.test/ilan")).toBe("http://reklam.ornek.test/ilan");
    expect(guvenliBaglanti("javascript:alert(1)")).toBeNull();
    expect(guvenliBaglanti("data:text/html,merhaba")).toBeNull();
    expect(guvenliBaglanti("not a url")).toBeNull();
    expect(guvenliBaglanti(null)).toBeNull();
  });
});

describe("referral kaydı", () => {
  it("mevcut kişiye ilk reklam: etiket ve not bir kez, mesajda referral, javascript adresi tıklanamaz; ikincide not büyümez", async () => {
    const { ctx } = kiraciOlustur("ReklamKaynak");
    iletiAyarlariGuncelle(ctx, { gonderenUnvani: "Ege Ltd.", iletisimBilgisi: "İzmir", iysNo: "1", sorumlulukOnayi: true });
    const phoneId = "810001";
    const secret = "secret-reklam-kaynak";
    await wa.whatsappBaglantisiEkle(ctx, { ad: "Merkez", wabaId: "910001", phoneNumberId: phoneId, erisimAnahtari: "x", appSecret: secret });
    const kimlik = baglantiGetir(ctx, tekNumara(ctx))!.webhookKimligi;
    const [kisi] = kisileriEkle(ctx, [{ kaynak: "elle", yetkiliAdi: "Mehmet", ekTelefon: "0532 700 00 01", notlar: "Eski not" }], "x");

    const gonder = async (id: string, headline: string) => {
      const referral = {
        source_type: "ad",
        source_id: "ad-1",
        source_url: "javascript:alert(1)",
        headline,
        body: "İlan metni",
        ctwa_clid: "clid-1",
      };
      const yuk = {
        object: "whatsapp_business_account",
        entry: [
          {
            id: "910001",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: { phone_number_id: phoneId },
                  contacts: [{ profile: { name: "Mehmet" }, wa_id: "905327000001" }],
                  messages: [{ id, from: "905327000001", timestamp: "1760000000", type: "text", text: { body: "merhaba" }, referral }],
                },
              },
            ],
          },
        ],
      };
      const govde = JSON.stringify(yuk);
      const imza = `sha256=${createHmac("sha256", secret).update(govde).digest("hex")}`;
      const y = await POST(new Request(`https://crm.ornek.test/api/whatsapp/webhook/${kimlik}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": imza }, body: govde }), {
        params: Promise.resolve({ kimlik }),
      });
      expect(y.status).toBe(200);
    };

    await gonder("wamid.RK1", "Yazlık");
    await gonder("wamid.RK2", "Kışlık");
    const kayit = kayitGetir(ctx, kisi.id)!;
    expect(kayit.kaynak).toBe("elle");
    expect(kayit.etiketler).toEqual(["kaynak-reklam"]);
    expect(kayit.notlar).toBe("Eski not\nReklamdan geldi: Yazlık");
    expect(whatsappKisisiGetir(ctx, kisi.id)).toMatchObject({
      reklamBasligi: "Kışlık",
      reklamKaynakTuru: "ad",
      reklamGovde: "İlan metni",
      ctwaClid: "clid-1",
      reklamKaynakUrl: "javascript:alert(1)",
    });
    const sohbet = db.select().from(sohbetler).where(eq(sohbetler.leadId, kisi.id)).get()!;
    expect(sohbetAyrintisi(ctx, sohbet.id)?.sohbet.reklamKaynagi).toEqual({ baslik: "Kışlık", url: null });
    const mesajlar = db.select().from(sohbetMesajlari).where(eq(sohbetMesajlari.sohbetId, sohbet.id)).all();
    expect(mesajlar.map((m) => m.referral?.headline)).toEqual(["Yazlık", "Kışlık"]);
    expect(kayitlariListele(ctx, { etiket: "kaynak-reklam" }).toplam).toBe(1);

    db.update(leads).set({ etiketler: [], notlar: "Eski not" }).where(eq(leads.id, kisi.id)).run();
    await gonder("wamid.RK3", "Yeniden");
    const silinmis = kayitGetir(ctx, kisi.id)!;
    expect(silinmis.etiketler).toEqual([]);
    expect(silinmis.notlar).toBe("Eski not");
  });

  it("not 5000 karakteri aşacaksa not durur, etiket eklenir; işaret dolunca ikisi de geri gelmez", () => {
    const { ctx } = kiraciOlustur("ReklamNotSiniri");
    const eski = "n".repeat(NOT_AZAMI - 5);
    const [kisi] = kisileriEkle(ctx, [{ kaynak: "elle", yetkiliAdi: "Not", notlar: eski }], "x");
    reklamBilgisiYaz(ctx, kisi.id, { reklamKimligi: "ad", reklamBasligi: "Başlık", ctwaClid: null, pencereBitis: new Date() });
    ilkReklamNotunuYaz(ctx, kisi.id, "Başlık");
    expect(kayitGetir(ctx, kisi.id)?.notlar).toBe(eski);
    expect(kayitGetir(ctx, kisi.id)?.etiketler).toEqual(["kaynak-reklam"]);
    expect(whatsappKisisiGetir(ctx, kisi.id)?.ilkReklamTarihi).toBeInstanceOf(Date);
    db.update(leads).set({ etiketler: [], notlar: null }).where(eq(leads.id, kisi.id)).run();
    ilkReklamNotunuYaz(ctx, kisi.id, "Başlık");
    expect(kayitGetir(ctx, kisi.id)).toMatchObject({ etiketler: [], notlar: null });
  });

  it("referral yoksa etiket ve not eklenmez", async () => {
    const { ctx } = kiraciOlustur("ReklamYok");
    iletiAyarlariGuncelle(ctx, { gonderenUnvani: "Ege Ltd.", iletisimBilgisi: "İzmir", iysNo: "1", sorumlulukOnayi: true });
    const phoneId = "810002";
    const secret = "secret-reklam-yok";
    await wa.whatsappBaglantisiEkle(ctx, { ad: "Merkez", wabaId: "910002", phoneNumberId: phoneId, erisimAnahtari: "x", appSecret: secret });
    const kimlik = baglantiGetir(ctx, tekNumara(ctx))!.webhookKimligi;
    const yuk = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "910002",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { phone_number_id: phoneId },
                contacts: [{ wa_id: "905327000002" }],
                messages: [{ id: "wamid.RY1", from: "905327000002", timestamp: "1760000000", type: "text", text: { body: "selam" } }],
              },
            },
          ],
        },
      ],
    };
    const govde = JSON.stringify(yuk);
    const imza = `sha256=${createHmac("sha256", secret).update(govde).digest("hex")}`;
    expect(
      (
        await POST(new Request(`https://crm.ornek.test/api/whatsapp/webhook/${kimlik}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": imza }, body: govde }), {
          params: Promise.resolve({ kimlik }),
        })
      ).status,
    ).toBe(200);
    const [kayit] = kayitlariListele(ctx).kayitlar;
    expect(kayit.etiketler).toEqual([]);
    expect(kayit.notlar).toBeNull();
    expect(kayit.kaynak).toBe("whatsapp_gelen");
    const mesaj = db.select().from(sohbetMesajlari).where(eq(sohbetMesajlari.tenantId, ctx.tenantId)).get()!;
    expect(mesaj.referral).toBeNull();
  });
});
