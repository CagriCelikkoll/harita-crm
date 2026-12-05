// Demo (tanıtım) sunucusuna örnek veri yükler: uydurma bir işletme çalışma alanı, 30 kayıt, 6 sohbet, 2 şablon,
// 1 gönderilmiş (demo) ve 1 taslak (zamanlanmış) kampanya, 1 yönetici ve 1 üye. Kurulum: docs/DEMO-KURULUM.md
//
// Kullanım (demo sunucusunda, migration'lar uygulandıktan sonra):  npm run demo-veri
//
// Güvenlik:
//  - Yalnızca DEMO_MODU=1 iken çalışır; veritabanı dosyası app.db, demo.db ya da gercek-test.db ise durur
//    (scripts/demo-veri-kontrol.ts). Veritabanı açılmadan önce denetlenir.
//  - Veritabanında kullanıcı varsa durur (ikinci kez çalıştırma ya da yanlış veritabanı); hiçbir şey silinmez.
//  - DEMO_MODU=1 olduğu için WhatsApp istemcisi demo istemcidir: Meta'ya hiçbir istek gitmez.
//  - Şifreler rastgele üretilir, yalnızca bu betiğin çıktısında BİR KEZ gösterilir; hiçbir yere yazılmaz.
//
// İsimler, numaralar (+90 555 000 xx xx) ve e-postalar (@ornek.test; ".test" gerçek alan adı olamaz) uydurmadır.
import "./ortam";
import { randomBytes } from "node:crypto";
import { demoVeriOnKontrolu, veritabaniYolu } from "./demo-veri-kontrol";

const DEMO_ALAN_ADI = "Yeşil Vadi Ev Tekstili (Demo)";

const sifreUret = () => randomBytes(15).toString("base64url"); // 20 karakter

const KAYITLAR: { isletme: string; yetkili: string; etiket: string[]; durum?: "yeni" | "iletisimde" | "gorusme" | "kazanildi" | "ilgilenmiyor"; not?: string; wa?: boolean }[] = [
  { isletme: "Akın Perde Dünyası", yetkili: "Ahmet Akın", etiket: ["perde", "osmangazi"], durum: "kazanildi", not: "Aylık düzenli sipariş veriyor. Ödeme vadesi 30 gün.", wa: true },
  { isletme: "Bulut Çeyiz Evi", yetkili: "Ayşe Bulut", etiket: ["ceyiz", "nilufer"], durum: "gorusme", not: "Yeni sezon nevresim kataloğunu istedi.", wa: true },
  { isletme: "Çelik Mobilya", yetkili: "Mehmet Çelik", etiket: ["mobilya", "inegol"], durum: "iletisimde", wa: true },
  { isletme: "Demir Halı Mağazası", yetkili: "Fatma Demir", etiket: ["hali", "yildirim"], durum: "yeni", wa: true },
  { isletme: "Erdem Ev Tekstili", yetkili: "Mustafa Erdem", etiket: ["ev-tekstili", "osmangazi"], durum: "kazanildi", not: "Bayi indirimi %12 olarak anlaşıldı.", wa: true },
  { isletme: "Güneş Havlu", yetkili: "Zeynep Güneş", etiket: ["havlu", "nilufer"], durum: "iletisimde", not: "Otel projesi için toplu havlu teklifi bekliyor.", wa: true },
  { isletme: "Kaya Döşemelik", yetkili: "Hüseyin Kaya", etiket: ["mobilya", "inegol"], durum: "gorusme", wa: true },
  { isletme: "Koç Nevresim", yetkili: "Emine Koç", etiket: ["ceyiz", "gemlik"], durum: "yeni", wa: true },
  { isletme: "Kurt Perde Atölyesi", yetkili: "Ali Kurt", etiket: ["perde", "mudanya"], durum: "ilgilenmiyor", not: "Kendi üretimini yapıyor, şimdilik ilgilenmiyor. 6 ay sonra tekrar aranabilir." },
  { isletme: "Özdemir Çeyiz", yetkili: "Hatice Özdemir", etiket: ["ceyiz", "yildirim"], durum: "iletisimde", wa: true },
  { isletme: "Öztürk Halı", yetkili: "İbrahim Öztürk", etiket: ["hali", "osmangazi"], durum: "yeni" },
  { isletme: "Polat Bornoz", yetkili: "Elif Polat", etiket: ["havlu", "nilufer"], durum: "gorusme", not: "Numune gönderildi, geri dönüş bekleniyor.", wa: true },
  { isletme: "Şahin Mefruşat", yetkili: "Hasan Şahin", etiket: ["perde", "gursu"], durum: "kazanildi", wa: true },
  { isletme: "Tekin Yatak Örtüsü", yetkili: "Merve Tekin", etiket: ["ev-tekstili", "kestel"], durum: "yeni" },
  { isletme: "Uçar Ev Dekor", yetkili: "Osman Uçar", etiket: ["dekorasyon", "nilufer"], durum: "iletisimde", not: "Instagram mağazası var; toptan fiyat listesi istedi." },
  { isletme: "Yıldız Çeyiz Sarayı", yetkili: "Esra Yıldız", etiket: ["ceyiz", "inegol"], durum: "gorusme" },
  { isletme: "Yılmaz Perde", yetkili: "Murat Yılmaz", etiket: ["perde", "osmangazi"], durum: "yeni" },
  { isletme: "Aydın Tekstil Pazarı", yetkili: "Kübra Aydın", etiket: ["ev-tekstili", "yildirim"], durum: "iletisimde" },
  { isletme: "Arslan Battaniye", yetkili: "Yusuf Arslan", etiket: ["ev-tekstili", "gemlik"], durum: "ilgilenmiyor", not: "Fiyatları yüksek buldu." },
  { isletme: "Doğan Masa Örtüsü", yetkili: "Sultan Doğan", etiket: ["dekorasyon", "mudanya"], durum: "yeni" },
  { isletme: "Kılıç Halı Yıkama ve Satış", yetkili: "Ramazan Kılıç", etiket: ["hali", "gursu"], durum: "yeni" },
  { isletme: "Aslan Mobilya Aksesuar", yetkili: "Rabia Aslan", etiket: ["mobilya", "inegol"], durum: "iletisimde" },
  { isletme: "Çetin Çeyiz Paketleri", yetkili: "Emre Çetin", etiket: ["ceyiz", "kestel"], durum: "yeni" },
  { isletme: "Kara Havlu Bornoz", yetkili: "Büşra Kara", etiket: ["havlu", "osmangazi"], durum: "gorusme" },
  { isletme: "Koçak Perde Sistemleri", yetkili: "Burak Koçak", etiket: ["perde", "nilufer"], durum: "yeni" },
  { isletme: "Kurtuluş Ev Gereçleri", yetkili: "Tuğba Kurtuluş", etiket: ["dekorasyon", "yildirim"], durum: "yeni" },
  { isletme: "Özkan Yorgan", yetkili: "Serkan Özkan", etiket: ["ev-tekstili", "gemlik"], durum: "iletisimde" },
  { isletme: "Şimşek Kırlent", yetkili: "Gamze Şimşek", etiket: ["dekorasyon", "nilufer"], durum: "yeni" },
  { isletme: "Avcı Tül Perde", yetkili: "Cem Avcı", etiket: ["perde", "mudanya"], durum: "yeni" },
  { isletme: "Tunç Otel Tekstili", yetkili: "Derya Tunç", etiket: ["havlu", "otel"], durum: "gorusme", not: "12 otelli zincir; yıllık ihale Mart'ta." },
];

/** 6 örnek sohbet: kayıt sırası (KAYITLAR'daki indeks) ve mesajlar (saat önce). */
const SOHBETLER: { kayit: number; mesajlar: { yon: "gelen" | "giden"; metin: string; saatOnce: number }[] }[] = [
  {
    kayit: 1,
    mesajlar: [
      { yon: "gelen", metin: "Merhaba, yeni sezon nevresim kataloğunuz çıktı mı?", saatOnce: 5 },
      { yon: "giden", metin: "Merhaba Ayşe Hanım, katalog hazır. Hangi ölçüleri düşünüyorsunuz?", saatOnce: 4.8 },
      { yon: "gelen", metin: "Çift kişilik ve tek kişilik, pamuklu olanlar.", saatOnce: 4.5 },
    ],
  },
  {
    kayit: 5,
    mesajlar: [
      { yon: "gelen", metin: "Otel için 400 adet havlu fiyatı alabilir miyim?", saatOnce: 20 },
      { yon: "giden", metin: "Elbette Zeynep Hanım. 50x90 ve 70x140 için ayrı ayrı teklif hazırlıyorum.", saatOnce: 19 },
      { yon: "gelen", metin: "Teşekkürler, logo nakışı da olacak.", saatOnce: 2 },
    ],
  },
  {
    kayit: 0,
    mesajlar: [
      { yon: "giden", metin: "Ahmet Bey merhaba, siparişiniz yarın sabah yola çıkıyor.", saatOnce: 30 },
      { yon: "gelen", metin: "Süper, teşekkürler 👍", saatOnce: 29 },
    ],
  },
  {
    kayit: 11,
    mesajlar: [
      { yon: "gelen", metin: "Numuneler geldi, bornozların kalitesi güzel.", saatOnce: 3 },
      { yon: "gelen", metin: "Fiyatta biraz esneklik olur mu?", saatOnce: 2.9 },
    ],
  },
  {
    kayit: 2,
    mesajlar: [
      { yon: "giden", metin: "Mehmet Bey, döşemelik kumaş numunelerini ne zaman görmek istersiniz?", saatOnce: 50 },
      { yon: "gelen", metin: "Perşembe öğleden sonra uygun.", saatOnce: 48 },
      { yon: "giden", metin: "Tamamdır, perşembe 14:00'te uğrayacağız.", saatOnce: 47 },
    ],
  },
  {
    kayit: 9,
    mesajlar: [{ yon: "gelen", metin: "Merhaba, çeyiz paketlerinde kampanya var mı?", saatOnce: 1 }],
  },
];

async function calistir() {
  const hata = demoVeriOnKontrolu(process.env);
  if (hata) throw new Error(hata);
  const dosya = veritabaniYolu(process.env);

  // Veritabanı modülü içe aktarılırken bağlantıyı açar: ön denetimden SONRA yüklenir.
  const { db } = await import("../src/server/db");
  const tablo = db.$client.prepare("select 1 from sqlite_master where type = 'table' and name = 'tenants'").get();
  if (!tablo) throw new Error(`Veritabanında tablolar yok (${dosya}). Önce: npm run db:migrate`);
  const kullanici = (db.$client.prepare("select count(*) as n from user").get() as { n: number }).n;
  if (kullanici > 0) throw new Error(`Veritabanında zaten ${kullanici} kullanıcı var (${dosya}). Örnek veri yalnızca boş demo veritabanına yüklenir.`);

  const { account, iletiAyarlari, memberships, user } = await import("../src/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const { hashPassword } = await import("better-auth/crypto");
  const { calismaAlaniKur } = await import("../src/server/repo/sistem/uyelik");
  const { iletiAyarlariGuncelle } = await import("../src/server/repo/ileti-ayarlari");
  const { kayitGuncelle, kisileriEkle } = await import("../src/server/repo/kayitlar");
  const { whatsappIzniAyarla } = await import("../src/server/repo/whatsapp-kisileri");
  const { gelenMesajYaz, gidenMesajYaz } = await import("../src/server/repo/gelen-kutusu");
  const { sablonlariListele } = await import("../src/server/repo/whatsapp-sablonlari");
  const api = await import("../src/server/servisler/whatsapp-api");
  const { kampanyaBaslat } = await import("../src/server/servisler/kampanya");
  const { isciTuru } = await import("../src/server/servisler/isci");
  const { demoModu, DEMO_KIMLIK_ONEKI } = await import("../src/lib/demo");
  if (!demoModu()) throw new Error("DEMO_MODU=1 bekleniyordu.");

  // --- Kullanıcılar (Better Auth parola özeti; giriş ekranından girilir) ---
  const hesaplar = {
    yonetici: { ad: "Demo Yönetici", eposta: "yonetici@ornek.test", parola: sifreUret() },
    uye: { ad: "Demo Satış Temsilcisi", eposta: "uye@ornek.test", parola: sifreUret() },
  };
  async function kullaniciEkle(h: { ad: string; eposta: string; parola: string }) {
    const id = crypto.randomUUID();
    db.insert(user).values({ id, name: h.ad, email: h.eposta, emailVerified: true }).run();
    db.insert(account)
      .values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: await hashPassword(h.parola), updatedAt: new Date() })
      .run();
    return id;
  }
  const yoneticiId = await kullaniciEkle(hesaplar.yonetici);
  const uyeId = await kullaniciEkle(hesaplar.uye);

  // --- Çalışma alanı ---
  const ctx = calismaAlaniKur(yoneticiId, DEMO_ALAN_ADI);
  db.insert(memberships).values({ userId: uyeId, tenantId: ctx.tenantId, rol: "uye" }).run();
  const slug = (db.$client.prepare("select slug from tenants where id = ?").get(ctx.tenantId) as { slug: string }).slug;

  iletiAyarlariGuncelle(ctx, {
    gonderenUnvani: "Yeşil Vadi Ev Tekstili Ltd. Şti. (uydurma)",
    iletisimBilgisi: "Örnek Mah. Deneme Cad. No:1, Osmangazi / Bursa · iletisim@ornek.test",
    iysNo: "000000 (demo)",
    smsRetNumarasi: "0850 000 00 00",
    yetkiliTelefonu: "+90 555 000 00 00",
    whatsappSablonu: "Merhaba {isletme}, Yeşil Vadi Ev Tekstili'nden yazıyorum. Yeni sezon ürünlerimizi paylaşmak isterim.",
    sorumlulukOnayi: true,
    // Demo günün her saatinde denenebilsin diye gönderim penceresi tüm gün (gerçek varsayılan 09:00–20:00).
    gonderimBaslangicDk: 0,
    gonderimBitisDk: 24 * 60,
  });
  db.update(iletiAyarlari).set({ gunlukEpostaSiniri: 20, gunlukSmsSiniri: 20 }).where(eq(iletiAyarlari.tenantId, ctx.tenantId)).run();

  // --- 30 kayıt ---
  const kayitlar = kisileriEkle(
    ctx,
    KAYITLAR.map((k, i) => ({
      kaynak: i % 3 === 0 ? ("ice_aktarma" as const) : ("elle" as const),
      isletmeAdi: k.isletme,
      yetkiliAdi: k.yetkili,
      ekTelefon: `+90 555 000 ${String(10 + Math.floor(i / 10)).padStart(2, "0")} ${String(10 + (i % 10) * 7).padStart(2, "0")}`,
      eposta: `kayit${String(i + 1).padStart(2, "0")}@ornek.test`,
      notlar: k.not ?? null,
      etiketler: k.etiket,
      aliciTuru: "tacir_esnaf" as const,
    })),
    "Demo örnek verisi (npm run demo-veri)",
  );
  KAYITLAR.forEach((k, i) => {
    if (k.durum && k.durum !== "yeni") kayitGuncelle(ctx, kayitlar[i].id, { durum: k.durum });
  });
  const izinTarihi = new Date(Date.now() - 30 * 24 * 3600_000);
  KAYITLAR.forEach((k, i) => {
    if (k.wa) whatsappIzniAyarla(ctx, kayitlar[i].id, { izin: "var", kaynak: "form", tarih: izinTarihi, not: "Demo: web formu (uydurma)" });
  });

  // --- WhatsApp numarası (demo istemci: Meta'ya gidilmez) ve 2 şablon ---
  const { baglanti } = await api.whatsappBaglantisiEkle(ctx, {
    ad: "Merkez",
    wabaId: "100000000000101",
    phoneNumberId: "100000000000102",
    erisimAnahtari: "demo-erisim-anahtari-yok",
    appSecret: "demo-app-secret-yok",
  });
  const numara = baglanti.id!;
  await api.baglantiyiTestEt(ctx, numara);
  await api.sablonlariSenkronizeEt(ctx, numara);
  // Demo'da Meta webhook'u yok: kurulum adımları tamam sayılır ve test modu kapatılır (gönderimler yine simülasyondur).
  db.$client
    .prepare("update whatsapp_baglantilari set webhook_dogrulama_tarihi = ?, son_imzali_durum_tarihi = ? where tenant_id = ?")
    .run(Date.now(), Date.now(), ctx.tenantId);
  api.testModuDegistir(ctx, numara, false);
  const sablonlar = sablonlariListele(ctx);
  const tanitim = sablonlar.find((s) => s.ad === "demo_tanitim");
  if (sablonlar.length !== 2 || !tanitim) throw new Error(`Demo şablonları beklenmiyor: ${sablonlar.map((s) => s.ad).join(", ")}`);

  // --- 6 sohbet ---
  let n = 0;
  for (const s of SOHBETLER) {
    for (const m of s.mesajlar) {
      const zaman = new Date(Date.now() - m.saatOnce * 3600_000);
      const wamid = `${DEMO_KIMLIK_ONEKI}ORNEK${String(++n).padStart(4, "0")}`;
      const leadId = kayitlar[s.kayit].id;
      if (m.yon === "gelen") {
        gelenMesajYaz(ctx, { baglantiId: numara, leadId, wamid, tur: "text", metin: m.metin, medyaId: null, metaZamani: zaman }, zaman);
      } else {
        gidenMesajYaz(
          ctx,
          { baglantiId: numara, leadId, kaynak: "temsilci", tur: "text", metin: m.metin, wamid, gonderenKullanici: yoneticiId, teslimDurumu: "gonderildi", ilkDurum: "acik" },
          zaman,
        );
      }
    }
  }

  // --- Kampanyalar: 1 gönderilmiş (demo), 1 taslak (2 hafta sonraya zamanlanmış; o gün gelmeden gönderilmez) ---
  const eslem = { "body:1": { kaynak: "isletme_adi" as const, yedek: "Değerli müşterimiz" } };
  const gonderilen = kampanyaBaslat(ctx, {
    kanal: "whatsapp_api",
    ad: "Otel ve havlu müşterilerine kasım indirimi",
    // "havlu" etiketli 4 kayıt: 2si izinli (gönderilir; sohbetleri zaten var), 2si izinsiz (hariç kalır: kurallar görünsün).
    filtre: { etiket: "havlu" },
    testModu: false,
    baglantiId: numara,
    sablonId: tanitim.id,
    degiskenEslem: eslem,
  });
  const tur = await isciTuru({ parti: 100, whatsappAralikMs: 0 });
  const taslak = kampanyaBaslat(ctx, {
    kanal: "whatsapp_api",
    ad: "Yılbaşı kampanyası (taslak)",
    filtre: { etiket: "ceyiz" },
    testModu: false,
    baglantiId: numara,
    sablonId: tanitim.id,
    degiskenEslem: eslem,
    planlananTarih: new Date(Date.now() + 14 * 24 * 3600_000).toISOString(),
  });

  const toplam = (db.$client.prepare("select count(*) as n from leads where tenant_id = ?").get(ctx.tenantId) as { n: number }).n;
  const sohbet = (db.$client.prepare("select count(*) as n from sohbetler where tenant_id = ?").get(ctx.tenantId) as { n: number }).n;
  db.$client.pragma("wal_checkpoint(TRUNCATE)");
  db.$client.close();

  console.log(`
Demo örnek verisi yüklendi: ${dosya}
  Çalışma alanı : ${DEMO_ALAN_ADI}  (slug: ${slug})
  Kayıt         : ${toplam} (${KAYITLAR.filter((k) => k.wa).length} tanesinde WhatsApp izni)
  Sohbet        : ${sohbet}
  Şablon        : ${sablonlar.map((s) => s.ad).join(", ")}
  Kampanya      : "${gonderilen.ad}" (${tur.gonderilen} mesaj gönderildi (demo)), "${taslak.ad}" (zamanlanmış)

Places kotasını düşük tutmak için (birim):  npm run kota -- ${slug} 1000

Giriş bilgileri (BU ÇIKTIDAN SONRA BİR DAHA GÖSTERİLMEZ; güvenli bir yere kaydedin):
  Yönetici : ${hesaplar.yonetici.eposta}   şifre: ${hesaplar.yonetici.parola}
  Üye      : ${hesaplar.uye.eposta}         şifre: ${hesaplar.uye.parola}
`);
}

calistir().catch((hata) => {
  console.error("Demo örnek verisi yüklenemedi:", hata instanceof Error ? hata.message : hata);
  process.exit(1);
});
