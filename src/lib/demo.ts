// Demo (tanıtım) ortamı: ayrı sunucu kurulumunda, ayrı veritabanıyla, DEMO_MODU=1 ile çalışır (docs/DEMO-KURULUM.md).
// DEMO_MODU tanımlı değilken (canlı sistem) buradaki işlevler hiçbir şeyi değiştirmez: demoModu() false döner,
// demo gönderim kimliği gerçek Meta kimliklerinde (wamid.HBg…) hiç bulunmaz.
//
// DEMO_MODU=1 iken:
//  - WhatsApp (Meta Graph API) istemcisi demo istemcidir: ağa hiç çıkılmaz (src/server/whatsapp-api/demo.ts).
//  - Meta bağlantı ayarları kapalıdır (src/proxy.ts ve Ayarlar → WhatsApp).
//  - SMS (Netgsm) ve e-posta (SMTP) gerçek adaptörü hiç kurulmaz; gönderimler sandbox'ta simüle edilir, ayarları ve
//    test gönderimi kapalıdır (servisler/saglayici.ts, src/proxy.ts, Ayarlar → SMS / E-posta).
//  - İşlemsel e-posta (davet) gönderilmez; davet bağlantısı ekranda gösterilir (eposta/postaci.ts).
//  - Her sayfanın üstünde "Demo ortamı" bandı (src/components/demo-bandi.tsx).
//  - DEMO_BITIS geçtiyse sayfalar "Demo süresi doldu" sayfasına gider, API 403 döner (src/proxy.ts).
// Ortam değişkenleri yalnızca sunucuda okunur; istemci bileşenleri yalnızca saf yardımcıları (etiketler) kullanır.

type Ortam = Record<string, string | undefined>;

/** DEMO_MODU=1 (yalnızca bu değer; "0", "false", boş → kapalı). */
export const demoModu = (ortam: Ortam = process.env): boolean => ortam.DEMO_MODU === "1";

/**
 * DEMO_BITIS'in bittiği an. "YYYY-AA-GG": o günün sonu (İstanbul saatiyle ertesi gün 00:00); tam ISO tarih-saat
 * (ör. 2027-01-15T18:00:00+03:00) olduğu gibi. Tanımsız/boş: null (süre sınırı yok). Geçersiz değer: Invalid Date
 * (demoSuresiDoldu bunu "doldu" sayar; yanlış yazılmış tarih demoyu süresiz açık bırakmasın).
 */
export function demoBitisi(ortam: Ortam = process.env): Date | null {
  const deger = ortam.DEMO_BITIS?.trim();
  if (!deger) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(deger)) {
    // Takvimde olmayan gün (2027-02-30) Date'te kayar: UTC gece yarısı aynı günü vermiyorsa geçersizdir.
    const utc = new Date(`${deger}T00:00:00Z`);
    if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== deger) return new Date(NaN);
    return new Date(Date.parse(`${deger}T00:00:00+03:00`) + 24 * 3600_000);
  }
  return new Date(deger);
}

/** Demo modunda ve DEMO_BITIS geçmişse (ya da geçersizse) true. Demo modu kapalıyken her zaman false. */
export function demoSuresiDoldu(simdi = new Date(), ortam: Ortam = process.env): boolean {
  if (!demoModu(ortam)) return false;
  const bitis = demoBitisi(ortam);
  if (!bitis) return false;
  return Number.isNaN(bitis.getTime()) || simdi.getTime() >= bitis.getTime();
}

/** Demo istemcisinin ürettiği gönderim kimliklerinin öneki (gerçek Meta wamid'leri "wamid.HBg…" biçimindedir). */
export const DEMO_KIMLIK_ONEKI = "wamid.DEMO.";

/** Bu gönderim demo ortamında simüle edildi mi (Meta'ya gitmedi). */
export const demoGonderimiMi = (kimlik: string | null | undefined): boolean => typeof kimlik === "string" && kimlik.startsWith(DEMO_KIMLIK_ONEKI);

export const DEMO_GONDERILDI = "Gönderildi (demo)";
export const DEMO_KAPALI = "Demo ortamında kapalı";
export const DEMO_SURESI_DOLDU_YOLU = "/demo-suresi-doldu";

/** Süre dolduktan sonra da açık kalan yollar: süre doldu sayfası, Next varlıkları, simgeler ve sağlık ucu. */
const SURE_SONRASI_ACIK = [DEMO_SURESI_DOLDU_YOLU, "/api/saglik", "/favicon.ico", "/icon", "/apple-icon", "/manifest.webmanifest", "/sw.js", "/cevrimdisi.html"];

/** Meta bağlantı ayarlarını değiştiren uçlar (numara ekleme/düzenleme/silme, test, abonelik, verify token, şablon senkronu). */
function metaAyariDegisikligiMi(yol: string, yontem: string): boolean {
  if (yontem === "GET" || yontem === "HEAD") return false;
  return yol === "/api/ayarlar/whatsapp-api" || yol.startsWith("/api/ayarlar/whatsapp-api/") || yol === "/api/whatsapp/sablonlar";
}

/** SMS (Netgsm) ve e-posta (SMTP) sağlayıcı ayarlarını değiştiren uçlar (kaydet, kaldır, test gönderimi). */
function saglayiciAyariDegisikligiMi(yol: string, yontem: string): boolean {
  if (yontem === "GET" || yontem === "HEAD") return false;
  return yol === "/api/ayarlar/saglayicilar" || yol.startsWith("/api/ayarlar/saglayicilar/");
}

export type DemoKarari = "sure-doldu-sayfa" | "sure-doldu-api" | "meta-kapali" | "saglayici-kapali" | null;

/** src/proxy.ts için: bu isteğe demo kuralı uygulanır mı. Demo modu kapalıyken her zaman null. */
export function demoKarari(yol: string, yontem: string, simdi = new Date(), ortam: Ortam = process.env): DemoKarari {
  if (!demoModu(ortam)) return null;
  if (demoSuresiDoldu(simdi, ortam)) {
    const acik = yol.startsWith("/_next/") || SURE_SONRASI_ACIK.some((a) => yol === a || yol.startsWith(`${a}/`));
    if (!acik) return yol === "/api" || yol.startsWith("/api/") ? "sure-doldu-api" : "sure-doldu-sayfa";
  }
  const y = yontem.toUpperCase();
  if (metaAyariDegisikligiMi(yol, y)) return "meta-kapali";
  return saglayiciAyariDegisikligiMi(yol, y) ? "saglayici-kapali" : null;
}
