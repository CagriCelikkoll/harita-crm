// Günlük veritabanı yedeği. Canlıda deploy/harita-yedek.timer her gün çalıştırır; elle de çalıştırılabilir.
//
// Kullanım: npm run yedek
// Hedef: YEDEK_KLASORU (canlıda /var/backups/harita-crm), yoksa veritabanı klasöründeki gunluk-yedek/.
// Dosya: app-<damga>.db.gz (0600). Bütünlük denetiminden geçmeyen yedek bırakılmaz (çıkış kodu 1).
// Saklama: son 14 gün; en yeni yedek her zaman kalır. Uygulamayı durdurmak gerekmez (çevrimiçi yedek).
//
// Ardından, açık anahtar varsa, veritabanı yedeği ve .env.production.local şifrelenip dis/ altına yazılır
// (src/server/dis-yedek.ts). Anahtar yoksa ya da gpg hata verirse yalnızca uyarı yazılır; çıkış kodu 0 kalır.
import "./ortam";
import path from "node:path";
import { acikAnahtarYolu, disYedekKlasoru, disYedekOlustur, sonCekmeTasmaSifirla } from "../src/server/dis-yedek";
import { gunlukYedekAl } from "../src/server/db/gunluk-yedek";
import { gunlukYedekKlasoru } from "../src/server/yedek-saklama";

const dosya = process.env.DATABASE_PATH ?? "./data/app.db";
const klasor = gunlukYedekKlasoru(dosya);

gunlukYedekAl(dosya, klasor)
  .then(async (s) => {
    console.log(`Yedek alındı: ${s.yol} (${(s.boyut / 1024 / 1024).toFixed(1)} MB, bütünlük denetimi geçti)`);
    if (s.silinen.length) console.log(`Saklama süresi (14 gün) dolan ${s.silinen.length} eski yedek silindi.`);
    try {
      if (sonCekmeTasmaSifirla(disYedekKlasoru(klasor))) {
        console.warn("UYARI: .son-cekme 256 bayttan büyüktü, sıfırlandı.");
      }
    } catch (hata) {
      console.warn(`UYARI: .son-cekme sıfırlanamadı (${(hata as Error).message}). Günlük yedek duruyor.`);
    }
    const ortam = process.env.DIS_YEDEK_ORTAM?.trim()
      ? path.resolve(process.env.DIS_YEDEK_ORTAM.trim())
      : path.join(process.cwd(), ".env.production.local");
    try {
      const dis = await disYedekOlustur({
        yedekDosyasi: s.yol,
        ortamDosyasi: ortam,
        klasor: disYedekKlasoru(klasor),
        acikAnahtar: acikAnahtarYolu(),
      });
      if ("atlandi" in dis) {
        console.warn(`UYARI: şifreli kopya atlandı (${dis.atlandi}). Günlük yedek duruyor.`);
        return;
      }
      console.log(`Şifreli kopya: ${dis.yol}`);
      if (!dis.ortamVar) console.warn("UYARI: .env.production.local bulunamadı; şifreli arşivde yalnızca veritabanı yedeği var.");
      if (!dis.setgid) console.warn("UYARI: dis/ setgid değil; yedekci arşivi okuyamayabilir (docs/DIS-YEDEK.md).");
      if (dis.silinen.length) console.log(`Şifreli arşiv saklama (8) dolan ${dis.silinen.length} dosya silindi.`);
    } catch (hata) {
      console.warn(`UYARI: şifreli kopya oluşturulamadı (${(hata as Error).message}). Günlük yedek duruyor.`);
    }
  })
  .catch((hata: Error) => {
    console.error(`Yedek alınamadı: ${hata.message}`);
    process.exit(1);
  });
