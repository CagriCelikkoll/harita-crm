// Veri silme ve içe aktarmayı geri alma: geri alma (yeni eklenenler çöpte, güncellenenler eski değerde, elle değişen alan
// korunur), çöp kutusu geri yükleme, 30 gün sonra kalıcı silme, RET numarasının engel listesinde kalması ve yeniden içe
// aktarmada izin yazılamaması, KVKK tam silme, yetki. Kiracı izolasyonu tests/izolasyon.test.ts'de.
import { describe, expect, it } from "vitest";
import type { TenantContext } from "@/server/repo/baglam";
const { db } = await import("@/server/db");
const { adresOzeti } = await import("@/server/messaging/adres");
const { _baglamDamgala, YetkiHatasi } = await import("@/server/repo/baglam");
const { kayitGetir, kayitGuncelle, kayitSil, kisileriEkle, kayitlariListele } = await import("@/server/repo/kayitlar");
const { engelliOzetler, retIsle } = await import("@/server/repo/engel-listesi");
const { olayEkle } = await import("@/server/repo/olaylar");
const { whatsappKisisiGetir } = await import("@/server/repo/whatsapp-kisileri");
const cop = await import("@/server/repo/cop-kutusu");
const { iceAktarmaGecmisi, iceAktarmaGeriAl, iceAktarmaGeriAlmaEtkisi } = await import("@/server/repo/ice-aktarmalar");
const { temizlikYap } = await import("@/server/repo/sistem/bakim");
const svc = await import("@/server/servisler/ice-aktarma");
const { kiraciOlustur, kullaniciOlustur } = await import("./yardimci/fabrika");

const GUN = 86_400_000;
const SECENEK: import("@/server/servisler/ice-aktarma").IceAktarmaSecenekleri = {
  cakisma: "bos_doldur",
  varsayilanAliciTuru: "tacir_esnaf",
  varsayilanIzinKaynagi: "form",
  iysBeyani: false,
};
const ESLEM = { yetkiliAdi: 0, telefon: 1, eposta: 2, not: 3, whatsappIzni: 4 };
const BASLIK = "Ad;Telefon;E-posta;Not;İzin";

async function aktar(ctx: TenantContext, satirlar: string[], secenek = SECENEK) {
  const o = await svc.iceAktarmaBaslat(ctx, "liste.csv", new TextEncoder().encode([BASLIK, ...satirlar].join("\n") + "\n"));
  const sonuc = svc.iceAktarmaTamamla(ctx, o.id, ESLEM, secenek, true, true);
  return { id: o.id, sonuc };
}

const sayi = (sorgu: string, ...p: unknown[]) => (db.$client.prepare(sorgu).get(...p) as { n: number }).n;

describe("içe aktarmayı geri alma", () => {
  it("yeni eklenenler çöpe, güncellenenler eski değere; elle değişen alan korunur ve raporlanır; bir kez", async () => {
    const { ctx } = kiraciOlustur("GeriAl");
    const [mevcut] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 300 00 01", notlar: "eski" }], "x");
    const { id, sonuc } = await aktar(ctx, ["Yeni Kişi;0532 300 00 02;;;", "Dolduran;0532 300 00 01;d@ornek.test;ek not;"]);
    expect(sonuc).toMatchObject({ eklenen: 1, guncellenen: 1 });
    expect(kayitGetir(ctx, mevcut.id)).toMatchObject({ yetkiliAdi: "Dolduran", eposta: "d@ornek.test", notlar: "eski\nek not" });

    // Geçmiş: kim, dosya, sayılar.
    expect(iceAktarmaGecmisi(ctx)[0]).toMatchObject({ id, dosyaAdi: "liste.csv", eklenen: 1, guncellenen: 1, geriAlmaTarihi: null });

    // Kullanıcı e-postayı sonradan elle değiştirir: geri almada korunur.
    kayitGuncelle(ctx, mevcut.id, { eposta: "elle@ornek.test" });
    expect(iceAktarmaGeriAlmaEtkisi(ctx, id)).toMatchObject({ eklenen: 1, guncellenen: 1, geriAlindi: false });

    const rapor = iceAktarmaGeriAl(ctx, id)!;
    expect(rapor.copeTasinan).toBe(1);
    expect(rapor.geriAlinanKayit).toBe(1);
    expect(rapor.korunan).toEqual([{ leadId: mevcut.id, ad: "Dolduran", alanlar: ["E-posta"] }]);
    expect(kayitGetir(ctx, mevcut.id)).toMatchObject({ yetkiliAdi: null, notlar: "eski", eposta: "elle@ornek.test" });
    const yeni = kayitlariListele(ctx, { grup: "tum" } as never).kayitlar.find((k) => k.ekTelefon === "0532 300 00 02");
    expect(yeni).toBeUndefined();
    expect(cop.copKutusu(ctx).kayitlar.map((k) => k.telefon)).toContain("0532 300 00 02");

    expect(iceAktarmaGeriAl(ctx, id)).toBeNull();
    expect(iceAktarmaGecmisi(ctx)[0].geriAlmaTarihi).not.toBeNull();
    expect(sayi("select count(*) n from denetim_kayitlari where tenant_id = ? and olay = 'ice_aktarma_geri_al'", ctx.tenantId)).toBe(1);
  });

  it("içe aktarmanın yazdığı izin geri alınır; sonradan RET verilmişse RET kalır", async () => {
    const { ctx } = kiraciOlustur("GeriAlIzin");
    const [a] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 300 00 11" }], "x");
    const [b] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 300 00 12" }], "x");
    const { id } = await aktar(ctx, [";0532 300 00 11;;;var", ";0532 300 00 12;;;var"]);
    expect(whatsappKisisiGetir(ctx, a.id)?.izin).toBe("var");
    retIsle(ctx, { leadId: b.id, adresler: [], kaynak: "kayit_ret", aciklama: "test" });
    const rapor = iceAktarmaGeriAl(ctx, id)!;
    expect(whatsappKisisiGetir(ctx, a.id)?.izin).toBe("yok");
    expect(whatsappKisisiGetir(ctx, b.id)?.izin).toBe("ret");
    expect(rapor.korunan.find((k) => k.leadId === b.id)?.alanlar).toContain("WhatsApp izni");
  });
});

describe("çöp kutusu", () => {
  it("toplu silme çöpe taşır; geri yükleme kaydı geri getirir; olay geçmişi korunur", () => {
    const { ctx } = kiraciOlustur("Cop1");
    const kayitlar = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 01" }, { kaynak: "elle", ekTelefon: "0532 400 00 02" }], "x");
    olayEkle(ctx, kayitlar[0].id, "not", "önemli");
    expect(cop.kayitlariCopeTasi(ctx, kayitlar.map((k) => k.id))).toBe(2);
    expect(kayitGetir(ctx, kayitlar[0].id)).toBeNull();
    expect(cop.copKutusu(ctx)).toMatchObject({ toplam: 2 });
    expect(cop.copKutusu(ctx).kayitlar[0].kalanGun).toBe(30);
    expect(cop.copGeriYukle(ctx, [kayitlar[0].id])).toBe(1);
    expect(kayitGetir(ctx, kayitlar[0].id)).not.toBeNull();
    expect(sayi("select count(*) n from lead_events where lead_id = ? and aciklama = 'önemli'", kayitlar[0].id)).toBe(1);
    expect(sayi("select count(*) n from denetim_kayitlari where tenant_id = ? and olay in ('kayit_cop', 'kayit_geri_yukleme')", ctx.tenantId)).toBe(2);
  });

  it("30 gün dolunca günlük bakım kalıcı siler (kişisel alanlar, olaylar); 29. günde silmez", () => {
    const { ctx } = kiraciOlustur("Cop2");
    const [k] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 11", yetkiliAdi: "Silinecek", notlar: "n" }], "x");
    olayEkle(ctx, k.id, "not", "x");
    kayitSil(ctx, k.id);
    temizlikYap(new Date(Date.now() + 29 * GUN));
    expect(cop.kayitSilmeDurumu(ctx, k.id)).toBe("cop");
    temizlikYap(new Date(Date.now() + 31 * GUN));
    expect(cop.kayitSilmeDurumu(ctx, k.id)).toBe("kalici");
    const satir = db.$client.prepare("select yetkili_adi, ek_telefon, notlar from leads where id = ?").get(k.id);
    expect(satir).toEqual({ yetkili_adi: null, ek_telefon: null, notlar: null });
    expect(sayi("select count(*) n from lead_events where lead_id = ?", k.id)).toBe(0);
    expect(cop.copKutusu(ctx).toplam).toBe(0);
    expect(cop.copGeriYukle(ctx, [k.id])).toBe(0);
  });

  it("RET numarası kalıcı silmede engel listesinde kimliksiz kalır; yeniden içe aktarmada izin yazılamaz", async () => {
    const { ctx } = kiraciOlustur("Cop3");
    const [k] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 21" }], "x");
    const [normal] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 22" }], "x");
    retIsle(ctx, { leadId: k.id, adresler: [], kaynak: "kayit_ret", aciklama: "test" });
    cop.kayitlariCopeTasi(ctx, [k.id, normal.id]);
    expect(cop.silmeEtkisi(ctx, [k.id, normal.id])).toMatchObject({ kayit: 2, retli: 1 });
    expect(cop.copKaliciSil(ctx, [k.id, normal.id])).toMatchObject({ silinen: 2, engeldeKalan: 1 });
    const ozet = adresOzeti(ctx.tenantId, "telefon", "905324000021");
    expect(engelliOzetler(ctx, [ozet]).size).toBe(1);
    expect(sayi("select count(*) n from engel_listesi where tenant_id = ? and lead_id is not null", ctx.tenantId)).toBe(0);
    // RET'siz kaydın numarası engele eklenmez.
    expect(engelliOzetler(ctx, [adresOzeti(ctx.tenantId, "telefon", "905324000022")]).size).toBe(0);

    const { sonuc } = await aktar(ctx, ["Geri Gelen;0532 400 00 21;;;var"]);
    expect(sonuc).toMatchObject({ eklenen: 1, engelli: 1 });
    const yeni = kayitlariListele(ctx, { grup: "tum" } as never).kayitlar.find((x) => x.ekTelefon === "0532 400 00 21")!;
    expect(whatsappKisisiGetir(ctx, yeni.id)?.izin ?? "yok").not.toBe("var");
  });

  it("KVKK tam silme: çöpü atlar; numara varsayılan olarak engelde kalır, istenirse kalmaz", () => {
    const { ctx } = kiraciOlustur("Kvkk");
    const [a] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 31" }], "x");
    const [b] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 32" }], "x");
    expect(cop.kisiyiTamamenSil(ctx, a.id, { engeldeKalsin: true })).toMatchObject({ silinen: 1, engeldeKalan: 1 });
    expect(cop.kisiyiTamamenSil(ctx, b.id, { engeldeKalsin: false })).toMatchObject({ silinen: 1, engeldeKalan: 0 });
    expect(cop.kayitSilmeDurumu(ctx, a.id)).toBe("kalici");
    expect(cop.copKutusu(ctx).toplam).toBe(0);
    expect(engelliOzetler(ctx, [adresOzeti(ctx.tenantId, "telefon", "905324000031")]).size).toBe(1);
    expect(engelliOzetler(ctx, [adresOzeti(ctx.tenantId, "telefon", "905324000032")]).size).toBe(0);
    expect(sayi("select count(*) n from denetim_kayitlari where tenant_id = ? and olay = 'kayit_kalici_silme'", ctx.tenantId)).toBe(2);
  });

  it("yetki: silme, geri yükleme, kalıcı silme, KVKK ve geri alma yalnızca yönetici", () => {
    const { ctx } = kiraciOlustur("CopYetki");
    const uye = _baglamDamgala({ tenantId: ctx.tenantId, userId: kullaniciOlustur("CopUye").id, rol: "uye" });
    const [k] = kisileriEkle(ctx, [{ kaynak: "elle", ekTelefon: "0532 400 00 41" }], "x");
    expect(() => cop.kayitlariCopeTasi(uye, [k.id])).toThrow(YetkiHatasi);
    // Tek kayıt silme de yalnızca yönetici (B1).
    expect(() => kayitSil(uye, k.id)).toThrow(YetkiHatasi);
    expect(cop.kayitSilmeDurumu(ctx, k.id)).toBe("aktif");
    expect(() => cop.copKutusu(uye)).toThrow(YetkiHatasi);
    expect(() => cop.copGeriYukle(uye, [k.id])).toThrow(YetkiHatasi);
    expect(() => cop.copKaliciSil(uye, [k.id])).toThrow(YetkiHatasi);
    expect(() => cop.kisiyiTamamenSil(uye, k.id, { engeldeKalsin: true })).toThrow(YetkiHatasi);
    expect(() => cop.silmeEtkisi(uye, [k.id])).toThrow(YetkiHatasi);
    expect(() => iceAktarmaGeriAl(uye, "x")).toThrow(YetkiHatasi);
    expect(kayitGetir(ctx, k.id)).not.toBeNull();
  });
});
