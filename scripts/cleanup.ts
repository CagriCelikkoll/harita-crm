// Kullanım: npm run cleanup   (cron ile günde bir kez çalıştırın, README'ye bakın)
import "./ortam";
import { temizlikYap, tumYarimKalanTaramalariKapat } from "../src/server/repo/sistem/bakim";
import { medyaBakimi, medyaDosyalariniSil } from "../src/server/servisler/medya-dosyalari";

const sonuc = temizlikYap();
medyaDosyalariniSil(sonuc.sohbetDosyalari);
const yarim = tumYarimKalanTaramalariKapat();
const medya = medyaBakimi();
console.log(
  `[${new Date().toISOString()}] Temizlik: ${sonuc.silinenKonum} Places konumu (30+ gün), ` +
    `${sonuc.temizlenenMerkez} tarama merkezi (30+ gün), ` +
    `${sonuc.silinenKayit} kayıt (saklama süresi), ${sonuc.silinenDavet} süresi dolmuş davet, ` +
    `${sonuc.kapatilanIceAktarma} süresi dolmuş içe aktarma oturumu, ${sonuc.silinenGelenKimlik} eski WhatsApp ileti kimliği, ` +
    `${yarim} yarıda kalmış tarama, ${medya.suresiDolan} süresi dolan, ${medya.sahipsizGorsel} kampanyaya bağlanmamış ve ` +
    `${medya.artakalan} artakalan medya dosyası.`,
);
