// Görüşme sonucu (WhatsApp onayı): sonuç metni, sayfalama ve hangi satırların getirileceği.
// Sunucu ve pencere aynı cümleyi kullanır.
import { telefonNormallestir } from "@/lib/adres-normal";
import { sayiYaz } from "@/lib/bicim";

export type GorusmeOnaySatiri = { id: string; telefon: string; onay: boolean };

export const GORUSME_ATLAMA_NEDENLERI = ["numara_yok", "numara_gecersiz", "engel", "ret"] as const;
export type GorusmeAtlamaNedeni = (typeof GORUSME_ATLAMA_NEDENLERI)[number];

export const GORUSME_ATLAMA_ADLARI: Record<GorusmeAtlamaNedeni, string> = {
  numara_yok: "numara yok",
  numara_gecersiz: "numara geçersiz",
  engel: "engel listesinde",
  ret: "RET vermiş",
};

export type GorusmeSorunu = { id: string; neden: GorusmeAtlamaNedeni };

export type GorusmeOnaySonucu = {
  /** İstekteki benzersiz kayıt sayısı (başka çalışma alanındakiler dahil). */
  istenen: number;
  /** Numarası ve WhatsApp onayı yazılan kayıt. */
  kaydedilen: number;
  /** Onaylı olup yazılamayan (numara, engel, RET). İşaretsiz satır sayılmaz. */
  atlanan: number;
  nedenler: Record<GorusmeAtlamaNedeni, number>;
  sorunlar: GorusmeSorunu[];
};

export const bosGorusmeNedenleri = (): Record<GorusmeAtlamaNedeni, number> => ({
  numara_yok: 0,
  numara_gecersiz: 0,
  engel: 0,
  ret: 0,
});

/** "12 kaydedildi; 2 atlandı: numara yok" — tek nedende ad, birden fazlaysa sayılarıyla. */
export function gorusmeOnaySonucMetni(s: { kaydedilen: number; nedenler: Record<GorusmeAtlamaNedeni, number> }): string {
  const dolu = GORUSME_ATLAMA_NEDENLERI.filter((n) => s.nedenler[n] > 0);
  const adet = dolu.reduce((t, n) => t + s.nedenler[n], 0);
  const bas = `${sayiYaz(s.kaydedilen)} kaydedildi`;
  if (!adet) return bas;
  const neden = dolu.length === 1 ? GORUSME_ATLAMA_ADLARI[dolu[0]] : dolu.map((n) => `${sayiYaz(s.nedenler[n])} ${GORUSME_ATLAMA_ADLARI[n]}`).join(", ");
  return `${bas}; ${sayiYaz(adet)} atlandı: ${neden}`;
}

/** RET ve kayıt engeli pencerede pasiftir. Yazılabilir satırda null. */
export function gorusmePasifNedeni(s: { iletiIzni: string; whatsappIzni: string; engelli: boolean }): string | null {
  if (s.iletiIzni === "ret" || s.whatsappIzni === "ret") return "RET vermiş";
  if (s.engelli) return "Engel listesinde";
  return null;
}

/** İşaretli satırda boş ya da geçersiz numara. Pasif satır kendi nedenini döner. İşaretsizde null. */
export function gorusmeSatirSorunu(s: { pasif: string | null; onay: boolean; telefon: string }): string | null {
  if (s.pasif) return s.pasif;
  if (!s.onay) return null;
  if (!s.telefon.trim()) return GORUSME_ATLAMA_ADLARI.numara_yok;
  if (!telefonNormallestir(s.telefon)) return GORUSME_ATLAMA_ADLARI.numara_gecersiz;
  return null;
}

/** Pencere satırları. Kaydet ve "tümünü getir" sayfadan bağımsız, seçimin tamamında çalışır. */
export const GORUSME_SAYFA_BOYUTU = 20;

export function gorusmeSayfaSayisi(adet: number): number {
  return Math.max(1, Math.ceil(Math.max(0, adet) / GORUSME_SAYFA_BOYUTU));
}

export function gorusmeSayfasi<T>(satirlar: readonly T[], sayfa: number): T[] {
  const bas = Math.max(0, Math.floor(sayfa)) * GORUSME_SAYFA_BOYUTU;
  return satirlar.slice(bas, bas + GORUSME_SAYFA_BOYUTU);
}

/** Numarası boş, pasif olmayan Google kayıtları. Getirme yalnız bunlara yapılır. */
export function gorusmeBosGoogleIdler(satirlar: readonly { id: string; kaynak: string; telefon: string; pasif: boolean }[]): string[] {
  return satirlar.filter((s) => s.kaynak === "google" && !s.pasif && !s.telefon.trim()).map((s) => s.id);
}
