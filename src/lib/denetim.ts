// Denetim kaydı (denetim_kayitlari) görünümü: "Geçmişi göster" listeleri (Ayarlar > Gönderen bilgileri > İYS kontrolü,
// Kayıtlar > Toplu işlem geçmişi). Saf işlevler; kayıtlar repo/denetim.ts'ten, yalnızca yöneticiye gösterilir.
import { DENETIM_DUSUK_KALITE_SAAT_SINIRI } from "./kalite-onay";
import { DENETIM_IYS_KONTROLU } from "./mesajlasma";

/** Toplu kayıt işleminin denetim olayı (repo/kayitlar.ts kayitlariTopluGuncelle yazar). */
export const DENETIM_TOPLU_KAYIT = "toplu_kayit_islemi";

/** Mükerrer kayıt birleştirme (repo/mukerrer.ts). */
export const DENETIM_MUKERRER_BIRLESTIRME = "mukerrer_birlestirme";

/** Kayıt çöp kutusu, geri yükleme, kalıcı silme ve içe aktarma geri alma. */
export const DENETIM_KAYIT_COP = "kayit_cop";
export const DENETIM_KAYIT_GERI_YUKLEME = "kayit_geri_yukleme";
export const DENETIM_KAYIT_KALICI_SILME = "kayit_kalici_silme";
export const DENETIM_ICE_AKTARMA_GERI_AL = "ice_aktarma_geri_al";

/** Kayıtlar > Dışa aktar (repo/kayit-disa-aktarma.ts yazar). Değer: "tum" ya da "ret"; açıklamada satır sayısı. */
export const DENETIM_KAYIT_DISA_AKTARMA = "kayit_disa_aktarma";

/** Yöneticinin üyeye geçici şifre tanımlaması (repo/calisma-alani.ts uyeyeGeciciSifreTanimla yazar). */
export const DENETIM_GECICI_SIFRE = "uye_gecici_sifre";

/** Sunucu komutuyla şifre sıfırlama (repo/sistem/sifre-sifirla.ts). Açıklamada "sunucudan sıfırlandı" vardır; şifre yazılmaz. */
export const DENETIM_SUNUCU_SIFRE = "sunucu_sifre_sifirlama";

/** Yöneticinin bir üyenin rolünü değiştirmesi (repo/calisma-alani.ts uyeRoluDegistir yazar). */
export const DENETIM_ROL_DEGISIKLIGI = "uye_rol_degisikligi";

/** Gelen kutusunda sohbetin çöp kutusuna alınması (repo/gelen-kutusu.ts sohbetSil yazar). */
export const DENETIM_SOHBET_SILME = "sohbet_silme";
/** Çöp kutusundaki sohbetin geri yüklenmesi. */
export const DENETIM_SOHBET_GERI_YUKLEME = "sohbet_geri_yukleme";

/** Düşük ya da orta kalitede kampanya başlatma / devam ettirme onayı (repo/kampanyalar.ts yazar). */
export const DENETIM_KAMPANYA_KALITE_ONAYI = "kampanya_kalite_onayi";

/** Listelenebilen denetim olayları (/api/denetim?olay=). */
export const GECMIS_OLAYLARI = [
  DENETIM_IYS_KONTROLU,
  DENETIM_TOPLU_KAYIT,
  DENETIM_SOHBET_SILME,
  DENETIM_SOHBET_GERI_YUKLEME,
  DENETIM_KAMPANYA_KALITE_ONAYI,
  DENETIM_DUSUK_KALITE_SAAT_SINIRI,
] as const;
export type GecmisOlayi = (typeof GECMIS_OLAYLARI)[number];

/** İstemciye giden denetim satırı. */
export type DenetimSatiri = { id: string; tarih: string; kullanici: string | null; deger: string | null; aciklama: string | null };

/** Aç / kapa denetim kaydının yeni değeri (İYS kontrolü, düşük kalite 24 saat sınırı). */
export const acikKapaliAdi = (deger: string | null) => (deger === "acik" ? "Açıldı" : deger === "kapali" ? "Kapatıldı" : (deger ?? "—"));

/** İYS kontrolü kaydının yeni değeri. */
export const iysDegeriAdi = acikKapaliAdi;

const TOPLU_ISLEM_ADLARI: Record<string, string> = {
  etiket_ekle: "Etiket ekle",
  etiket_kaldir: "Etiket kaldır",
  alici_turu: "Alıcı türünü değiştir",
  whatsapp_izni: "WhatsApp iznini kaydet",
  gorusme_onayi: "Görüşme sonucu: WhatsApp onayı",
};

export type TopluDenetimOzeti = {
  islem: string;
  /** "seçilen kayıtlar" / "filtreye uyan tümü". */
  secim: string | null;
  /** İşlemin ayrıntısı (ör. '"sicak" etiketi ekleme', 'alıcı türü → Tacir / esnaf'). */
  ayrinti: string | null;
  hedef: number | null;
  degisen: number | null;
  /** WhatsApp izninde izin kaynağı (açıklamasıyla). */
  izinKaynagi: string | null;
  /** WhatsApp izninde zorunlu beyan onaylandı mı (diğer işlemlerde null). */
  beyan: boolean | null;
};

/**
 * Toplu işlemin denetim açıklamasını ayrıştırır. Biçim kayitlariTopluGuncelle'nin yazdığıdır:
 * 'Toplu işlem (seçilen kayıtlar): WhatsApp izni kaydı; kaynak: X (açıklama). 9 kayıt, 3 değişti; atlanan …. … Onaylanan beyan: "…"'.
 * Tanınmayan biçimde sayılar null kalır (açıklama yine gösterilir).
 */
export function topluDenetimOzeti(deger: string | null, aciklama: string | null): TopluDenetimOzeti {
  const m = aciklama?.match(/^Toplu işlem \((.+?)\): (.+?)\. (\d+) kayıt, (\d+) değişti/);
  const ayrinti = m?.[2] ?? null;
  const whatsapp = deger === "whatsapp_izni" || deger === "gorusme_onayi";
  return {
    islem: TOPLU_ISLEM_ADLARI[deger ?? ""] ?? deger ?? "—",
    secim: m?.[1] ?? null,
    ayrinti,
    hedef: m ? Number(m[3]) : null,
    degisen: m ? Number(m[4]) : null,
    izinKaynagi: whatsapp ? (ayrinti?.match(/kaynak: (.+)$/)?.[1] ?? null) : null,
    beyan: whatsapp ? Boolean(aciklama?.includes("Onaylanan beyan:")) : null,
  };
}
