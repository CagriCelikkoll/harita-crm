// Tarama sonuçları: zaten Kayıtlar'a eklenmiş (ilgilenilmiş) ama işletme adı boş kayda ekrandaki adı yazma
// (/api/kayitlar/adlar). Yalnızca boş ad dolar, dolu ad ezilmez; yalnızca ilgilenilmiş kayıt; adres yazılmaz;
// tek istekte en fazla bir sayfa; başka kiracının kaydına dokunulmaz.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { TenantContext } from "@/server/repo/baglam";

const oturum = vi.hoisted(() => ({ ctx: null as TenantContext | null }));
vi.mock("@/server/oturum", () => ({ apiBaglami: async () => oturum.ctx }));

const { db } = await import("@/server/db");
const kayitlar = await import("@/server/repo/kayitlar");
const { taramaOlustur } = await import("@/server/repo/taramalar");
const { SAYFA_BOYUTU } = await import("@/lib/sabitler");
const rota = await import("@/app/api/kayitlar/adlar/route");
const { kiraciOlustur } = await import("./yardimci/fabrika");

const KOK = path.resolve(__dirname, "..");
const post = (govde: unknown, origin?: string) =>
  new Request("https://crm.ornek.test/api/kayitlar/adlar", {
    method: "POST",
    body: JSON.stringify(govde),
    headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
  });

let sira = 0;
function taramaKayitlari(ctx: TenantContext, adet: number) {
  const t = taramaOlustur(ctx, { merkezLat: 41, merkezLng: 29, yaricapM: 1000, kategori: "kafe" });
  sira += 1;
  kayitlar.kayitlariEkle(ctx, t.id, Array.from({ length: adet }, (_, i) => `mock_adyaz_${sira}_${i}`));
  return kayitlar.taramaKayitlari(ctx, t.id).map((k) => k.id);
}
const satir = (id: string) =>
  db.$client.prepare("select isletme_adi, inceleme from leads where id = ?").get(id) as { isletme_adi: string | null; inceleme: string };

describe("adı kayda yaz", () => {
  it("yalnızca ilgilenilmiş ve adı boş kayıt dolar; dolu ad ezilmez; incelenmedi/geçilen kayda yazılmaz", async () => {
    const { ctx } = kiraciOlustur("AdYaz");
    oturum.ctx = ctx;
    const [bos, dolu, bosluk, incelenmedi, gecilen] = taramaKayitlari(ctx, 5);
    kayitlar.incelemeAyarla(ctx, [bos, dolu, bosluk], "ilgileniyor");
    kayitlar.incelemeAyarla(ctx, [gecilen], "ilgilenmiyor");
    kayitlar.kayitGuncelle(ctx, dolu, { isletmeAdi: "Kendi Adım" });
    db.$client.prepare("update leads set isletme_adi = '  ' where id = ?").run(bosluk);

    const y = await rota.POST(
      post({ adlar: { [bos]: "Yıldız Kafe", [dolu]: "Google Adı", [bosluk]: "Deniz Kafe", [incelenmedi]: "X", [gecilen]: "Y" } }),
    );
    expect(y.status).toBe(200);
    const veri = (await y.json()) as { yazilan: number; yazilanIdler: string[] };
    expect(veri.yazilan).toBe(2);
    expect(veri.yazilanIdler.sort()).toEqual([bos, bosluk].sort());
    expect(satir(bos)).toEqual({ isletme_adi: "Yıldız Kafe", inceleme: "ilgileniyor" });
    expect(satir(dolu)).toEqual({ isletme_adi: "Kendi Adım", inceleme: "ilgileniyor" });
    expect(satir(bosluk)).toEqual({ isletme_adi: "Deniz Kafe", inceleme: "ilgileniyor" });
    expect(satir(incelenmedi)).toEqual({ isletme_adi: null, inceleme: "incelenmedi" });
    expect(satir(gecilen)).toEqual({ isletme_adi: null, inceleme: "ilgilenmiyor" });

    // İkinci kez: artık dolu, ezilmez.
    const ikinci = (await (await rota.POST(post({ adlar: { [bos]: "Başka Ad" } }))).json()) as { yazilan: number };
    expect(ikinci.yazilan).toBe(0);
    expect(satir(bos).isletme_adi).toBe("Yıldız Kafe");
  });

  it("adres kabul edilmez ve yazılmaz; boş ad yazılmaz", async () => {
    const { ctx } = kiraciOlustur("AdYazAdres");
    oturum.ctx = ctx;
    const [id] = taramaKayitlari(ctx, 1);
    kayitlar.incelemeAyarla(ctx, [id], "ilgileniyor");
    expect((await rota.POST(post({ adlar: { [id]: "Kafe" }, adresler: { [id]: "Moda Cd." } }))).status).toBe(400);
    expect(((await (await rota.POST(post({ adlar: { [id]: "   " } }))).json()) as { yazilan: number }).yazilan).toBe(0);
    expect(satir(id).isletme_adi).toBeNull();
    const repo = fs.readFileSync(path.join(KOK, "src/server/repo/kayitlar.ts"), "utf8");
    const govde = repo.slice(repo.indexOf("function bosAdYaz"), repo.indexOf("/** incelemeUygula'nın kısa hali"));
    expect(govde).toContain("isletmeAdi: ad");
    expect(govde).not.toMatch(/adres/i);
  });

  it(`tek istekte en fazla ${SAYFA_BOYUTU} kayıt; boş istek reddedilir; fazlası hiçbir kayda yazmaz`, async () => {
    const { ctx } = kiraciOlustur("AdYazSinir");
    oturum.ctx = ctx;
    const idler = taramaKayitlari(ctx, SAYFA_BOYUTU + 1);
    kayitlar.incelemeAyarla(ctx, idler.slice(0, SAYFA_BOYUTU), "ilgileniyor");
    kayitlar.incelemeAyarla(ctx, idler.slice(SAYFA_BOYUTU), "ilgileniyor");
    const adlar = Object.fromEntries(idler.map((id, i) => [id, `Kafe ${i}`]));
    const fazla = await rota.POST(post({ adlar }));
    expect(fazla.status).toBe(400);
    expect(((await fazla.json()) as { hata: string }).hata).toBe(`Tek seferde en fazla ${SAYFA_BOYUTU} kayıt.`);
    expect(idler.every((id) => satir(id).isletme_adi === null)).toBe(true);
    expect((await rota.POST(post({ adlar: {} }))).status).toBe(400);
    const tam = Object.fromEntries(idler.slice(0, SAYFA_BOYUTU).map((id, i) => [id, `Kafe ${i}`]));
    expect(((await (await rota.POST(post({ adlar: tam }))).json()) as { yazilan: number }).yazilan).toBe(SAYFA_BOYUTU);
  });

  it("izolasyon ve yetki: oturumsuz 401, başka kaynak 403, başka kiracının kaydına yazılmaz", async () => {
    const a = kiraciOlustur("AdYazA");
    const b = kiraciOlustur("AdYazB");
    const [bId] = taramaKayitlari(b.ctx, 1);
    kayitlar.incelemeAyarla(b.ctx, [bId], "ilgileniyor");
    oturum.ctx = null;
    expect((await rota.POST(post({ adlar: { [bId]: "X" } }))).status).toBe(401);
    oturum.ctx = a.ctx;
    expect((await rota.POST(post({ adlar: { [bId]: "X" } }, "https://kotu.ornek"))).status).toBe(403);
    const y = (await (await rota.POST(post({ adlar: { [bId]: "Sızma Kafe" } }))).json()) as { yazilan: number };
    expect(y.yazilan).toBe(0);
    expect(satir(bId)).toEqual({ isletme_adi: null, inceleme: "ilgileniyor" });
  });

  it("arayüz: kartta 'Adı kayda yaz', toplu düğme ve getir sonrası bildirim", () => {
    const izgara = fs.readFileSync(path.join(KOK, "src/app/(app)/tarama/sonuc-izgarasi.tsx"), "utf8");
    expect(izgara).toContain("Adı kayda yaz");
    expect(izgara).toContain("Bu sayfadaki adları kayıtlara yaz ({sayiYaz(adiYazilacak.length)})");
    expect(izgara).toContain("kaydın adı boş — kayıtlara yazmak için 'Bu sayfadaki adları kayıtlara yaz'");
    expect(izgara).toMatch(/kararlar\[s\.id\] === "ilgileniyor" && !kayitliAd\(s\) && ekrandakiAd\(s\.id\)/);
  });
});
