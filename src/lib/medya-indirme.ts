// Gelen medyanın yeniden deneme aralığı, işçi beklemesi, kullanıcıya gösterilen sabit hata metni ve log maskesi.
// Veritabanına ve ağa bağımlı değildir.

/**
 * Başarısız denemeden sonraki beklemeler: 10 sn, 30 sn, 1 dk, 2 dk, 5 dk, 15 dk, 30 dk, 60 dk (~2 saat).
 * Bu 8 beklemenin ardından gelen deneme de düşerse durum "alınamadı" olur (ayrıca 24 saat kuralı).
 */
export const MEDYA_DENEME_ARALIKLARI_MS = [10_000, 30_000, 60_000, 120_000, 300_000, 900_000, 1_800_000, 3_600_000];

/** `deneme` 1: ilk başarısızlıktan sonraki bekleme. Liste bitince son aralık (60 dk) tekrarlanır. */
export function medyaDenemeAraligiMs(deneme: number): number {
  const i = Math.max(1, deneme) - 1;
  return MEDYA_DENEME_ARALIKLARI_MS[Math.min(i, MEDYA_DENEME_ARALIKLARI_MS.length - 1)];
}

/** Webhook'un bildirdiği tür karar vermeye yetmez (boş ya da genel ikili). Asıl tür Graph yanıtı ve imzadır. */
const BELIRSIZ_MIME = new Set(["application/octet-stream", "binary/octet-stream", "application/binary", "application/x-octet-stream"]);

export function medyaTuruBelirsiz(mime: string | null | undefined): boolean {
  const ham = (mime ?? "").split(";")[0].trim().toLowerCase();
  return !ham || BELIRSIZ_MIME.has(ham);
}

/** Kullanıcıya gösterilen tür reddi. MIME yalnızca güvenli karakterlerden oluşur; hata metni eklenmez. */
export function desteklenmeyenTurMetni(mime: string | null | undefined): string {
  const ham = (mime ?? "").split(";")[0].trim().toLowerCase().replace(/[^a-z0-9.+/_-]/g, "").slice(0, 80);
  return `Desteklenmeyen dosya türü (${ham || "bilinmiyor"}); telefondan bakın`;
}

/** Kullanıcıya gösterilen neden: yalnızca sabit Türkçe. Ham mesaj, anahtar ve dosya yolu yok. */
export function medyaKullaniciMetni(hata: MedyaHataOzeti): string {
  if (hata.name === "TimeoutError" || hata.name === "AbortError") return "Bağlantı zaman aşımı";
  if (hata.http === 0) {
    const m = (hata.message ?? "").toLowerCase();
    if (m.includes("zaman") || m.includes("timeout") || m.includes("abort")) return "Bağlantı zaman aşımı";
    return "Meta'ya ulaşılamadı";
  }
  if (typeof hata.http === "number" && hata.http >= 400) return `Meta medyayı vermedi (HTTP ${hata.http})`;
  if (hata.code === "ENOSPC" || hata.code === "EACCES" || hata.code === "EROFS" || hata.code === "EIO" || hata.code === "ENAMETOOLONG") {
    return "Dosya yazılamadı";
  }
  return "Dosya yazılamadı";
}

/**
 * İşçi turunun uyuması. Sıradaki medya denemesi normal aralıktan önceyse o kadar beklenir (10 sn'lik yeniden deneme
 * 30 sn'lik turda kaçmasın). Sırada medya yoksa ya da deneme daha geçse normal aralık. Geçmiş bir an 0 döner.
 */
export function medyaBeklemeMs(aralikMs: number, sonraki: Date | null, simdi: number): number {
  if (!sonraki) return aralikMs;
  const kalan = sonraki.getTime() - simdi;
  if (kalan >= aralikMs) return aralikMs;
  return Math.max(0, kalan);
}

/** Ham metin loga yazılacaksa: Meta anahtarı, Bearer, token ve dosya yolu maskelenir. */
export function medyaLogMetni(metin: string): string {
  return metin
    .replace(/EAA[A-Za-z0-9]+/g, "[gizli]")
    .replace(/https?:\/\/\S+/gi, "[adres]")
    .replace(/Bearer\s+\S+/gi, "Bearer [gizli]")
    .replace(/(access_token|token|signature|sig|hash)=([^&\s]+)/gi, "$1=[gizli]")
    .replace(/[A-Za-z]:\\(?:[^\\\s"]+\\)*[^\\\s"]+/g, "[yol]")
    .replace(/\/(?:[\w.@+-]+\/)+[\w.@+-]+/g, "[yol]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export type MedyaHataOzeti = { http?: number; kod?: number | null; code?: string | null; name?: string; message?: string };

/** Günlük satırı: HTTP durumu, Meta kodu ve hata.code. Ham mesaj eklenirse maskelenir. */
export function medyaLogSatiri(medyaId: string, deneme: number, hata: MedyaHataOzeti, hamMesaj?: string): string {
  const http = typeof hata.http === "number" ? String(hata.http) : "-";
  const meta = hata.kod != null ? String(hata.kod) : "-";
  const code = hata.code ? hata.code : "-";
  const ek = hamMesaj ? ` ${medyaLogMetni(hamMesaj)}` : "";
  return `[gelen medya] ${medyaId} deneme ${deneme}: HTTP ${http}, Meta ${meta}, code ${code}${ek}`;
}
