// Çalışma alanının toplu istatistikleri: okunur Türkçe metin, ardından JSON. SALT OKUNUR: veritabanı salt okunur açılır,
// hiçbir şey yazılmaz; dosya yoksa oluşturulmaz. Çıktıda kişisel veri (isim, telefon, mesaj içeriği) yoktur.
// Kullanım: npm run istatistik -- <tenant-slug> [başlangıç YYYY-AA-GG] [bitiş YYYY-AA-GG]
// Tanımlar: scripts/istatistik-raporu.ts ve README "İstatistik betiği".
import "./ortam";
import fs from "node:fs";
import path from "node:path";
import { argumanlariCoz, istatistikMetni, istatistikRaporu } from "./istatistik-raporu";
import { saltOkunurAc, veritabaniYolu } from "./salt-okunur-db";

const arg = argumanlariCoz(process.argv.slice(2));
if ("hata" in arg) {
  console.error(arg.hata);
  process.exit(1);
}
const dosya = path.resolve(veritabaniYolu());
if (!fs.existsSync(dosya)) {
  console.error(`Veritabanı yok, oluşturulmadı: ${dosya}`);
  process.exit(1);
}
console.log(`Veritabanı: ${dosya} (salt okunur)`);
let sqlite;
try {
  sqlite = saltOkunurAc(dosya);
} catch (hata) {
  console.error(`Veritabanı açılamadı (${dosya}): ${(hata as Error).message}`);
  process.exit(1);
}
let rapor;
try {
  rapor = istatistikRaporu(sqlite, arg.slug, arg.aralik);
} finally {
  sqlite.close();
}
if (!rapor) {
  console.error(`"${arg.slug}" slug'ına sahip çalışma alanı bulunamadı.`);
  process.exit(1);
}
console.log("");
console.log(istatistikMetni(rapor).join("\n"));
console.log("");
console.log("JSON:");
console.log(JSON.stringify(rapor, null, 2));
