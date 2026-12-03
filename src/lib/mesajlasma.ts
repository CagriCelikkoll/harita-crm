// Mesajlaşma (kampanya, kuyruk, ret) sabitleri. İstemci ve sunucuda ortak; veritabanına bağımlılığı yoktur.

/** 'tacir_esnaf': işletme (Places'tan gelen kayıtların varsayılanı). 'bireysel': yalnızca açık onayla. */
export const ALICI_TURLERI = ["tacir_esnaf", "bireysel"] as const;
/** Sağlayıcı (MessageProvider) kanalları: e-posta ve SMS. Yarı otomatik WhatsApp listesi kuyruğa girmez. */
export const KANALLAR = ["eposta", "sms"] as const;
/** Kampanya ve kuyruk kanalları: sağlayıcı kanalları + WhatsApp Business Platform (Cloud API, onaylı şablon). */
export const KUYRUK_KANALLARI = [...KANALLAR, "whatsapp_api"] as const;
/** duraklatildi: sistem durdurdu (WhatsApp kalite düşük, şablon duraklatıldı, spam sınırı, yetki, Meta hesap kilidi); yönetici devam ettirir. */
export const KAMPANYA_DURUMLARI = ["zamanlandi", "calisiyor", "duraklatildi", "tamamlandi", "iptal"] as const;
export const MESAJ_DURUMLARI = ["kuyrukta", "gonderiliyor", "gonderildi", "basarisiz", "haric", "iptal"] as const;
/** Alıcı kurallarının hariç tutma nedenleri (aliciDegerlendir). */
export const HARIC_NEDENLERI = [
  "ret",
  "engel",
  "iletisim_yok",
  "bireysel_izinsiz",
  "cep_degil",
  "ilgilenmiyor",
  // WhatsApp (Cloud API)
  "whatsapp_izni_yok",
  "iys_beyani_yok",
  "whatsapp_yok",
  "test_modu",
  "degisken_bos",
] as const;
/** wa_kimlik: WhatsApp işletmeye özel kullanıcı kimliği (BSUID); telefonu bilinmeyen WhatsApp kişisi için. */
export const ENGEL_TURLERI = ["eposta", "telefon", "wa_kimlik"] as const;
// kayit_silme (0037): kalıcı silinen RET / engelli kaydın ya da "numara engelde kalsın" seçilen kişinin adresi (kimliksiz).
export const ENGEL_KAYNAKLARI = ["abonelik", "kayit_ret", "sms_ret", "iys_ret", "whatsapp_ret", "kayit_silme"] as const;

/** Kanal bazlı WhatsApp (Cloud API) izni. Genel ileti izninden (ileti_izni) ayrıdır; ikisinden biri 'ret' ise gönderilmez. */
export const WHATSAPP_IZINLERI = ["yok", "var", "ret"] as const;
/** whatsapp_sohbeti: kişi gelen kutusundaki sohbette pazarlama iletisi istedi; temsilci sohbet ekranından kaydetti. */
// mevcut_musteri / siparis / diger: Kayıtlar > toplu "WhatsApp iznini kaydet" (diger açıklama ister; açıklama izin_notu).
export const WHATSAPP_IZIN_KAYNAKLARI = [
  "form",
  "sozlesme",
  "sozlu",
  "kendisi_yazdi",
  "reklam",
  "whatsapp_sohbeti",
  "mevcut_musteri",
  "siparis",
  "diger",
  // Gelen kutusu "Şablon gönder" (yönlendirilen numara): zorunlu seçim; musteri_yonlendirdi yalnızca tacir/esnafta.
  "dogrudan_izin",
  "musteri_yonlendirdi",
] as const;
/** Gelen kutusu "Şablon gönder" (tek alıcılı kampanya): kullanıcı başına günlük (İstanbul günü) en fazla bu kadar. */
export const TEKIL_GUNLUK_SINIR = 20;
export const TEKIL_SINIR_DOLDU = `Bugünkü tekil şablon gönderim sınırınız doldu (kullanıcı başına günde ${TEKIL_GUNLUK_SINIR}); yarın yeniden deneyin.`;
/** Yönlendirilen numaraya şablon gönderiminde seçilen izin kaynağı (yalnızca bu akış yazar). */
export const YONLENDIRME_IZIN_KAYNAKLARI = ["dogrudan_izin", "musteri_yonlendirdi"] as const;
/** Toplu "WhatsApp iznini kaydet"te seçilebilen kaynaklar (reklam ve kişinin kendisinin yazması sistemden gelir). */
export const TOPLU_IZIN_KAYNAKLARI = ["mevcut_musteri", "siparis", "form", "sozlesme", "sozlu", "diger"] as const;

export type AliciTuru = (typeof ALICI_TURLERI)[number];
export type WhatsappIzni = (typeof WHATSAPP_IZINLERI)[number];
export type WhatsappIzinKaynagi = (typeof WHATSAPP_IZIN_KAYNAKLARI)[number];
export type YonlendirmeIzinKaynagi = (typeof YONLENDIRME_IZIN_KAYNAKLARI)[number];
/** "Müşteri yönlendirdi" yalnızca tacir/esnaf alıcıda seçilebilir; bireyselde kişinin kendi izni gerekir. */
export const yonlendirmeIzniSecilebilir = (kaynak: YonlendirmeIzinKaynagi, aliciTuru: AliciTuru | null | undefined): boolean =>
  kaynak === "dogrudan_izin" ? Boolean(aliciTuru) : aliciTuru === "tacir_esnaf";
/** Kayıt ekranı ve içe aktarmada seçilmez: yalnızca gelen kutusundaki yönlendirme akışı yazar. */
export const yonlendirmeKaynagiMi = (k: string | null | undefined) => (YONLENDIRME_IZIN_KAYNAKLARI as readonly string[]).includes(k ?? "");
export type Kanal = (typeof KANALLAR)[number];
export type KuyrukKanali = (typeof KUYRUK_KANALLARI)[number];
export type KampanyaDurumu = (typeof KAMPANYA_DURUMLARI)[number];
export type MesajDurumu = (typeof MESAJ_DURUMLARI)[number];
export type HaricNedeni = (typeof HARIC_NEDENLERI)[number];
export type EngelTuru = (typeof ENGEL_TURLERI)[number];
export type EngelKaynagi = (typeof ENGEL_KAYNAKLARI)[number];

export const ALICI_TURU_ADLARI: Record<AliciTuru, string> = {
  tacir_esnaf: "Tacir / esnaf",
  bireysel: "Bireysel",
};

/** Kişi eklerken / içe aktarırken alıcı türü seçimi (varsayılan yoktur; kullanıcı seçmek zorundadır). */
export const ALICI_TURU_SECIM_ADLARI: Record<AliciTuru, string> = {
  tacir_esnaf: "Tacir/esnaf (işletme)",
  bireysel: "Bireysel (kişi)",
};
export const ALICI_TURU_ACIKLAMASI =
  "Bireysel kişilere ticari ileti göndermek için kişinin onayı ve bu onayın İYS'ye kayıtlı olması ayrıca gerekir.";

/** Gönderim servisi (işçi) bu süreden uzun süredir çalışmıyorsa yöneticiye uyarı gösterilir. */
export const ISCI_UYARI_DAKIKA = 5;

/**
 * Kampanya detayında gönderim servisinin durumu. sonNabiz: işçinin en son çalıştığı an (isci_kilitleri.son_nabiz).
 * Dönüş: gösterilecek metin, uyarı gerekip gerekmediği (5 dakikadan uzun süredir çalışmıyor ya da hiç çalışmadı) ve
 * uyarı varsa yöneticiye gösterilecek açıklama.
 */
export function isciDurumu(sonNabiz: Date | null, simdi: Date): { metin: string; uyari: boolean; yoneticiUyarisi: string | null } {
  const neYapmali = "Sunucuda gönderim servisinin (işçi) çalıştığından emin olun ya da destekle iletişime geçin.";
  if (!sonNabiz) {
    return {
      metin: "Gönderim kuyrukta — gönderim servisi henüz hiç çalışmadı.",
      uyari: true,
      yoneticiUyarisi: `Gönderim servisi çalışmıyor; mesajlar gönderilmeyecek. ${neYapmali}`,
    };
  }
  const dakika = Math.max(0, Math.floor((simdi.getTime() - sonNabiz.getTime()) / 60_000));
  const ne = dakika < 1 ? "az önce" : `en son ${dakika} dakika önce`;
  const uyari = dakika >= ISCI_UYARI_DAKIKA;
  return {
    metin: `Gönderim kuyrukta — gönderim servisi ${ne} çalıştı.`,
    uyari,
    yoneticiUyarisi: uyari
      ? `Gönderim servisi ${ISCI_UYARI_DAKIKA} dakikadan uzun süredir çalışmıyor; mesajlar gönderilmeyecek. ${neYapmali}`
      : null,
  };
}

/** Ret onay penceresinin metni; ret isteği onaysız gönderilemez (API'ler retOnayi: true ister). */
export const RET_ONAY_METNI = "Bu kişiye hiçbir kanaldan ileti gönderilmeyecek ve bu işlem geri alınamaz.";
export const RET_ONAYI_GEREKLI = "Ret geri alınamaz; onay penceresinde onaylanmalıdır.";

export const WHATSAPP_IZNI_ADLARI: Record<WhatsappIzni, string> = { yok: "İzin yok", var: "İzin var", ret: "Ret" };

export const WHATSAPP_IZIN_KAYNAK_ADLARI: Record<WhatsappIzinKaynagi, string> = {
  form: "Form",
  sozlesme: "Sözleşme",
  sozlu: "Sözlü",
  kendisi_yazdi: "WhatsApp'tan kendisi yazdı",
  reklam: "Reklam",
  whatsapp_sohbeti: "WhatsApp sohbeti",
  mevcut_musteri: "Mevcut müşteri – WhatsApp yazışması",
  siparis: "Sipariş sırasında numara verdi",
  diger: "Diğer",
  dogrudan_izin: "Kişi doğrudan izin verdi (telefonda/yüz yüze)",
  musteri_yonlendirdi: "Müşteri yönlendirdi (tacir/esnaf)",
};

/** Toplu "WhatsApp iznini kaydet" beyanı: onay penceresinde zorunlu onay kutusu; metin denetim kaydına aynen yazılır. */
export const WHATSAPP_TOPLU_IZIN_BEYANI =
  "Bu kişilerin işletmemizden WhatsApp mesajı almayı kabul ettiğini beyan ederim; beyanın doğruluğundan işletmemiz sorumludur.";

/** Görüşme sonucu (WhatsApp onayı): seçili kayıt sınırı. Pencere bunları 20'şer gösterir. */
export const GORUSME_ONAY_AZAMI = 200;
export const GORUSME_ONAY_SINIRI_METNI = `Görüşme sonucu en fazla ${GORUSME_ONAY_AZAMI} seçili kayıt için girilebilir.`;
/** Kaynak `dogrudan_izin`: kişi telefonda numarayı verdi ve WhatsApp'ı kabul etti. */
export const GORUSME_ONAY_KAYNAGI = "dogrudan_izin" as const satisfies WhatsappIzinKaynagi;
/** Pencerenin altındaki zorunlu beyan; metin denetim kaydına aynen yazılır. İşaretlenmeden hiçbir satır kaydedilmez. */
export const GORUSME_ONAY_BEYANI =
  "İşaretlediğim kişilerle görüştüm; numaralarını bize verdiler ve WhatsApp'tan bilgi almayı kabul ettiler.";

export const KANAL_ADLARI: Record<KuyrukKanali, string> = { eposta: "E-posta", sms: "SMS", whatsapp_api: "WhatsApp (API)" };

export const KAMPANYA_DURUM_ADLARI: Record<KampanyaDurumu, string> = {
  zamanlandi: "Zamanlandı",
  calisiyor: "Gönderiliyor",
  duraklatildi: "Duraklatıldı",
  tamamlandi: "Tamamlandı",
  iptal: "İptal edildi",
};

export const MESAJ_DURUM_ADLARI: Record<MesajDurumu, string> = {
  kuyrukta: "Kuyrukta",
  gonderiliyor: "Gönderiliyor",
  gonderildi: "Gönderildi",
  basarisiz: "Başarısız",
  haric: "Hariç",
  iptal: "İptal",
};

/**
 * Kampanya ayrıntısının Alıcılar süzgeci (adreste ?durum=): mesaj durumları ve WhatsApp'ta mesajın Meta'dan gelen son
 * teslim durumu. "teslim_edildi" yalnızca okunmamışları kapsar (okunan iletinin son durumu "read").
 */
export const TESLIM_SUZGECLERI = { okundu: "read", teslim_edildi: "delivered", teslim_edilemedi: "failed" } as const;
export type TeslimSuzgeci = keyof typeof TESLIM_SUZGECLERI;
export type AliciSuzgeci = MesajDurumu | TeslimSuzgeci;
export const ALICI_SUZGECLERI: readonly AliciSuzgeci[] = [...MESAJ_DURUMLARI, "okundu", "teslim_edildi", "teslim_edilemedi"];
export const TESLIM_SUZGEC_ADLARI: Record<TeslimSuzgeci, string> = {
  okundu: "Okundu",
  teslim_edildi: "Teslim edildi (okunmadı)",
  teslim_edilemedi: "Teslim edilemedi",
};
export const aliciSuzgeciAdi = (s: AliciSuzgeci) => (s in TESLIM_SUZGECLERI ? TESLIM_SUZGEC_ADLARI[s as TeslimSuzgeci] : MESAJ_DURUM_ADLARI[s as MesajDurumu]);
/** Adresteki değer; tanınmıyorsa undefined (süzgeçsiz). */
export const aliciSuzgeciCoz = (v: string | null | undefined): AliciSuzgeci | undefined => ALICI_SUZGECLERI.find((s) => s === v);
export const teslimSuzgeciMi = (s: AliciSuzgeci | undefined): s is TeslimSuzgeci => s !== undefined && s in TESLIM_SUZGECLERI;

export const HARIC_NEDEN_ADLARI: Record<HaricNedeni, string> = {
  ret: "İleti reddi",
  engel: "Engel listesinde",
  iletisim_yok: "İletişim bilgisi yok",
  bireysel_izinsiz: "Bireysel ve onay yok",
  cep_degil: "Cep telefonu değil",
  ilgilenmiyor: "İlgilenilmiyor olarak işaretli",
  whatsapp_izni_yok: "WhatsApp izni yok",
  iys_beyani_yok: "Bireysel; İYS beyanı yok",
  whatsapp_yok: "Numarada WhatsApp yok",
  test_modu: "Test modu: test numarası değil",
  degisken_bos: "Şablon değişkeni boş",
};

/** Kuyrukta bekleyen mesajın bekleme nedeni (hariç değil; koşul sağlanınca gönderilir). */
export const BEKLEME_NEDEN_ADLARI: Record<string, string> = {
  gonderim_saati: "Gönderim saatini bekliyor",
  gunluk_sinir: "Günlük sınır doldu, ertesi güne kaldı",
  kota: "Places kotası bekleniyor",
  gecici_hata: "Geçici hata, yeniden denenecek",
  whatsapp_limit: "Meta mesajlaşma limiti (bu uygulamanın payı) doldu, ertesi güne kaldı",
};

/** WhatsApp kampanyasının duraklatılma nedenleri. */
export const DURAKLATMA_NEDEN_ADLARI: Record<string, string> = {
  kalite_dusuk:
    "Numaranın kalite puanı düşük (kırmızı). Yönetici, riskleri onaylayarak kalan alıcı 50'yi aşmıyorsa devam ettirebilir.",
  sablon_kullanilamaz: "Şablon artık kullanılamıyor (duraklatıldı, devre dışı ya da silindi).",
  sablon_baska_waba:
    "Şablon, gönderen numaranın WhatsApp hesabına (WABA) ait değil (numara ya da WABA değişmiş). Kampanyayı iptal edip bu numaranın şablonlarından biriyle yeniden oluşturun.",
  spam_siniri: "Meta bu numaradan gönderimi kısıtladı (spam sınırı). Kaliteyi WhatsApp Manager'da kontrol edin.",
  yetki: "Meta erişimi reddetti; Ayarlar'da erişim anahtarını kontrol edin.",
  baglanti_yok: "WhatsApp Business bağlantısı tanımlı değil.",
  numara_kayitsiz:
    "Numara Meta Cloud API'ye kayıtlı değil (Meta 133010). WhatsApp Manager'da numarayı doğrulayıp kaydedin (register + 6 haneli PIN), Ayarlar'da \"Bağlantıyı test et\", sonra yönetici devam ettirebilir.",
  gorsel_hatasi:
    "Kampanya görseli Meta'ya yüklenemedi ya da Meta görseli işleyemedi (ayrıntı: Ayarlar → WhatsApp → numaranın \"Son hata\" satırı). Sorun giderilince yönetici devam ettirebilir; görsel yeniden yüklenir.",
  gorsel_yok: "Kampanya görselinin dosyası bulunamadı ya da bozulmuş. Kampanyayı iptal edip görseli yeniden yükleyerek yeni kampanya oluşturun.",
  meta_hesap_kilitli:
    "Meta WhatsApp hesabınızı kilitledi. Kilit kalkınca Ayarlar'da \"Bağlantıyı test et\", sonra yönetici devam ettirebilir.",
  meta_odeme_sorunu:
    "Meta WhatsApp hesabınızda ödeme sorunu var. Sorun giderilince Ayarlar'da \"Bağlantıyı test et\", sonra yönetici devam ettirebilir.",
};

/** Yer tutucu: kaydın kullanıcı tarafından girilen işletme adı. Places içeriği ASLA kullanılmaz. */
export const ISLETME_YER_TUTUCUSU = "{isletme}";

export const VARSAYILAN_GUNLUK_SINIR: Record<KuyrukKanali, number> = { eposta: 300, sms: 200, whatsapp_api: 1000 };
/** Varsayılan gönderim penceresi, İstanbul saatiyle gece yarısından itibaren dakika: 09:00–20:00. */
export const VARSAYILAN_GONDERIM_BASLANGIC_DK = 9 * 60;
export const VARSAYILAN_GONDERIM_BITIS_DK = 20 * 60;
/** Geçici hatada en fazla deneme sayısı ve denemeler arası bekleme (dakika). */
export const AZAMI_DENEME = 3;
export const YENIDEN_DENEME_DK = [1, 5, 15] as const;
/** Bu süreden uzun "gönderiliyor" kalan mesaj (işçi çöktü) "belirsiz" sayılır ve yeniden denenmez. */
export const BELIRSIZ_MESAJ_DAKIKA = 10;
/** Test gönderimi (e-posta/SMS) kiracı başına saatlik üst sınır. */
export const TEST_GONDERIM_SAATLIK_SINIR = 5;
/** Tek kampanyada en fazla alıcı. */
export const KAMPANYA_AZAMI_ALICI = 5000;
export const SMTP_IZINLI_PORTLAR = [25, 465, 587, 2525] as const;

export const ZORUNLU_ONAY_METNI =
  "Ticari elektronik ileti gönderimlerinde İYS kaydı ve 6563 sayılı Kanun kapsamındaki yükümlülüklerin sorumluluğu çalışma alanımıza aittir.";

/**
 * Çalışma alanı düzeyinde "İYS kontrolü" (ileti_ayarlari.iys_kontrolu, varsayılan açık). Kapalıyken WhatsApp kampanya
 * ve şablon gönderiminde bireysel alıcı için İYS beyanı ARANMAZ; WhatsApp izni (opt-in), ret / engel listesi, test
 * modu, gönderim saati ve limitler aynen uygulanır. Yalnızca yönetici değiştirir; kapatmak bu beyanın onayını ister ve
 * her değişiklik denetim kaydına yazılır.
 */
export const IYS_KAPATMA_ONAY_METNI = "Ticari elektronik iletiler için İYS kaydı ve alıcı onaylarından işletmemiz sorumludur.";
export const IYS_KAPALI_UYARISI = "İYS kontrolü kapalı; yasal sorumluluk işletmenizdedir.";

/**
 * Kayıt ayrıntısında bireysel kişinin WhatsApp izni satırına eklenen İYS durumu. Çalışma alanında İYS kontrolü
 * kapalıysa İYS beyanı aranmadığından "beyan yok" uyarısı geçersizdir: yalnızca nötr not.
 */
export const iysDurumMetni = (iysKontrolu: boolean, iysBeyani: boolean) =>
  !iysKontrolu
    ? " · İYS kontrolü kapalı"
    : iysBeyani
      ? " · İYS beyanı var"
      : " · İYS beyanı yok (kampanyaya yalnızca test modunda, test numarasıysa girer)";
/** Denetim kaydının olay adı. */
export const DENETIM_IYS_KONTROLU = "iys_kontrolu";

export const dakikadanSaate = (dk: number) =>
  `${String(Math.floor(dk / 60)).padStart(2, "0")}:${String(dk % 60).padStart(2, "0")}`;

/**
 * Gönderim penceresinin saat girdileri. Saat girdisi "24:00"ü gösteremez; bitişteki gün sonu (24 × 60 dakika)
 * girdide "00:00" olarak görünür ve bitişte girilen "00:00" gün sonu sayılır (başlangıçta 00:00 gece yarısıdır).
 */
export function pencereSaati(dk: number, alan: "baslangic" | "bitis"): string {
  return alan === "bitis" && dk === 24 * 60 ? "00:00" : dakikadanSaate(dk);
}

export function pencereDakikasi(saat: string, alan: "baslangic" | "bitis"): number {
  const [h, m] = saat.split(":").map(Number);
  const dk = h * 60 + m;
  return alan === "bitis" && dk === 0 ? 24 * 60 : dk;
}

// --- WhatsApp günlük liste (yarı otomatik: hazırlık uygulamada, gönderim kullanıcıda) ---
export const WHATSAPP_DURUMLARI = ["bekliyor", "gonderildi", "atlandi", "ret", "otomatik_atlandi"] as const;
export type WhatsappDurumu = (typeof WHATSAPP_DURUMLARI)[number];
export const WHATSAPP_DURUM_ADLARI: Record<WhatsappDurumu, string> = {
  bekliyor: "Sırada",
  gonderildi: "Gönderildi",
  atlandi: "Atlandı",
  ret: "Ret istedi",
  otomatik_atlandi: "Otomatik atlandı",
};
/** Kullanıcı başına günlük WhatsApp sınırı: varsayılan 30, çalışma alanı en fazla 50'ye çıkarabilir. */
export const WHATSAPP_VARSAYILAN_GUNLUK = 30;
export const WHATSAPP_AZAMI_GUNLUK = 50;

/** wa.me bağlantısı: numara yalnızca rakam ve 90 ile başlar; metin encodeURIComponent ile. */
export function waMeBaglantisi(normalNumara: string, mesaj: string): string {
  if (!/^90\d{10}$/.test(normalNumara)) throw new Error("Numara 90 ile başlayan 12 haneli olmalı.");
  return `https://wa.me/${normalNumara}?text=${encodeURIComponent(mesaj)}`;
}

/** "WhatsApp'ta aç" yönlendirmesi başarısız olunca listeye / kayda dönüşte gösterilen mesajlar (?wa=<kod>). */
export const WHATSAPP_DONUS_MESAJLARI: Record<string, string> = {
  atlandi: "Kayıt otomatik atlandı",
  sinir_doldu: "Bugünkü WhatsApp sınırınıza ulaştınız; yarın (İstanbul saatiyle) sıfırlanır.",
  kota: "Bu ayki veri kotanız doldu; telefonu kayıtta olmayan işletmelerin numarası alınamıyor.",
  hata: "Numara alınamadı; biraz sonra tekrar deneyin.",
  sablon_yok: "Ayarlar'da WhatsApp mesaj şablonu tanımlı değil.",
  bulunamadi: "Bu liste kaydı bulunamadı ya da sonucu zaten bildirildi.",
  kural: "Bu kayda WhatsApp mesajı gönderilemez",
  capraz: "İstek başka bir siteden geldiği için reddedildi.",
};

/** Yönlendirme başarısız olunca (?wa=<kod>&neden=<neden>) gösterilen metin; bilinmeyen kodda null. */
export function whatsappDonusMetni(kod: string | undefined, neden: string | undefined): string | null {
  if (!kod || !Object.hasOwn(WHATSAPP_DONUS_MESAJLARI, kod)) return null;
  const n = neden && Object.hasOwn(HARIC_NEDEN_ADLARI, neden) ? HARIC_NEDEN_ADLARI[neden as HaricNedeni] : undefined;
  return n ? `${WHATSAPP_DONUS_MESAJLARI[kod]}: ${n}.` : WHATSAPP_DONUS_MESAJLARI[kod];
}
