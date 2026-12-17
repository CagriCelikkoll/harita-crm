// Bir çalışma alanını tamamen siler. Yalnızca sunucuda (SSH). GERİ ALINAMAZ (yalnızca yedekten geri yüklenir).
// Kullanım: npm run alan-sil -- <tenant-slug>
//
// Sıra: argüman → veritabanı var mı (yoksa oluşturulmaz) → silinecekleri sayan özet → onay (slug'ı yeniden yazmak) →
// günlük yedek (npm run yedek ile aynı mekanizma; alınamazsa hiçbir şey silinmez) → tek işlemde silme → medya
// dosyaları → doğrulama sayımı (kalan satır varsa çıkış kodu 1). Kapsam: scripts/alan-sil-islem.ts.
import "./ortam";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import Database from "better-sqlite3";
import { alanOzeti, alanSil, argumanCoz, dogrula, dogrulamaMetni, ozetMetni } from "./alan-sil-islem";
import { veritabaniYolu } from "./salt-okunur-db";

/** stdin'den bir satır; giriş satırsız biterse null. */
function satirOku(): Promise<string | null> {
  return new Promise((coz) => {
    const rl = readline.createInterface({ input: process.stdin });
    let okundu = false;
    rl.once("line", (s) => {
      okundu = true;
      rl.close();
      coz(s);
    });
    rl.once("close", () => {
      if (!okundu) coz(null);
    });
  });
}

async function calistir(): Promise<number> {
  const arg = argumanCoz(process.argv.slice(2));
  if ("hata" in arg) {
    console.error(arg.hata);
    return 1;
  }
  const dosya = path.resolve(veritabaniYolu());
  if (!fs.existsSync(dosya)) {
    console.error(`Veritabanı yok, oluşturulmadı: ${dosya}`);
    return 1;
  }
  console.log(`Veritabanı: ${dosya}`);
  // Veritabanı modülünü yükler (dosya var; oluşturma olmaz).
  const { medyaKlasoru } = await import("../src/server/servisler/medya-dosyalari");
  const medyaKoku = medyaKlasoru();
  console.log(`Medya klasörü: ${medyaKoku}`);

  const sqlite = new Database(dosya, { fileMustExist: true });
  try {
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");
    const ozet = alanOzeti(sqlite, arg.slug, medyaKoku);
    if (!ozet) {
      console.error(`"${arg.slug}" slug'ına sahip çalışma alanı bulunamadı.`);
      return 1;
    }
    console.log("");
    console.log(ozetMetni(ozet).join("\n"));
    console.log("");
    console.log("Bu işlem GERİ ALINAMAZ (yalnızca yedekten geri yüklenebilir).");
    process.stdout.write(`Onaylamak için çalışma alanının slug'ını yeniden yazın (${arg.slug}): `);
    const cevap = await satirOku();
    if (cevap === null) process.stdout.write("\n");
    if (cevap?.trim() !== arg.slug) {
      console.error("Onaylanmadı; hiçbir şey silinmedi.");
      return 1;
    }

    const { gunlukYedekAl } = await import("../src/server/db/gunluk-yedek");
    const { gunlukYedekKlasoru } = await import("../src/server/yedek-saklama");
    try {
      const y = await gunlukYedekAl(dosya, gunlukYedekKlasoru(dosya));
      console.log(`Yedek alındı: ${y.yol} (${(y.boyut / 1024 / 1024).toFixed(1)} MB, bütünlük denetimi geçti)`);
    } catch (hata) {
      console.error(`Yedek alınamadı (${(hata as Error).message}); hiçbir şey silinmedi.`);
      return 1;
    }

    const sonuc = alanSil(sqlite, arg.slug, medyaKoku);
    if (!sonuc) {
      console.error(`"${arg.slug}" artık yok (başka biri silmiş olabilir).`);
      return 1;
    }
    console.log(
      `Silindi: ${sonuc.ozet.toplamSatir.toLocaleString("tr-TR")} satır, ${sonuc.silinenKullaniciIdleri.length} kullanıcı hesabı, ${sonuc.silinenDosya} medya dosyası.`,
    );
    for (const d of sonuc.silinemeyenDosya) console.error(`UYARI: dosya silinemedi: ${d}`);
    console.log("");
    const d = dogrula(sqlite, sonuc.ozet.tenantId, sonuc.silinenKullaniciIdleri, medyaKoku);
    const metin = dogrulamaMetni(d).join("\n");
    if (d.temiz) {
      console.log(metin);
      return 0;
    }
    console.error(metin);
    return 1;
  } finally {
    sqlite.close();
  }
}

calistir()
  .then((kod) => process.exit(kod))
  .catch((hata: unknown) => {
    console.error(hata instanceof Error ? hata.message : "Çalışma alanı silinemedi.");
    process.exit(1);
  });
