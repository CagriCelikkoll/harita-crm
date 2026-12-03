// Google kullanım birimleri: ağırlıkların TEK kaynağı (sunucu ve Ayarlar ekranı buradan okur).
import { GORUSME_ONAY_AZAMI } from "@/lib/mesajlasma";
//
// 1 birim = 0,001 $: bir isteğin birimi, SKU'nun 1.000 istek başına liste fiyatıdır (Text Search Pro $32 → 32 birim);
// ücretsiz SKU'lar 0 birim. Fiyatlar Google Maps Platform fiyat listesinin ilk kademesidir (1.000 istek başına USD).
// Aylık ücretsiz kullanım payları birime yansıtılmaz (fatura hesabı başına, tüm çalışma alanları ortak kullanır).
// Fiyat değişirse yalnızca FIYATLAR güncellenir.
// Kaynak: https://developers.google.com/maps/billing-and-pricing/pricing

export const PLACES_FIYAT_TARIHI = "Kasım 2026";

/** Bir birimin dolar karşılığı. */
export const BIRIM_DOLAR = 0.001;

export const PLACES_SKULARI = {
  textSearchIdsOnly: { ad: "Text Search Essentials (IDs Only)", fiyat: 0 },
  placeDetailsEssentials: { ad: "Place Details Essentials", fiyat: 5 },
  placeDetailsPro: { ad: "Place Details Pro", fiyat: 17 },
  placeDetailsEnterprise: { ad: "Place Details Enterprise", fiyat: 20 },
  textSearchPro: { ad: "Text Search Pro", fiyat: 32 },
  // Places değil, Maps JavaScript API: tarayıcıda her harita oluşturuluşu bir yükleme olarak faturalanır.
  dynamicMaps: { ad: "Dynamic Maps", fiyat: 7 },
} as const;

export type PlacesSku = keyof typeof PLACES_SKULARI;

/** 1.000 istek başına dolar fiyatı → istek başına birim (1 birim = 0,001 $). Ücretli bir SKU hiçbir zaman 0 olmaz. */
export function birimHesapla(fiyat: number): number {
  if (fiyat <= 0) return 0;
  return Math.max(1, Math.round(fiyat / 1000 / BIRIM_DOLAR));
}

export const PLACES_BIRIMLERI = Object.fromEntries(
  Object.entries(PLACES_SKULARI).map(([sku, s]) => [sku, birimHesapla(s.fiyat)]),
) as Record<PlacesSku, number>;

/** Uygulamadaki işlemler ve kullandıkları SKU (Ayarlar'daki açıklama tablosu). */
/**
 * Serbest metin taraması (places:searchText, tür filtresi yok) konum istenen sayfada Text Search Pro'dur
 * ($32 / 1.000 istek). Yalnızca places.id + nextPageToken isteyen iç hücre Text Search Essentials (IDs Only), ücretsiz.
 * Kaynak: https://developers.google.com/maps/billing-and-pricing/pricing — PLACES_FIYAT_TARIHI, textSearchPro.
 * Tahmin, bütçedeki her sayfanın Pro olabileceği üst sınırdır; iç hücreler 0 birim olduğu için gerçek kullanım bunu aşmaz.
 */
export const METIN_ARAMA_BIRIMI = PLACES_BIRIMLERI.textSearchPro;

/** Serbest metin taramasının başlamadan gösterilen birim tahmini (aylık kota bu kadarını karşılamalı). */
export function metinTaramaTahmini(butce: number): number {
  return taramaTahmini(butce, true);
}

/**
 * Tarama üst sınırı. İsim kapalıyken iç sayfa 0 birimdir ama sınır sayfası Pro olabileceği için tavan yine bütçe × Pro'dur.
 * İsim açıkken displayName her sayfayı Text Search Pro yapar (iç sayfa da 32 birim). Kaynak: PLACES_FIYAT_TARIHI, textSearchPro.
 */
export function taramaTahmini(butce: number, isimGetir: boolean): number {
  // Tavan: isim kapalıyken sınır sayfası, açıkken her sayfa Pro olabilir. İç sayfa farkı taramaSayfaBirimi'ndedir.
  const sayfa = Math.max(0, Math.floor(butce));
  return sayfa * taramaSayfaBirimi(isimGetir, true);
}

/** Bir tarama sayfasının birimi. İsim istenmeyen iç sayfa ücretsizdir; isim veya konum Pro'dur. */
export function taramaSayfaBirimi(isimGetir: boolean, konumIste: boolean): number {
  if (!isimGetir && !konumIste) return PLACES_BIRIMLERI.textSearchIdsOnly;
  return PLACES_BIRIMLERI.textSearchPro;
}

/** Sonuç sayfasındaki toplu Place Details (Pro) tahmini. En fazla 20 kayıt. */
export const TOPLU_GETIR_AZAMI = 20;

export function topluGetirTahmini(adet: number): number {
  return Math.min(TOPLU_GETIR_AZAMI, Math.max(0, Math.floor(adet))) * PLACES_BIRIMLERI.placeDetailsPro;
}

/** Görüşme penceresinde Google'dan telefon (Place Details Enterprise). Yalnızca numarası boş satırlar; en fazla seçim sınırı. */
export function telefonGetirTahmini(adet: number): number {
  return Math.min(GORUSME_ONAY_AZAMI, Math.max(0, Math.floor(adet))) * PLACES_BIRIMLERI.placeDetailsEnterprise;
}

export const PLACES_ISLEMLERI: { islem: string; sku: PlacesSku }[] = [
  { islem: "Bölge taraması, dairenin içindeki alanlar (sayfa başına)", sku: "textSearchIdsOnly" },
  { islem: "Bölge taraması, dairenin sınırındaki alanlar (sayfa başına)", sku: "textSearchPro" },
  { islem: "Serbest metinle bölge taraması, konum istenen sayfa", sku: "textSearchPro" },
  { islem: "Adresle merkez arama", sku: "textSearchPro" },
  { islem: "Kayıt listesinde / incelemede istenince gösterilen bir satır (ad + adres)", sku: "placeDetailsPro" },
  { islem: "Kayıt detayı (telefon, web sitesi, puan)", sku: "placeDetailsEnterprise" },
  { islem: "SMS / WhatsApp: kayıtta telefon yoksa gönderim anında telefon", sku: "placeDetailsEnterprise" },
  { islem: "Görüşme sonucu: Google'dan numara (yalnızca pencerede; kayda yazılmaz)", sku: "placeDetailsEnterprise" },
  { islem: "Bölge tara ekranında haritanın her açılışı", sku: "dynamicMaps" },
];
