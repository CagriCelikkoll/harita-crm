// Mükerrer kayıtlar: gruplama (telefon, ek telefon, place_id), alt kayıtların taşınması, RET önceliği, izin kanıtı,
// yetki ve çöp kutusu.
import { describe, expect, it } from "vitest";
import { mukerrerGrupla } from "@/lib/mukerrer";
import { etiketBirlestir, NOT_AZAMI, NOT_KIRPMA_ISARETI, notBirlestir } from "@/lib/kayit-birlestirme";
const { db } = await import("@/server/db");
const { sohbetler, sohbetMesajlari, whatsappBaglantilari, denetimKayitlari } = await import("@/server/db/schema");
const { _baglamDamgala, YetkiHatasi } = await import("@/server/repo/baglam");
const { kayitGetir, kisileriEkle } = await import("@/server/repo/kayitlar");
const { olayEkle } = await import("@/server/repo/olaylar");
const { whatsappIzniAyarla, whatsappKisisiGetir } = await import("@/server/repo/whatsapp-kisileri");
const { retIsle } = await import("@/server/repo/engel-listesi");
const { mukerrerBirlestir, mukerrerGruplari } = await import("@/server/repo/mukerrer");
const { kiraciOlustur, kullaniciOlustur } = await import("./yardimci/fabrika");

const girdi = (id: string, o: Partial<Parameters<typeof mukerrerGrupla>[0][number]> = {}) => ({
  id,
  telefonE164: null,
  ekTelefon: null,
  placeId: null,
  dolu: 0,
  olusturmaMs: 0,
  ...o,
});

describe("gruplama (saf)", () => {
  it("aynı telefon, ek telefon ya da place_id; geçişli; ana kayıt en dolu, eşitlikte en eski", () => {
    const g = mukerrerGrupla([
      girdi("a", { telefonE164: "905320000001", dolu: 1, olusturmaMs: 5 }),
      girdi("b", { telefonE164: "905320000001", placeId: "P1", dolu: 3, olusturmaMs: 9 }),
      girdi("c", { placeId: "P1", dolu: 3, olusturmaMs: 1 }),
      girdi("d", { telefonE164: "905320000002" }),
      girdi("e", { ekTelefon: "0532 000 00 02" }),
      girdi("f", { telefonE164: "905320000009" }),
    ]);
    expect(g).toEqual([
      ["c", "b", "a"],
      ["d", "e"],
    ]);
  });

  it("etiket birleşimi tekrar eklemez; not aynıysa eklenmez", () => {
    expect(etiketBirlestir(["a", "B"], ["b", "c", " a "])).toEqual(["a", "B", "c"]);
    expect(notBirlestir("x\ny", "y")).toBe("x\ny");
    expect(notBirlestir("x", "z")).toBe("x\nz");
    expect(notBirlestir(null, "z")).toBe("z");
  });

  it("birleşen not 5000 karakteri aşarsa en eski kısım kırpılır, başına işaret eklenir; işaret birikmez (F3)", () => {
    const eski = Array.from({ length: 120 }, (_, i) => `eski satır ${String(i).padStart(3, "0")} ${"x".repeat(30)}`).join("\n");
    const yeni = `yeni not ${"y".repeat(800)}`;
    const sonuc = notBirlestir(eski, yeni)!;
    expect(sonuc.length).toBeLessThanOrEqual(NOT_AZAMI);
    expect(sonuc.startsWith(`${NOT_KIRPMA_ISARETI}\neski satır `)).toBe(true);
    expect(sonuc.endsWith(yeni)).toBe(true);
    expect(sonuc).not.toContain("eski satır 000");
    const ikinci = notBirlestir(sonuc, `ikinci ${"z".repeat(900)}`)!;
    expect(ikinci.length).toBeLessThanOrEqual(NOT_AZAMI);
    expect(ikinci.split(NOT_KIRPMA_ISARETI)).toHaveLength(2);
    expect(notBirlestir("kısa", "not")).toBe("kısa\nnot");
  });
});

function kisi(ctx: Parameters<typeof kisileriEkle>[0], o: Partial<Parameters<typeof kisileriEkle>[1][number]>) {
  return kisileriEkle(ctx, [{ kaynak: "elle", aliciTuru: "tacir_esnaf", ...o }], "test")[0];
}

describe("birleştirme", () => {
  it("alanlar seçilir, etiket/not birleşir, olay ve sohbet taşınır, diğerleri çöp kutusunda; denetim yazılır", () => {
    const { ctx } = kiraciOlustur("Mukerrer1");
    const a = kisi(ctx, { ekTelefon: "0532 100 00 01", isletmeAdi: "Ana Ltd", notlar: "bir", etiketler: ["x"] });
    const b = kisi(ctx, { ekTelefon: "0532 100 00 01", yetkiliAdi: "Bora", eposta: "b@ornek.test", notlar: "iki", etiketler: ["y", "x"] });
    olayEkle(ctx, b.id, "not", "b'nin olayı");
    const baglantiId = crypto.randomUUID();
    db.insert(whatsappBaglantilari)
      .values({ id: baglantiId, tenantId: ctx.tenantId, ad: "n", webhookKimligi: crypto.randomUUID(), wabaId: "w", phoneNumberId: "p", sifreliVeri: "x" })
      .run();
    const sohbetId = crypto.randomUUID();
    db.insert(sohbetler).values({ id: sohbetId, tenantId: ctx.tenantId, baglantiId, leadId: b.id }).run();

    const { gruplar } = mukerrerGruplari(ctx);
    expect(gruplar).toHaveLength(1);
    expect(gruplar[0].kayitlar.map((k) => k.id).sort()).toEqual([a.id, b.id].sort());

    expect(mukerrerBirlestir(ctx, { anaId: a.id, alanlar: { yetkiliAdi: b.id, eposta: b.id } })).toEqual({ grup: 1, cop: 1 });
    expect(kayitGetir(ctx, a.id)).toMatchObject({
      isletmeAdi: "Ana Ltd",
      yetkiliAdi: "Bora",
      eposta: "b@ornek.test",
      notlar: "bir\niki",
      etiketler: ["x", "y"],
    });
    expect(kayitGetir(ctx, b.id)).toBeNull();
    const silindi = db.$client.prepare("select silindi_tarihi from leads where id = ?").get(b.id) as { silindi_tarihi: number | null };
    expect(silindi.silindi_tarihi).not.toBeNull();
    const olaylar = db.$client.prepare("select aciklama from lead_events where lead_id = ?").all(a.id) as { aciklama: string }[];
    expect(olaylar.map((o) => o.aciklama)).toContain("b'nin olayı");
    expect((db.$client.prepare("select lead_id from sohbetler where id = ?").get(sohbetId) as { lead_id: string }).lead_id).toBe(a.id);
    expect(db.select().from(denetimKayitlari).all().some((d) => d.tenantId === ctx.tenantId && d.olay === "mukerrer_birlestirme")).toBe(true);
    expect(mukerrerGruplari(ctx).toplam).toBe(0);
  });

  it("RET önceliği: herhangi birinde RET varsa ana kayıt RET; kanıtlı izin yalnızca RET yoksa taşınır", () => {
    const { ctx } = kiraciOlustur("Mukerrer2");
    const a = kisi(ctx, { ekTelefon: "0532 100 00 02", isletmeAdi: "Dolu", yetkiliAdi: "Dolu" });
    const b = kisi(ctx, { ekTelefon: "0532 100 00 02" });
    whatsappIzniAyarla(ctx, a.id, { izin: "var", kaynak: "form" });
    retIsle(ctx, { leadId: b.id, adresler: [], kaynak: "kayit_ret", aciklama: "test" });
    mukerrerBirlestir(ctx, { tumu: true });
    expect(whatsappKisisiGetir(ctx, a.id)?.izin).toBe("ret");
    expect(kayitGetir(ctx, a.id)?.iletiIzni).toBe("ret");
    const engel = db.$client.prepare("select count(*) n from engel_listesi where tenant_id = ? and ozet is not null").get(ctx.tenantId) as { n: number };
    expect(engel.n).toBeGreaterThan(0);

    const c = kisi(ctx, { ekTelefon: "0532 100 00 03", isletmeAdi: "Ana", yetkiliAdi: "Ana" });
    const d = kisi(ctx, { ekTelefon: "0532 100 00 03" });
    whatsappIzniAyarla(ctx, d.id, { izin: "var", kaynak: "form" });
    const kanit = whatsappKisisiGetir(ctx, d.id)!;
    mukerrerBirlestir(ctx, { anaId: c.id });
    expect(whatsappKisisiGetir(ctx, c.id)).toMatchObject({ izin: "var", izinKaynagi: kanit.izinKaynagi });
  });

  describe("çöpteki sohbetler", () => {
    function kur(ad: string, tel: string) {
      const { ctx } = kiraciOlustur(ad);
      const a = kisi(ctx, { ekTelefon: tel, isletmeAdi: "Ana", yetkiliAdi: "Ana" });
      const b = kisi(ctx, { ekTelefon: tel });
      const baglantiId = crypto.randomUUID();
      db.insert(whatsappBaglantilari)
        .values({ id: baglantiId, tenantId: ctx.tenantId, ad: "n", webhookKimligi: crypto.randomUUID(), wabaId: "w", phoneNumberId: `p-${ad}`, sifreliVeri: "x" })
        .run();
      let sira = 0;
      const sohbet = (leadId: string, metin: string, cop = false) => {
        const id = crypto.randomUUID();
        db.insert(sohbetler)
          .values({ id, tenantId: ctx.tenantId, baglantiId, leadId, olusturmaTarihi: new Date(1_700_000_000_000 + ++sira * 1000), silindiTarihi: cop ? new Date() : null })
          .run();
        db.insert(sohbetMesajlari).values({ id: crypto.randomUUID(), tenantId: ctx.tenantId, sohbetId: id, yon: "gelen", kaynak: "musteri", tur: "text", metin, tarih: new Date() }).run();
        return id;
      };
      const durum = (id: string) =>
        db.$client.prepare("select lead_id, silindi_tarihi from sohbetler where id = ?").get(id) as { lead_id: string; silindi_tarihi: number | null } | undefined;
      const metinler = (id: string) =>
        (db.$client.prepare("select metin from sohbet_mesajlari where sohbet_id = ? order by metin").all(id) as { metin: string }[]).map((m) => m.metin);
      return { ctx, a, b, sohbet, durum, metinler };
    }

    it("ana kayıtta çöp + birleştirilende açık: açık sohbet çöpe taşınmaz, ana kayda açık kalır; çöpteki dokunulmaz", () => {
      const s = kur("MukCop1", "0532 100 00 11");
      const cop = s.sohbet(s.a.id, "eski", true);
      const acik = s.sohbet(s.b.id, "canlı");
      mukerrerBirlestir(s.ctx, { anaId: s.a.id });
      expect(s.durum(acik)).toMatchObject({ lead_id: s.a.id, silindi_tarihi: null });
      expect(s.metinler(acik)).toEqual(["canlı"]);
      expect(s.durum(cop)!.silindi_tarihi).not.toBeNull();
      expect(s.metinler(cop)).toEqual(["eski"]);
    });

    it("ana kayıtta açık + birleştirilende çöp: çöpteki mesajlar açık sohbete karışmaz; çöpteki çöpte kalarak ana kayda bağlanır", () => {
      const s = kur("MukCop2", "0532 100 00 12");
      const acik = s.sohbet(s.a.id, "canlı");
      const cop = s.sohbet(s.b.id, "eski", true);
      mukerrerBirlestir(s.ctx, { anaId: s.a.id });
      expect(s.metinler(acik)).toEqual(["canlı"]);
      expect(s.durum(acik)).toMatchObject({ lead_id: s.a.id, silindi_tarihi: null });
      expect(s.durum(cop)!.lead_id).toBe(s.a.id);
      expect(s.durum(cop)!.silindi_tarihi).not.toBeNull();
      expect(s.metinler(cop)).toEqual(["eski"]);
    });

    it("ana kayıtta hem açık hem çöp: birleştirilenin açık sohbeti her zaman AÇIK olanla birleşir; çöptekiler ayrı kalır", () => {
      const s = kur("MukCop3", "0532 100 00 13");
      const copAna = s.sohbet(s.a.id, "ana-eski", true);
      const acikAna = s.sohbet(s.a.id, "ana-canlı");
      const acikDiger = s.sohbet(s.b.id, "diğer-canlı");
      const copDiger = s.sohbet(s.b.id, "diğer-eski", true);
      mukerrerBirlestir(s.ctx, { anaId: s.a.id });
      expect(s.metinler(acikAna)).toEqual(["ana-canlı", "diğer-canlı"]);
      expect(s.durum(acikDiger)).toBeUndefined();
      expect(s.metinler(copAna)).toEqual(["ana-eski"]);
      expect(s.durum(copAna)!.silindi_tarihi).not.toBeNull();
      expect(s.durum(copDiger)).toMatchObject({ lead_id: s.a.id });
      expect(s.durum(copDiger)!.silindi_tarihi).not.toBeNull();
      expect(s.metinler(copDiger)).toEqual(["diğer-eski"]);
      const acikSay = db.$client
        .prepare("select count(*) n from sohbetler where tenant_id = ? and lead_id = ? and silindi_tarihi is null")
        .get(s.ctx.tenantId, s.a.id) as { n: number };
      expect(acikSay.n).toBe(1);
    });
  });

  it("yalnızca yönetici", () => {
    const { ctx } = kiraciOlustur("Mukerrer3");
    const uye = _baglamDamgala({ tenantId: ctx.tenantId, userId: kullaniciOlustur("MukUye").id, rol: "uye" });
    expect(() => mukerrerGruplari(uye)).toThrow(YetkiHatasi);
    expect(() => mukerrerBirlestir(uye, { tumu: true })).toThrow(YetkiHatasi);
  });
});
