// Google Places API (New) — TÜM Places çağrıları bu modülden geçer ve yalnızca sunucuda çalışır.
// API anahtarı (GOOGLE_PLACES_API_KEY) tarayıcıya asla gönderilmez.
//
// Alan maskeleri ve SKU'lar (Ekim 2026 fiyat listesi, README'de ayrıntı). Bir istek, maskedeki
// en yüksek katmandan TEK olay olarak faturalanır.
//   Tarama, daire içi hücre : places.id,nextPageToken                 → Text Search Essentials (IDs Only), ücretsiz
//   Tarama, sınır hücresi   : places.id,places.location,nextPageToken → Text Search Pro
//   Liste satırı            : id,displayName,formattedAddress,location → Place Details Pro
//                             (displayName Pro katmanındadır; ad istenince Essentials mümkün değil)
//   Detay paneli (ayrı)     : telefon, web sitesi, puan + ad/adres/konum/googleMapsUri → Place Details Enterprise
//   Adres arama             : places.location,places.formattedAddress  → Text Search Pro
//   SMS/WhatsApp telefonu   : id,nationalPhoneNumber,internationalPhoneNumber → Place Details Enterprise
import { PLACES_BIRIMLERI, type PlacesSku } from "@/lib/places-birimleri";
import type { KullanimKalemi } from "../repo/kullanim";
import { mockPlacesIstemcisi } from "./mock";
import {
  kotaKontrol,
  PlacesHatasi,
  type KotaKapisi,
  type DetayKapsami,
  type MetinAramaIstegi,
  type MetinAramaYaniti,
  type PlacesIstemcisi,
  type YerBilgisi,
} from "./tipler";

const TABAN = "https://places.googleapis.com/v1";

export const ALAN_MASKELERI = {
  taramaYalnizcaId: "places.id,nextPageToken",
  taramaKonumlu: "places.id,places.location,nextPageToken",
  // displayName Pro katmanındadır: iç hücre IDs Only'den Text Search Pro'ya çıkar. Adres de Pro'dadır.
  taramaIsimli: "places.id,places.displayName,places.formattedAddress,nextPageToken",
  taramaIsimliKonumlu: "places.id,places.displayName,places.formattedAddress,places.location,nextPageToken",
  // Enterprise alanı (telefon, web sitesi, puan, çalışma saatleri) EKLEMEYİN: tüm liste Enterprise'a çıkar.
  // location Essentials alanıdır (Bölge tara kartlarında mesafe); istek zaten Pro faturalandığı için ek ücret yok.
  liste: "id,displayName,formattedAddress,location",
  detay:
    "id,displayName,formattedAddress,nationalPhoneNumber,internationalPhoneNumber,websiteUri," +
    "googleMapsUri,rating,userRatingCount,location,businessStatus",
  adres: "places.location,places.formattedAddress",
  // SMS / WhatsApp gönderimi anında, kayıtta telefon yoksa. Sonuç SAKLANMAZ (yalnızca o gönderimde kullanılır).
  // displayName (Pro) da istenir: WhatsApp listesinde gösterilir; SKU yine Enterprise (en yüksek katman).
  telefon: "id,displayName,nationalPhoneNumber,internationalPhoneNumber",
} as const;

/** Her çağrının faturalandığı SKU; kota birimi buradan (src/lib/places-birimleri.ts) okunur. */
export const CAGRI_SKULARI = {
  taramaYalnizcaId: "textSearchIdsOnly",
  taramaKonumlu: "textSearchPro",
  taramaIsimli: "textSearchPro",
  taramaIsimliKonumlu: "textSearchPro",
  liste: "placeDetailsPro",
  detay: "placeDetailsEnterprise",
  adres: "textSearchPro",
  telefon: "placeDetailsEnterprise",
} as const satisfies Record<keyof typeof ALAN_MASKELERI, PlacesSku>;

export const cagriBirimi = (cagri: keyof typeof CAGRI_SKULARI) => PLACES_BIRIMLERI[CAGRI_SKULARI[cagri]];

/** Serbest metin ve kategori taramasının Text Search gövdesi. Tür yoksa includedType gönderilmez. */
export function metinAramaGovdesi(i: MetinAramaIstegi) {
  return {
    textQuery: i.sorgu,
    ...(i.tur ? { includedType: i.tur, strictTypeFiltering: true as const } : {}),
    pageSize: 20,
    languageCode: "tr" as const,
    regionCode: "TR" as const,
    locationRestriction: {
      rectangle: {
        low: { latitude: i.alan.guney, longitude: i.alan.bati },
        high: { latitude: i.alan.kuzey, longitude: i.alan.dogu },
      },
    },
    ...(i.sayfaTokeni ? { pageToken: i.sayfaTokeni } : {}),
  };
}

/** İç hücre yalnızca kimlik; sınır hücresi konum da ister. isimGetir displayName ve formattedAddress ekler (Pro). */
export function metinAramaMaskesi(konumIste: boolean, isimGetir = false) {
  if (isimGetir) return konumIste ? ALAN_MASKELERI.taramaIsimliKonumlu : ALAN_MASKELERI.taramaIsimli;
  return konumIste ? ALAN_MASKELERI.taramaKonumlu : ALAN_MASKELERI.taramaYalnizcaId;
}

export function metinAramaCagrisi(konumIste: boolean, isimGetir = false): keyof typeof ALAN_MASKELERI {
  if (isimGetir) return konumIste ? "taramaIsimliKonumlu" : "taramaIsimli";
  return konumIste ? "taramaKonumlu" : "taramaYalnizcaId";
}

/** Her çağrının kullanım kalemi (Ayarlar > Kullanım dökümü). */
export const CAGRI_KALEMLERI = {
  taramaYalnizcaId: "tarama",
  taramaKonumlu: "tarama",
  taramaIsimli: "tarama",
  taramaIsimliKonumlu: "tarama",
  liste: "isletmeBilgisi",
  detay: "iletisimBilgisi",
  adres: "tarama",
  telefon: "iletisimBilgisi",
} as const satisfies Record<keyof typeof ALAN_MASKELERI, KullanimKalemi>;

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  location?: { latitude: number; longitude: number };
  businessStatus?: string;
};

export type IstemciSecenekleri = {
  /**
   * Kiracının aylık kotası. Her ücretli istekten ÖNCE SKU'nun birimi ayrılır; ayrılamazsa istek
   * yapılmaz ve KotaDolduHatasi fırlatılır. Ağ hatası veya reddedilen istekte birimler iade edilir.
   */
  kota?: KotaKapisi;
  /** Yapılan her Places isteğinden (ücretsizler dahil) sonra çağrılır (scans.istek_sayisi). */
  istekSayaci?: (adet: number) => void;
};

/**
 * Google'ın hata yanıtını ({ error: { code, status, message, details: [{ reason }] } }) Türkçe nedene çevirir.
 * Mesajda anahtar geçerse gizlenir.
 */
export function placesHatasiniAcikla(durumKodu: number, govde: string, anahtar?: string): string {
  let hata: { status?: string; message?: string; details?: { reason?: string }[] } = {};
  try {
    hata = (JSON.parse(govde) as { error?: typeof hata }).error ?? {};
  } catch {}
  const neden = hata.details?.find((d) => d.reason)?.reason ?? "";
  const ham = `${durumKodu} ${hata.status ?? ""} ${neden}`.trim();
  const googleMesaji = (hata.message ?? govde.slice(0, 200)).split(anahtar || "\u0000").join("***");
  const ACIKLAMALAR: Record<string, string> = {
    API_KEY_INVALID: "Anahtar geçersiz: yanlış kopyalanmış, silinmiş ya da başka bir projeye ait olabilir.",
    SERVICE_DISABLED:
      "Places API (New) bu projede etkin değil. Cloud Console > APIs & Services > Library'den \"Places API (New)\"u " +
      "etkinleştirin (eski \"Places API\" yetmez). Yeni etkinleştirdiyseniz birkaç dakika bekleyin.",
    API_KEY_SERVICE_BLOCKED:
      "Anahtarın API kısıtlaması Places API (New)'a izin vermiyor. Credentials > anahtar > API restrictions'a " +
      "\"Places API (New)\"u ekleyin.",
    API_KEY_HTTP_REFERRER_BLOCKED:
      "Anahtar HTTP referrer (web sitesi) ile kısıtlı. Places istekleri sunucudan gider ve referrer taşımaz; bu " +
      "anahtarda Application restrictions'ı \"IP addresses\" (sunucunun IP'si) ya da geliştirmede \"None\" yapın.",
    API_KEY_IP_ADDRESS_BLOCKED:
      "Anahtar IP adresiyle kısıtlı ve bu makinenin IP'si listede yok. Application restrictions'taki IP listesini " +
      "güncelleyin (ev / ofis bağlantısında IP değişebilir).",
    API_KEY_ANDROID_APP_BLOCKED: "Anahtar Android uygulamasıyla kısıtlı; sunucu anahtarı IP ile kısıtlanmalı.",
    API_KEY_IOS_APP_BLOCKED: "Anahtar iOS uygulamasıyla kısıtlı; sunucu anahtarı IP ile kısıtlanmalı.",
    BILLING_DISABLED:
      "Projede faturalandırma açık değil ya da faturalandırma hesabı projeye bağlı değil. Cloud Console > " +
      "Billing'den projeyi hesaba bağlayın; yeni bağladıysanız birkaç dakika bekleyin.",
    RATE_LIMIT_EXCEEDED: "İstek sınırı aşıldı (dakikalık ya da Cloud Console'da tanımlı günlük kota). Bir süre sonra tekrar deneyin.",
    RESOURCE_EXHAUSTED: "İstek sınırı aşıldı (dakikalık ya da Cloud Console'da tanımlı günlük kota). Bir süre sonra tekrar deneyin.",
  };
  let aciklama = ACIKLAMALAR[neden] ?? ACIKLAMALAR[hata.status ?? ""];
  if (!aciklama && /billing/i.test(googleMesaji)) aciklama = ACIKLAMALAR.BILLING_DISABLED;
  if (!aciklama && /api key not valid/i.test(googleMesaji)) aciklama = ACIKLAMALAR.API_KEY_INVALID;
  if (!aciklama && (durumKodu === 401 || durumKodu === 403))
    aciklama = "Google isteği yetki nedeniyle reddetti; anahtarın kısıtlamalarını ve projede Places API (New)'un etkin olduğunu kontrol edin.";
  return `${aciklama ?? "Beklenmeyen Places API hatası."} (Google: ${ham}; ${googleMesaji})`;
}

/**
 * Anahtarı ÜCRETSİZ bir istekle doğrular: tek sayfa Text Search, yalnızca places.id (Text Search Essentials
 * IDs Only, faturalanmaz ve kotadan düşmez). Sonuç saklanmaz; yalnızca kaç kimlik döndüğü bildirilir.
 */
export async function anahtariDogrula(
  anahtar = process.env.GOOGLE_PLACES_API_KEY,
): Promise<{ tamam: true; kimlikSayisi: number } | { tamam: false; neden: string }> {
  if (!anahtar) return { tamam: false, neden: "GOOGLE_PLACES_API_KEY tanımlı değil (.env.local)." };
  let yanit: Response;
  try {
    yanit = await fetch(`${TABAN}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": anahtar,
        "X-Goog-FieldMask": ALAN_MASKELERI.taramaYalnizcaId,
      },
      body: JSON.stringify({ textQuery: "emlak ofisi Bursa", pageSize: 1, languageCode: "tr", regionCode: "TR" }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (hata) {
    return { tamam: false, neden: `Places API'ye ulaşılamadı (ağ / DNS / vekil sunucu): ${(hata as Error).message}` };
  }
  if (!yanit.ok) return { tamam: false, neden: placesHatasiniAcikla(yanit.status, await yanit.text(), anahtar) };
  const veri = (await yanit.json()) as { places?: { id?: string }[] };
  return { tamam: true, kimlikSayisi: veri.places?.length ?? 0 };
}

export function placesIstemcisiOlustur(secenekler: IstemciSecenekleri = {}): PlacesIstemcisi {
  if (process.env.PLACES_MOCK === "true") return mockPlacesIstemcisi(secenekler);
  return gercekPlacesIstemcisi(secenekler);
}

function gercekPlacesIstemcisi({ kota, istekSayaci }: IstemciSecenekleri): PlacesIstemcisi {
  async function istek<T>(yol: string, cagri: keyof typeof ALAN_MASKELERI, govde?: object): Promise<T | null> {
    const alanMaskesi = ALAN_MASKELERI[cagri];
    const anahtar = process.env.GOOGLE_PLACES_API_KEY;
    if (!anahtar) throw new PlacesHatasi("GOOGLE_PLACES_API_KEY tanımlı değil (veya PLACES_MOCK=true kullanın).");
    const iade = kotaKontrol(kota, cagriBirimi(cagri), CAGRI_KALEMLERI[cagri]); // kota yoksa istek YAPILMAZ
    let yanit: Response;
    try {
      yanit = await fetch(`${TABAN}${yol}`, {
        method: govde ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": anahtar,
          "X-Goog-FieldMask": alanMaskesi,
        },
        body: govde ? JSON.stringify(govde) : undefined,
        cache: "no-store", // Places içeriği önbelleğe alınmaz
        signal: AbortSignal.timeout(15_000),
      });
    } catch (hata) {
      iade(); // istek Google'a ulaşmadı
      throw new PlacesHatasi(`Places API'ye ulaşılamadı: ${(hata as Error).message}`);
    }
    istekSayaci?.(1);
    if (yanit.status === 404) return null;
    if (!yanit.ok) {
      iade(); // başarısız istek faturalanmaz
      throw new PlacesHatasi(placesHatasiniAcikla(yanit.status, await yanit.text(), anahtar), yanit.status);
    }
    return (await yanit.json()) as T;
  }

  const yerDonustur = (p: GooglePlace): YerBilgisi => ({
    id: p.id ?? "",
    ad: p.displayName?.text ?? "(adsız)",
    adres: p.formattedAddress,
    telefon: p.nationalPhoneNumber,
    telefonUluslararasi: p.internationalPhoneNumber,
    webSitesi: p.websiteUri,
    googleMapsUri: p.googleMapsUri,
    puan: p.rating,
    puanSayisi: p.userRatingCount,
    konum: p.location ? { lat: p.location.latitude, lng: p.location.longitude } : undefined,
    isletmeDurumu: p.businessStatus,
  });

  return {
    async metinAra(i: MetinAramaIstegi): Promise<MetinAramaYaniti> {
      const govde = metinAramaGovdesi(i);
      const cagri = metinAramaCagrisi(i.konumIste, i.isimGetir);
      const veri = await istek<{ places?: GooglePlace[]; nextPageToken?: string }>("/places:searchText", cagri, govde);
      return {
        yerler: (veri?.places ?? [])
          .filter((p): p is GooglePlace & { id: string } => Boolean(p.id))
          .map((p) => ({
            id: p.id,
            konum: p.location ? { lat: p.location.latitude, lng: p.location.longitude } : undefined,
            ad: p.displayName?.text,
            adres: p.formattedAddress,
          })),
        sonrakiSayfaTokeni: veri?.nextPageToken || undefined,
      };
    },

    async yerDetayi(placeId: string, kapsam: DetayKapsami) {
      if (!/^[A-Za-z0-9_-]+$/.test(placeId)) return null;
      const veri = await istek<GooglePlace>(
        `/places/${placeId}?languageCode=tr&regionCode=TR`,
        kapsam,
      );
      return veri ? yerDonustur(veri) : null;
    },

    async adresBul(metin: string) {
      const veri = await istek<{ places?: GooglePlace[] }>("/places:searchText", "adres", {
        textQuery: metin,
        pageSize: 1,
        languageCode: "tr",
        regionCode: "TR",
      });
      const yer = veri?.places?.[0];
      return yer?.location
        ? { lat: yer.location.latitude, lng: yer.location.longitude, adres: yer.formattedAddress }
        : null;
    },
  };
}
