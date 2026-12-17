// Kayıtlar > Dışa aktar (yalnızca yönetici): iki CSV, tüm kayıtlar ve yalnızca RET olanlar. Saf işlevler; satırlar
// repo/kayit-disa-aktarma.ts'ten gelir. UTF-8 BOM ve noktalı virgül: Türkçe Excel'de çift tıkla doğru açılır.
//
// GOOGLE PLACES: Google'dan gelen hiçbir içerik dosyaya girmez; Google tarafından yalnızca place_id. Google'dan gelen
// alanlar veritabanında zaten saklanmaz (schema.ts başındaki kural), yalnızca canlı istekte bellekte durur. Liste
// src/server/places/istemci.ts ALAN_MASKELERI ve places/tipler.ts YerBilgisi'nden; konum ayrıca place_locations'ta
// (30 gün) ve taramanın merkezinde. tests/kayit-disa-aktarma.test.ts maskelerdeki her alanın burada olduğunu denetler.
import { telefonNormallestir } from "./adres-normal";
import { KAYIT_DURUM_ADLARI, type KayitDurumu } from "./sabitler";
import { SAAT_DILIMI } from "./zaman";

/** Places API alan adı → dosyada neden yok. */
export const GOOGLE_KAYNAKLI_ALANLAR: Record<string, string> = {
  displayName: "İşletme adı (Google'daki). Dosyadaki ad kullanıcının girdiği isletme_adi'dır.",
  formattedAddress: "Adres",
  nationalPhoneNumber: "Telefon (yerel biçim)",
  internationalPhoneNumber: "Telefon (uluslararası biçim)",
  websiteUri: "Web sitesi",
  googleMapsUri: "Google Haritalar bağlantısı",
  rating: "Puan",
  userRatingCount: "Puan / yorum sayısı",
  businessStatus: "İşletme durumu (açık / kapandı)",
  location: "Konum (enlem / boylam; place_locations ve tarama merkezi dahil)",
};

/** Kodun Google'dan hiç istemediği ama Places koşullarında aynı kapsamda olan alanlar (yine dosyada yok). */
export const GOOGLE_ISTENMEYEN_ALANLAR = ["reviews (yorumlar)", "regularOpeningHours (çalışma saatleri)", "types / primaryType (kategori)", "photos"] as const;

export const DISA_AKTARMA_TURLERI = ["tum", "ret"] as const;
export type DisaAktarmaTuru = (typeof DISA_AKTARMA_TURLERI)[number];
export const disaAktarmaTuruMu = (s: string | null): s is DisaAktarmaTuru => DISA_AKTARMA_TURLERI.includes(s as DisaAktarmaTuru);

export const DISA_AKTARMA_SUTUNLARI = [
  "İşletme adı",
  "WhatsApp numarası",
  "Durum",
  "RET",
  "Etiketler",
  "Notlar",
  "Mesaj sayısı",
  "Son mesaj tarihi",
  "Oluşturma tarihi",
  "Google yer kimliği (place_id)",
] as const;

export type DisaAktarmaSatiri = {
  isletmeAdi: string | null;
  /** Kullanıcının girdiği numara (ek_telefon). Google'dan canlı gelen numara saklanmadığı için burada yoktur. */
  ekTelefon: string | null;
  durum: KayitDurumu;
  ret: boolean;
  etiketler: string[];
  notlar: string | null;
  mesajSayisi: number;
  sonMesajTarihi: Date | null;
  olusturmaTarihi: Date;
  placeId: string | null;
};

/** CSV hücresi: Excel formül enjeksiyonuna karşı (=, +, -, @, sekme, CR ile başlayan) başına ' eklenir; ; " ve satır sonu tırnaklanır. */
export function csvHucre(deger: unknown): string {
  let s = String(deger ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const tarihBicimi = new Intl.DateTimeFormat("tr-TR", {
  timeZone: SAAT_DILIMI,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "18.12.2026 14:05" (İstanbul saati): Türkçe Excel tarih olarak tanır. */
export function csvTarih(t: Date | null): string {
  if (!t) return "";
  const p = Object.fromEntries(tarihBicimi.formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}

/**
 * "0532 123 45 67": boşluklu yerel biçim Excel'de metin kalır (sayıya çevrilip baştaki 0 düşmez, bilimsel gösterime
 * geçmez) ve + ile başlamadığı için formül sayılmaz. Tanınmayan numara girildiği gibi yazılır.
 */
export function csvTelefon(metin: string | null): string {
  const n = telefonNormallestir(metin);
  if (!n) return metin?.trim() ?? "";
  return `0${n.slice(2, 5)} ${n.slice(5, 8)} ${n.slice(8, 10)} ${n.slice(10)}`;
}

export function disaAktarmaCsv(satirlar: DisaAktarmaSatiri[]): string {
  const govde = satirlar.map((k) =>
    [
      k.isletmeAdi,
      csvTelefon(k.ekTelefon),
      KAYIT_DURUM_ADLARI[k.durum],
      k.ret ? "RET" : "",
      k.etiketler.join(", "),
      k.notlar,
      k.mesajSayisi,
      csvTarih(k.sonMesajTarihi),
      csvTarih(k.olusturmaTarihi),
      k.placeId,
    ]
      .map(csvHucre)
      .join(";"),
  );
  return "\uFEFF" + [DISA_AKTARMA_SUTUNLARI.join(";"), ...govde].join("\r\n") + "\r\n";
}

export const disaAktarmaDosyaAdi = (tur: DisaAktarmaTuru, gun: string) => (tur === "ret" ? `harita-crm-ret-${gun}.csv` : `harita-crm-kayitlar-${gun}.csv`);
