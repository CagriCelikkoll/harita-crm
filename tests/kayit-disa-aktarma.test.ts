// Kayıtlar > Dışa aktar (yalnızca yönetici): iki CSV (tüm kayıtlar, yalnızca RET); çöptekiler ve başka çalışma alanı
// hariç; sütunlar (işletme adı, WhatsApp numarası, durum + RET, etiketler, notlar, mesaj sayısı, son mesaj tarihi,
// oluşturma tarihi, place_id); çöpteki sohbetin mesajları sayılmaz; UTF-8 BOM, noktalı virgül, formül kaçırma;
// Google'dan yalnızca place_id (Places alan maskelerindeki her alan dışarıda bırakılanlar listesinde); üye ve oturumsuz
// istek reddedilir (uç ve repo); her indirme denetim kaydına yazılır; düğme yalnızca yöneticiye.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { TenantContext } from "@/server/repo/baglam";

const oturum = vi.hoisted(() => ({ ctx: null as TenantContext | null }));
vi.mock("@/server/oturum", () => ({ apiBaglami: async () => oturum.ctx }));

const { db } = await import("@/server/db");
const { _baglamDamgala, YetkiHatasi } = await import("@/server/repo/baglam");
const { kisileriEkle } = await import("@/server/repo/kayitlar");
const { kayitlariCopeTasi } = await import("@/server/repo/cop-kutusu");
const { denetimKayitlariListele } = await import("@/server/repo/denetim");
const { kayitlariDisaAktar } = await import("@/server/repo/kayit-disa-aktarma");
const lib = await import("@/lib/kayit-disa-aktarma");
const { DENETIM_KAYIT_DISA_AKTARMA } = await import("@/lib/denetim");
const { ALAN_MASKELERI } = await import("@/server/places/istemci");
const uc = await import("@/app/api/kayitlar/disa-aktar/yonetici/route");
const { kiraciOlustur } = await import("./yardimci/fabrika");
const { kayitOlustur } = await import("./yardimci/mesaj-fabrika");

const s = db.$client;
const KOK = path.resolve(__dirname, "..");
const istek = (q: string) => new Request(`https://crm.ornek.test/api/kayitlar/disa-aktar/yonetici?${q}`);
const T0 = Date.UTC(2026, 11, 1, 9, 30); // 01.12.2026 12:30 İstanbul

let sira = 0;
function sohbet(ctx: TenantContext, leadId: string, mesajlar: number[], silindi: number | null = null) {
  const id = `sohbet-${++sira}`;
  s.prepare("insert into sohbetler (id, tenant_id, baglanti_id, lead_id, silindi_tarihi) values (?, ?, 'bag', ?, ?)").run(id, ctx.tenantId, leadId, silindi);
  for (const tarih of mesajlar) {
    s.prepare("insert into sohbet_mesajlari (id, tenant_id, sohbet_id, yon, kaynak, tur, metin, tarih) values (?, ?, ?, 'gelen', 'musteri', 'text', 'x', ?)").run(
      `mesaj-${++sira}`,
      ctx.tenantId,
      id,
      tarih,
    );
  }
}

async function indir(q: string) {
  const y = await uc.GET(istek(q));
  const bayt = new Uint8Array(await y.arrayBuffer());
  return { y, bayt, satirlar: new TextDecoder().decode(bayt).trimEnd().split("\r\n") };
}

function kur(ad: string) {
  const { ctx } = kiraciOlustur(ad);
  const [ayse, ret, cop] = kisileriEkle(
    ctx,
    [
      { kaynak: "elle", isletmeAdi: "Kaya; Kırtasiye", ekTelefon: "0532 000 00 41", etiketler: ["esnaf", "bursa"], notlar: "=1+1 formül değil\nikinci satır" },
      { kaynak: "elle", isletmeAdi: "Ret Ltd", ekTelefon: "0532 000 00 42" },
      { kaynak: "elle", isletmeAdi: "Çöpteki Ltd" },
    ],
    "elle",
  );
  // Google kaydı: kullanıcının girdiği ad ve place_id; WhatsApp izni RET.
  const google = kayitOlustur(ctx, { isletmeAdi: "Benim Adım" }, `places-${ad}`);
  s.prepare("insert into whatsapp_kisileri (tenant_id, lead_id, izin) values (?, ?, 'ret')").run(ctx.tenantId, google.id);
  s.prepare("update leads set ileti_izni = 'ret' where id = ?").run(ret.id);
  s.prepare("update leads set olusturma_tarihi = ? where id = ?").run(T0, ayse.id);
  sohbet(ctx, ayse.id, [T0 + 60_000, T0 + 3_600_000]);
  sohbet(ctx, ayse.id, [T0 + 7_200_000], Date.now()); // çöpteki sohbet: sayılmaz
  sohbet(ctx, cop.id, [T0]);
  kayitlariCopeTasi(ctx, [cop.id]);
  return { ctx, ayse, ret, cop, google };
}

describe("Kayıtlar > Dışa aktar (yönetici)", () => {
  it("tüm kayıtlar: sütunlar, BOM, noktalı virgül, mesaj sayısı, tarih biçimi; çöptekiler ve başka alan hariç", async () => {
    const { ctx } = kur("DisaA");
    kur("DisaB"); // başka çalışma alanı
    oturum.ctx = ctx;
    const { y, bayt, satirlar } = await indir("tur=tum");
    expect(y.status).toBe(200);
    expect(y.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(y.headers.get("content-disposition")).toMatch(/^attachment; filename="harita-crm-kayitlar-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(y.headers.get("cache-control")).toBe("no-store");
    expect([...bayt.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(satirlar[0]).toBe(
      "İşletme adı;WhatsApp numarası;Durum;RET;Etiketler;Notlar;Mesaj sayısı;Son mesaj tarihi;Oluşturma tarihi;Google yer kimliği (place_id)",
    );
    const govde = satirlar.join("\n");
    expect(govde).not.toContain("Çöpteki Ltd");
    expect(govde).not.toContain("places-DisaB");
    expect(govde).toContain(`"Kaya; Kırtasiye";0532 000 00 41;Yeni;;esnaf, bursa;"'=1+1 formül değil\nikinci satır";2;01.12.2026 13:30;01.12.2026 12:30;`);
    expect(govde).toContain(";0532 000 00 42;Yeni;RET;;;0;;");
    expect(govde).toMatch(/Benim Adım;;Yeni;RET;;;0;;\d{2}\.\d{2}\.\d{4} \d{2}:\d{2};places-DisaA/);
    // Başlık + 3 kayıt (kayıt ayracı \r\n; nottaki \n tırnak içinde kalır).
    expect(satirlar).toHaveLength(4);
  });

  it("yalnızca RET: ileti izni ya da WhatsApp izni RET olanlar; her indirme denetim kaydına yazılır", async () => {
    const { ctx } = kur("DisaRet");
    oturum.ctx = ctx;
    const { y, satirlar } = await indir("tur=ret");
    expect(y.headers.get("content-disposition")).toMatch(/harita-crm-ret-/);
    expect(satirlar.slice(1).map((x) => x.split(";")[0]).sort()).toEqual(["Benim Adım", "Ret Ltd"]);
    await indir("tur=tum");
    const kayitlar = denetimKayitlariListele(ctx, { olay: DENETIM_KAYIT_DISA_AKTARMA });
    expect(kayitlar.map((k) => k.deger)).toEqual(expect.arrayContaining(["ret", "tum"]));
    expect(kayitlar).toHaveLength(2);
    expect(kayitlar.find((k) => k.deger === "ret")).toMatchObject({ kullaniciId: ctx.userId, aciklama: "Yalnızca RET olanlar CSV olarak dışa aktarıldı (2 kayıt)" });
    expect(kayitlar.find((k) => k.deger === "tum")?.aciklama).toBe("Tüm kayıtlar CSV olarak dışa aktarıldı (3 kayıt)");
  });

  it("yetki: oturumsuz 401, üye 403 (uç ve repo), geçersiz tür 400; reddedilen istek denetime yazılmaz", async () => {
    const { ctx } = kiraciOlustur("DisaYetki");
    const uye = _baglamDamgala({ tenantId: ctx.tenantId, userId: ctx.userId, rol: "uye" });
    oturum.ctx = null;
    expect((await uc.GET(istek("tur=tum"))).status).toBe(401);
    oturum.ctx = uye;
    expect((await uc.GET(istek("tur=tum"))).status).toBe(403);
    expect((await uc.GET(istek("tur=ret"))).status).toBe(403);
    expect(() => kayitlariDisaAktar(uye, "tum")).toThrow(YetkiHatasi);
    oturum.ctx = ctx;
    expect((await uc.GET(istek("tur=hepsi"))).status).toBe(400);
    expect((await uc.GET(istek(""))).status).toBe(400);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAYIT_DISA_AKTARMA })).toHaveLength(0);
  });

  it("Google: Places alan maskelerindeki her alan dışarıda bırakılanlar listesinde; dosyada yalnızca place_id", () => {
    const maskeAlanlari = new Set(
      Object.values(ALAN_MASKELERI)
        .flatMap((m) => m.split(","))
        .map((a) => a.replace(/^places\./, ""))
        .filter((a) => a !== "id" && a !== "nextPageToken"),
    );
    for (const a of maskeAlanlari) expect(Object.keys(lib.GOOGLE_KAYNAKLI_ALANLAR)).toContain(a);
    expect(lib.DISA_AKTARMA_SUTUNLARI.filter((x) => /google/i.test(x))).toEqual(["Google yer kimliği (place_id)"]);
    expect(lib.DISA_AKTARMA_SUTUNLARI.join(" ")).not.toMatch(/adres|puan|yorum|saat|web|kategori|harita/i);
  });

  it("biçim yardımcıları", () => {
    expect(lib.csvTelefon("+90 (532) 000 00 41")).toBe("0532 000 00 41");
    expect(lib.csvTelefon("12345")).toBe("12345");
    expect(lib.csvTelefon(null)).toBe("");
    expect(lib.csvTarih(null)).toBe("");
    expect(lib.csvTarih(new Date(Date.UTC(2026, 6, 1, 21, 5)))).toBe("02.07.2026 00:05");
    expect(lib.csvHucre("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(lib.csvHucre('a"b')).toBe('"a""b"');
    expect(lib.disaAktarmaTuruMu("ret")).toBe(true);
    expect(lib.disaAktarmaTuruMu(null)).toBe(false);
  });

  it("düğme yalnızca yönetici bloğunda ve yeni uca bağlı", () => {
    const sayfa = readFileSync(path.join(KOK, "src/app/(app)/kayitlar/page.tsx"), "utf8");
    const i = sayfa.indexOf("/api/kayitlar/disa-aktar/yonetici?tur=tum");
    expect(i).toBeGreaterThan(-1);
    expect(sayfa).toContain("/api/kayitlar/disa-aktar/yonetici?tur=ret");
    const blok = sayfa.lastIndexOf('{ctx.rol === "yonetici" && (', i);
    expect(blok).toBeGreaterThan(-1);
    expect(sayfa.slice(blok, i)).not.toMatch(/\n {8}\)\}/); // blok, bağlantıdan önce kapanmamış
  });
});
