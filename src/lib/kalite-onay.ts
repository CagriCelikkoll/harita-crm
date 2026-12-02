// Kampanya kalite koruması (saf): düşük (RED) ve orta (YELLOW / Meta ORANGE) kalitede başlatma kararı,
// uyarı metinleri ve kampanya ayrıntısındaki onay notu. Sunucu aynı sınırları yeniden uygular.
import { tarihYaz } from "./bicim";

/** Düşük kalitede onaylı kampanyanın alıcı tavanı. */
export const KALITE_RED_AZAMI_ALICI = 50;
/** Orta kalitede onaysız alıcı tavanı; fazlası onay kutusu ister. */
export const KALITE_ORTA_AZAMI_ALICI = 100;
/** Aynı numara, düşük kalitede, bu pencerede en fazla bir onaylı kampanya. Ayar kapalıysa pencere uygulanmaz. */
export const KALITE_RED_ONAY_PENCERE_MS = 24 * 60 * 60 * 1000;
/** Ayarlar → WhatsApp anahtarının denetim olayı (açıldı / kapatıldı). */
export const DENETIM_DUSUK_KALITE_SAAT_SINIRI = "dusuk_kalite_saat_siniri";
/** Onay penceresindeki zorunlu kutu. İşaretlenmeden "Yine de başlat" pasiftir. */
export const KALITE_ONAY_KUTUSU = "Riskleri anladım, sorumluluk işletmemizdedir";

/**
 * Kalite kuralı (RED / YELLOW sınırları, onay, 50 / 100 alıcı, 24 saat) yalnızca tekil olmayan toplu kampanyaya
 * uygulanır. Gelen kutusundan serbest metin ve medya yanıtı, Fayda (UTILITY) şablonuyla konuşmayı yeniden başlatma
 * ve tekil yönlendirme bu kuralın dışındadır. Meta hesap kilidi (131031, 368, 131042) bu ayrımın dışındadır; her yolda geçerlidir.
 */
export function kaliteKuraliGecerli(tekil: boolean): boolean {
  return !tekil;
}

/** Devam penceresinin açılması: sunucu bu kodu döner, metin eşleştirilmez. */
export const KALITE_ONAY_GEREKLI = "kalite_onay_gerekli";

export const KALITE_RED_UYARI =
  "Numaranın kalite puanı düşük. Bu durumda gönderim Meta'nın şablonları duraklatmasına, gönderim sınırını düşürmesine ya da numarayı kısıtlamasına yol açabilir. Kalite genelde birkaç gün pazarlama gönderimi yapılmayınca toparlanır.";

export const KALITE_RED_ALICI_UYARISI = "Alıcı sayısını 50'ye indirin";

export const KALITE_RED_SURE_UYARISI = "Bu numara için düşük kalitede son 24 saatte zaten bir kampanya onaylandı.";

export const KALITE_ORTA_UYARI =
  "Numara kalitesi orta. Yoğun pazarlama gönderimi kalite puanını düşürebilir. Onaysız en fazla 100 alıcı gönderilebilir; fazlası için risk onayı gerekir.";

/** Onaysız düşük kalite: mevcut engel metni (API ve tekil gönderim). */
export const KALITE_RED_BASLATMA_ENGELI =
  "Numaranın kalite puanı düşük (kırmızı); kalite düzelene kadar kampanya başlatılamaz.";

export const KALITE_RED_DEVAM_ENGELI = "Numaranın kalite puanı hâlâ düşük (kırmızı); kampanya devam ettirilemez.";

export const KALITE_ORTA_ONAY_ENGELI = "Orta kalitede 100 alıcıdan fazlası için onay gerekir.";

export type KaliteBaslatKarari =
  | { tur: "serbest" }
  | { tur: "red"; engel: "alici" | "sure" | null }
  | { tur: "orta"; onayGerekli: boolean };

/** Özet ekranı ve sunucu aynı kararı kullanır. ORANGE, orta (YELLOW) sayılır. */
export function kaliteBaslatKarari(g: {
  sandbox: boolean;
  gonderilecek: number;
  kalite: string | null;
  redOnayHakkiDoldu: boolean;
}): KaliteBaslatKarari {
  if (g.sandbox) return { tur: "serbest" };
  const kalite = g.kalite === "ORANGE" ? "YELLOW" : g.kalite;
  if (kalite === "RED") {
    if (g.gonderilecek > KALITE_RED_AZAMI_ALICI) return { tur: "red", engel: "alici" };
    if (g.redOnayHakkiDoldu) return { tur: "red", engel: "sure" };
    return { tur: "red", engel: null };
  }
  if (kalite === "YELLOW") return { tur: "orta", onayGerekli: g.gonderilecek > KALITE_ORTA_AZAMI_ALICI };
  return { tur: "serbest" };
}

/** Kampanya ayrıntısındaki düşük kalite notu; orta kalite onayı burada gösterilmez. */
export function kaliteOnayNotu(k: {
  kaliteOnayKalite: string | null;
  kaliteOnayIslemi: string | null;
  kaliteOnaylayanAdi: string | null;
  kaliteOnayTarihi: Date | string | number | null;
}): string | null {
  if (k.kaliteOnayKalite !== "RED" || !k.kaliteOnaylayanAdi || !k.kaliteOnayTarihi) return null;
  const tarih = tarihYaz(k.kaliteOnayTarihi);
  if (k.kaliteOnayIslemi === "baslat") return `Düşük kalitede yönetici onayıyla başlatıldı — ${k.kaliteOnaylayanAdi}, ${tarih}`;
  if (k.kaliteOnayIslemi === "devam") return `Düşük kalitede yönetici onayıyla devam ettirildi — ${k.kaliteOnaylayanAdi}, ${tarih}`;
  return null;
}
