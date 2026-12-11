// Gelen kutusu (WhatsApp sohbetleri): istemci ve sunucuda ortak sabitler ve tipler. Veritabanına bağımlılığı yoktur.

export const SOHBET_DURUMLARI = ["acik", "kapali"] as const;
export type SohbetDurumu = (typeof SOHBET_DURUMLARI)[number];

export const MESAJ_YONLERI = ["gelen", "giden"] as const;
export type MesajYonu = (typeof MESAJ_YONLERI)[number];

/**
 * Mesajın kaynağı. musteri: kişinin yazdığı; temsilci: gelen kutusundan elle; bot ve telefon (Coexistence yansıması),
 * gecmis (geçmiş içe aktarma) sonraki gruplar için ayrılmıştır; kampanya: işçinin gönderdiği şablon.
 */
export const MESAJ_KAYNAKLARI = ["musteri", "temsilci", "bot", "kampanya", "telefon", "gecmis"] as const;
export type MesajKaynagi = (typeof MESAJ_KAYNAKLARI)[number];

/** Meta'nın ileti türleri (tanınmayan "unsupported" yazılır). */
export const SOHBET_MESAJ_TURLERI = [
  "text",
  "image",
  "video",
  "document",
  "audio",
  "sticker",
  "location",
  "button",
  "interactive",
  "template",
  "reaction",
  "contacts",
  "unsupported",
] as const;
export type SohbetMesajTuru = (typeof SOHBET_MESAJ_TURLERI)[number];
export const sohbetMesajTuru = (t: string | undefined): SohbetMesajTuru =>
  (SOHBET_MESAJ_TURLERI as readonly string[]).includes(t ?? "") ? (t as SohbetMesajTuru) : "unsupported";

/** Medya türleri; hepsi işçi tarafından indirilir (MEDYA_INDIRILEN_TURLER). */
export const MEDYA_TURLERI: readonly SohbetMesajTuru[] = ["image", "video", "document", "audio", "sticker"];

/** İşçinin indirdiği medya türleri ve her birinin en büyük boyutu (WhatsApp'ın kendi sınırları). */
export const MEDYA_AZAMI_BAYT = {
  image: 5 * 1024 * 1024,
  sticker: 1024 * 1024,
  audio: 16 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  document: 100 * 1024 * 1024,
} as const;
export type IndirilenMedyaTuru = keyof typeof MEDYA_AZAMI_BAYT;
export const MEDYA_INDIRILEN_TURLER = Object.keys(MEDYA_AZAMI_BAYT) as IndirilenMedyaTuru[];
export const medyaIndirilir = (t: SohbetMesajTuru): t is IndirilenMedyaTuru => (MEDYA_INDIRILEN_TURLER as string[]).includes(t);

/** Çalışma alanı başına indirilen medyanın toplam üst sınırı; dolunca yeni medya indirilmez. */
export const MEDYA_KOTA_BAYT = 5 * 1024 * 1024 * 1024;

/**
 * bekliyor: işçi indirecek (geçici hatada yeniden dener); indirildi; hata: kalıcı (süre doldu, 404, yetki);
 * alinamadi: deneme hakkı ya da 24 saat doldu, gelen kutusundan yeniden denenebilir; reddedildi: tür, boyut, adres
 * ya da özet kurala uymadı; silindi: saklama süresi doldu.
 */
export const MEDYA_DURUMLARI = ["bekliyor", "indirildi", "hata", "alinamadi", "reddedildi", "silindi"] as const;
export type MedyaDurumu = (typeof MEDYA_DURUMLARI)[number];

/** Alıntı etiketi: "Siz" yalnızca bizim gönderdiğimiz mesajda. Müşterininki adı, yoksa numarası. */
export function alintiEtiketi(yon: MesajYonu | null | undefined, kisi: { ad?: string | null; telefon?: string | null }): string | null {
  if (yon === "giden") return "Siz";
  if (yon !== "gelen") return null;
  const ad = kisi.ad?.trim();
  if (ad && ad !== "İsimsiz kişi") return ad;
  return kisi.telefon?.trim() || "Müşteri";
}

/** Gösterim biçimi: görseller satır içi, ses ve video oynatıcıyla (dosya olarak iner), belge indirme bağlantısıyla. */
export type MedyaGorunumu = "gorsel" | "ses" | "video" | "belge";

const BELGE_GORSEL_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Belge olarak iletilen dosyanın sohbet görünümü (gelen ya da giden). İndirilmiş ve içerik imzası JPEG, PNG ya da
 * WebP ise satır içi görsel; değilse yalnızca indirme bağlantısı (belge).
 */
export function belgeMedyaGorunumu(girdi: { indirildi: boolean; mime: string | null; imzaUyuyor: boolean }): MedyaGorunumu {
  if (girdi.indirildi && girdi.mime !== null && BELGE_GORSEL_MIME.has(girdi.mime) && girdi.imzaUyuyor) return "gorsel";
  return "belge";
}

/**
 * MIME beyaz listesi (Content-Type bu listeden verilir, dosyanın içeriğinden değil). SVG, HTML ve betik içerebilecek
 * hiçbir tür yoktur. Görsel türleri belge olarak gönderilse de görsel olarak gösterilir.
 */
export const MEDYA_MIME_TURLERI: Record<string, { gorunum: MedyaGorunumu; uzanti: string }> = {
  "image/jpeg": { gorunum: "gorsel", uzanti: "jpg" },
  "image/png": { gorunum: "gorsel", uzanti: "png" },
  "image/webp": { gorunum: "gorsel", uzanti: "webp" },
  "audio/ogg": { gorunum: "ses", uzanti: "ogg" },
  "audio/mpeg": { gorunum: "ses", uzanti: "mp3" },
  "audio/mp4": { gorunum: "ses", uzanti: "m4a" },
  "audio/aac": { gorunum: "ses", uzanti: "aac" },
  "audio/amr": { gorunum: "ses", uzanti: "amr" },
  "video/mp4": { gorunum: "video", uzanti: "mp4" },
  "video/3gpp": { gorunum: "video", uzanti: "3gp" },
  "application/pdf": { gorunum: "belge", uzanti: "pdf" },
  "text/plain": { gorunum: "belge", uzanti: "txt" },
  "application/msword": { gorunum: "belge", uzanti: "doc" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { gorunum: "belge", uzanti: "docx" },
  "application/vnd.ms-excel": { gorunum: "belge", uzanti: "xls" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { gorunum: "belge", uzanti: "xlsx" },
  "application/vnd.ms-powerpoint": { gorunum: "belge", uzanti: "ppt" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { gorunum: "belge", uzanti: "pptx" },
};

/** "audio/ogg; codecs=opus" → "audio/ogg"; listede yoksa null. */
export function medyaMimeSadelestir(mime: string | null | undefined): string | null {
  const m = (mime ?? "").split(";")[0].trim().toLowerCase();
  return Object.hasOwn(MEDYA_MIME_TURLERI, m) ? m : null;
}

// --- Giden medya (gelen kutusundan dosya gönderme) ---

/** Gelen kutusundan gönderilebilen medya türleri (Meta ileti türü). */
export type GidenMedyaTuru = "image" | "video" | "document";

const MB_ = 1024 * 1024;
/**
 * WhatsApp Cloud API kuralları: görsel JPEG/PNG ≤ 5 MB; video MP4 / 3GP (H.264 + AAC) ≤ 16 MB; belge ≤ 20 MB (Meta 100 MB
 * kabul eder; sunucunun gövde sınırı 25 MB olduğu için 20 MB). Uzantı → MIME; tür dosyanın içeriğinden ayrıca doğrulanır.
 */
export const GIDEN_MEDYA_KURALLARI: Record<GidenMedyaTuru, { azami: number; ad: string; uzantilar: Record<string, string> }> = {
  image: { azami: 5 * MB_, ad: "Görsel", uzantilar: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" } },
  video: { azami: 16 * MB_, ad: "Video", uzantilar: { mp4: "video/mp4", "3gp": "video/3gpp" } },
  document: {
    azami: 20 * MB_,
    ad: "Belge",
    uzantilar: {
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      txt: "text/plain",
    },
  },
};
/** Bir gönderimde en fazla dosya; açıklamanın (caption) en fazla uzunluğu (Meta: 1024). */
export const EK_AZAMI = 10;
export const ACIKLAMA_AZAMI = 1024;
/** Dosya seçicilerin accept değerleri: telefonda görsel/video seçicisi kamera ve galeriyi önerir. */
export const GORSEL_VIDEO_ACCEPT = "image/jpeg,image/png,video/mp4,video/3gpp,.jpg,.jpeg,.png,.mp4,.3gp";
export const BELGE_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt";
/** Ataş → Belge: belgeler ve "belge olarak" (orijinal, dönüştürülmeden) gönderilecek fotoğraflar. */
export const BELGE_MENUSU_ACCEPT = `${BELGE_ACCEPT},.jpg,.jpeg,.png`;
/**
 * Düzenleyiciye alınacak fotoğrafın en büyük boyutu (tarayıcıda açılır; çıktı JPEG'e çevrilip 5 MB sınırına yeniden
 * bakılır). Daha büyüğü belge olarak gönderilebilir (20 MB).
 */
export const DUZENLEME_GIRDI_AZAMI = 40 * MB_;

export const dosyaUzantisi = (ad: string) => (/\.([A-Za-z0-9]{1,5})$/.exec(ad.trim())?.[1] ?? "").toLowerCase();

/** Uzantının gösterdiği tür ve MIME; desteklenmiyorsa null. */
export function uzantiTuru(ad: string): { tur: GidenMedyaTuru; mime: string } | null {
  const u = dosyaUzantisi(ad);
  for (const tur of Object.keys(GIDEN_MEDYA_KURALLARI) as GidenMedyaTuru[]) {
    const mime = GIDEN_MEDYA_KURALLARI[tur].uzantilar[u];
    if (mime) return { tur, mime };
  }
  return null;
}

export const DESTEKLENMEYEN_DOSYA_METNI =
  "Bu dosya türü gönderilemez. Görsel: JPEG, PNG · Video: MP4, 3GP · Belge: PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT.";

/**
 * Yüklemeden önce (tarayıcıda; sunucu da aynısını uygular): uzantı ve boyut. Hata metni kullanıcıya gösterilir.
 * belgeOlarak: JPEG / PNG belge (document) olarak gider; belge sınırı (20 MB) uygulanır, MIME görselinkidir (içerik
 * imzası sunucuda yine denetlenir). Diğer türlerde etkisizdir.
 */
export function gidenMedyaOnKontrol(
  ad: string,
  boyut: number,
  secenek: { belgeOlarak?: boolean } = {},
): { tamam: true; tur: GidenMedyaTuru; mime: string } | { tamam: false; hata: string } {
  const u = uzantiTuru(ad);
  const t = u && secenek.belgeOlarak && u.tur === "image" ? { tur: "document" as const, mime: u.mime } : u;
  if (!t) return { tamam: false, hata: DESTEKLENMEYEN_DOSYA_METNI };
  if (boyut <= 0) return { tamam: false, hata: "Dosya boş." };
  const k = GIDEN_MEDYA_KURALLARI[t.tur];
  if (boyut > k.azami) return { tamam: false, hata: `${k.ad} en fazla ${k.azami / MB_} MB olabilir (bu dosya ${(boyut / MB_).toFixed(1)} MB).` };
  return { tamam: true, ...t };
}

/** Meta'nın medya hatalarının kullanıcı metni (gönderim yanıtında ya da teslim bildiriminde). */
export function medyaGonderimHataMetni(kod: number | null | undefined): string | null {
  switch (kod) {
    case 131053:
      return "Meta dosyayı işleyemedi (tür, boyut ya da kodlama WhatsApp'a uygun değil). Dosyayı kontrol edip tekrar deneyin.";
    case 131052:
      return "Meta dosyayı indiremedi. Tekrar deneyin.";
    case 131047:
      return "Meta: 24 saatlik pencere kapanmış. Onaylı bir şablon gönderin.";
    case 131026:
      return "Bu kişide WhatsApp yok ya da ileti teslim edilemiyor.";
    default:
      return null;
  }
}

export type MedyaDto = {
  id: string;
  durum: MedyaDurumu;
  gorunum: MedyaGorunumu | null;
  dosyaAdi: string | null;
  boyut: number | null;
  /** Gösterilemiyorsa nedeni (kullanıcıya). */
  neden: string | null;
};

export const MESAJ_TUR_ADLARI: Record<SohbetMesajTuru, string> = {
  text: "Metin",
  image: "Fotoğraf",
  video: "Video",
  document: "Belge",
  audio: "Ses kaydı",
  sticker: "Çıkartma",
  location: "Konum",
  button: "Buton yanıtı",
  interactive: "Seçim yanıtı",
  template: "Şablon",
  reaction: "Tepki",
  contacts: "Kişi kartı",
  unsupported: "Desteklenmeyen ileti",
};

/**
 * Teslim durumu. sent/delivered/read/failed Meta'nın bildirimleridir (yalnızca ileri gider); gonderildi: Meta kabul
 * etti, henüz bildirim yok; belirsiz: istek gitti ama sonucu bilinmiyor (tekrar denenmez).
 */
export const TESLIM_ADLARI: Record<string, string> = {
  gonderildi: "Gönderildi",
  sent: "Gönderildi",
  delivered: "İletildi",
  read: "Okundu",
  failed: "İletilemedi",
  belirsiz: "Gönderilemedi, durum belirsiz",
};

/** Müşteri hizmeti penceresi: kişinin son mesajından itibaren 24 saat (numara başına). */
export const PENCERE_SAAT = 24;
export const PENCERE_MS = PENCERE_SAAT * 3_600_000;

export function pencereBitisi(sonGelen: Date | null | undefined): Date | null {
  return sonGelen ? new Date(sonGelen.getTime() + PENCERE_MS) : null;
}
export function pencereAcik(sonGelen: Date | null | undefined, simdi = new Date()): boolean {
  return Boolean(sonGelen && simdi.getTime() < sonGelen.getTime() + PENCERE_MS);
}

/** Metin yanıtının en fazla uzunluğu (Meta: 4096). */
export const YANIT_AZAMI = 4096;
export const SOHBET_SAYFA_BOYUTU = 50;
export const MESAJ_SAYFA_BOYUTU = 100;
export const NOT_AZAMI = 2000;

export const VARSAYILAN_MESAJ_SAKLAMA_GUN = 365;
export const VARSAYILAN_MEDYA_SAKLAMA_GUN = 90;

export const RET_UYARISI = "RET verdi: yalnızca sorusuna yanıt verin, pazarlama içeriği göndermeyin";

// --- API yanıt tipleri (istemci bileşenleri kullanır) ---

export type SohbetOzetiDto = {
  id: string;
  baglantiId: string;
  numara: string;
  leadId: string;
  ad: string;
  telefon: string | null;
  durum: SohbetDurumu;
  atananKullanici: string | null;
  atananAd: string | null;
  sonMesaj: string | null;
  sonMesajTarihi: string | null;
  sonGelenTarihi: string | null;
  okunmamis: number;
  /** Müşteri teklif / ilgi butonlarından birine bastı (son basış; TEKLIF_ILGI_BUTONLARI). */
  teklifIstegi: string | null;
  /** Kişi RET verdi (kayıt ya da WhatsApp izni). */
  ret: boolean;
  surum: number;
};

export type SohbetMesajiDto = {
  id: string;
  yon: MesajYonu;
  kaynak: MesajKaynagi;
  tur: SohbetMesajTuru;
  metin: string | null;
  /** Metin saklama süresi dolduğu için boşaltıldı. */
  icerikSilindi: boolean;
  /** Fotoğraf, video, belge, ses: indirme durumu. Medyasız iletide null. */
  medya: MedyaDto | null;
  gonderen: string | null;
  kampanyaId: string | null;
  /** Görselli şablonla gönderilen kampanya iletisinde başlık görselinin adresi (balonda küçük resim). */
  sablonGorseli?: string | null;
  teslimDurumu: string | null;
  teslimHataKodu: number | null;
  /** Gönderilemeyen mesajın nedeni (kullanıcıya; ör. Meta medya hatası). */
  hataMetni: string | null;
  /** Gönderilemeyen medya mesajı dosyası duruyor: "Tekrar dene" gösterilir. */
  tekrarDenenebilir: boolean;
  /** Yanıtlanan mesaj (context.message_id): alıntı kutusu. Mesaj bulunamadıysa id null. */
  yanit: { id: string | null; yon: MesajYonu | null; ozet: string } | null;
  tarih: string;
  surum: number;
  /** Demo ortamında simüle edilen gönderim (Meta'ya gitmedi; lib/demo.ts). Yalnızca öyleyse alan bulunur. */
  demo?: true;
};

export type SohbetNotuDto = { id: string; kullanici: string | null; metin: string; tarih: string };

export type SohbetAyrintiDto = SohbetOzetiDto & {
  /** Kişinin izin durumu: var | yok | ret (WhatsApp) ya da kaydın ileti reddi. */
  izin: "var" | "yok" | "ret";
  /** İzin 'var' ise kaynağının adı (ör. "WhatsApp sohbeti"). */
  izinKaynagi: string | null;
  bireysel: boolean;
  /** Bireysel alıcıda izin İYS'ye kaydedildi beyanı. */
  iysBeyani: boolean;
  /** Çalışma alanının İYS kontrolü; kapalıysa İYS beyanı aranmaz ve panelde uyarı gösterilir. */
  iysKontrolu: boolean;
  /** Kayıt Click-to-WhatsApp reklamından açıldı ("Reklamdan yazdı"). */
  reklamdan: boolean;
  /** Sohbetin başındaki reklam bilgisi. url yalnızca http/https ise doludur. */
  reklamKaynagi: { baslik: string | null; url: string | null } | null;
  retVerdi: boolean;
  pencereBitis: string | null;
  testModu: boolean;
  numaraKilitli: string | null;
  /** Sohbetin gönderen (işletme) numarası, yalnızca rakam (hazır cevaptaki wa.me bağlantısı); bilinmiyorsa null. */
  gonderenNumara: string | null;
  /** Kişi başka bir sohbette yönlendirildiyse (kaynak "Yönlendirme"): kaynak metni ve yönlendiren sohbet. */
  yonlendiren: { metin: string; sohbetId: string | null } | null;
};

/** Mesajın kısa hali (liste satırı). */
/** Şablon iletisinin sohbet balonundaki parçaları (lib/whatsapp-api sablonMetni çıktısından). */
export type SablonBalonu = {
  /** Başlıkta görsel / video / belge var ("[Görsel]" …). */
  baslikMedyasi: "Görsel" | "Video" | "Belge" | null;
  /** Metin başlığı (sablonMetni *…* ile yazar; yıldızlar atılmış). */
  baslik: string | null;
  govde: string;
  /** Alt bilgi (sablonMetni _…_ ile yazar; alt çizgiler atılmış). */
  altbilgi: string | null;
  butonlar: string[];
};

const BUTON_SATIRI = /^(\[[^\]\n]+\]\s*)+$/;

/**
 * sablonMetni çıktısını ("[Görsel]\n\n*Başlık*\n\nGövde\n\n_Alt bilgi_\n\n[Buton 1] [Buton 2]") balon parçalarına
 * ayırır. Tanınmayan biçimde metnin tamamı gövde olur (eski / elle yazılmış metinler bozulmaz).
 */
export function sablonParcala(metin: string): SablonBalonu {
  const bloklar = metin.split(/\n{2,}/);
  const sonuc: SablonBalonu = { baslikMedyasi: null, baslik: null, govde: "", altbilgi: null, butonlar: [] };
  const ilk = bloklar[0]?.trim();
  const medya = ilk?.match(/^\[(Görsel|Video|Belge)\]$/);
  if (medya) {
    sonuc.baslikMedyasi = medya[1] as SablonBalonu["baslikMedyasi"];
    bloklar.shift();
  }
  const son = bloklar.at(-1)?.trim();
  if (bloklar.length > 1 && son && BUTON_SATIRI.test(son)) {
    sonuc.butonlar = [...son.matchAll(/\[([^\]\n]+)\]/g)].map((m) => m[1].trim());
    bloklar.pop();
  }
  const altbilgi = bloklar.at(-1)?.trim();
  if (bloklar.length > 1 && altbilgi && /^_[^\n]+_$/.test(altbilgi)) {
    sonuc.altbilgi = altbilgi.slice(1, -1);
    bloklar.pop();
  }
  const baslik = bloklar[0]?.trim();
  if (bloklar.length > 1 && baslik && /^\*[^\n*]+\*$/.test(baslik)) {
    sonuc.baslik = baslik.slice(1, -1);
    bloklar.shift();
  }
  sonuc.govde = bloklar.join("\n\n");
  return sonuc;
}

/** WhatsApp biçim işaretlerini (*kalın*, _italik_, ~üstü çizili~, ```kod```) düz metinden kaldırır (önizleme). */
export const bicimIsaretleriniKaldir = (metin: string) =>
  metin.replace(/```([\s\S]+?)```/g, "$1").replace(/([*_~])(?=\S)([^*_~\n]*?\S)\1/g, "$2");

const kisalt = (s: string) => (s.length > 120 ? `${s.slice(0, 117)}…` : s);

/**
 * Sohbet listesi ve alıntı kutusu için okunur özet: "🖼 Fotoğraf: açıklama", "📎 Belge: dosya.pdf", "🎤 Ses kaydı";
 * şablon iletisinde ham "[Görsel]" / buton satırı yerine gövde ("🖼 " önekiyle, görselliyse).
 */
export function mesajOzeti(m: { tur: SohbetMesajTuru; metin: string | null; icerikSilindi?: boolean; dosyaAdi?: string | null }): string {
  if (m.icerikSilindi) return "(içerik saklama süresi doldu)";
  const aciklama = m.metin?.trim() ? `: ${m.metin.trim()}` : "";
  switch (m.tur) {
    case "image":
      return kisalt(`🖼 Fotoğraf${aciklama}`);
    case "video":
      return kisalt(`🎬 Video${aciklama}`);
    case "document":
      return kisalt(`📎 Belge: ${m.dosyaAdi?.trim() || m.metin?.trim() || "dosya"}`);
    case "audio":
      return "🎤 Ses kaydı";
    case "sticker":
      return "Çıkartma";
    case "location":
      return kisalt(`📍 Konum${aciklama}`);
    case "template": {
      if (!m.metin) return "Şablon";
      const p = sablonParcala(m.metin);
      const govde = bicimIsaretleriniKaldir([p.baslik, p.govde].filter(Boolean).join(" · ")).replace(/\s+/g, " ").trim();
      return kisalt(`${p.baslikMedyasi === "Görsel" ? "🖼 " : p.baslikMedyasi ? "📎 " : ""}${govde || "Şablon"}`);
    }
    default:
      return m.metin ? kisalt(m.metin) : `[${MESAJ_TUR_ADLARI[m.tur]}]`;
  }
}

// --- Liste çipleri (numara / durum / atama süzgecine ek; birlikte kullanılabilir: hepsi VE ile bağlanır) ---

/**
 * okunmamis: okunmamış mesajı var; cevap_bekleyen: müşterinin son mesajından sonra (gönderilemeyen hariç) giden mesaj
 * yok; teklif: müşteri şablondaki teklif / ilgi butonlarından birine bastı (TEKLIF_ILGI_BUTONLARI, Meta'nın buton yükünden);
 * pencere: açık sohbet, 24 saat penceresinin bitmesine PENCERE_UYARI_MS'den az kaldı; ret: kişi RET verdi.
 */
export const SOHBET_CIPLERI = ["okunmamis", "cevap_bekleyen", "teklif", "pencere", "ret"] as const;
export type SohbetCipi = (typeof SOHBET_CIPLERI)[number];
export const SOHBET_CIP_ADLARI: Record<SohbetCipi, string> = {
  okunmamis: "Okunmamış",
  cevap_bekleyen: "Cevap bekleyen",
  teklif: "Teklif / ilgi",
  pencere: "Penceresi kapanmak üzere",
  ret: "RET verenler",
};

/** "Penceresi kapanmak üzere": 24 saat penceresinin bitmesine bundan az kalan açık sohbetler (listede kalan süre rozeti). */
export const PENCERE_UYARI_MS = 3 * 3_600_000;

/** Pencere açıksa kalan süre (ms); kapalıysa ya da hiç yazmadıysa null. */
export function pencereKalanMs(sonGelen: Date | string | null | undefined, simdi: number): number | null {
  if (!sonGelen) return null;
  const kalan = new Date(sonGelen).getTime() + PENCERE_MS - simdi;
  return kalan > 0 ? kalan : null;
}
export const pencereKapanmakUzere = (sonGelen: Date | string | null | undefined, simdi: number) => {
  const k = pencereKalanMs(sonGelen, simdi);
  return k !== null && k < PENCERE_UYARI_MS;
};

/** Kalan süre metni: "14 sa 20 dk", "14 sa", "20 dk" (1 dakikadan az kalsa da "1 dk"). */
export function kalanSureMetni(ms: number): string {
  const dakika = Math.max(1, Math.floor(ms / 60_000));
  const sa = Math.floor(dakika / 60);
  const dk = dakika % 60;
  if (!sa) return `${dk} dk`;
  return dk ? `${sa} sa ${dk} dk` : `${sa} sa`;
}

export const PENCERE_KAPALI_METNI = "Müşteri 24 saattir yazmadı — yalnızca onaylı şablon gönderilebilir";
export const PENCERE_HIC_ACILMADI_METNI = "Müşteri henüz yazmadı — yalnızca onaylı şablon gönderilebilir";
/** Pencere kapalıyken müşteri yazınca (canlı yenileme) sohbet ekranında bir kez. */
export const PENCERE_ACILDI_BILDIRIMI = "Müşteri yazdı: 24 saatlik pencere açıldı, serbest mesaj gönderebilirsiniz.";

export type PencereDurumu = { acik: true; kalanMs: number; metin: string } | { acik: false; kalanMs: null; metin: string };

/**
 * Açık sohbet ekranında her zaman görünen 24 saat penceresi durumu (kişinin bu numaraya son yazdığı andan itibaren).
 * Açık: "Serbest mesaj: 14 sa 20 dk kaldı"; kapalı: PENCERE_KAPALI_METNI (kişi hiç yazmadıysa PENCERE_HIC_ACILMADI_METNI).
 */
export function pencereDurumu(sonGelen: Date | string | null | undefined, simdi: number): PencereDurumu {
  const kalan = pencereKalanMs(sonGelen, simdi);
  if (kalan !== null) return { acik: true, kalanMs: kalan, metin: `Serbest mesaj: ${kalanSureMetni(kalan)} kaldı` };
  return { acik: false, kalanMs: null, metin: sonGelen ? PENCERE_KAPALI_METNI : PENCERE_HIC_ACILMADI_METNI };
}

/** Konuşmayı yeniden başlatmada önerilen şablon kategorisi: Fayda (Utility). */
export const ONERILEN_SABLON_KATEGORISI = "UTILITY";
export const FAYDA_SABLONU_YOK_METNI = "Meta'da bir Fayda şablonu oluşturun (ör. talep_hazir)";
const KATEGORI_SIRASI: Record<string, number> = { UTILITY: 0, MARKETING: 1, AUTHENTICATION: 2 };

/**
 * Pencere kapalıyken gönderilebilecek şablonların sırası: Fayda (Utility) en üstte ve "önerilen", sonra Pazarlama,
 * Doğrulama ve diğerleri; aynı kategoride ada göre. Liste sunucudan yalnızca kullanılabilir şablonlarla gelir.
 */
export function yenidenBaslatmaSablonlari<T extends { ad: string; kategori: string }>(sablonlar: readonly T[]): { sablon: T; onerilen: boolean }[] {
  const sira = (k: string) => KATEGORI_SIRASI[k.toUpperCase()] ?? 3;
  return [...sablonlar]
    .sort((a, b) => sira(a.kategori) - sira(b.kategori) || a.ad.localeCompare(b.ad, "tr"))
    .map((sablon) => ({ sablon, onerilen: sablon.kategori.toUpperCase() === ONERILEN_SABLON_KATEGORISI }));
}

/**
 * "Teklif / ilgi" süzgecine ve rozetine giren buton yükleri (tek yer): fiyat teklifi, katalog, numune, bilgi bırakma. Şablondaki hızlı yanıt butonunda yük verilmediyse
 * Meta yük olarak butonun metnini gönderir; etkileşimli butonda yanıt kimliği (id) kullanılır. Tanıma yalnızca bu yükten
 * yapılır, ekranda görünen metinden (button.text / title) ya da müşterinin yazdığı metinden yapılmaz. Karşılaştırma
 * büyük/küçük harf ve fazla boşluk duyarsız.
 */
export const TEKLIF_ILGI_BUTONLARI = [
  "Fiyat teklifi istiyorum",
  "Fiyat teklifi al",
  "Teklif istiyorum",
  "Fiyat bilgisi istiyorum",
  "Katalog gönderin",
  "Numune istiyorum",
  "Bilgileri yazacağım",
  "fiyat_teklifi",
] as const;

const yukSade = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
const TEKLIF_ILGI_YUKLERI = new Set(TEKLIF_ILGI_BUTONLARI.map(yukSade));
export const teklifIlgiButonuMu = (yuk: string | null | undefined): boolean => Boolean(yuk && TEKLIF_ILGI_YUKLERI.has(yukSade(yuk)));

/** Gelen kutusu liste süzgeci (arama hariç adreste ve liste tercihinde tutulur; lib/liste-tercihi). */
export type GelenKutusuFiltresi = { numara: string; durum: "acik" | "kapali" | ""; atanan: "" | "ben" | "yok"; cipler: SohbetCipi[]; q: string };
export const VARSAYILAN_GELEN_KUTUSU_FILTRESI: GelenKutusuFiltresi = { numara: "", durum: "acik", atanan: "", cipler: [], q: "" };

/** "okunmamis,cevap_bekleyen" → tanınan çipler (SOHBET_CIPLERI sırasıyla, tekrarsız). */
export function ciplerCoz(deger: string | null | undefined): SohbetCipi[] {
  const istenen = new Set((deger ?? "").split(","));
  return SOHBET_CIPLERI.filter((c) => istenen.has(c));
}

/**
 * Adres / tercih biçiminden süzgeç: durum=acik|kapali|tum, atanan=ben|yok, numara=<bağlantı>, cip=<çip,…>. Numara
 * yalnızca çalışma alanında hâlâ varsa ve birden çok numara varsa (sekmeler yalnızca o zaman görünür) uygulanır:
 * görünmeyen bir süzgeç listeyi sessizce daraltmasın.
 */
export function gelenKutusuFiltresiCoz(al: (ad: string) => string | null | undefined, numaralar: readonly string[]): GelenKutusuFiltresi {
  const numara = al("numara") ?? "";
  const durum = al("durum");
  const atanan = al("atanan");
  return {
    numara: numaralar.length > 1 && numaralar.includes(numara) ? numara : "",
    durum: durum === "kapali" ? "kapali" : durum === "tum" ? "" : "acik",
    atanan: atanan === "ben" || atanan === "yok" ? atanan : "",
    cipler: ciplerCoz(al("cip")),
    q: "",
  };
}

/** Süzgecin adres / tercih biçimi (arama hariç). Durum her zaman yazılır: adres hiçbir zaman "tercihsiz" görünmez. */
export function gelenKutusuTercihi(f: GelenKutusuFiltresi): Record<string, string> {
  return {
    ...(f.numara ? { numara: f.numara } : {}),
    durum: f.durum || "tum",
    ...(f.atanan ? { atanan: f.atanan } : {}),
    ...(f.cipler.length ? { cip: f.cipler.join(",") } : {}),
  };
}

// --- Gönderimi geri al, arşiv, silme ---

/** Metin ve medya gönderimi bu kadar bekletilir (tarayıcıda); bu sürede "Geri al" ile Meta'ya hiç gitmez. */
export const GERI_AL_MS = 5000;

/** Otomatik kapatma: bu kadar gün sessiz kalan (hiç mesaj olmayan) açık sohbet günlük bakımda kapanır; null = kapalı. */
export const OTOMATIK_KAPATMA_GUNLERI = [3, 7, 14] as const;
export type OtomatikKapatmaGunu = (typeof OTOMATIK_KAPATMA_GUNLERI)[number];
export const otomatikKapatmaGunuMu = (n: unknown): n is OtomatikKapatmaGunu => (OTOMATIK_KAPATMA_GUNLERI as readonly unknown[]).includes(n);

/** Toplu kapatmada bir istekte en fazla sohbet. */
export const TOPLU_KAPATMA_AZAMI = 200;

/** Sohbet silme onay penceresinin metni (yalnızca yönetici). */
export const SOHBET_SILME_UYARISI =
  "Bu sohbet ve dosyaları yalnızca Harita CRM'den kalıcı olarak silinir; müşterinin telefonundaki mesajlar silinmez.";

/** Silme onayı: kullanıcının yazdığı ad sohbetin adıyla (büyük/küçük harf ve fazla boşluk duyarsız) aynı mı. */
export const silmeOnayiDogruMu = (yazilan: string, ad: string) => {
  const sade = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
  return sade(yazilan) !== "" && sade(yazilan) === sade(ad);
};
