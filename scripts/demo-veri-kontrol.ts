// npm run demo-veri ön denetimi (yan etkisiz; testler içe aktarır). Veritabanı açılmadan ÖNCE çalışır.
//  - Yalnızca DEMO_MODU=1 iken çalışılır.
//  - Veritabanı dosyasının adı app.db, demo.db ya da gercek-test.db ise durulur (canlı veritabanı, yerel elle deneme
//    ortamı ve gerçek test veritabanı). DATABASE_PATH tanımsızsa uygulama ./data/app.db'yi açar: o da reddedilir.
import path from "node:path";

export const YASAK_VERITABANLARI = ["app.db", "demo.db", "gercek-test.db"] as const;

/** Uygulamanın açacağı veritabanı dosyası (src/server/db veritabaniAc ile aynı varsayılan). */
export const veritabaniYolu = (ortam: Record<string, string | undefined>) => ortam.DATABASE_PATH ?? "./data/app.db";

/** Sorun yoksa null, varsa kullanıcıya gösterilecek hata. */
export function demoVeriOnKontrolu(ortam: Record<string, string | undefined>): string | null {
  if (ortam.DEMO_MODU !== "1") return "Bu betik yalnızca DEMO_MODU=1 iken çalışır (demo sunucusunun ortam dosyasına bakın).";
  const yol = veritabaniYolu(ortam);
  if (yol === ":memory:") return "DATABASE_PATH bir dosya olmalı (ör. /var/lib/harita-demo/demo-sunum.db).";
  const ad = path.basename(yol).toLowerCase();
  if ((YASAK_VERITABANLARI as readonly string[]).includes(ad)) {
    return `Veritabanı dosyası "${ad}": ${YASAK_VERITABANLARI.join(", ")} için örnek veri yüklenmez. Demo için ayrı bir dosya kullanın (ör. demo-sunum.db).`;
  }
  return null;
}
