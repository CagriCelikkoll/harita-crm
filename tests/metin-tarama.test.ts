// Serbest metinle bölge tarama: Text Search gövdesi, birim tahmini, kota, sonuç akışı, geçmiş ve kiracı izolasyonu.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aramaMetniDogrula, metinTaramaKotaMesaji, taramaGecmisMetni } from "@/lib/arama-metni";
import { METIN_ARAMA_BIRIMI, metinTaramaTahmini } from "@/lib/places-birimleri";
import { db } from "@/server/db";
import { ALAN_MASKELERI } from "@/server/places/istemci";
import { mockPlaces, mockPlacesIstemcisi } from "@/server/places/mock";
import { taramaSonuclariListele } from "@/server/repo/kayitlar";
import { taramaGetir, taramaOlustur, taramalariListele } from "@/server/repo/taramalar";
import { metinTaramaEngeli, taramaButcesi, taramaCalistir } from "@/server/servisler/tarama";
import { TaramaPaneli } from "@/app/(app)/tarama/tarama-paneli";
import { kiraciOlustur } from "./yardimci/fabrika";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }),
}));

const ALAN = { guney: 40.9, bati: 28.9, kuzey: 41.05, dogu: 29.15 };

beforeEach(() => {
  mockPlaces.aramalar.length = 0;
});

describe("arama metni", () => {
  it("kırpar, 2–80 karakter ister, yalnızca simgeyi reddeder", () => {
    expect(aramaMetniDogrula("  yazılım şirketi  ")).toEqual({ tamam: true, metin: "yazılım şirketi" });
    expect(aramaMetniDogrula(" ")).toMatchObject({ tamam: false });
    expect(aramaMetniDogrula("a")).toMatchObject({ tamam: false, hata: expect.stringMatching(/2–80/) });
    expect(aramaMetniDogrula("x".repeat(81))).toMatchObject({ tamam: false });
    expect(aramaMetniDogrula("!!!")).toMatchObject({ tamam: false, hata: expect.stringMatching(/simge/) });
    expect(aramaMetniDogrula("a1")).toMatchObject({ tamam: true, metin: "a1" });
  });
});

describe("Text Search gövdesi", () => {
  it("serbest metinde textQuery, dikdörtgen kısıtı ve tarama maskesi gider; tür filtresi gitmez; sayfa tokeni sürer", async () => {
    const istemci = mockPlacesIstemcisi();
    const ilk = await istemci.metinAra({ sorgu: "yazılım şirketi", alan: ALAN, konumIste: false });
    expect(mockPlaces.aramalar[0].govde).toMatchObject({
      textQuery: "yazılım şirketi",
      languageCode: "tr",
      regionCode: "TR",
      pageSize: 20,
      locationRestriction: {
        rectangle: {
          low: { latitude: ALAN.guney, longitude: ALAN.bati },
          high: { latitude: ALAN.kuzey, longitude: ALAN.dogu },
        },
      },
    });
    expect(mockPlaces.aramalar[0].govde).not.toHaveProperty("includedType");
    expect(mockPlaces.aramalar[0].alanMaskesi).toBe(ALAN_MASKELERI.taramaYalnizcaId);
    expect(ilk.sonrakiSayfaTokeni).toBeTruthy();
    await istemci.metinAra({ sorgu: "yazılım şirketi", alan: ALAN, konumIste: true, sayfaTokeni: ilk.sonrakiSayfaTokeni });
    expect(mockPlaces.aramalar[1].govde).toMatchObject({ pageToken: ilk.sonrakiSayfaTokeni });
    expect(mockPlaces.aramalar[1].alanMaskesi).toBe(ALAN_MASKELERI.taramaKonumlu);
    expect(mockPlaces.aramalar[1].alanMaskesi.split(",").sort()).toEqual(["nextPageToken", "places.id", "places.location"]);
  });
});

describe("birim ve kota", () => {
  it("tahmin Text Search Pro biriminin bütçe katıdır; kota yetmezse engel döner", () => {
    const butce = taramaButcesi();
    expect(METIN_ARAMA_BIRIMI).toBeGreaterThan(0);
    expect(metinTaramaTahmini(butce)).toBe(butce * METIN_ARAMA_BIRIMI);
    const { ctx } = kiraciOlustur("MetinKota");
    db.$client.prepare("update tenants set aylik_places_kotasi = ? where id = ?").run(metinTaramaTahmini(butce) - 1, ctx.tenantId);
    expect(metinTaramaEngeli(ctx, butce)).toBe(metinTaramaKotaMesaji(butce));
    db.$client.prepare("update tenants set aylik_places_kotasi = ? where id = ?").run(metinTaramaTahmini(butce), ctx.tenantId);
    expect(metinTaramaEngeli(ctx, butce)).toBeNull();
  });
});

describe("sonuç ve geçmiş", () => {
  it("serbest metin mevcut tarama akışına düşer ve geçmişte metin görünür", async () => {
    const { ctx } = kiraciOlustur("MetinSonuc");
    const t = taramaOlustur(ctx, {
      merkezLat: 40.99,
      merkezLng: 29.03,
      yaricapM: 2000,
      kategori: "",
      aramaMetni: "  yazılım şirketi ",
      merkezKaynagi: "adres",
      adresMetni: "Kadıköy",
    });
    const sonuc = await taramaCalistir(ctx, t.id);
    expect(sonuc).toMatchObject({ durum: "tamamlandi" });
    expect(sonuc!.bulunanSayisi).toBeGreaterThan(0);
    expect(mockPlaces.aramalar.some((a) => a.govde.textQuery === "yazılım şirketi" && !("includedType" in a.govde))).toBe(true);
    const liste = taramaSonuclariListele(ctx, t.id);
    expect(liste.toplam).toBe(sonuc!.bulunanSayisi);
    expect(liste.kayitlar.every((k) => k.isletmeAdi === null)).toBe(true);
    const kayit = taramaGetir(ctx, t.id)!;
    expect(taramaGecmisMetni(kayit)).toBe("Metin: yazılım şirketi · Kadıköy · 2 km");
  });

  it("geçmiş satırında metin görünür", () => {
    const html = renderToStaticMarkup(
      createElement(TaramaPaneli, {
        gecmis: [
          {
            id: "t1",
            merkezKaynagi: "adres",
            merkezLat: 40.99,
            merkezLng: 29.03,
            adresMetni: "Kadıköy",
            yaricapM: 2000,
            kategori: "",
            aramaMetni: "yazılım şirketi",
            durum: "tamamlandi",
            bulunanSayisi: 3,
            istekSayisi: 2,
            kapsamTamam: true,
            hataMesaji: null,
            olusturmaTarihi: "2026-11-01T09:00:00.000Z",
            incelenmemis: 0,
          },
        ],
        butce: 50,
        mock: true,
        kota: { kullanilan: 0, kota: 30000, kalan: 30000, oran: 0, uyari: false, doldu: false },
      }),
    );
    expect(html).toContain("Metin: yazılım şirketi · Kadıköy · 2 km");
    expect(html).toContain("Ne arıyorsunuz?");
    expect(html).toContain("İsimler açık");
    expect(html).toContain("İsimleri tarama sırasında getir");
  });
});

describe("izolasyon", () => {
  it("başka kiracının serbest metin taraması görünmez", () => {
    const a = kiraciOlustur("MetinA");
    const b = kiraciOlustur("MetinB");
    const tb = taramaOlustur(b.ctx, {
      merkezLat: 41,
      merkezLng: 29,
      yaricapM: 2000,
      kategori: "",
      aramaMetni: "matbaa",
      merkezKaynagi: "adres",
      adresMetni: "Kadıköy",
    });
    expect(taramaGetir(a.ctx, tb.id)).toBeNull();
    expect(taramalariListele(a.ctx).map((t) => t.id)).not.toContain(tb.id);
    expect(taramalariListele(b.ctx).find((t) => t.id === tb.id)?.aramaMetni).toBe("matbaa");
    expect(taramaGecmisMetni(tb)).toBe("Metin: matbaa · Kadıköy · 2 km");
  });
});
