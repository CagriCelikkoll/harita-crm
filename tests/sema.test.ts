// Şema kontrolü: Google Places saklama kuralı.
// - leads tablosunda Places içeriği (ad, adres, telefon, web sitesi, puan, konum…) tutan sütun yoktur.
// - Uygulama tablolarının TÜM sütunları bu beyaz listededir; yeni sütun eklemek bilinçli bir
//   inceleme gerektirir (Places içeriği mi, kullanıcı verisi mi?).
// - Places konumu yalnızca place_locations'ta, alınma tarihiyle (30 gün kuralı) tutulur.
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";

function sutunlar(tablo: string): string[] {
  return (db.$client.prepare(`pragma table_info(${tablo})`).all() as { name: string }[]).map((s) => s.name).sort();
}

const BEYAZ_LISTE: Record<string, string[]> = {
  tenants: ["id", "ad", "slug", "veri_saklama_gun", "aylik_places_kotasi", "olusturma_tarihi"], // ad = çalışma alanı adı
  memberships: ["user_id", "tenant_id", "rol", "olusturma_tarihi", "gonderim_geri_al" /* 0032: kullanıcı tercihi */, "yoneticilikten_dusme" /* 0040 */],
  invitations: ["id", "tenant_id", "eposta", "rol", "token", "davet_eden", "son_gecerlilik", "kabul_tarihi", "olusturma_tarihi"],
  scans: [
    "id", "tenant_id", "olusturan",
    // merkez: 'harita' = kullanıcının seçtiği nokta (saklanır); 'adres' = Places sonucu (30 gün sonra null)
    "merkez_kaynagi", "merkez_lat", "merkez_lng", "merkez_tarihi", "adres_metni",
    "yaricap_m", "kategori", "arama_metni", // 0034: kullanıcının serbest arama metni (Google içeriği değil)
    "durum", "bulunan_sayisi", "istek_sayisi", "kapsam_tamam", "hata_mesaji",
    "olusturma_tarihi", "baslama_tarihi", "tamamlanma_tarihi",
  ],
  leads: [
    "id", "tenant_id", "place_id", "scan_id", "durum",
    // kaynak: google (yalnızca place_id) | ice_aktarma | elle | meta_reklam (ad ve telefon kullanıcının verisi)
    "kaynak",
    // kullanıcının girdiği veriler:
    "yetkili_adi", "eposta", "ek_telefon", "notlar", "etiketler", "ileti_izni",
    // isletme_adi: kullanıcının elle girdiği ad (kampanyalardaki {isletme}); Places'tan gelen ad YAZILMAZ.
    "isletme_adi", "alici_turu", "inceleme",
    "telefon_e164", // ek_telefon'un normalize hali (kullanıcı verisi); Places telefonu YAZILMAZ
    // 0031, kaynak 'yonlendirme': "Yönlendirme — <yönlendiren>" ve yönlendiren sohbet (kullanıcı verisi, Places değil)
    "kaynak_ayrintisi", "yonlendiren_sohbet_id",
    "olusturma_tarihi", "guncelleme_tarihi",
    "silindi_tarihi", // 0036: çöp kutusu (yumuşak silme); Places içeriği değil
    "kalici_silindi", // 0037: kalıcı silinmiş kaydın izi (kişisel alanlar boş)
  ],
  lead_events: ["id", "tenant_id", "lead_id", "tur", "aciklama", "kullanici_id", "sistem", "tarih"],
  // Kalem sütunları yalnızca birim sayacıdır (Places içeriği değil).
  usage_counters: [
    "tenant_id", "ay", "places_istek_sayisi", "isletme_bilgisi_birim", "iletisim_bilgisi_birim", "tarama_birim", "harita_birim",
  ],
  // Tarama → kayıt eşleşmesi: yalnızca kimlikler.
  tarama_sonuclari: ["tenant_id", "scan_id", "lead_id"],
  place_locations: ["tenant_id", "place_id", "lat", "lng", "alinma_tarihi"],
  // Mesajlaşma: çalışma alanı / kullanıcı verisi. Alıcı adresi kuyrukta tutulmaz; engel listesinde yalnızca özet.
  ileti_ayarlari: [
    "tenant_id", "gonderen_unvani", "iletisim_bilgisi", "iys_no", "sorumluluk_onay_tarihi", "sorumluluk_onaylayan",
    "gonderim_baslangic_dk", "gonderim_bitis_dk", "gunluk_eposta_siniri", "gunluk_sms_siniri", "guncelleme_tarihi",
    "sms_ret_numarasi", "yetkili_telefonu", // çalışma alanının kendi numaraları
    "gunluk_whatsapp_api_siniri",
    "whatsapp_sablonu", "whatsapp_gunluk_sinir",
    "mesaj_saklama_gun", "medya_saklama_gun", "okundu_bildirimi", // gelen kutusu (0020)
    "iys_kontrolu", // 0027
    "dusuk_kalite_saat_siniri", // 0035: düşük kalitede 24 saatte en fazla bir onaylı kampanya
    "otomatik_kapatma_gun", // 0032: gelen kutusu sessiz sohbetleri kapatma
  ],
  // Denetim kaydı (0027): ayar değişikliğinin kim / ne zaman / ne (kullanıcı adı anlık kopya).
  denetim_kayitlari: ["id", "tenant_id", "kullanici_id", "kullanici_adi", "olay", "deger", "aciklama", "tarih"],
  saglayici_ayarlari: ["tenant_id", "kanal", "saglayici", "sifreli_veri", "webhook_ozeti", "guncelleyen", "guncelleme_tarihi"],
  engel_listesi: ["id", "tenant_id", "tur", "ozet", "kaynak", "lead_id", "tarih"],
  gecici_sifreler: ["user_id", "tanimlayan", "tenant_id", "tarih"],
  kampanyalar: [
    "id", "tenant_id", "olusturan", "kanal", "ad", "konu", "sablon", "bos_isim_hitabi", "filtre", "sandbox", "durum",
    "planlanan_tarih", "olusturma_tarihi", "baslama_tarihi", "tamamlanma_tarihi",
    "sablon_id", "degisken_eslem", "duraklatma_nedeni", "baglanti_id", // WhatsApp (Cloud API); baglanti_id: gönderen numara
    // Görselli şablon (0026): görselin medya satırı ve Meta'ya yüklenmiş kimliği (numara, tarih).
    "gorsel_medya_id", "meta_gorsel_id", "meta_gorsel_numarasi", "meta_gorsel_tarihi",
    "tekil", // 0031: tek alıcılı kampanya (gelen kutusu "Şablon gönder")
    // 0033: düşük/orta kalite onayı (kim, işlem, alıcı). Ad anlık kopya; kişi verisi değil.
    "kalite_onay_kalite", "kalite_onay_islemi", "kalite_onaylayan_adi", "kalite_onay_tarihi", "kalite_onay_alici",
  ],
  message_queue: [
    "id", "tenant_id", "kampanya_id", "lead_id", "kanal", "durum", "neden", "hata", "deneme_sayisi", "sonraki_deneme",
    "kilit_zamani", "sayac_gunu", "saglayici_kimligi", "sandbox_icerik", "gonderim_tarihi", "olusturma_tarihi",
    "adres_ozeti", // gönderilen adresin özeti; adresin kendisi (Places telefonu dahil) saklanmaz
    // WhatsApp teslim bildirimi (webhook): durum, hata kodu, ücret kategorisi — ileti içeriği yok.
    "teslim_durumu", "teslim_hata_kodu", "teslim_guncelleme", "ucret_kategorisi", "ucretli",
    "kilit_sahibi", // işçi turunun kimliği
    "gonderen_numara", // çalışma alanının kendi WhatsApp numara kimliği (phone_number_id)
  ],
  // Telefon numarası yok; yalnızca "WhatsApp'ta aç"ta çözülen numaranın özeti.
  whatsapp_listesi: ["id", "tenant_id", "kullanici_id", "gun", "lead_id", "sira", "durum", "neden", "adres_ozeti", "guncelleme_tarihi"],
  gonderim_sayaclari: ["tenant_id", "kanal", "kullanici_id", "donem", "adet"],
  // Kaydın WhatsApp izni ve kanıtı, BSUID, reklam kaynağı. Gelen mesaj METNİ yok.
  whatsapp_kisileri: [
    "tenant_id", "lead_id", "bsuid", "wa_kullanici_adi", "izin", "izin_tarihi", "izin_kaynagi", "izin_notu",
    "izin_ice_aktarma_id", "izin_kaydeden_id", "iys_beyan_tarihi", "whatsapp_yok_tarihi", "reklam_kimligi", "reklam_basligi", "ctwa_clid",
    "reklam_kaynak_url", "reklam_kaynak_turu", "reklam_govde", // 0039: Click-to-WhatsApp referral (müşteri mesajı değil)
    "ilk_reklam_tarihi", // 0040: etiket ve not bir kez; silinirse geri eklenmez
    "pencere_bitis", "olusturma_tarihi", "guncelleme_tarihi",
  ],
  // Çalışma alanının kendi WhatsApp numarası; erişim anahtarı / App Secret / verify token / test numaraları şifreli.
  whatsapp_baglantilari: [
    "id", "ad", "sira", // çoklu numara (0019): kimlik, ekrandaki ad ve sıra
    "tenant_id", "webhook_kimligi", "waba_id", "phone_number_id", "sifreli_veri", "test_modu", "uygulama_payi",
    "webhook_dogrulama_tarihi", "son_imzali_durum_tarihi", "gorunen_numara", "dogrulanmis_ad", "kalite",
    "limit_katmani", "son_kontrol", "son_hata", "sablon_senkron_tarihi", "guncelleyen", "guncelleme_tarihi",
    "numara_dogrulama_tarihi", "hesap_kilidi_kodu", "hesap_kilidi_tarihi",
    "meta_durumu", // 0025: numaranın Meta'daki durumu (status; Meta'dan okunan, Places verisi değil)
  ],
  // Yalnızca tekrar eleme için ileti kimliği; içerik yok, 7 gün sonra silinir.
  whatsapp_gelen_kimlikleri: ["tenant_id", "wamid", "tarih"],
  // Gelen kutusu (0020): müşteri yazışmaları (çalışma alanının verisi; Places içeriği yok). Metin saklama süresi
  // dolunca boşaltılır (icerik_silindi). Ad ve telefon burada değil, kayıttan (leads) okunur.
  sohbetler: [
    "id", "tenant_id", "baglanti_id", "lead_id", "durum", "atanan_kullanici", "son_mesaj_tarihi", "son_gelen_tarihi",
    "okunmamis", "bot_sus_bitis", "surum", "olusturma_tarihi",
    "silindi_tarihi", // 0042: sohbet çöp kutusu; doluysa gelen kutusunda yok, 30 gün sonra kalıcı silinir
    "teklif_istegi_tarihi", // 0032: fiyat teklifi butonu (Meta buton yükü; metin değil)
  ],
  sohbet_mesajlari: [
    "id", "tenant_id", "sohbet_id", "yon", "kaynak", "wamid", "istemci_kimligi", "tur", "metin", "medya_id",
    "icerik_silindi", "gonderen_kullanici", "kampanya_id", "teslim_durumu", "teslim_hata_kodu", "hata_metni", "yanit_wamid", "referral", "meta_zamani", "tarih",
    "surum", "olusturma_tarihi",
  ],
  sohbet_notlari: ["id", "tenant_id", "sohbet_id", "kullanici_id", "metin", "tarih"],
  // Gelen medya: yalnızca Meta'nın medya kimliği, tür, boyut, özet ve diskteki göreli yol (Places verisi yok).
  sohbet_medyalari: [
    "id", "tenant_id", "mesaj_id", "meta_medya_id", "mime", "boyut", "sha256", "meta_sha256", "dosya_adi", "yol",
    "gorsel_imza", // 0041: belge görselinin imzası; eski kayıtta null, ilk okumada doldurulur
    "durum",
    "neden", "deneme", "sonraki_deneme", "indirme_tarihi", "silinme_tarihi", "olusturma_tarihi",
  ],
  gelen_kutusu_surumu: ["tenant_id", "surum"],
  // Hazır cevaplar: ekibin yazdığı yanıt metinleri (kullanıcı verisi); baslik_anahtari benzersizlik içindir.
  hazir_cevaplar: ["id", "tenant_id", "baslik", "baslik_anahtari", "metin", "olusturan", "olusturma_tarihi", "guncelleme_tarihi"],
  // Gelen kutusu bildirimi (Web Push): kullanıcının cihaz aboneliği (push sunucusu adresi ve tarayıcının açık
  // anahtarları; mesaj içeriği yok) ve gönderilecek bildirim kuyruğu (sohbet başına bir satır; WhatsApp profil adı).
  push_abonelikleri: [
    "id", "tenant_id", "user_id", "endpoint", "p256dh", "auth", "cihaz",
    "olusturma_tarihi", "son_kayit_tarihi", "son_basari_tarihi", "ardisik_hata",
  ],
  bildirim_kuyrugu: ["tenant_id", "sohbet_id", "profil_adi", "olusturma_tarihi"],
  // Gönderim işçisi kilidi (kiracı verisi yok).
  isci_kilitleri: ["ad", "sahip", "bitis", "son_nabiz"],
  whatsapp_sablonlari: [
    "id", "tenant_id", "waba_id", "meta_id", "ad", "dil", "kategori", "durum", "parametre_bicimi", "bilesenler", "degiskenler",
    "abonelik_butonu", "destek_nedeni", "kalite", "senkron_tarihi", "baslik_bicimi",
  ],
  // satirlar: içe aktarılan dosyanın satırları (kullanıcı verisi), geçici; tamamlanınca/süresi dolunca silinir.
  ice_aktarmalar: [
    "id", "tenant_id", "kullanici_id", "dosya_adi", "durum", "satirlar", "eslem", "toplam", "eklenen", "guncellenen",
    "hatali", "cakisan", "atlanan", "engelli", "beyan_onay_tarihi", "beyan_surumu", "olusturma_tarihi", "tamamlanma_tarihi",
    // bicim: genel | google; birlesen: Google dosyasında telefona göre birleşen satır sayısı.
    "bicim", "birlesen",
    "geri_alma_tarihi", // 0037
  ],
  // Parti izi (0036): eklenen kayıt ve güncellenen alanların önceki değerleri. Dosya içeriğinin tamamı değil.
  ice_aktarma_degisiklikleri: ["id", "tenant_id", "ice_aktarma_id", "lead_id", "tur", "onceki", "yazilan"],
};

// Places'tan gelebilecek içeriği çağrıştıran sütun adları.
const PLACES_ICERIK_DESENI =
  /(^|_)(display|name|isim|isletme|adres|address|formatted|phone|telefon|website|web|uri|url|puan|rating|review|yorum|lat|lng|latitude|longitude|location|konum|saat|hours|foto|photo)($|_)/;

describe("şema: Places saklama kuralı", () => {
  it("leads tablosunda Places içeriği tutan sütun yok", () => {
    const leads = sutunlar("leads");
    expect(leads).toEqual(BEYAZ_LISTE.leads.slice().sort());
    // Kullanıcının kendi girdiği ek_telefon ve isletme_adi dışında hiçbir sütun Places içeriği desenine uymamalı.
    const supheli = leads.filter(
      (s) => PLACES_ICERIK_DESENI.test(s) && !["ek_telefon", "isletme_adi", "telefon_e164"].includes(s),
    );
    expect(supheli).toEqual([]);
  });

  it("place_id dışında Places kimliği/içeriği yalnızca place_locations'ta ve tarihli tutulur", () => {
    expect(sutunlar("place_locations")).toContain("alinma_tarihi");
  });

  it("uygulama tablolarının tüm sütunları beyaz listede", () => {
    const tablolar = (
      db.$client
        .prepare(
          "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%'",
        )
        .all() as { name: string }[]
    ).map((t) => t.name);
    const authTablolari = ["user", "session", "account", "verification"];
    const uygulamaTablolari = tablolar.filter((t) => !authTablolari.includes(t)).sort();
    expect(uygulamaTablolari).toEqual(Object.keys(BEYAZ_LISTE).sort());
    for (const tablo of uygulamaTablolari) {
      expect(sutunlar(tablo), tablo).toEqual(BEYAZ_LISTE[tablo].slice().sort());
    }
  });
});

describe("şema: kayıt kaynağı ve place_id", () => {
  const tenantId = () => (db.$client.prepare("select id from tenants limit 1").get() as { id: string } | undefined)?.id;
  const ekle = (kaynak: string, placeId: string | null) =>
    db.$client
      .prepare("insert into leads (id, tenant_id, kaynak, place_id) values (?, ?, ?, ?)")
      .run(crypto.randomUUID(), tenantId(), kaynak, placeId);

  it("Google kaydında place_id zorunlu; Google dışı kayıtta place_id olamaz", () => {
    db.$client
      .prepare("insert or ignore into tenants (id, ad, slug) values ('sema-t', 'Şema', 'sema-t')")
      .run();
    expect(() => ekle("google", null)).toThrow(/CHECK/);
    expect(() => ekle("ice_aktarma", "places-x")).toThrow(/CHECK/);
    expect(() => ekle("elle", null)).not.toThrow();
    expect(() => ekle("google", `places-${crypto.randomUUID()}`)).not.toThrow();
  });
});
