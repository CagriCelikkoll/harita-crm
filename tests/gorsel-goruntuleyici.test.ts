// Gelen kutusu fotoğraf görüntüleyicisi: yakınlaştırma ve kaydırma hesapları, hareketlerin anlamı, galeri (yalnızca
// indirilmiş görseller), yeni sekme isteği; bileşenin erişilebilirlik, iPhone ve hareket azaltma kuralları (kaynak).
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { belgeMedyaGorunumu, type MedyaDto, type SohbetMesajiDto } from "@/lib/gelen-kutusu";
import {
  BASLANGIC,
  CIFT_DOKUNMA_OLCEGI,
  EN_COK_OLCEK,
  ciftDokunma,
  ciftDokunmaMi,
  galeriOgeleri,
  hareketSonucu,
  kaydirmaSiniri,
  komsuIndeks,
  noktadaYakinlastir,
  sayacMetni,
  sigdir,
  tekerlekCarpani,
  yeniSekmeIstegi,
} from "@/lib/gorsel-goruntuleyici";

const oku = (d: string) => fs.readFileSync(path.resolve(__dirname, "..", d), "utf8");
const ekran = { w: 400, h: 800 };
const taban = sigdir({ w: 2000, h: 1000 }, ekran); // 400 x 200

describe("yakınlaştırma ve kaydırma", () => {
  it("görsel ekrana oranı korunarak sığar, küçük görsel büyütülmez", () => {
    expect(taban).toEqual({ w: 400, h: 200 });
    expect(sigdir({ w: 100, h: 50 }, ekran)).toEqual({ w: 100, h: 50 });
    expect(sigdir({ w: 0, h: 50 }, ekran)).toEqual({ w: 0, h: 0 });
  });

  it("dokunulan nokta yerinde kalır; ölçek 1 ile 4 arasında", () => {
    const d = noktadaYakinlastir(BASLANGIC, 2, { x: 100, y: 0 }, taban, ekran);
    expect(d.olcek).toBe(2);
    // Görselin ekran merkezinden 100 px sağdaki noktası 2x'te de aynı yerde: kayma -100.
    expect(d.x).toBe(-100);
    expect(noktadaYakinlastir(BASLANGIC, 10, { x: 0, y: 0 }, taban, ekran).olcek).toBe(EN_COK_OLCEK);
    expect(noktadaYakinlastir({ olcek: 2, x: 50, y: 0 }, 0.3, { x: 0, y: 0 }, taban, ekran)).toEqual(BASLANGIC);
  });

  it("kaydırma görseli ekran dışına taşırmaz; ekrandan küçük kenar ortada kalır", () => {
    // 2x: 800 x 400 → yatayda ±200 kayabilir; dikeyde 400 < 800 ekran: ortada.
    expect(kaydirmaSiniri({ olcek: 2, x: 999, y: 300 }, taban, ekran)).toEqual({ olcek: 2, x: 200, y: 0 });
    expect(kaydirmaSiniri({ olcek: 2, x: -999, y: -300 }, taban, ekran)).toEqual({ olcek: 2, x: -200, y: 0 });
    // 4x: 1600 x 800 → dikeyde de sınır 0 (tam ekran yüksekliği).
    expect(kaydirmaSiniri({ olcek: 4, x: 0, y: 50 }, taban, ekran).y).toBe(0);
    expect(kaydirmaSiniri({ olcek: 1, x: 30, y: 30 }, taban, ekran)).toEqual(BASLANGIC);
  });

  it("çift dokunma 1x ↔ 2.5x; tekerlek yukarı yakınlaştırır", () => {
    const yakin = ciftDokunma(BASLANGIC, { x: 0, y: 0 }, taban, ekran);
    expect(yakin.olcek).toBe(CIFT_DOKUNMA_OLCEGI);
    expect(ciftDokunma(yakin, { x: 0, y: 0 }, taban, ekran)).toEqual(BASLANGIC);
    expect(tekerlekCarpani(-100)).toBeGreaterThan(1);
    expect(tekerlekCarpani(100)).toBeLessThan(1);
    expect(tekerlekCarpani(100000)).toBe(tekerlekCarpani(300));
    expect(ciftDokunmaMi({ t: 0, x: 10, y: 10 }, { t: 200, x: 15, y: 12 })).toBe(true);
    expect(ciftDokunmaMi({ t: 0, x: 10, y: 10 }, { t: 500, x: 10, y: 10 })).toBe(false);
    expect(ciftDokunmaMi({ t: 0, x: 10, y: 10 }, { t: 100, x: 100, y: 10 })).toBe(false);
    expect(ciftDokunmaMi(null, { t: 100, x: 10, y: 10 })).toBe(false);
  });

  it("1x'te yana kaydırma geçiş, aşağı kaydırma kapatma; kısa hareket bir şey yapmaz", () => {
    expect(hareketSonucu(-120, 10, 400)).toBe("sonraki");
    expect(hareketSonucu(120, -10, 400)).toBe("onceki");
    expect(hareketSonucu(-30, 0, 400)).toBe("yok");
    expect(hareketSonucu(10, 150, 400)).toBe("kapat");
    expect(hareketSonucu(10, -150, 400)).toBe("yok");
    expect(hareketSonucu(0, 60, 400)).toBe("yok");
  });
});

const medya = (id: string, d: Partial<MedyaDto> = {}): MedyaDto => ({ id, durum: "indirildi", gorunum: "gorsel", dosyaAdi: null, boyut: 10, neden: null, ...d });
const mesaj = (id: string, d: Partial<SohbetMesajiDto>): SohbetMesajiDto =>
  ({ id, yon: "gelen", tur: "image", metin: null, medya: null, gonderen: null, tarih: "2026-12-11T09:00:00.000Z", ...d }) as SohbetMesajiDto;

describe("galeri", () => {
  const mesajlar = [
    mesaj("1", { medya: medya("a") }),
    mesaj("2", { medya: medya("b", { durum: "bekliyor", gorunum: null, neden: "Yükleniyor…" }) }),
    mesaj("3", { medya: medya("c", { durum: "alinamadi" }) }),
    mesaj("4", { yon: "giden", gonderen: "Ayşe", medya: medya("d") }),
    mesaj("5", { tur: "document", medya: medya("e", { gorunum: "belge" }) }),
    mesaj("6", { tur: "text", metin: "merhaba" }),
    mesaj("7", { yon: "giden", medya: medya("f") }),
    mesaj("8", { tur: "document", yon: "giden", medya: medya("g", { dosyaAdi: "prova.jpg" }) }),
    mesaj("9", { tur: "document", yon: "gelen", medya: medya("h", { dosyaAdi: "gelen.webp" }) }),
  ];

  it("yalnızca indirilmiş görseller; imzalı belge görseli de girer; yükleniyor / alınamadı / belge atlanır", () => {
    const g = galeriOgeleri(mesajlar, { ad: "Ege Emlak", telefon: "+905321112233" });
    expect(g.map((o) => o.medyaId)).toEqual(["a", "d", "f", "g", "h"]);
    expect(g[0]).toMatchObject({ adres: "/api/medya/a", indirme: "/api/medya/a?indir=1", gonderen: "Ege Emlak", mesajId: "1" });
    expect(g[1].gonderen).toBe("Ayşe");
    expect(g[2].gonderen).toBe("Siz");
    expect(galeriOgeleri(mesajlar, { ad: "İsimsiz kişi", telefon: "+905321112233" })[0].gonderen).toBe("+905321112233");
  });

  it("geçiş sonda ve başta durur; sayaç", () => {
    expect(komsuIndeks(0, 3, "sonraki")).toBe(1);
    expect(komsuIndeks(2, 3, "sonraki")).toBeNull();
    expect(komsuIndeks(0, 3, "onceki")).toBeNull();
    expect(sayacMetni(2, 7)).toBe("3 / 7");
  });

  it("Ctrl / Cmd / Shift / Alt ya da orta tuş yeni sekme ister", () => {
    const tik = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
    expect(yeniSekmeIstegi(tik)).toBe(false);
    expect(yeniSekmeIstegi({ ...tik, ctrlKey: true })).toBe(true);
    expect(yeniSekmeIstegi({ ...tik, metaKey: true })).toBe(true);
    expect(yeniSekmeIstegi({ ...tik, button: 1 })).toBe(true);
  });
});

describe("belge olarak gelen görsel", () => {
  it("indirilmiş JPEG, PNG ve WebP imzası uyuyorsa görsel; imza yoksa, inmemişse ya da PDF ise belge", () => {
    for (const mime of ["image/jpeg", "image/png", "image/webp"]) {
      expect(belgeMedyaGorunumu({ indirildi: true, mime, imzaUyuyor: true })).toBe("gorsel");
    }
    expect(belgeMedyaGorunumu({ indirildi: true, mime: "image/jpeg", imzaUyuyor: false })).toBe("belge");
    expect(belgeMedyaGorunumu({ indirildi: false, mime: "image/png", imzaUyuyor: true })).toBe("belge");
    expect(belgeMedyaGorunumu({ indirildi: true, mime: "application/pdf", imzaUyuyor: false })).toBe("belge");
    expect(belgeMedyaGorunumu({ indirildi: true, mime: null, imzaUyuyor: false })).toBe("belge");
  });
});

describe("bileşen (kaynak)", () => {
  const g = oku("src/app/(app)/gelen-kutusu/gorsel-goruntuleyici.tsx");
  const ekran_ = oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx");

  it("ortak modal (showModal, odak tuzağı, odak tıklanan görsele döner), açıklayıcı etiketler", () => {
    expect(g).toContain("<ModalPencere");
    expect(g).toContain("donus={props.donus}");
    expect(g).not.toContain("<dialog");
    const d = oku("src/components/arayuz/diyalog.tsx");
    for (const s of ["export function ModalPencere", "d.showModal()", "tuzakHedefi(", "donus.current ?? acan.current", "donus.current = props.donus", "onCancel", "<ModalPencere"]) expect(d).toContain(s);
    for (const etiket of ['aria-label="Fotoğrafı indir"', 'aria-label="Görüntüleyiciyi kapat"', 'aria-label="Önceki fotoğraf"', 'aria-label="Sonraki fotoğraf"', 'aria-label="Fotoğraf görüntüleyici"']) {
      expect(g).toContain(etiket);
    }
    expect(g).toContain('e.key === "ArrowRight"');
    expect(g).toContain('e.key === "ArrowLeft"');
  });

  it("iPhone: sayfa yakınlaşmaz (touch-action ve gesture olayları), viewport değişmez; hareket azaltma", () => {
    expect(g).toContain('touchAction: "none"');
    expect(g).toContain('"gesturestart", "gesturechange", "gestureend"');
    expect(g).toContain('{ passive: false }');
    expect(g).toContain("motion-reduce:transition-none");
    expect(oku("src/app/layout.tsx")).not.toMatch(/maximumScale|userScalable/);
  });

  it("sohbette görsel tıklaması görüntüleyiciyi açar; adres ve yeni sekme bağlantısı korunur", () => {
    expect(ekran_).toContain("onGorselAc(medya.id, e.currentTarget)");
    expect(ekran_).toContain("yeniSekmeIstegi(e)");
    expect(ekran_).toContain("const adres = `/api/medya/${medya.id}`");
    expect(ekran_).toContain("galeriOgeleri(mesajlar,");
    expect(g).toContain("oge.indirme");
  });
});
