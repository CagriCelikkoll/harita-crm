// Gönderim işçisi: message_queue'yu küçük partiler halinde işler. Web sunucusundan AYRI, sürekli çalışan bir
// süreç olarak başlatın (README → "Gönderim işçisi").
//
// Kullanım:
//   npm run worker              sürekli (WORKER_ARALIK_SN saniyede bir; dolu parti varsa beklemeden devam)
//   npm run worker -- --bir-kez tek tur çalışır ve çıkar (cron ile de kullanılabilir)
//
// Aynı anda yalnızca bir işçi turu çalışır (veritabanındaki süresi dolan işçi kilidi, ISCI_KILIT_SN, varsayılan 120 sn;
// tur boyunca nabızla uzatılır). Kilit başka işçideyse tur bir şey yapmadan biter; cron ile üst üste binen
// `--bir-kez` çalıştırmaları güvenlidir. Bir mesaj iki kez gönderilmez (satırlar atomik olarak alınır).
// Saatte bir (ve her `--bir-kez` çalıştırmasında) süresi dolan içe aktarma oturumlarının dosya satırları silinir;
// günde bir (ve her `--bir-kez` çalıştırmasında) saklama süresi dolan migration yedekleri silinir (data/yedek/).
// Her turda sırası gelen gelen medya (fotoğraf, belge, ses) Meta'dan indirilir (src/server/servisler/medya.ts).
// SIGINT/SIGTERM: eldeki tur bitirilir, sonra çıkılır.
import "./ortam";
import { medyaBeklemeMs } from "../src/lib/medya-indirme";
import { sonrakiMedyaDenemesi } from "../src/server/repo/sistem/medya";
import { gunlukBakim, isciTuru, saatlikBakim } from "../src/server/servisler/isci";

const birKez = process.argv.includes("--bir-kez");
const aralikMs = Math.max(5, Number(process.env.WORKER_ARALIK_SN ?? 30)) * 1000;
const parti = Math.max(1, Number(process.env.WORKER_PARTI ?? 20));
let durdur = false;
let sonBakim: number | null = null;
let sonGunlukBakim: number | null = null;
const veritabani = process.env.DATABASE_PATH ?? "./data/app.db";

for (const sinyal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinyal, () => {
    if (durdur) process.exit(1);
    durdur = true;
    console.log(`[işçi] ${sinyal} alındı; tur bitince çıkılacak.`);
  });
}

const bekle = (ms: number) =>
  new Promise<void>((coz) => {
    const bitis = Date.now() + ms;
    const zamanlayici = setInterval(() => {
      if (durdur || Date.now() >= bitis) {
        clearInterval(zamanlayici);
        coz();
      }
    }, 250);
  });

async function calistir() {
  console.log(`[işçi] başladı (parti ${parti}, aralık ${aralikMs / 1000} sn${birKez ? ", tek tur" : ""}).`);
  do {
    // Saatte bir: süresi dolan içe aktarma oturumlarının dosya satırları silinir (günlük cleanup beklenmez).
    try {
      const b = saatlikBakim(sonBakim);
      sonBakim = b.sonCalismaMs;
      if (b.kapatilanIceAktarma) console.log(`[işçi] süresi dolan ${b.kapatilanIceAktarma} içe aktarma oturumunun satırları silindi.`);
    } catch (hata) {
      console.error("[işçi] saatlik bakım hatası:", hata);
    }
    // Günde bir: saklama süresi dolan migration yedekleri (son 10 ve son 30 gündekiler kalır) ve npm run cleanup'ın
    // işi (Places konumları, veri saklama, gelen kutusu mesaj metinleri).
    try {
      const g = gunlukBakim(sonGunlukBakim, veritabani);
      sonGunlukBakim = g.sonCalismaMs;
      if (g.silinenYedek) console.log(`[işçi] saklama süresi dolan ${g.silinenYedek} eski yedek silindi.`);
      if (g.temizlik) console.log(`[işçi] günlük temizlik: ${JSON.stringify(g.temizlik)}`);
      if (g.medya) console.log(`[işçi] medya bakımı: ${g.medya.suresiDolan} süresi dolan, ${g.medya.artakalan} artakalan dosya silindi.`);
    } catch (hata) {
      console.error("[işçi] günlük bakım hatası:", hata);
    }
    let sonuc;
    try {
      sonuc = await isciTuru({ parti });
    } catch (hata) {
      console.error(`[işçi] tur hatası:`, hata);
      if (birKez) process.exitCode = 1;
      await bekle(aralikMs);
      continue;
    }
    if (sonuc.kilitAlinamadi) {
      console.log(`[${new Date().toISOString()}] başka bir işçi turu çalışıyor; bu tur atlandı.`);
      if (!birKez) await bekle(aralikMs);
      continue;
    }
    const { alinan, gonderilen, bekletilen, haric, basarisiz, belirsiz, atlanan, baslatilanKampanya, tamamlananKampanya } = sonuc;
    if (alinan || belirsiz || baslatilanKampanya || tamamlananKampanya) {
      console.log(
        `[${new Date().toISOString()}] alınan ${alinan}, gönderilen ${gonderilen}, bekletilen ${bekletilen}, ` +
          `hariç ${haric}, başarısız ${basarisiz}, belirsiz ${belirsiz}, atlanan ${atlanan}, başlayan kampanya ${baslatilanKampanya}, ` +
          `biten kampanya ${tamamlananKampanya}`,
      );
    }
    const m = sonuc.medya;
    const medyaSayisi = m.indirilen + m.reddedilen + m.hata + m.bekletilen;
    if (medyaSayisi) {
      console.log(
        `[${new Date().toISOString()}] gelen medya: indirilen ${m.indirilen}, reddedilen ${m.reddedilen}, hata ${m.hata}, bekleyen ${m.bekletilen}`,
      );
    }
    // Parti doluysa kuyrukta daha fazlası olabilir: beklemeden devam (medyada da indirilen varsa).
    // Gelen medyanın ilk yeniden denemeleri (10 sn, 30 sn) tur aralığından kısaysa o denemeye kadar uyunur; kampanya
    // turu, sırada erken medya yokken kendi aralığında kalır.
    if (!birKez && alinan < parti && m.indirilen + m.reddedilen + m.hata === 0) {
      let sure = aralikMs;
      try {
        const sonraki = sonrakiMedyaDenemesi(new Date());
        sure = medyaBeklemeMs(aralikMs, sonraki, Date.now());
      } catch (hata) {
        console.error("[işçi] medya deneme zamanı okunamadı:", hata instanceof Error ? hata.name : "hata");
        sure = aralikMs;
      }
      await bekle(sure > 0 ? sure : 1000);
    }
  } while (!birKez && !durdur);
  console.log("[işçi] durdu.");
}

void calistir();
