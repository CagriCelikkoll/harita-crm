// Gelen kutusu görsel görüntüleyicisinin saf hesapları (DOM'a bağımlı değil): ekrana sığdırma, bir noktanın etrafında
// yakınlaştırma, kaydırmanın görseli ekran dışına taşırmaması, tek parmak hareketinin anlamı ve galeri listesi.
// Koordinatlar: (x, y) görselin merkezinin ekran merkezinden kayması (px); ölçek 1 = ekrana sığmış boyut.
import { alintiEtiketi, type SohbetMesajiDto } from "./gelen-kutusu";

export const EN_AZ_OLCEK = 1;
export const EN_COK_OLCEK = 4;
/** Çift tıklama / dokunma: 1x ↔ bu ölçek. */
export const CIFT_DOKUNMA_OLCEGI = 2.5;

export type Boyut = { w: number; h: number };
export type Donusum = { olcek: number; x: number; y: number };
export const BASLANGIC: Donusum = { olcek: 1, x: 0, y: 0 };

/** Görselin ekrana sığan boyutu (oran korunur; küçük görsel büyütülmez). */
export function sigdir(dogal: Boyut, ekran: Boyut): Boyut {
  if (dogal.w <= 0 || dogal.h <= 0 || ekran.w <= 0 || ekran.h <= 0) return { w: 0, h: 0 };
  const k = Math.min(ekran.w / dogal.w, ekran.h / dogal.h, 1);
  return { w: dogal.w * k, h: dogal.h * k };
}

const sinirla = (d: number, alt: number, ust: number) => Math.min(ust, Math.max(alt, d));

/** Kaydırma sınırı: büyütülmüş görsel ekranı aşıyorsa kenarı ekran kenarını geçmez; aşmıyorsa ortada kalır. */
export function kaydirmaSiniri(d: Donusum, taban: Boyut, ekran: Boyut): Donusum {
  const mx = Math.max(0, (taban.w * d.olcek - ekran.w) / 2);
  const my = Math.max(0, (taban.h * d.olcek - ekran.h) / 2);
  return { olcek: d.olcek, x: sinirla(d.x, -mx, mx) || 0, y: sinirla(d.y, -my, my) || 0 };
}

/**
 * `nokta` (ekran merkezine göre, px) altındaki görsel noktası yerinde kalacak şekilde yeni ölçek. Ölçek
 * [EN_AZ_OLCEK, EN_COK_OLCEK] aralığına, kayma kaydirmaSiniri'na uyar.
 */
export function noktadaYakinlastir(d: Donusum, yeniOlcek: number, nokta: { x: number; y: number }, taban: Boyut, ekran: Boyut): Donusum {
  const olcek = sinirla(yeniOlcek, EN_AZ_OLCEK, EN_COK_OLCEK);
  const k = olcek / d.olcek;
  return kaydirmaSiniri({ olcek, x: nokta.x - (nokta.x - d.x) * k, y: nokta.y - (nokta.y - d.y) * k }, taban, ekran);
}

/** Çift tıklama / dokunma: yakın değilse dokunulan noktaya CIFT_DOKUNMA_OLCEGI, yakınsa başa dön. */
export function ciftDokunma(d: Donusum, nokta: { x: number; y: number }, taban: Boyut, ekran: Boyut): Donusum {
  return d.olcek > EN_AZ_OLCEK + 0.01 ? BASLANGIC : noktadaYakinlastir(d, CIFT_DOKUNMA_OLCEGI, nokta, taban, ekran);
}

/** Fare tekerleği: yukarı yakınlaştırır. Bir "tık" (~100) yaklaşık %20. */
export const tekerlekCarpani = (deltaY: number) => Math.exp(-sinirla(deltaY, -300, 300) * 0.002);

export type Hareket = "onceki" | "sonraki" | "kapat" | "yok";

/** Tek parmak / fare sürüklemesi 1x'te bırakılınca: yana → geçiş, aşağı → kapat, kısa hareket → hiçbir şey. */
export function hareketSonucu(dx: number, dy: number, ekranGenisligi: number): Hareket {
  const yatayEsik = Math.min(80, ekranGenisligi * 0.2);
  if (Math.abs(dx) > Math.abs(dy)) {
    if (dx <= -yatayEsik) return "sonraki";
    if (dx >= yatayEsik) return "onceki";
    return "yok";
  }
  return dy >= 100 ? "kapat" : "yok";
}

/** İki dokunma çift dokunma mı (zaman ve mesafe). */
export const ciftDokunmaMi = (onceki: { t: number; x: number; y: number } | null, simdi: { t: number; x: number; y: number }) =>
  onceki !== null && simdi.t - onceki.t < 300 && Math.hypot(simdi.x - onceki.x, simdi.y - onceki.y) < 30;

export type GaleriOgesi = { medyaId: string; mesajId: string; adres: string; indirme: string; gonderen: string; tarih: string; ad: string };

/**
 * Sohbetin görüntüleyicide gezilebilen görselleri (eskiden yeniye): yalnızca indirilmiş ve satır içi gösterilen
 * görseller. "Yükleniyor", "alınamadı", reddedilen ve silinen medya listede yoktur (geçişte atlanır). Adresler sohbette
 * kullanılanlarla aynıdır (/api/medya/{id}; yetki sunucuda).
 */
export function galeriOgeleri(mesajlar: SohbetMesajiDto[], kisi: { ad: string; telefon: string | null }): GaleriOgesi[] {
  return mesajlar.flatMap((m) => {
    const md = m.medya;
    if (!md || md.durum !== "indirildi" || md.gorunum !== "gorsel") return [];
    const adres = `/api/medya/${md.id}`;
    const gonderen = m.yon === "giden" ? (m.gonderen ?? "Siz") : (alintiEtiketi("gelen", kisi) ?? "Müşteri");
    return [{ medyaId: md.id, mesajId: m.id, adres, indirme: `${adres}?indir=1`, gonderen, tarih: m.tarih, ad: md.dosyaAdi ?? "Fotoğraf" }];
  });
}

/** Geçiş: sonda / başta durur (döngü yok); gidilemiyorsa null. */
export function komsuIndeks(i: number, adet: number, yon: "onceki" | "sonraki"): number | null {
  const j = yon === "sonraki" ? i + 1 : i - 1;
  return j >= 0 && j < adet ? j : null;
}

/** Üstteki sayaç: "3 / 7". */
export const sayacMetni = (i: number, adet: number) => `${i + 1} / ${adet}`;

/** Yeni sekme isteği (Ctrl / Cmd / Shift / Alt ya da sol tuş dışı): görüntüleyici açılmaz, tarayıcı bağlantıyı açar. */
export const yeniSekmeIstegi = (e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }) =>
  e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
