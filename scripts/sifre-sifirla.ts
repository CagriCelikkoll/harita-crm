// Yalnızca sunucuda (SSH): npm run sifre-sifirla -- <eposta>
// Argüman, veritabanı açılmadan kontrol edilir. Dosya yoksa oluşturulmaz.
// Geçici şifre başarıdan sonra bir kez yazılır; hata yolunda ve denetim kaydında yoktur.
import fs from "node:fs";
import path from "node:path";

const eposta = process.argv[2];
if (!eposta || process.argv.length > 3) {
  console.error("Kullanım: npm run sifre-sifirla -- <eposta>");
  process.exit(1);
}

async function calistir() {
  await import("./ortam");
  const dosya = path.resolve(process.env.DATABASE_PATH ?? "./data/app.db");
  if (!fs.existsSync(dosya)) {
    console.error(`Veritabanı yok, oluşturulmadı: ${dosya}`);
    process.exit(1);
  }
  console.log(`Veritabanı: ${dosya}`);
  const { hashPassword } = await import("better-auth/crypto");
  const { geciciSifreUret } = await import("../src/lib/gecici-sifre");
  const { sunucudanSifreSifirla } = await import("../src/server/repo/sistem/sifre-sifirla");
  const sifre = geciciSifreUret();
  const sonuc = sunucudanSifreSifirla(eposta, await hashPassword(sifre));
  if (!sonuc.tamam) {
    console.error(sonuc.hata);
    process.exit(1);
  }
  console.log(`Geçici şifre (yalnızca bu kez): ${sifre}`);
  console.log(`${sonuc.ad} <${sonuc.eposta}>: oturumlar kapatıldı, ilk girişte yeni şifre istenecek.`);
  if (sonuc.denetim === 0) console.log("Çalışma alanı üyeliği yok; denetim kaydı yazılmadı.");
}

calistir().catch((hata: unknown) => {
  console.error(hata instanceof Error ? hata.message : "Şifre sıfırlanamadı.");
  process.exit(1);
});
