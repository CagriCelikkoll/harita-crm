// Arayüz toparlama (görsel denetim sonrası). Faz 0: tarama sonuçları da Kayıtlar gibi Google'dan kendiliğinden veri
// çekmez; adı girilmemiş kayıtta yer tutucu ve kullanıcı isteyince tek kayıt için "Google'dan getir".
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (asil) => ({
  ...(await asil<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }),
}));

const KOK = path.resolve(__dirname, "..");
const oku = (d: string) => fs.readFileSync(path.join(KOK, d), "utf8");
const tsxDosyalari = (k: string): string[] =>
  fs.readdirSync(path.join(KOK, k), { withFileTypes: true }).flatMap((g) => {
    const yol = path.join(k, g.name);
    return g.isDirectory() ? tsxDosyalari(yol) : g.name.endsWith(".tsx") ? [yol] : [];
  });

describe("Faz 0: listeler Google'dan kendiliğinden veri çekmez", () => {
  it("hiçbir ekran otomatik Google isteği açmaz (useGoogleBilgisi otomatikIdler verilmez)", () => {
    const kullanan = tsxDosyalari("src")
      .filter((d) => !d.replaceAll("\\", "/").endsWith("components/google-bilgisi.tsx"))
      .filter((d) => /otomatikIdler|otomatik=\{/.test(oku(d)));
    expect(kullanan).toEqual([]);
    // Kanca yalnızca otomatik liste doluysa istek atar.
    expect(oku("src/components/google-bilgisi.tsx")).toMatch(/if \(otomatikIstendi\.current \|\| !ilkOtomatik\.length\) return;/);
  });

  it("tarama sonucu kartı: adı girilmemişse sade yer tutucu + 'Google'dan getir' ve 'aylık kullanımdan düşer'", async () => {
    const { SonucIzgarasi } = await import("@/app/(app)/tarama/sonuc-izgarasi");
    const h = renderToStaticMarkup(
      createElement(SonucIzgarasi, {
        taramaId: "t",
        baslik: "Kadıköy",
        merkez: { lat: 41, lng: 29 },
        satirlar: [
          { id: "a", isletmeAdi: null, inceleme: "incelenmedi" },
          { id: "b", isletmeAdi: "Ege Emlak", inceleme: "incelenmedi" },
        ],
        sayilar: { bulunan: 2, incelenmedi: 2, ilgilenilen: 0, gecilen: 0 },
        karar: "tum",
        kararBaglantisi: { tum: "/tarama", ilgi: "/tarama", gec: "/tarama" },
        sayfalama: { sayfa: 1, sayfaSayisi: 1, toplam: 2, boyut: 50, taban: "/tarama" },
        kotaKalan: 30000,
      }),
    );
    expect(h).toContain('<span class="text-soluk">Google kaydı · ad girilmemiş</span>');
    expect(h.match(/Google&#x27;dan getir|Google'dan getir/g)).toHaveLength(1); // yalnızca adı girilmemiş kayıtta
    expect(h).toContain("aylık kullanımdan düşer");
    expect(h).not.toMatch(/Yükleniyor|>Göster</);
    expect(h).toContain("Ege Emlak");
  });
});

// ——— Faz 1: belirteçler ve etkileşim durumları ———

const css = () => oku("src/app/globals.css");
const belirtec = (ad: string) => {
  const m = css().match(new RegExp(`--color-${ad}:\\s*(#[0-9a-fA-F]{6});`));
  if (!m) throw new Error(`belirteç yok: ${ad}`);
  return m[1];
};
const parlaklik = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const kontrast = (a: string, b: string) => {
  const [x, y] = [parlaklik(a), parlaklik(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("Faz 1: belirteçler (WCAG)", () => {
  it("form alanı kenarı beyaz ve zeminde ≥ 3:1; okundu giden balonda ≥ 4,5:1; odak ≥ 3:1", () => {
    expect(kontrast(belirtec("kenar-alan"), "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(kontrast(belirtec("kenar-alan"), belirtec("zemin"))).toBeGreaterThanOrEqual(3);
    expect(kontrast(belirtec("okundu"), belirtec("ana-acik"))).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(belirtec("odak"), "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(kontrast(belirtec("odak"), belirtec("zemin"))).toBeGreaterThanOrEqual(3);
    expect(kontrast(belirtec("menu-vurgu"), belirtec("menu"))).toBeGreaterThanOrEqual(3); // koyu menüde odak
  });

  it("üzerine gelme beyazdan ≥ 1,15:1 ayrışır; seçili satır daha koyu ve soluk metin onda ≥ 4,5:1", () => {
    expect(kontrast(belirtec("uzerine-gelme"), "#ffffff")).toBeGreaterThanOrEqual(1.15);
    expect(kontrast(belirtec("secili-satir"), "#ffffff")).toBeGreaterThan(kontrast(belirtec("uzerine-gelme"), "#ffffff"));
    expect(kontrast(belirtec("soluk"), belirtec("secili-satir"))).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(belirtec("ana"), belirtec("uzerine-gelme"))).toBeGreaterThanOrEqual(4.5);
    for (const [on, arka] of [["bilgi", "bilgi-acik"], ["mor", "mor-acik"], ["uyari", "uyari-acik"], ["tehlike", "tehlike-acik"]]) {
      expect(kontrast(belirtec(on), belirtec(arka)), on).toBeGreaterThanOrEqual(4.5);
    }
    expect(belirtec("ilerleme-zemin")).toBe("#eef0ec");
  });
});

describe("Faz 1: etkileşim durumları", () => {
  it("odak tek biçim: :focus-visible 2 px odak rengi + 2 px boşluk; fare tıklamasında halka yok; koyu menüde açık ton", () => {
    expect(css()).toMatch(/:focus:not\(:focus-visible\)\s*\{\s*outline: none;/);
    expect(css()).toMatch(/:focus-visible\s*\{\s*outline: 2px solid var\(--odak-rengi, var\(--color-odak\)\);\s*outline-offset: 2px;/);
    expect(oku("src/components/menu.tsx")).toContain("[--odak-rengi:var(--color-menu-vurgu)]");
    // Ortak düğmede ayrı (tutarsız) odak sınıfı kalmadı.
    expect(css()).not.toContain("focus-visible:outline-ana");
  });

  it("hover / basılı / devre dışı: düğme türlerinde not-disabled:hover ve active; 120 ms geçiş, hareket azaltmada yok", () => {
    const c = css();
    for (const s of ["not-disabled:hover:bg-uzerine-gelme not-disabled:active:bg-basili", "not-disabled:hover:bg-ana-uzerine not-disabled:active:bg-ana-koyu", "not-disabled:active:bg-tehlike-basili"]) {
      expect(c).toContain(s);
    }
    expect(c).toMatch(/transition-duration: 120ms;/);
    expect(c).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?transition: none;/);
    expect(c).toMatch(/:where\(button, select, input, textarea\):disabled \{\s*opacity: 0\.5;\s*cursor: not-allowed;/);
  });

  it("tablo satırı: üzerine gelme yalnızca açık zemin, seçili satır zemin + 3 px ana şerit; eski kart-alt hover'ı kalmadı", () => {
    expect(css()).toMatch(/@utility satir \{\s*@apply hover:bg-satir-uzerine;\s*\}/);
    expect(css()).toMatch(/@utility satir-secili \{\s*@apply bg-secili-satir;\s*& > td:first-child,\s*&:not\(tr\) \{\s*box-shadow: inset 3px 0 0 var\(--color-ana\);/);
    expect(oku("src/app/(app)/kayitlar/kayit-tablosu.tsx")).toContain('secili ? "satir-secili" : "satir"');
    expect(oku("src/app/(app)/kampanyalar/page.tsx")).toContain('className="satir border-b border-cizgi"');
    const kullanan = tsxDosyalari("src").filter((d) => /hover:bg-kart-alt|text-\[#1d6fd1\]|bg-\[#f1f7f5\]/.test(oku(d)));
    expect(kullanan).toEqual([]);
  });

  it("dokunma hedefi (≤ 640 px): bağlantı / düğme / sekme / summary / onay kutulu etiket ::after ile ≥ 44 px; select ve girdiler 44 px", () => {
    const c = css();
    expect(c).toMatch(/@media \(max-width: 640px\)[\s\S]*?width: max\(100%, 44px\);\s*height: max\(100%, 44px\);/);
    expect(c).toContain('label:has(input[type="checkbox"], input[type="radio"])');
    expect(c).toMatch(/:where\(select, input:not\(\[type="checkbox"\], \[type="radio"\], \[type="hidden"\], \[type="file"\]\)\) \{\s*min-height: 44px;/);
  });

  it("OnayKutusu: etiket sarmalayıcı (dokunma alanı), yazısızken aria-label; 18 px tek görünüm", async () => {
    const { OnayKutusu } = await import("@/components/arayuz/onay-kutusu");
    const h = renderToStaticMarkup(createElement(OnayKutusu, { etiket: "Seç: Ege", checked: true, onChange: () => {} }));
    expect(h).toMatch(/^<label class="inline-flex cursor-pointer items-center gap-2[^"]*"><input type="checkbox" aria-label="Seç: Ege" title="Seç: Ege" checked=""\/><\/label>$/);
    expect(css()).toMatch(/input\[type="checkbox"\],\s*input\[type="radio"\] \{\s*appearance: none;[\s\S]*?width: 18px;\s*height: 18px;/);
  });
});

// ——— Faz 2: ortak bileşenler ———

describe("Faz 2: ortak bileşenler", () => {
  it("Dugme: türler / boyutlar; yükleniyor → devre dışı + aria-busy + döner gösterge, metin korunur", async () => {
    const { Dugme, dugmeSinifi } = await import("@/components/arayuz/dugme");
    expect(dugmeSinifi("ana")).toBe("dugme-ana");
    expect(dugmeSinifi("ikincil", "kucuk")).toBe("dugme dugme-kucuk");
    expect(dugmeSinifi("tehlike")).toBe("dugme-tehlike");
    expect(dugmeSinifi("metin", "kucuk")).toBe("dugme-metin");
    expect(dugmeSinifi("ikon")).toBe("dugme-ikon");
    const h = renderToStaticMarkup(createElement(Dugme, { tur: "ana", yukleniyor: true }, "Uygula"));
    expect(h).toMatch(/^<button type="button" disabled="" aria-busy="true" class="dugme-ana"><svg aria-hidden="true"[^>]*animate-spin motion-reduce:animate-none[\s\S]*<\/svg>Uygula<\/button>$/);
    const n = renderToStaticMarkup(createElement(Dugme, null, "Vazgeç"));
    expect(n).toBe('<button type="button" class="dugme">Vazgeç</button>');
  });

  it("DonerGosterge etiketliyse role=status ve görünür metin; Secim ortak sınıf", async () => {
    const { DonerGosterge } = await import("@/components/arayuz/doner-gosterge");
    expect(renderToStaticMarkup(createElement(DonerGosterge, { etiket: "Sayılıyor…" }))).toMatch(/^<span role="status"[^>]*><svg[\s\S]*<\/svg>Sayılıyor…<\/span>$/);
    const { Secim } = await import("@/components/arayuz/secim");
    expect(renderToStaticMarkup(createElement(Secim, { defaultValue: "a" }, createElement("option", { value: "a" }, "A")))).toContain('class="girdi cursor-pointer"');
  });

  it("Diyalog: tek bileşen; aria-modal, showModal (Esc), arka plan tıklaması, odak tuzağı, odak geri döner", async () => {
    const d = oku("src/components/arayuz/diyalog.tsx");
    for (const s of ['aria-modal="true"', "d.showModal()", "pencereDisinaTiklaninca", "tuzakHedefi(", ".focus?.()"]) expect(d).toContain(s);
    const { tuzakHedefi } = await import("@/components/arayuz/diyalog");
    expect(tuzakHedefi(["a", "b", "c"], "c", false)).toBe("a");
    expect(tuzakHedefi(["a", "b", "c"], "a", true)).toBe("c");
    expect(tuzakHedefi(["a", "b", "c"], "b", false)).toBeNull();
    expect(tuzakHedefi(["a", "b"], "dışarı", false)).toBe("a");
    // Elle yazılmış <dialog> kalmadı.
    expect(tsxDosyalari("src").filter((f) => !f.endsWith("diyalog.tsx") && oku(f).includes("<dialog"))).toEqual([]);
  });
});

// ——— Faz 2: ortak bileşenler ———

describe("Faz 2: ortak bileşenler", () => {
  it("Dugme: türler / boyutlar; yükleniyor → devre dışı + aria-busy + döner gösterge, metin korunur", async () => {
    const { Dugme, dugmeSinifi } = await import("@/components/arayuz/dugme");
    expect(dugmeSinifi("ana")).toBe("dugme-ana");
    expect(dugmeSinifi("ikincil", "kucuk")).toBe("dugme dugme-kucuk");
    expect(dugmeSinifi("tehlike")).toBe("dugme-tehlike");
    expect(dugmeSinifi("metin", "kucuk")).toBe("dugme-metin");
    expect(dugmeSinifi("ikon")).toBe("dugme-ikon");
    const h = renderToStaticMarkup(createElement(Dugme, { tur: "ana", yukleniyor: true }, "Uygula"));
    expect(h).toMatch(/^<button type="button" disabled="" aria-busy="true" class="dugme-ana"><svg aria-hidden="true"[^>]*animate-spin motion-reduce:animate-none[\s\S]*<\/svg>Uygula<\/button>$/);
    expect(renderToStaticMarkup(createElement(Dugme, null, "Vazgeç"))).toBe('<button type="button" class="dugme">Vazgeç</button>');
  });

  it("DonerGosterge etiketliyse role=status ve görünür metin; Secim ortak sınıf", async () => {
    const { DonerGosterge } = await import("@/components/arayuz/doner-gosterge");
    expect(renderToStaticMarkup(createElement(DonerGosterge, { etiket: "Sayılıyor…" }))).toMatch(/^<span role="status"[^>]*><svg[\s\S]*<\/svg>Sayılıyor…<\/span>$/);
    const { Secim } = await import("@/components/arayuz/secim");
    expect(renderToStaticMarkup(createElement(Secim, { defaultValue: "a" }, createElement("option", { value: "a" }, "A")))).toContain('class="girdi cursor-pointer"');
  });

  it("Diyalog: tek bileşen; aria-modal, showModal (Esc), arka plan tıklaması, odak tuzağı, odak geri döner", async () => {
    const d = oku("src/components/arayuz/diyalog.tsx");
    for (const s of ['aria-modal="true"', "d.showModal()", "pencereDisinaTiklaninca", "tuzakHedefi(", ".focus?.()"]) expect(d).toContain(s);
    const { tuzakHedefi } = await import("@/components/arayuz/diyalog");
    expect(tuzakHedefi(["a", "b", "c"], "c", false)).toBe("a");
    expect(tuzakHedefi(["a", "b", "c"], "a", true)).toBe("c");
    expect(tuzakHedefi(["a", "b", "c"], "b", false)).toBeNull();
    expect(tuzakHedefi(["a", "b"], "dışarı", false)).toBe("a");
    expect(tsxDosyalari("src").filter((f) => !f.endsWith("diyalog.tsx") && oku(f).includes("<dialog"))).toEqual([]);
  });

  describe("ModalPencere: yerleşik kapanış ile close olayı arasına render girerse", () => {
    /** Sahte <dialog>: showModal / close ve sayaçlar (close olayı tarayıcıda sonraki görevde gelir). */
    const sahteDialog = () => {
      const d = { open: false, acilma: 0, kapanma: 0, showModal: () => {}, close: () => {} };
      d.showModal = () => {
        d.open = true;
        d.acilma++;
      };
      d.close = () => {
        d.open = false;
        d.kapanma++;
      };
      return d;
    };

    /**
     * ModalPencere'nin effect düzeni: ref'ler her render'da yazılır; acikligiUygula yalnızca `acik` değişince çalışır
     * (bağımlılıklar [acik, tarayicida]); close olayında kapanisOlayi.
     */
    async function modal(acik: boolean, onKapanisIstegi?: (n: "esc") => void) {
      const { acikligiUygula, kapanisOlayi } = await import("@/components/arayuz/diyalog");
      const d = sahteDialog();
      const ref = { acik, onKapat: () => {}, onKapanisIstegi };
      let oncekiAcik: boolean | null = null;
      const render = (p: { acik: boolean; onKapat: () => void }) => {
        ref.acik = p.acik;
        ref.onKapat = p.onKapat;
        if (p.acik !== oncekiAcik) {
          oncekiAcik = p.acik;
          acikligiUygula(d, p.acik);
        }
      };
      const closeOlayi = () => kapanisOlayi(d, ref);
      return { d, render, closeOlayi };
    }

    it("arka plan / Esc: araya giren render (satır içi yeni onKapat) pencereyi yeniden açmaz", async () => {
      const kapatildi: number[] = [];
      let acik = true;
      const m = await modal(true);
      const onKapat = () => {
        kapatildi.push(1);
        acik = false;
      };
      m.render({ acik, onKapat });
      expect(m.d).toMatchObject({ open: true, acilma: 1 });
      // Tarayıcı kapatır (pencereDisinaTiklaninca → close() ya da Esc); close olayı henüz gelmedi.
      m.d.close();
      // Araya render girer: üstteki onClick state değiştirdi ya da gelen kutusu yenilendi; onKapat yeni fonksiyon.
      m.render({ acik, onKapat: () => onKapat() });
      m.render({ acik, onKapat: () => onKapat() });
      expect(m.d).toMatchObject({ open: false, acilma: 1 });
      // close olayı: onKapat çağrılır, pencere açılmaz; üst bileşen acik=false verir.
      expect(m.closeOlayi()).toBe("kapandi");
      expect(kapatildi).toEqual([1]);
      m.render({ acik, onKapat });
      expect(m.d).toMatchObject({ open: false, acilma: 1 });
    });

    it("normal kapanış (acik=false) ikinci kez onKapat çağırmaz, yeniden açmaz", async () => {
      let cagri = 0;
      const m = await modal(true);
      m.render({ acik: true, onKapat: () => cagri++ });
      m.render({ acik: false, onKapat: () => cagri++ });
      expect(m.d).toMatchObject({ open: false, kapanma: 1 });
      expect(m.closeOlayi()).toBe("kapandi");
      expect(cagri).toBe(0);
      expect(m.d.acilma).toBe(1);
    });

    it("onKapanisIstegi verilmişse cancel'sız kapanışta yeniden açılır, karar Esc olarak çağırana gider", async () => {
      const istekler: string[] = [];
      const m = await modal(true, (n) => istekler.push(n));
      m.render({ acik: true, onKapat: () => {} });
      m.d.close();
      m.render({ acik: true, onKapat: () => {} });
      expect(m.d.open).toBe(false);
      expect(m.closeOlayi()).toBe("yeniden-acildi");
      expect(m.d).toMatchObject({ open: true, acilma: 2 });
      expect(istekler).toEqual(["esc"]);
    });

    it("kaynak: aç/kapat effect'i yalnızca [acik, tarayicida]; ref'ler bağımlılıksız effect'te", () => {
      const d = oku("src/components/arayuz/diyalog.tsx");
      const ac = d.slice(d.indexOf("acikligiUygula(d, acik);"));
      expect(ac.slice(0, ac.indexOf("]);") + 3)).toMatch(/\}, \[acik, tarayicida\]\);$/);
      expect(d).toMatch(/useEffect\(\(\) => \{\n\s+acikRef\.current = props\.acik;\n\s+kapatRef\.current = props\.onKapat;\n\s+kapanisRef\.current = props\.onKapanisIstegi;\n\s+donus\.current = props\.donus;\n\s+\}\);/);
      expect(d).not.toContain("props.onKapat, props.onKapanisIstegi]");
    });
  });
});

// ——— Faz 3: ölçekler ve renk belirteçleri ———

describe("Faz 3: ölçekler ve renk belirteçleri", () => {
  // WhatsApp önizlemesi marka renklerini / telefon çerçevesini taklit eder; Google atfı Google'ın rengini kullanır.
  const ISTISNA = ["mesaj-onizlemesi.tsx", "google-atfi.tsx"];
  const kaynaklar = () => tsxDosyalari("src").filter((f) => !ISTISNA.some((i) => f.endsWith(i)));
  const bul = (re: RegExp) => kaynaklar().flatMap((f) => (oku(f).match(re) ?? []).map((m) => `${f}: ${m}`));

  it("yazı ölçeği 12/13/14/16/20/28 (xs/ufak/sm/base/xl/baslik); ağırlık en fazla 600", () => {
    expect(css()).toMatch(/--text-ufak: 13px;/);
    expect(css()).toMatch(/--text-baslik: 28px;/);
    expect(bul(/\btext-\[\d+px\]|\btext-(lg|2xl|3xl|4xl)\b/g)).toEqual([]);
    expect(bul(/\bfont-(bold|extrabold|black|light|thin)\b/g)).toEqual([]);
    expect(css()).not.toMatch(/font-bold|font-weight: 700/);
  });

  it("köşe ölçeği 6/8/10/14/tam; 7 ve 9 px yok; iki gölge düzeyi (yok / yükselti)", () => {
    expect(css()).toMatch(/--radius-xl: 10px;\s*--radius-kart: 14px;/);
    expect(bul(/\brounded-\[\d+px\]|\brounded-(sm|2xl|3xl)\b|\brounded(?=["'`\s])/g)).toEqual([]);
    expect(bul(/\bshadow(-sm|-md|-lg|-xl|-2xl|-\[[^\]]*\])?(?=["'`\s])/g)).toEqual([]);
    expect(oku("src/components/arayuz/diyalog.tsx")).toContain("shadow-yukselti");
  });

  it("simge ölçeği 14/16/20 (boş durumlar 24+); varsayılan 16", () => {
    const simge = oku("src/components/arayuz/simge.tsx");
    expect(simge).toContain("boyut = 16,");
    expect(simge).toContain("boyut?: 14 | 16 | 20 | 24 | 32 | 48;");
  });

  it("sabit hex / amber / red sınıfı yok; rozet tonları belirteç", async () => {
    expect(bul(/\b(bg|text|border|ring|fill|stroke)-\[#[0-9a-fA-F]{3,8}\]/g)).toEqual([]);
    expect(bul(/\b(bg|text|border|ring)-(amber|red|orange|yellow|green|blue|gray|slate)-\d+\b/g)).toEqual([]);
    const { DURUM_TONU, TON_DOLGUSU } = await import("@/components/arayuz/rozet");
    expect(TON_DOLGUSU).toEqual({ ana: "bg-ana", notr: "bg-pasif", uyari: "bg-uyari-dolgu", tehlike: "bg-tehlike", mavi: "bg-bilgi", mor: "bg-mor" });
    // Haritadaki işaretler rozetteki durum tonuyla aynı renk.
    const { DURUM_ISARET_RENGI, RENK } = await import("@/lib/renk-belirtecleri");
    const tonRengi = { ana: RENK.ana, notr: RENK.pasif, uyari: RENK.uyariDolgu, mavi: RENK.bilgi, mor: RENK.mor } as Record<string, string>;
    for (const [durum, ton] of Object.entries(DURUM_TONU)) expect(DURUM_ISARET_RENGI[durum as keyof typeof DURUM_TONU], durum).toBe(tonRengi[ton]);
  });

  it("CSS dışı renkler (harita, manifest, simge) globals.css belirteçleriyle aynı; dosyalarda çıplak hex yok", async () => {
    const { RENK } = await import("@/lib/renk-belirtecleri");
    const ad: Record<keyof typeof RENK, string | null> = { ana: "ana", zemin: "zemin", beyaz: null, bilgi: "bilgi", uyariDolgu: "uyari-dolgu", mor: "mor", pasif: "pasif" };
    for (const [k, v] of Object.entries(ad)) if (v) expect(RENK[k as keyof typeof RENK], k).toBe(belirtec(v));
    for (const f of ["src/components/harita.tsx", "src/app/manifest.ts", "src/app/layout.tsx", "src/app/simge-cizimi.tsx"]) {
      expect(oku(f).match(/["']#[0-9a-fA-F]{6}["']/g), f).toBeNull();
    }
  });

  it("kampanya alıcıları: adı girilmemiş Google kaydı sade soluk metin (italik değil) + yanında 'Göster' metin düğmesi", () => {
    const d = oku("src/app/(app)/kampanyalar/[id]/kampanya-detayi.tsx");
    expect(d).toContain('"text-soluk underline-offset-2 hover:text-metin hover:underline"');
    expect(d).not.toContain("italic");
    expect(oku("src/components/google-bilgisi.tsx")).toMatch(/<Dugme\s+tur="metin"[\s\S]*?Göster\s*<\/Dugme>/);
  });
});

describe("Toparlama sonrası küçük düzeltmeler", () => {
  it("segment sekmeleri tek satırda; sığmazsa yatay kayar, seçili sekme görünür alana getirilir, sayılar kalır", () => {
    const s = oku("src/components/arayuz/sekmeler.tsx");
    expect(s).toContain("relative inline-flex max-w-full min-w-0 gap-0.5 overflow-x-auto");
    expect(s).not.toMatch(/inline-flex flex-wrap gap-0\.5/);
    expect(s).toContain("shrink-0 items-center gap-1.5 rounded-md px-3.5 text-sm whitespace-nowrap");
    expect(s).toContain("k.scrollLeft = s.offsetLeft - 4");
    expect(s).toContain("sayiYaz(s.sayi)");
  });

  it("≤ 640 px: kampanya listesi ve alıcılar kart listesi, tablo gizli (yatay kaydırma yok)", () => {
    const liste = oku("src/app/(app)/kampanyalar/page.tsx");
    expect(liste).toContain('<ul className="sm:hidden">');
    expect(liste).toContain('className="satir flex min-h-11 flex-col gap-1.5 px-4 py-3"');
    expect(liste).toContain('<div className="overflow-x-auto max-sm:hidden">');
    const detay = oku("src/app/(app)/kampanyalar/[id]/kampanya-detayi.tsx");
    expect(detay).toContain('<ul aria-label="Alıcılar" className="text-sm break-words sm:hidden">');
    expect(detay).toMatch(/className="satir -mx-2 flex min-h-11 flex-col[^"]*"[\s\S]*?\{aliciAdi\(m\)\}[\s\S]*?<KisiDurumu m=\{m\} \/>[\s\S]*?\{aliciAyrintisi\(m\)\}/);
    expect(detay).toContain('<div className="relative overflow-x-auto max-sm:hidden">');
  });

  it("panel sayı kartları telefonda 2×2", () => {
    expect(oku("src/app/(app)/panel/page.tsx")).toContain(
      'className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] sm:gap-4"',
    );
  });

  it("satır üzerine gelme zemini seçiliden açık; gelen kutusu listesi aynı satır sınıflarını kullanır", () => {
    expect(kontrast(belirtec("satir-uzerine"), "#ffffff")).toBeLessThan(kontrast(belirtec("uzerine-gelme"), "#ffffff"));
    expect(kontrast(belirtec("satir-uzerine"), "#ffffff")).toBeLessThan(kontrast(belirtec("secili-satir"), "#ffffff"));
    expect(kontrast(belirtec("soluk"), belirtec("satir-uzerine"))).toBeGreaterThanOrEqual(4.5);
    expect(oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx")).toContain('props.secili ? "satir-secili" : "satir"');
  });

  it("alıcılarda Okundu bilgi tonunda rozet (teslim edildi / edilemedi ile aynı biçim)", () => {
    const d = oku("src/app/(app)/kampanyalar/[id]/kampanya-detayi.tsx");
    expect(d).toContain('{ delivered: "ana", read: "mavi", failed: "tehlike" }');
    expect(d).toContain("<DurumRozeti ton={TESLIM_ROZETI[t.durum]}>{t.ad}</DurumRozeti>");
    expect(oku("src/components/arayuz/rozet.tsx")).toContain('mavi: "bg-bilgi-acik text-bilgi"');
  });
});
