// Tarama sırasında isim: maske ve birim seçeneğe göre değişir; ad/adres veritabanına yazılmaz.
// Toplu getir en fazla 20 kayıttır. İlgilen, ekrandaki adı işletme adına yazar. Kiracılar birbirini görmez.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { PLACES_BIRIMLERI, TOPLU_GETIR_AZAMI, taramaSayfaBirimi, taramaTahmini, topluGetirTahmini } from "@/lib/places-birimleri";
import { db } from "@/server/db";
import { metinAramaMaskesi } from "@/server/places/istemci";
import { mockPlaces } from "@/server/places/mock";
import { taramaIsimleriOku, taramaIsimleriYaz } from "@/lib/tarama-isimleri";
import { incelemeAyarla, kayitlariEkle, placeIdLeadleri } from "@/server/repo/kayitlar";
import { taramaOlustur } from "@/server/repo/taramalar";
import { taramaButcesi, taramaCalistir } from "@/server/servisler/tarama";
import { kiraciOlustur } from "./yardimci/fabrika";

const KOK = path.resolve(__dirname, "..");

describe("maske ve birim", () => {
  it("isim kapalıyken iç sayfa yalnızca kimlik ve 0 birim; açıkken ad ve adres, sayfa Pro", () => {
    expect(metinAramaMaskesi(false, false)).toBe("places.id,nextPageToken");
    expect(metinAramaMaskesi(true, false)).toBe("places.id,places.location,nextPageToken");
    expect(metinAramaMaskesi(false, true).split(",")).toEqual(
      expect.arrayContaining(["places.id", "places.displayName", "places.formattedAddress", "nextPageToken"]),
    );
    expect(metinAramaMaskesi(true, true)).toContain("places.location");
    expect(metinAramaMaskesi(false, true)).not.toContain("nationalPhoneNumber");
    expect(taramaSayfaBirimi(false, false)).toBe(0);
    expect(taramaSayfaBirimi(true, false)).toBe(PLACES_BIRIMLERI.textSearchPro);
    expect(taramaSayfaBirimi(false, true)).toBe(PLACES_BIRIMLERI.textSearchPro);
    const butce = taramaButcesi();
    expect(taramaTahmini(butce, false)).toBe(butce * PLACES_BIRIMLERI.textSearchPro);
    expect(taramaTahmini(butce, true)).toBe(butce * PLACES_BIRIMLERI.textSearchPro);
  });
});

describe("isimler saklanmaz", () => {
  it("tarama ad ve adresi yanıtta döner, kayıtta işletme adı boş kalır", async () => {
    mockPlaces.aramalar.length = 0;
    const { ctx } = kiraciOlustur("IsimYok");
    const t = taramaOlustur(ctx, { merkezLat: 40.99, merkezLng: 29.03, yaricapM: 2000, kategori: "emlak_ofisi" });
    const sonuc = await taramaCalistir(ctx, t.id, { isimGetir: true });
    expect(sonuc!.isimler.length).toBeGreaterThan(0);
    expect(sonuc!.isimler.every((i) => i.ad && i.leadId)).toBe(true);
    expect(mockPlaces.aramalar.some((a) => a.alanMaskesi.includes("places.displayName"))).toBe(true);
    const adlar = db.$client.prepare("select isletme_adi from leads where tenant_id = ? and scan_id = ?").all(ctx.tenantId, t.id) as {
      isletme_adi: string | null;
    }[];
    expect(adlar.length).toBeGreaterThan(0);
    expect(adlar.every((s) => s.isletme_adi === null)).toBe(true);
    const sutunlar = (db.$client.prepare("pragma table_info(leads)").all() as { name: string }[]).map((s) => s.name);
    expect(sutunlar).not.toContain("display_name");
    expect(sutunlar).not.toContain("formatted_address");
  });
});

describe("toplu getir", () => {
  it("20 kayıtla sınırlıdır ve Place Details Pro birimini o kadar sayar", () => {
    expect(TOPLU_GETIR_AZAMI).toBe(20);
    expect(topluGetirTahmini(25)).toBe(20 * PLACES_BIRIMLERI.placeDetailsPro);
    expect(topluGetirTahmini(4)).toBe(4 * PLACES_BIRIMLERI.placeDetailsPro);
    const sema = z.object({ idler: z.array(z.string()).max(TOPLU_GETIR_AZAMI) });
    expect(sema.safeParse({ idler: Array.from({ length: 21 }, (_, i) => String(i)) }).success).toBe(false);
    expect(fs.readFileSync(path.join(KOK, "src/app/api/kayitlar/canli/route.ts"), "utf8")).toContain("TOPLU_GETIR_AZAMI");
  });
});

describe("İlgilen", () => {
  it("ekrandaki adı işletme adına yazar, adres yazılmaz; başka kiracının kaydına dokunmaz", () => {
    const a = kiraciOlustur("IlgiA");
    const b = kiraciOlustur("IlgiB");
    const ta = taramaOlustur(a.ctx, { merkezLat: 41, merkezLng: 29, yaricapM: 1000, kategori: "kafe" });
    const tb = taramaOlustur(b.ctx, { merkezLat: 41, merkezLng: 29, yaricapM: 1000, kategori: "kafe" });
    kayitlariEkle(a.ctx, ta.id, ["mock_cafe_1_1"]);
    kayitlariEkle(b.ctx, tb.id, ["mock_cafe_2_2"]);
    const ka = placeIdLeadleri(a.ctx, ["mock_cafe_1_1"])[0];
    const kb = placeIdLeadleri(b.ctx, ["mock_cafe_2_2"])[0];
    expect(placeIdLeadleri(a.ctx, ["mock_cafe_2_2"])).toEqual([]);
    expect(incelemeAyarla(a.ctx, [ka.id], "ilgileniyor", { [ka.id]: "Yıldız Kafe" })).toBe(1);
    const ad = db.$client.prepare("select isletme_adi from leads where id = ?").get(ka.id) as { isletme_adi: string };
    expect(ad.isletme_adi).toBe("Yıldız Kafe");
    expect(incelemeAyarla(a.ctx, [ka.id], "ilgileniyor", { [ka.id]: "Ezilmesin" })).toBe(0); // zaten ilgileniliyor: atlanır
    const korunan = db.$client.prepare("select isletme_adi from leads where id = ?").get(ka.id) as { isletme_adi: string };
    expect(korunan.isletme_adi).toBe("Yıldız Kafe");
    expect(incelemeAyarla(a.ctx, [kb.id], "ilgileniyor", { [kb.id]: "Başkasının adı" })).toBe(0);
    const bAd = db.$client.prepare("select isletme_adi, inceleme from leads where id = ?").get(kb.id) as {
      isletme_adi: string | null;
      inceleme: string;
    };
    expect(bAd).toMatchObject({ isletme_adi: null, inceleme: "incelenmedi" });
  });
});

describe("bellek", () => {
  it("ad sessionStorage'a yazılmaz; bellek Map'i sayfa içinde okunur", () => {
    const kaynak = fs.readFileSync(path.join(KOK, "src/lib/tarama-isimleri.ts"), "utf8");
    const izgara = fs.readFileSync(path.join(KOK, "src/app/(app)/tarama/sonuc-izgarasi.tsx"), "utf8");
    const panel = fs.readFileSync(path.join(KOK, "src/app/(app)/tarama/tarama-paneli.tsx"), "utf8");
    expect(kaynak + izgara + panel).not.toMatch(/sessionStorage/);
    taramaIsimleriYaz("t-bellek", { k1: { ad: "Yıldız", adres: "Kadıköy" } });
    expect(taramaIsimleriOku("t-bellek").k1).toEqual({ ad: "Yıldız", adres: "Kadıköy" });
  });
});
