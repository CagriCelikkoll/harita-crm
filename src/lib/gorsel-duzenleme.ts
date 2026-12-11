// Göndermeden önce görsel düzenlemenin saf hesapları (DOM'a bağımlı değil). Düzenleyici bileşeni
// (app/(app)/gelen-kutusu/gorsel-duzenleyici.tsx) bunlarla canvas'a çizer.
//
// Koordinatlar:
//  - Kaynak: görselin (telefonun EXIF yönü uygulanmış) piksel uzayı, w x h. Çizgiler ve yazılar burada saklanır: sonradan
//    döndürme ve kırpma onları da doğru taşır.
//  - Görünüm: saat yönünde `ceyrek` x 90° döndürülmüş görsel (döndürülmüş boyut). Kırpma alanı burada, eksene paralel
//    dikdörtgendir (kullanıcının gördüğü).

export type Nokta = { x: number; y: number };
export type Boyut = { w: number; h: number };
export type Dikdortgen = { x: number; y: number; w: number; h: number };
/** Saat yönünde çeyrek tur sayısı (0–3). */
export type Ceyrek = 0 | 1 | 2 | 3;

export const CIKTI_AZAMI_KENAR = 2048;
export const JPEG_KALITESI = 0.85;

export const KIRPMA_ORANLARI = [
  { ad: "Serbest", oran: null },
  { ad: "1:1", oran: 1 },
  { ad: "4:3", oran: 4 / 3 },
  { ad: "16:9", oran: 16 / 9 },
] as const;

export const KALEM_RENKLERI = ["#ffffff", "#111111", "#e53935", "#fdd835"] as const;
export const KALEM_RENK_ADLARI: Record<(typeof KALEM_RENKLERI)[number], string> = {
  "#ffffff": "Beyaz",
  "#111111": "Siyah",
  "#e53935": "Kırmızı",
  "#fdd835": "Sarı",
};
/** Kalınlık, görselin uzun kenarına oranla (görsel boyutundan bağımsız aynı görünsün). */
export const KALEM_KALINLIKLARI = [
  { ad: "İnce", oran: 0.006 },
  { ad: "Kalın", oran: 0.016 },
] as const;
/** Yazı yüksekliği, görselin kısa kenarına oranla. */
export const YAZI_ORANI = 0.07;

export type Cizgi = { renk: string; kalinlik: number; noktalar: Nokta[] };
/** Yazı: merkez (kaynak), kaynak px yüksekliği; `ceyrek`: eklendiği andaki döndürme (o an dik görünür). */
export type Yazi = { kimlik: string; metin: string; renk: string; merkez: Nokta; boyut: number; ceyrek: Ceyrek };

export type DuzenlemeDurumu = {
  ceyrek: Ceyrek;
  /** Görünüm uzayında; null: kırpma yok (tamamı). */
  kirpma: Dikdortgen | null;
  cizgiler: Cizgi[];
  yazilar: Yazi[];
};

export const BOS_DURUM: DuzenlemeDurumu = { ceyrek: 0, kirpma: null, cizgiler: [], yazilar: [] };

/** Döndürülmüş boyut. */
export const donmusBoyut = (b: Boyut, c: Ceyrek): Boyut => (c % 2 ? { w: b.h, h: b.w } : { w: b.w, h: b.h });

/** Kaynak → görünüm. */
export function kaynaktanGorunume(p: Nokta, b: Boyut, c: Ceyrek): Nokta {
  switch (c) {
    case 1:
      return { x: b.h - p.y, y: p.x };
    case 2:
      return { x: b.w - p.x, y: b.h - p.y };
    case 3:
      return { x: p.y, y: b.w - p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/** Görünüm → kaynak (kaynaktanGorunume'nin tersi). */
export function gorunumdenKaynaga(p: Nokta, b: Boyut, c: Ceyrek): Nokta {
  switch (c) {
    case 1:
      return { x: p.y, y: b.h - p.x };
    case 2:
      return { x: b.w - p.x, y: b.h - p.y };
    case 3:
      return { x: b.w - p.y, y: p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/** Canvas setTransform / transform için kaynak → görünüm matrisi [a, b, c, d, e, f]. */
export function donmeMatrisi(b: Boyut, c: Ceyrek): [number, number, number, number, number, number] {
  switch (c) {
    case 1:
      return [0, 1, -1, 0, b.h, 0];
    case 2:
      return [-1, 0, 0, -1, b.w, b.h];
    case 3:
      return [0, -1, 1, 0, 0, b.w];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

const sinirla = (d: number, alt: number, ust: number) => Math.min(ust, Math.max(alt, d));

/** Görünüm dikdörtgenini döndürmede taşır (kırpma alanı görselle birlikte döner). */
export function dikdortgenDondur(r: Dikdortgen, eskiCeyrek: Ceyrek, yeniCeyrek: Ceyrek, kaynak: Boyut): Dikdortgen {
  const koseler = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
  ].map((p) => kaynaktanGorunume(gorunumdenKaynaga(p, kaynak, eskiCeyrek), kaynak, yeniCeyrek));
  const x = Math.min(koseler[0].x, koseler[1].x);
  const y = Math.min(koseler[0].y, koseler[1].y);
  return { x, y, w: Math.abs(koseler[0].x - koseler[1].x), h: Math.abs(koseler[0].y - koseler[1].y) };
}

/** Saat yönünde 90°: kırpma alanı görselle birlikte döner. */
export function dondur(d: DuzenlemeDurumu, kaynak: Boyut): DuzenlemeDurumu {
  const ceyrek = ((d.ceyrek + 1) % 4) as Ceyrek;
  const kirpma = d.kirpma ? dikdortgenDondur(d.kirpma, d.ceyrek, ceyrek, kaynak) : null;
  return { ...d, ceyrek, kirpma };
}

/** Oranlı kırpma: görünümün ortasında, sığan en büyük alan. Oran yoksa tamamı. */
export function oranliKirpma(gorunum: Boyut, oran: number | null): Dikdortgen {
  if (!oran) return { x: 0, y: 0, w: gorunum.w, h: gorunum.h };
  let w = gorunum.w;
  let h = w / oran;
  if (h > gorunum.h) {
    h = gorunum.h;
    w = h * oran;
  }
  return { x: (gorunum.w - w) / 2, y: (gorunum.h - h) / 2, w, h };
}

export type Tutamac = "tasi" | "sol-ust" | "sag-ust" | "sol-alt" | "sag-alt";

/**
 * Kırpma alanını sürükleme: "tasi" alanı kaydırır; köşeler boyutlandırır (karşı köşe sabit). Alan görünümün içinde
 * kalır, `enAz` px'ten küçülmez; oran verildiyse korunur.
 */
export function kirpmaSurukle(r: Dikdortgen, tutamac: Tutamac, dx: number, dy: number, gorunum: Boyut, oran: number | null, enAz: number): Dikdortgen {
  if (tutamac === "tasi") {
    return { ...r, x: sinirla(r.x + dx, 0, gorunum.w - r.w), y: sinirla(r.y + dy, 0, gorunum.h - r.h) };
  }
  const sol = tutamac === "sol-ust" || tutamac === "sol-alt";
  const ust = tutamac === "sol-ust" || tutamac === "sag-ust";
  // Sabit (karşı) köşe ve sürüklenen köşenin yeni yeri.
  const sabit = { x: sol ? r.x + r.w : r.x, y: ust ? r.y + r.h : r.y };
  const azamiW = sol ? sabit.x : gorunum.w - sabit.x;
  const azamiH = ust ? sabit.y : gorunum.h - sabit.y;
  let w = sinirla((sol ? -1 : 1) * ((sol ? r.x : r.x + r.w) + dx - sabit.x), enAz, azamiW);
  let h = sinirla((ust ? -1 : 1) * ((ust ? r.y : r.y + r.h) + dy - sabit.y), enAz, azamiH);
  if (oran) {
    // Daha çok değişen kenar belirler; sınıra sığmazsa ikisi birlikte küçülür.
    if (w / h > oran) w = h * oran;
    else h = w / oran;
    if (w > azamiW) {
      w = azamiW;
      h = w / oran;
    }
    if (h > azamiH) {
      h = azamiH;
      w = h * oran;
    }
  }
  return { x: sol ? sabit.x - w : sabit.x, y: ust ? sabit.y - h : sabit.y, w, h };
}

/** Uzun kenar en fazla `azami` (küçük görsel büyütülmez); tam sayı piksel. */
export function ciktiBoyutu(b: Boyut, azami = CIKTI_AZAMI_KENAR): Boyut {
  const k = Math.min(1, azami / Math.max(b.w, b.h, 1));
  return { w: Math.max(1, Math.round(b.w * k)), h: Math.max(1, Math.round(b.h * k)) };
}

/** Çıktı dosyasının adı: aynı ad, .jpg uzantısı ("ekran.png" → "ekran.jpg"). */
export function ciktiAdi(ad: string): string {
  const kok = ad.trim().replace(/\.[A-Za-z0-9]{1,5}$/, "") || "fotograf";
  return `${kok}.jpg`;
}

/** Ekranda gösterim: verilen alana sığan boyut (büyütülebilir). */
export function alanaSigdir(b: Boyut, alan: Boyut): Boyut {
  if (b.w <= 0 || b.h <= 0 || alan.w <= 0 || alan.h <= 0) return { w: 0, h: 0 };
  const k = Math.min(alan.w / b.w, alan.h / b.h);
  return { w: b.w * k, h: b.h * k };
}

/** Yazının görünüm uzayındaki kutusu (dokunarak seçmek ve sürüklemek için; genişlik yaklaşık). */
export function yaziKutusu(y: Yazi, kaynak: Boyut, ceyrek: Ceyrek): Dikdortgen {
  const m = kaynaktanGorunume(y.merkez, kaynak, ceyrek);
  const gen = Math.max(1, y.metin.length) * y.boyut * 0.6 + y.boyut * 0.5;
  const yuk = y.boyut * 1.3;
  // Yazı eklendiği andaki yönde diktir; sonraki her çeyrek tur onu da döndürür.
  const yan = (ceyrek - y.ceyrek + 4) % 2 === 1;
  const w = yan ? yuk : gen;
  const h = yan ? gen : yuk;
  return { x: m.x - w / 2, y: m.y - h / 2, w, h };
}

export const icinde = (p: Nokta, r: Dikdortgen) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** Hiç düzenleme yapılmadı mı (yalnızca dönüştürülecek). */
export const duzenlenmedi = (d: DuzenlemeDurumu) => d.ceyrek === 0 && d.kirpma === null && !d.cizgiler.length && !d.yazilar.some((y) => y.metin.trim());

/** Küçük resim ve ek şeridi: uzun kenar en fazla bu kadar (tam boyutlu blob tutulmaz). */
export const ONIZLEME_UZUN_KENAR = 200;

export type KapatmaKarari = "engelle" | "yazi" | "onay" | "kapat";

/**
 * Düzenleyiciden çıkış. İşlem sürerken kapanmaz. Yazı alanı odaklıyken Esc yalnızca yazıdan çıkar.
 * Kaydedilmemiş düzenleme ya da birden çok fotoğraf varsa onay; düzenleme yoksa (tek fotoğraf) doğrudan kapanır.
 */
export function kapatmaKarari(girdi: { isleniyor: boolean; yaziOdakta: boolean; fotoSayisi: number; duzenlemeVar: boolean }): KapatmaKarari {
  if (girdi.isleniyor) return "engelle";
  if (girdi.yaziOdakta) return "yazi";
  if (girdi.duzenlemeVar || girdi.fotoSayisi > 1) return "onay";
  return "kapat";
}

/** Gönderim bitince hâlâ duran ekler. Kaldırılanların sonucu çağırana gitmez. */
export function gonderilecekSonuclar<T extends { kimlik: string }>(sonuclar: readonly T[], kalanKimlikler: readonly string[]): T[] {
  const kalan = new Set(kalanKimlikler);
  return sonuclar.filter((s) => kalan.has(s.kimlik));
}

/**
 * Düzenleyici kapanınca form gönderilsin mi. Hiç ek güncellenmediyse ya da ek kalmadıysa hayır
 * (açıklama ayrı metin mesajı olarak gitmesin).
 */
export const gonderimeGec = (guncellenen: number, kalanEk: number) => guncellenen > 0 && kalanEk > 0;
