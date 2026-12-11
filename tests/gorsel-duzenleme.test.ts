// Göndermeden önce fotoğraf düzenleme: koordinat dönüşümü (döndürme), kırpma (oran, sürükleme, sınırlar), çıktı boyutu ve
// adı; eklerin düzenleyiciye / belgeye yönlendirilmesi; bileşenin kuralları (JPEG 0,85, 2048 px, orijinal korunur,
// mevcut gönderim yolu, "Belge olarak gönder" dönüştürmez) kaynaktan.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOS_DURUM,
  CIKTI_AZAMI_KENAR,
  JPEG_KALITESI,
  ONIZLEME_UZUN_KENAR,
  ciktiAdi,
  ciktiBoyutu,
  dondur,
  gonderilecekSonuclar,
  gonderimeGec,
  kapatmaKarari,
  donmeMatrisi,
  donmusBoyut,
  duzenlenmedi,
  gorunumdenKaynaga,
  icinde,
  kaynaktanGorunume,
  kirpmaSurukle,
  oranliKirpma,
  yaziKutusu,
  type Ceyrek,
  type DuzenlemeDurumu,
} from "@/lib/gorsel-duzenleme";
import { belgeOlarakAlanlari, duzenlenmisAlanlar, ekOlustur, kaldirilmisOnizleme, onizlemeSirasi } from "@/app/(app)/gelen-kutusu/ekler";
import { kendiligindenKapanis } from "@/components/arayuz/diyalog";

const oku = (d: string) => fs.readFileSync(path.resolve(__dirname, "..", d), "utf8");
const kaynak = { w: 400, h: 300 };
const CEYREKLER: Ceyrek[] = [0, 1, 2, 3];

describe("döndürme", () => {
  it("görünüm boyutu çeyrek turda yer değiştirir", () => {
    expect(donmusBoyut(kaynak, 0)).toEqual({ w: 400, h: 300 });
    expect(donmusBoyut(kaynak, 1)).toEqual({ w: 300, h: 400 });
    expect(donmusBoyut(kaynak, 2)).toEqual({ w: 400, h: 300 });
  });

  it("kaynak ↔ görünüm eşlemesi tersinir ve canvas matrisiyle aynı", () => {
    const p = { x: 30, y: 70 };
    for (const c of CEYREKLER) {
      const v = kaynaktanGorunume(p, kaynak, c);
      expect(gorunumdenKaynaga(v, kaynak, c)).toEqual(p);
      const [a, b, cc, d, e, f] = donmeMatrisi(kaynak, c);
      expect({ x: a * p.x + cc * p.y + e, y: b * p.x + d * p.y + f }).toEqual(v);
      // Köşe görünümün içinde kalır.
      const g = donmusBoyut(kaynak, c);
      const k = kaynaktanGorunume({ x: kaynak.w, y: kaynak.h }, kaynak, c);
      expect(k.x >= 0 && k.x <= g.w && k.y >= 0 && k.y <= g.h).toBe(true);
    }
    // 90°: sol üst köşe sağ üste gider.
    expect(kaynaktanGorunume({ x: 0, y: 0 }, kaynak, 1)).toEqual({ x: 300, y: 0 });
  });

  it("dört kez döndürmek başa döner; kırpma alanı görselle birlikte döner", () => {
    let d: DuzenlemeDurumu = { ...BOS_DURUM, kirpma: { x: 0, y: 0, w: 100, h: 50 } };
    d = dondur(d, kaynak);
    expect(d.ceyrek).toBe(1);
    // Sol üstteki 100x50 alan, 90° sonra sağ üstte 50x100.
    expect(d.kirpma).toEqual({ x: 250, y: 0, w: 50, h: 100 });
    for (let i = 0; i < 3; i++) d = dondur(d, kaynak);
    expect(d.ceyrek).toBe(0);
    expect(d.kirpma).toEqual({ x: 0, y: 0, w: 100, h: 50 });
  });
});

describe("kırpma", () => {
  const g = { w: 400, h: 300 };

  it("oranlı kırpma ortada, sığan en büyük alan; serbest tamamı", () => {
    expect(oranliKirpma(g, 1)).toEqual({ x: 50, y: 0, w: 300, h: 300 });
    expect(oranliKirpma(g, 16 / 9)).toEqual({ x: 0, y: 37.5, w: 400, h: 225 });
    expect(oranliKirpma(g, 4 / 3)).toEqual({ x: 0, y: 0, w: 400, h: 300 });
    expect(oranliKirpma(g, null)).toEqual({ x: 0, y: 0, w: 400, h: 300 });
  });

  it("taşıma ve köşeden boyutlandırma görselin içinde kalır, en az boyuttan küçülmez", () => {
    const r = { x: 100, y: 100, w: 100, h: 100 };
    expect(kirpmaSurukle(r, "tasi", 1000, -1000, g, null, 20)).toEqual({ x: 300, y: 0, w: 100, h: 100 });
    expect(kirpmaSurukle(r, "sag-alt", 50, 20, g, null, 20)).toEqual({ x: 100, y: 100, w: 150, h: 120 });
    expect(kirpmaSurukle(r, "sol-ust", -500, -500, g, null, 20)).toEqual({ x: 0, y: 0, w: 200, h: 200 });
    expect(kirpmaSurukle(r, "sag-alt", -500, -500, g, null, 20)).toEqual({ x: 100, y: 100, w: 20, h: 20 });
    expect(kirpmaSurukle(r, "sag-ust", 10, -30, g, null, 20)).toEqual({ x: 100, y: 70, w: 110, h: 130 });
  });

  it("oran korunur (karşı köşe sabit), sınıra dayanınca ikisi birlikte küçülür", () => {
    const r = { x: 0, y: 0, w: 100, h: 100 };
    const k = kirpmaSurukle(r, "sag-alt", 80, 10, g, 1, 20);
    expect(k.w).toBe(k.h);
    expect(k).toMatchObject({ x: 0, y: 0 });
    const s = kirpmaSurukle(r, "sag-alt", 1000, 1000, g, 16 / 9, 20);
    expect(s.w / s.h).toBeCloseTo(16 / 9);
    expect(s.w).toBeLessThanOrEqual(400);
    expect(s.h).toBeLessThanOrEqual(300);
  });
});

describe("çıktı", () => {
  it("uzun kenar en fazla 2048 px, oran korunur; küçük görsel büyütülmez; kalite 0,85", () => {
    expect(CIKTI_AZAMI_KENAR).toBe(2048);
    expect(JPEG_KALITESI).toBe(0.85);
    expect(ciktiBoyutu({ w: 4032, h: 3024 })).toEqual({ w: 2048, h: 1536 });
    expect(ciktiBoyutu({ w: 3024, h: 4032 })).toEqual({ w: 1536, h: 2048 });
    expect(ciktiBoyutu({ w: 800, h: 600 })).toEqual({ w: 800, h: 600 });
  });

  it("çıktı adı .jpg", () => {
    expect(ciktiAdi("vitrin.png")).toBe("vitrin.jpg");
    expect(ciktiAdi("IMG_0001.JPEG")).toBe("IMG_0001.jpg");
    expect(ciktiAdi("  ")).toBe("fotograf.jpg");
  });

  it("yazı kutusu döndürmeyle yön değiştirir; dokunma kutunun içinde", () => {
    const y = { kimlik: "y", metin: "Merhaba", renk: "#fff", merkez: { x: 200, y: 150 }, boyut: 20, ceyrek: 0 as Ceyrek };
    const k0 = yaziKutusu(y, kaynak, 0);
    expect(k0.w).toBeGreaterThan(k0.h);
    expect(icinde({ x: 200, y: 150 }, k0)).toBe(true);
    const k1 = yaziKutusu(y, kaynak, 1);
    expect(k1.h).toBeGreaterThan(k1.w);
    expect(icinde(kaynaktanGorunume(y.merkez, kaynak, 1), k1)).toBe(true);
  });

  it("boş durum düzenlenmemiş sayılır; boş yazı da", () => {
    expect(duzenlenmedi(BOS_DURUM)).toBe(true);
    expect(duzenlenmedi({ ...BOS_DURUM, yazilar: [{ kimlik: "a", metin: "  ", renk: "#fff", merkez: { x: 0, y: 0 }, boyut: 1, ceyrek: 0 }] })).toBe(true);
    expect(duzenlenmedi(dondur(BOS_DURUM, kaynak))).toBe(false);
  });
});

describe("kapatma, gönderim ve önizleme boyutu", () => {
  it("işlem sürerken kapanmaz; yazı odağında Esc yazıdan çıkar; düzenleme ya da çoklu fotoğrafta onay", () => {
    const taban = { isleniyor: false, yaziOdakta: false, fotoSayisi: 1, duzenlemeVar: false };
    expect(kapatmaKarari({ ...taban, isleniyor: true, yaziOdakta: true, fotoSayisi: 3, duzenlemeVar: true })).toBe("engelle");
    expect(kapatmaKarari({ ...taban, yaziOdakta: true, duzenlemeVar: true })).toBe("yazi");
    expect(kapatmaKarari({ ...taban, duzenlemeVar: true })).toBe("onay");
    expect(kapatmaKarari({ ...taban, fotoSayisi: 2 })).toBe("onay");
    expect(kapatmaKarari(taban)).toBe("kapat");
  });

  it("ekler kaldırıldıysa sonuç boş; ek kalmadıysa form gönderilmez", () => {
    expect(gonderilecekSonuclar([{ kimlik: "a" }, { kimlik: "b" }], ["b"])).toEqual([{ kimlik: "b" }]);
    expect(gonderilecekSonuclar([{ kimlik: "a" }], [])).toEqual([]);
    expect(gonderimeGec(0, 2)).toBe(false);
    expect(gonderimeGec(1, 0)).toBe(false);
    expect(gonderimeGec(2, 2)).toBe(true);
  });

  it("küçük önizleme uzun kenarı 200 px; küçük görsel büyütülmez", () => {
    expect(ONIZLEME_UZUN_KENAR).toBe(200);
    expect(ciktiBoyutu({ w: 4000, h: 2000 }, ONIZLEME_UZUN_KENAR)).toEqual({ w: 200, h: 100 });
    expect(ciktiBoyutu({ w: 80, h: 40 }, ONIZLEME_UZUN_KENAR)).toEqual({ w: 80, h: 40 });
  });
});

type EscSahne = {
  yaziOdakta: boolean;
  onayAcik: boolean;
  isleniyor: boolean;
  duzenlemeVar: boolean;
  fotoSayisi: number;
  dialogAcik: boolean;
  silindi: boolean;
};

/** Düzenleyicinin Esc adımı: cancel, onay penceresinin Esc'i, ya da Chrome'un cancel'sız kapatması. */
function escAdimi(s: EscSahne, olay: "cancel" | "onay-esc" | "kapandi"): EscSahne {
  if (olay === "onay-esc") return { ...s, onayAcik: false, dialogAcik: true };
  let sahne = s;
  if (olay === "kapandi") {
    if (kendiligindenKapanis({ istekVar: true, acik: true }) !== "yeniden-ac") return { ...s, dialogAcik: false, silindi: true };
    sahne = { ...s, dialogAcik: true, yaziOdakta: false };
  }
  if (sahne.onayAcik) return { ...sahne, dialogAcik: true };
  const karar = kapatmaKarari({
    isleniyor: sahne.isleniyor,
    yaziOdakta: olay === "cancel" && sahne.yaziOdakta,
    fotoSayisi: sahne.fotoSayisi,
    duzenlemeVar: sahne.duzenlemeVar,
  });
  if (karar === "engelle") return { ...sahne, dialogAcik: true };
  if (karar === "yazi") return { ...sahne, yaziOdakta: false, dialogAcik: true };
  if (karar === "onay") return { ...sahne, onayAcik: true, yaziOdakta: false, dialogAcik: true };
  return { ...sahne, silindi: true, dialogAcik: false };
}

describe("art arda Esc (Chrome cancel'sız kapatır)", () => {
  const sahne = (d: Partial<EscSahne> = {}): EscSahne => ({
    yaziOdakta: false,
    onayAcik: false,
    isleniyor: false,
    duzenlemeVar: true,
    fotoSayisi: 1,
    dialogAcik: true,
    silindi: false,
    ...d,
  });

  it("yazıdan Esc, hemen ikinci Esc: yazıdan çıkar, sonra onay sorar; silmez", () => {
    let s = escAdimi(sahne({ yaziOdakta: true }), "cancel");
    expect(s).toMatchObject({ yaziOdakta: false, silindi: false, dialogAcik: true, onayAcik: false });
    s = escAdimi(s, "kapandi");
    expect(s).toMatchObject({ silindi: false, onayAcik: true, dialogAcik: true });
  });

  it("onay penceresinden Esc, hemen ikinci Esc: onay kapanır, fotoğraf silinmez", () => {
    let s = escAdimi(sahne({ onayAcik: true }), "onay-esc");
    expect(s).toMatchObject({ onayAcik: false, silindi: false, dialogAcik: true });
    s = escAdimi(s, "kapandi");
    expect(s).toMatchObject({ silindi: false, dialogAcik: true, onayAcik: true });
  });

  it("işlem sürerken çift Esc pencereyi açık tutar ve silmez", () => {
    let s = escAdimi(sahne({ isleniyor: true }), "cancel");
    expect(s).toMatchObject({ dialogAcik: true, silindi: false, onayAcik: false });
    s = escAdimi(s, "kapandi");
    expect(s).toMatchObject({ dialogAcik: true, silindi: false, onayAcik: false });
    expect(kendiligindenKapanis({ istekVar: true, acik: false })).toBe("birak");
  });
});

describe("önizleme sırası ve kaldırılmış ek", () => {
  it("küçük resimler sırayla üretilir; biri bitmeden diğeri başlamaz", async () => {
    const sira: number[] = [];
    const gecik = (n: number) => new Promise<void>((coz) => setTimeout(coz, n));
    const a = onizlemeSirasi(async () => {
      sira.push(1);
      await gecik(20);
      sira.push(2);
    });
    const b = onizlemeSirasi(async () => {
      sira.push(3);
    });
    await Promise.all([a, b]);
    expect(sira).toEqual([1, 2, 3]);
  });

  it("ek listede yoksa oluşturulan önizleme adresi bırakılır", () => {
    expect(kaldirilmisOnizleme(["a"], "a", "blob:1")).toBeNull();
    expect(kaldirilmisOnizleme(["a"], "b", "blob:2")).toBe("blob:2");
    expect(kaldirilmisOnizleme(["a"], "b", null)).toBeNull();
  });
});

describe("ekler: düzenleyici ve belge olarak", () => {
  const dosya = (ad: string, boyut: number) => new File([new Uint8Array(boyut)], ad);
  const MB = 1024 * 1024;

  it("fotoğraf düzenleyiciye gider (5 MB üstü de; çıktıya bakılır); 40 MB üstü reddedilir", () => {
    expect(ekOlustur(dosya("a.jpg", 100))).toMatchObject({ tur: "image", duzenlenecek: true, onHata: null });
    expect(ekOlustur(dosya("b.png", 8 * MB))).toMatchObject({ duzenlenecek: true, onHata: null });
    expect(ekOlustur(dosya("c.jpg", 41 * MB))).toMatchObject({ duzenlenecek: false, onHata: expect.stringContaining("Belge olarak") });
    expect(ekOlustur(dosya("d.jpg", 0))).toMatchObject({ duzenlenecek: false, onHata: "Dosya boş." });
  });

  it("video ve belge düzenleyiciye girmez; mevcut kontroller aynen", () => {
    expect(ekOlustur(dosya("v.mp4", 100))).toMatchObject({ tur: "video", onHata: null });
    expect(ekOlustur(dosya("v.mp4", 100)).duzenlenecek).toBeUndefined();
    expect(ekOlustur(dosya("p.pdf", 100))).toMatchObject({ tur: "document", onHata: null });
    expect(ekOlustur(dosya("x.exe", 100)).onHata).toContain("gönderilemez");
  });

  it("Belge menüsünden seçilen fotoğraf belge olarak (orijinal dosya, 20 MB sınırı)", () => {
    const f = dosya("prova.jpg", 8 * MB);
    const e = ekOlustur(f, { belge: true });
    expect(e).toMatchObject({ tur: "document", belgeOlarak: true, duzenlenecek: false, onHata: null });
    expect(e.dosya).toBe(f);
    expect(belgeOlarakAlanlari(dosya("dev.jpg", 21 * MB)).onHata).toContain("Belge en fazla 20 MB");
  });

  it("düzenleyici çıktısına görsel kuralları (5 MB) uygulanır", () => {
    expect(duzenlenmisAlanlar(new File([new Uint8Array(10)], "a.jpg"))).toMatchObject({ tur: "image", onHata: null, duzenlenecek: false, belgeOlarak: false });
    expect(duzenlenmisAlanlar(new File([new Uint8Array(6 * MB)], "a.jpg")).onHata).toContain("Görsel en fazla 5 MB");
  });
});

describe("bileşen ve bağlantılar (kaynak)", () => {
  const d = oku("src/app/(app)/gelen-kutusu/gorsel-duzenleyici.tsx");
  const ek = oku("src/app/(app)/gelen-kutusu/ekler.tsx");
  const yazma = oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx");

  it("JPEG'e çevirme canvas ile; yeni dosya, orijinal değişmez; beyaz zemin", () => {
    expect(d).toContain('canvas.toBlob(coz, "image/jpeg", JPEG_KALITESI)');
    expect(d).toContain("ciktiBoyutu(alan)");
    expect(d).toContain('new File([blob], ciktiAdi(ad), { type: "image/jpeg"');
    expect(d).toContain('ctx.fillStyle = "#ffffff"');
  });

  it("araçlar, Düzenlemeden gönder, Belge olarak gönder, açıklama; ortak modal; dokunmatik", () => {
    for (const s of ["Kırp", "Döndür", "Kalem", "Yazı", "Geri al", "Sıfırla", "Düzenlemeden gönder", "Belge olarak gönder", "<ModalPencere", 'touchAction: "none"', "KIRPMA_ORANLARI", "aria-label={KALEM_RENK_ADLARI[r]}"]) {
      expect(d).toContain(s);
    }
    // Düzenlemeden gönder de dönüştürür (konum bilgisi gitmez).
    expect(d).toContain("const durum = duzenlemeli ? (kayitlar[e.kimlik]?.durum ?? BOS_DURUM) : BOS_DURUM;");
  });

  it("belge olarak: dönüştürmeden orijinal dosya, istekte belgeOlarak alanı", () => {
    expect(ek).toContain('if (ek.belgeOlarak) form.set("belgeOlarak", "1")');
    expect(ek).toContain("accept={BELGE_MENUSU_ACCEPT}");
    expect(yazma).toContain("ek.guncelle(e.kimlik, belgeOlarakAlanlari(e.dosya))");
  });

  it("düzenlenen dosya mevcut gönderim yolundan geçer (form gönderimi, geri al); düzenleyicideki gönderilmez", () => {
    expect(yazma).toContain("formRef.current?.requestSubmit()");
    expect(yazma).toContain("gonderimeGec(guncellenenSayisi.current, ek.ekler.length)");
    expect(yazma).toContain("!e.duzenlenecek && e.durum !== \"yukleniyor\"");
    expect(yazma).toContain("<GorselDuzenleyici");
  });

  it("Esc dialog cancel ile karar verilir; confirm yok; tek bitmap; gönderirken sırayla açılıp bırakılır", () => {
    expect(d).toContain("onKapanisIstegi");
    const kapatBlok = d.slice(d.indexOf("onKapat={() => {"), d.indexOf("onKapanisIstegi"));
    expect(kapatBlok).not.toContain("onIptal");
    const diyalog = oku("src/components/arayuz/diyalog.tsx");
    expect(diyalog).toContain("kendiligindenKapanis(");
    expect(diyalog).toContain("kapanisOlayi(d, {");
    expect(diyalog).toContain("if (!d.open) d.showModal()");
    expect(ek).toContain("onizlemeSirasi(");
    expect(ek).toContain("kaldirilmisOnizleme(");
    expect(yazma).toContain("ek.guncelle(s_.kimlik, { onizleme: url })");
    expect(yazma).not.toContain("ek.ref.current.some((e) => e.kimlik === s_.kimlik)");
    expect(d).toContain("kapatmaKarari(");
    expect(d).toContain("Fotoğraflar ve düzenlemeler silinsin mi?");
    expect(d).not.toContain("confirm(");
    expect(d).toContain("g.bitmap.close()");
    expect(d).toContain("acik?.bitmap.close()");
    expect(d).toContain("gonderilecekSonuclar(");
    expect(ek).toContain("export async function kucukOnizleme");
    expect(ek).toContain("bitmap?.close()");
    expect(ek).toContain("onizleme: null");
    expect(yazma).toContain("gonderilecekSonuclar(sonuclar,");
    expect(yazma).toContain(">Belge</span>");
  });
});
