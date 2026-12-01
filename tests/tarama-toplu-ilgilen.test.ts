// Tarama sonuçlarında toplu İlgilen / Geç: tekli ile aynı uç (/api/kayitlar/inceleme). Yetki ve kiracı izolasyonu,
// ad yazma kuralı (yalnızca işletme adı boşsa; adres yok), zaten kayıtlı olanın atlanması, sayfa boyutu sınırı ve
// son toplu işlemin Geri al'ı.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { TenantContext } from "@/server/repo/baglam";

const oturum = vi.hoisted(() => ({ ctx: null as TenantContext | null }));
vi.mock("@/server/oturum", () => ({ apiBaglami: async () => oturum.ctx }));

const { db } = await import("@/server/db");
const kayitlar = await import("@/server/repo/kayitlar");
const { taramaOlustur } = await import("@/server/repo/taramalar");
const { _baglamDamgala } = await import("@/server/repo/baglam");
const { SAYFA_BOYUTU } = await import("@/lib/sabitler");
const { geriAlGruplari, topluSonucMetni } = await import("@/lib/tarama-toplu");
const rota = await import("@/app/api/kayitlar/inceleme/route");
const { kiraciOlustur, kullaniciOlustur } = await import("./yardimci/fabrika");

const KOK = path.resolve(__dirname, "..");
const U = "https://crm.ornek.test";
const post = (govde: unknown, origin?: string) =>
  new Request(`${U}/api/kayitlar/inceleme`, {
    method: "POST",
    body: JSON.stringify(govde),
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
  });

let sira = 0;
function taramaKayitlari(ctx: TenantContext, adet: number) {
  const t = taramaOlustur(ctx, { merkezLat: 41, merkezLng: 29, yaricapM: 1000, kategori: "kafe" });
  sira += 1;
  const placeIdler = Array.from({ length: adet }, (_, i) => `mock_toplu_${sira}_${i}`);
  kayitlar.kayitlariEkle(ctx, t.id, placeIdler);
  return kayitlar.taramaKayitlari(ctx, t.id).map((k) => k.id);
}
const satir = (id: string) =>
  db.$client.prepare("select isletme_adi, inceleme from leads where id = ?").get(id) as { isletme_adi: string | null; inceleme: string };

describe("toplu ilgilen: yetki ve izolasyon", () => {
  it("oturumsuz 401, başka kaynak 403; üye de toplu ilgilenebilir; başka kiracının kaydı sayılmaz ve değişmez", async () => {
    const a = kiraciOlustur("TopluA");
    const b = kiraciOlustur("TopluB");
    const aIdler = taramaKayitlari(a.ctx, 3);
    const [bId] = taramaKayitlari(b.ctx, 1);

    oturum.ctx = null;
    expect((await rota.POST(post({ idler: aIdler, inceleme: "ilgileniyor" }))).status).toBe(401);
    oturum.ctx = a.ctx;
    expect((await rota.POST(post({ idler: aIdler, inceleme: "ilgileniyor" }, "https://kotu.ornek")))).toHaveProperty("status", 403);

    oturum.ctx = _baglamDamgala({ tenantId: a.ctx.tenantId, userId: kullaniciOlustur("TopluUye").id, rol: "uye" });
    const y = await rota.POST(post({ idler: [...aIdler, bId], inceleme: "ilgileniyor", adlar: { [bId]: "Sızma Kafe" } }));
    expect(y.status).toBe(200);
    const veri = (await y.json()) as { guncellenen: number; zatenAyni: number; guncellenenIdler: string[] };
    expect(veri.guncellenen).toBe(3);
    expect(veri.zatenAyni).toBe(0);
    expect(veri.guncellenenIdler.sort()).toEqual([...aIdler].sort());
    expect(satir(bId)).toEqual({ isletme_adi: null, inceleme: "incelenmedi" });
  });
});

describe("toplu ilgilen: ad kuralı ve zaten kayıtlı", () => {
  it("ad yalnızca işletme adı boşsa yazılır, dolu ad ezilmez; zaten ilgilenilen atlanır ve adına dokunulmaz", async () => {
    const { ctx } = kiraciOlustur("TopluAd");
    oturum.ctx = ctx;
    const [bos, dolu, bosluk, zaten] = taramaKayitlari(ctx, 4);
    kayitlar.kayitGuncelle(ctx, dolu, { isletmeAdi: "Kendi Adım" });
    db.$client.prepare("update leads set isletme_adi = '   ' where id = ?").run(bosluk);
    kayitlar.incelemeAyarla(ctx, [zaten], "ilgileniyor");

    const y = await rota.POST(
      post({
        idler: [bos, dolu, bosluk, zaten],
        inceleme: "ilgileniyor",
        adlar: { [bos]: "Yıldız Kafe", [dolu]: "Google Adı", [bosluk]: "Deniz Kafe", [zaten]: "Geç Gelen Ad" },
      }),
    );
    const veri = (await y.json()) as { guncellenen: number; zatenAyni: number };
    expect(veri).toMatchObject({ guncellenen: 3, zatenAyni: 1 });
    expect(topluSonucMetni("ilgileniyor", veri.guncellenen, veri.zatenAyni)).toBe("3 kayda eklendi, 1 zaten kayıtlıydı");
    expect(satir(bos)).toEqual({ isletme_adi: "Yıldız Kafe", inceleme: "ilgileniyor" });
    expect(satir(dolu)).toEqual({ isletme_adi: "Kendi Adım", inceleme: "ilgileniyor" });
    expect(satir(bosluk)).toEqual({ isletme_adi: "Deniz Kafe", inceleme: "ilgileniyor" });
    expect(satir(zaten)).toEqual({ isletme_adi: null, inceleme: "ilgileniyor" });
  });

  it("adres alanı kabul edilmez; ad yalnızca İlgilen'de yazılır (Geç'te yazılmaz)", async () => {
    const { ctx } = kiraciOlustur("TopluAdres");
    oturum.ctx = ctx;
    const [id] = taramaKayitlari(ctx, 1);
    expect((await rota.POST(post({ idler: [id], inceleme: "ilgileniyor", adresler: { [id]: "Moda Cd." } }))).status).toBe(400);
    await rota.POST(post({ idler: [id], inceleme: "ilgilenmiyor", adlar: { [id]: "Geçilen Ad" } }));
    expect(satir(id)).toEqual({ isletme_adi: null, inceleme: "ilgilenmiyor" });
    // Sunucu kodu adres yazmaz: inceleme yolu yalnızca isletmeAdi alanını günceller.
    const repo = fs.readFileSync(path.join(KOK, "src/server/repo/kayitlar.ts"), "utf8");
    const govde = repo.slice(repo.indexOf("export function incelemeUygula"), repo.indexOf("export function incelemeAyarla"));
    expect(govde).not.toMatch(/adres/i);
  });
});

describe("toplu ilgilen: sınır", () => {
  it(`tek istekte en fazla ${SAYFA_BOYUTU} kayıt (sunucuda); fazlası hiçbir kaydı değiştirmez`, async () => {
    const { ctx } = kiraciOlustur("TopluSinir");
    oturum.ctx = ctx;
    const idler = taramaKayitlari(ctx, SAYFA_BOYUTU + 1);
    const fazla = await rota.POST(post({ idler, inceleme: "ilgileniyor" }));
    expect(fazla.status).toBe(400);
    expect(((await fazla.json()) as { hata: string }).hata).toBe(`Tek seferde en fazla ${SAYFA_BOYUTU} kayıt.`);
    expect(idler.every((id) => satir(id).inceleme === "incelenmedi")).toBe(true);
    const fazlaAd = Object.fromEntries(idler.map((id) => [id, "Ad"]));
    expect((await rota.POST(post({ idler: idler.slice(0, 1), inceleme: "ilgileniyor", adlar: fazlaAd }))).status).toBe(400);
    const tam = await rota.POST(post({ idler: idler.slice(0, SAYFA_BOYUTU), inceleme: "ilgileniyor" }));
    expect(((await tam.json()) as { guncellenen: number }).guncellenen).toBe(SAYFA_BOYUTU);
  });
});

describe("toplu ilgilen: geri al", () => {
  it("son toplu işlem her kaydı önceki kararına döndürür; zaten aynı olan değişmez", async () => {
    const { ctx } = kiraciOlustur("TopluGeri");
    oturum.ctx = ctx;
    const [x, y, z] = taramaKayitlari(ctx, 3);
    kayitlar.incelemeAyarla(ctx, [y], "ilgilenmiyor");
    kayitlar.incelemeAyarla(ctx, [z], "ilgileniyor");
    const onceki = { [x]: "incelenmedi", [y]: "ilgilenmiyor", [z]: "ilgileniyor" } as const;

    const r = await rota.POST(post({ idler: [x, y, z], inceleme: "ilgileniyor" }));
    const veri = (await r.json()) as { guncellenenIdler: string[]; zatenAyni: number };
    expect(veri.zatenAyni).toBe(1);
    expect(veri.guncellenenIdler.sort()).toEqual([x, y].sort());

    const gruplar = geriAlGruplari(onceki, veri.guncellenenIdler);
    expect(gruplar).toHaveLength(2);
    expect(gruplar).toEqual(expect.arrayContaining([["incelenmedi", [x]], ["ilgilenmiyor", [y]]]));
    for (const [durum, idler] of gruplar) {
      expect((await rota.POST(post({ idler, inceleme: durum }))).status).toBe(200);
    }
    expect(satir(x).inceleme).toBe("incelenmedi");
    expect(satir(y).inceleme).toBe("ilgilenmiyor");
    expect(satir(z).inceleme).toBe("ilgileniyor");
  });

  it("önceki kararı bilinmeyen kayıt incelenmedi'ye döner; Geç sonucu metni", () => {
    expect(geriAlGruplari({}, ["a", "b"])).toEqual([["incelenmedi", ["a", "b"]]]);
    expect(topluSonucMetni("ilgileniyor", 12, 0)).toBe("12 kayda eklendi");
    expect(topluSonucMetni("ilgilenmiyor", 5, 2)).toBe("5 kayıt geçildi, 2 zaten geçilmişti");
  });

  it("arayüz: kartta ortak OnayKutusu, seçili ve sayfa düğmeleri, toplu Geri al", () => {
    const izgara = fs.readFileSync(path.join(KOK, "src/app/(app)/tarama/sonuc-izgarasi.tsx"), "utf8");
    expect(izgara).toContain("<OnayKutusu");
    expect(izgara).toContain("Seçilenlerle ilgilen ({sayiYaz(seciliIdler.length)})");
    expect(izgara).toContain("Seçilenleri geç ({sayiYaz(seciliIdler.length)})");
    expect(izgara).toContain("Bu sayfadakilerin tümüyle ilgilen");
    expect(izgara).toContain("topluGeriAl()");
  });
});
