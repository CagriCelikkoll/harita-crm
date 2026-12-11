// npm run istatistik raporu (saf; testler doğrudan çağırır). Veritabanına yalnızca SELECT gönderir; çağıran salt okunur
// açar (salt-okunur-db.ts). Çıktıda kişisel veri yok: isim, telefon, e-posta, mesaj ya da not metni okunmaz; yalnızca
// sayılar, çalışma alanının adı ve WhatsApp şablon adları (Meta'daki şablon kimliği) yazılır.
//
// Tanımlar (README "İstatistik betiği"):
// - Dönem İstanbul takvim günleridir (bitiş günü dahil). Kayıt sayıları kaydın oluşturulma, sohbetler sohbetin açılma,
//   mesajlar mesajın, kampanya mesajları gönderimin, kampanyalar ve taramalar oluşturulmanın tarihine göre süzülür.
// - Çöp kutusundaki kayıtlar ve sohbetler (ve çöpteki kayda ait sohbetler / kampanya mesajları) sayılmaz; ayrıca
//   (dönemden bağımsız) adetleri yazılır. Kalıcı silinmiş kayıtlar da sayılmaz; yalnızca kampanya istatistiğinde
//   kalırlar (uygulamadaki gibi).
// - Kampanya: test modundaki (sandbox) kampanyalar gerçek gönderim olmadığı için mesaj sayımına girmez.
//   Teslim edilen: Meta "delivered" ya da "read". Okunan: "read". Cevap gelen: gönderimden sonraki CEVAP_PENCERESI_GUN
//   gün içinde kişiden gelen kutusuna mesaj gelmiş. RET alan: gönderimden sonra kişinin ya da gönderilen adresin engel
//   listesine girmesi (kalıcı silmeden gelen engel sayılmaz). Oranlar gönderilene göre yüzdedir.
// - İlk yanıt süresi: sohbetteki ilk müşteri mesajı ile ondan sonraki ilk temsilci mesajı arası (yanıtlanmış sohbetlerin
//   ortalaması).
// - Google tarama: bulunan işletme dönemdeki taramaların bulduğu tekil kayıtlar; kayda alınan "İlgilen" denenler;
//   görüşme sonucu girilen durumu "Yeni"den çıkan ya da görüşme sonucuyla izni kaydedilenler; onay alınan görüşme
//   sonucuyla (doğrudan izin) WhatsApp izni "var" olanlar.
import type { Database } from "better-sqlite3";
import { GORUSME_ONAY_KAYNAGI } from "../src/lib/mesajlasma";
import { MESAJ_KAYNAKLARI, type MesajKaynagi } from "../src/lib/gelen-kutusu";
import {
  INCELEME_ADLARI,
  INCELEME_DURUMLARI,
  KAYIT_DURUM_ADLARI,
  KAYIT_DURUMLARI,
  KAYIT_KAYNAK_ADLARI,
  KAYIT_KAYNAKLARI,
  type IncelemeDurumu,
  type KayitDurumu,
  type KayitKaynagi,
} from "../src/lib/sabitler";
import { gunEkle, istanbulAni } from "../src/lib/zaman";

export const CEVAP_PENCERESI_GUN = 7;
const GUN_MS = 86_400_000;
const SONSUZ = 8_640_000_000_000_000;

export const ISTATISTIK_KULLANIMI = "Kullanım: npm run istatistik -- <tenant-slug> [başlangıç YYYY-AA-GG] [bitiş YYYY-AA-GG]";

export type Aralik = { baslangic: string | null; bitis: string | null };

/** "YYYY-AA-GG" ve takvimde var olan bir gün mü (2026-02-30 değil). */
export function gunGecerliMi(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, a, g] = s.split("-").map(Number);
  return new Date(Date.UTC(y, a - 1, g)).toISOString().slice(0, 10) === s;
}

/** Komut satırı: slug, isteğe bağlı başlangıç ve bitiş günü. Yalnızca başlangıç verilirse bitiş yoktur (bugüne kadar). */
export function argumanlariCoz(argv: string[]): { slug: string; aralik: Aralik } | { hata: string } {
  const [slug, baslangic = null, bitis = null, ...fazla] = argv;
  if (!slug || slug.startsWith("-") || fazla.length) return { hata: ISTATISTIK_KULLANIMI };
  for (const g of [baslangic, bitis]) {
    if (g !== null && !gunGecerliMi(g)) return { hata: `Geçersiz tarih: ${g} (YYYY-AA-GG olmalı)\n${ISTATISTIK_KULLANIMI}` };
  }
  if (baslangic && bitis && bitis < baslangic) return { hata: "Bitiş tarihi başlangıçtan önce olamaz." };
  return { slug, aralik: { baslangic, bitis } };
}

/** Yüzde, bir ondalık; payda 0 ise null. */
export const oran = (pay: number, payda: number): number | null => (payda > 0 ? Math.round((pay / payda) * 1000) / 10 : null);

type MesajSayilari = {
  gonderilen: number;
  teslimEdilen: number;
  okunan: number;
  cevapGelen: number;
  retAlan: number;
  /** Gönderilene göre yüzde (payda 0 ise null). */
  oranlar: { teslim: number | null; okunma: number | null; cevap: number | null; ret: number | null };
};

export type Istatistik = {
  calismaAlani: { ad: string; slug: string };
  donem: { baslangic: string | null; bitis: string | null; saatDilimi: "Europe/Istanbul" };
  cop: { kayit: number; sohbet: number };
  kayitlar: {
    toplam: number;
    kaynaklar: Record<KayitKaynagi, number>;
    whatsappIzniOlan: number;
    retVeren: number;
    engelListesindekiAdres: number;
    durumlar: Record<KayitDurumu, number>;
    inceleme: Record<IncelemeDurumu, number>;
    reklamdanGelen: { kaynagiReklam: number; reklamBilgisiOlan: number };
  };
  kampanyalar: {
    sayi: number;
    testModunda: number;
    cevapPenceresiGun: number;
    genel: MesajSayilari;
    sablonlar: ({ sablon: string } & MesajSayilari)[];
  };
  gelenKutusu: {
    sohbet: number;
    musterininBaslattigi: number;
    teklifIlgi: number;
    gelenMesaj: number;
    gidenMesaj: number;
    gidenKaynaga: Record<MesajKaynagi, number>;
    ilkYanit: { yanitlanan: number; yanitsiz: number; ortalamaSn: number | null };
  };
  googleTarama: {
    tarama: number;
    bulunanIsletme: number;
    kaydaAlinan: number;
    gorusmeSonucuGirilen: number;
    onayAlinan: number;
  };
};

const sifirla = <K extends string>(anahtarlar: readonly K[]) => Object.fromEntries(anahtarlar.map((k) => [k, 0])) as Record<K, number>;

function mesajSayilari(s: { gonderilen: number; teslim: number; okunan: number; cevap: number; ret: number }): MesajSayilari {
  return {
    gonderilen: s.gonderilen,
    teslimEdilen: s.teslim,
    okunan: s.okunan,
    cevapGelen: s.cevap,
    retAlan: s.ret,
    oranlar: { teslim: oran(s.teslim, s.gonderilen), okunma: oran(s.okunan, s.gonderilen), cevap: oran(s.cevap, s.gonderilen), ret: oran(s.ret, s.gonderilen) },
  };
}

// Çöpte olmayan, kalıcı silinmemiş kayıt.
const AKTIF_KAYIT = "l.silindi_tarihi is null and l.kalici_silindi = 0";

/** Çalışma alanının istatistikleri. Slug yoksa null. Yalnızca okur. */
export function istatistikRaporu(sqlite: Database, slug: string, aralik: Aralik = { baslangic: null, bitis: null }): Istatistik | null {
  const kiraci = sqlite.prepare("select id, ad from tenants where slug = ?").get(slug) as { id: string; ad: string } | undefined;
  if (!kiraci) return null;
  const p = {
    t: kiraci.id,
    bas: aralik.baslangic ? istanbulAni(aralik.baslangic).getTime() : 0,
    bit: aralik.bitis ? istanbulAni(gunEkle(aralik.bitis, 1)).getTime() : SONSUZ,
    pencere: CEVAP_PENCERESI_GUN * GUN_MS,
    gorusme: GORUSME_ONAY_KAYNAGI,
  };
  const tek = <T>(sorgu: string) => sqlite.prepare(sorgu).get(p) as T;
  const hepsi = <T>(sorgu: string) => sqlite.prepare(sorgu).all(p) as T[];
  const sayi = (sorgu: string) => tek<{ n: number | null }>(sorgu).n ?? 0;
  const donemde = (sutun: string) => `${sutun} >= @bas and ${sutun} < @bit`;

  // --- Kayıtlar (oluşturulma tarihine göre) ---
  const kayitKosulu = `l.tenant_id = @t and ${AKTIF_KAYIT} and ${donemde("l.olusturma_tarihi")}`;
  const grupla = <K extends string>(sutun: string, anahtarlar: readonly K[]) => {
    const sonuc = sifirla(anahtarlar);
    for (const r of hepsi<{ k: K; n: number }>(`select ${sutun} k, count(*) n from leads l where ${kayitKosulu} group by ${sutun}`)) {
      if (r.k in sonuc) sonuc[r.k] = r.n;
    }
    return sonuc;
  };
  const kaynaklar = grupla("l.kaynak", KAYIT_KAYNAKLARI);
  const wk = "left join whatsapp_kisileri w on w.tenant_id = l.tenant_id and w.lead_id = l.id";

  const kayitlar: Istatistik["kayitlar"] = {
    toplam: sayi(`select count(*) n from leads l where ${kayitKosulu}`),
    kaynaklar,
    whatsappIzniOlan: sayi(`select count(*) n from leads l join whatsapp_kisileri w on w.tenant_id = l.tenant_id and w.lead_id = l.id where ${kayitKosulu} and w.izin = 'var' and l.ileti_izni <> 'ret'`),
    retVeren: sayi(`select count(*) n from leads l ${wk} where ${kayitKosulu} and (l.ileti_izni = 'ret' or w.izin = 'ret')`),
    engelListesindekiAdres: sayi(`select count(*) n from engel_listesi e where e.tenant_id = @t and ${donemde("e.tarih")}`),
    durumlar: grupla("l.durum", KAYIT_DURUMLARI),
    inceleme: grupla("l.inceleme", INCELEME_DURUMLARI),
    reklamdanGelen: {
      kaynagiReklam: kaynaklar.meta_reklam,
      reklamBilgisiOlan: sayi(
        `select count(*) n from leads l join whatsapp_kisileri w on w.tenant_id = l.tenant_id and w.lead_id = l.id
         where ${kayitKosulu} and (w.reklam_kimligi is not null or w.ctwa_clid is not null or w.ilk_reklam_tarihi is not null)`,
      ),
    },
  };

  // --- Kampanyalar ---
  // Takma ad sablon_adi: "sablon" kampanyalar.sablon sütunuyla çakışır (GROUP BY sütunu seçerdi).
  const sablonSatirlari = hepsi<{ sablon_adi: string; gonderilen: number; teslim: number; okunan: number; cevap: number; ret: number }>(
    `select
       case when k.kanal = 'whatsapp_api' then coalesce(ws.ad || ' (' || ws.dil || ')', 'WhatsApp (şablon artık yok)')
            when k.kanal = 'eposta' then 'E-posta' else 'SMS' end sablon_adi,
       count(*) gonderilen,
       coalesce(sum(q.teslim_durumu in ('delivered', 'read')), 0) teslim,
       coalesce(sum(q.teslim_durumu = 'read'), 0) okunan,
       coalesce(sum(exists(
         select 1 from sohbet_mesajlari m
         join sohbetler s on s.tenant_id = m.tenant_id and s.id = m.sohbet_id
         where m.tenant_id = q.tenant_id and s.lead_id = q.lead_id and s.silindi_tarihi is null and m.yon = 'gelen'
           and m.tarih >= q.gonderim_tarihi and m.tarih < q.gonderim_tarihi + @pencere)), 0) cevap,
       coalesce(sum(exists(
         select 1 from engel_listesi e
         where e.tenant_id = q.tenant_id and e.kaynak <> 'kayit_silme' and e.tarih >= q.gonderim_tarihi
           and (e.lead_id = q.lead_id or (q.adres_ozeti is not null and e.ozet = q.adres_ozeti)))), 0) ret
     from message_queue q
     join kampanyalar k on k.tenant_id = q.tenant_id and k.id = q.kampanya_id
     join leads l on l.tenant_id = q.tenant_id and l.id = q.lead_id
     left join whatsapp_sablonlari ws on ws.tenant_id = k.tenant_id and ws.id = k.sablon_id
     where q.tenant_id = @t and q.durum = 'gonderildi' and k.sandbox = 0 and q.gonderim_tarihi is not null
       and (l.silindi_tarihi is null or l.kalici_silindi = 1) and ${donemde("q.gonderim_tarihi")}
     group by sablon_adi
     order by gonderilen desc, sablon_adi`,
  );
  const toplamlar = sablonSatirlari.reduce(
    (t, r) => ({ gonderilen: t.gonderilen + r.gonderilen, teslim: t.teslim + r.teslim, okunan: t.okunan + r.okunan, cevap: t.cevap + r.cevap, ret: t.ret + r.ret }),
    { gonderilen: 0, teslim: 0, okunan: 0, cevap: 0, ret: 0 },
  );
  const kampanyaKosulu = `k.tenant_id = @t and ${donemde("k.olusturma_tarihi")}`;
  const kampanyalar: Istatistik["kampanyalar"] = {
    sayi: sayi(`select count(*) n from kampanyalar k where ${kampanyaKosulu} and k.sandbox = 0`),
    testModunda: sayi(`select count(*) n from kampanyalar k where ${kampanyaKosulu} and k.sandbox = 1`),
    cevapPenceresiGun: CEVAP_PENCERESI_GUN,
    genel: mesajSayilari(toplamlar),
    sablonlar: sablonSatirlari.map(({ sablon_adi, ...r }) => ({ sablon: sablon_adi, ...mesajSayilari(r) })),
  };

  // --- Gelen kutusu (çöpte olmayan sohbet, çöpte olmayan kayıt) ---
  const sohbetBirlesimi = `from sohbetler s join leads l on l.tenant_id = s.tenant_id and l.id = s.lead_id`;
  const aktifSohbet = `s.tenant_id = @t and s.silindi_tarihi is null and ${AKTIF_KAYIT}`;
  const sohbetKosulu = `${aktifSohbet} and ${donemde("s.olusturma_tarihi")}`;
  const gidenKaynaga = sifirla(MESAJ_KAYNAKLARI);
  let gelenMesaj = 0;
  for (const r of hepsi<{ yon: string; kaynak: MesajKaynagi; n: number }>(
    `select m.yon, m.kaynak, count(*) n from sohbet_mesajlari m
     join sohbetler s on s.tenant_id = m.tenant_id and s.id = m.sohbet_id
     join leads l on l.tenant_id = s.tenant_id and l.id = s.lead_id
     where ${aktifSohbet} and ${donemde("m.tarih")}
     group by m.yon, m.kaynak`,
  )) {
    if (r.yon === "gelen") gelenMesaj += r.n;
    else if (r.kaynak in gidenKaynaga) gidenKaynaga[r.kaynak] += r.n;
  }
  const yanit = tek<{ gelenli: number; yanitlanan: number; ort: number | null }>(
    `select count(*) gelenli, count(yanit) yanitlanan, avg(yanit - ilk) ort from (
       select g.ilk,
         (select min(m.tarih) from sohbet_mesajlari m
          where m.tenant_id = s.tenant_id and m.sohbet_id = s.id and m.yon = 'giden' and m.kaynak = 'temsilci' and m.tarih >= g.ilk) yanit
       ${sohbetBirlesimi}
       join (select tenant_id, sohbet_id, min(tarih) ilk from sohbet_mesajlari where tenant_id = @t and yon = 'gelen' group by tenant_id, sohbet_id) g
         on g.tenant_id = s.tenant_id and g.sohbet_id = s.id
       where ${sohbetKosulu})`,
  );
  const gelenKutusu: Istatistik["gelenKutusu"] = {
    sohbet: sayi(`select count(*) n ${sohbetBirlesimi} where ${sohbetKosulu}`),
    musterininBaslattigi: sayi(
      `select count(*) n ${sohbetBirlesimi} where ${sohbetKosulu} and (
         select m.yon from sohbet_mesajlari m where m.tenant_id = s.tenant_id and m.sohbet_id = s.id order by m.tarih, m.rowid limit 1) = 'gelen'`,
    ),
    teklifIlgi: sayi(`select count(*) n ${sohbetBirlesimi} where ${aktifSohbet} and s.teklif_istegi_tarihi is not null and ${donemde("s.teklif_istegi_tarihi")}`),
    gelenMesaj,
    gidenMesaj: Object.values(gidenKaynaga).reduce((t, n) => t + n, 0),
    gidenKaynaga,
    ilkYanit: {
      yanitlanan: yanit.yanitlanan,
      yanitsiz: yanit.gelenli - yanit.yanitlanan,
      ortalamaSn: yanit.ort === null ? null : Math.round(yanit.ort / 1000),
    },
  };

  // --- Google tarama ---
  const google = tek<{ bulunan: number; kayda: number | null; gorusme: number | null; onay: number | null }>(
    `with bulunan as (
       select distinct ts.lead_id id from tarama_sonuclari ts
       join scans sc on sc.tenant_id = ts.tenant_id and sc.id = ts.scan_id
       where ts.tenant_id = @t and ${donemde("sc.olusturma_tarihi")})
     select count(*) bulunan,
       sum(l.inceleme = 'ilgileniyor') kayda,
       sum(l.durum <> 'yeni' or coalesce(w.izin_kaynagi = @gorusme, 0)) gorusme,
       sum(coalesce(w.izin = 'var' and w.izin_kaynagi = @gorusme, 0)) onay
     from bulunan b
     join leads l on l.tenant_id = @t and l.id = b.id
     ${wk}
     where ${AKTIF_KAYIT}`,
  );
  const googleTarama: Istatistik["googleTarama"] = {
    tarama: sayi(`select count(*) n from scans sc where sc.tenant_id = @t and ${donemde("sc.olusturma_tarihi")}`),
    bulunanIsletme: google.bulunan,
    kaydaAlinan: google.kayda ?? 0,
    gorusmeSonucuGirilen: google.gorusme ?? 0,
    onayAlinan: google.onay ?? 0,
  };

  // --- Çöp kutusu (dönemden bağımsız, şu an çöpte olan) ---
  const cop = {
    kayit: sayi(`select count(*) n from leads l where l.tenant_id = @t and l.silindi_tarihi is not null and l.kalici_silindi = 0`),
    sohbet: sayi(`select count(*) n from sohbetler s where s.tenant_id = @t and s.silindi_tarihi is not null`),
  };

  return {
    calismaAlani: { ad: kiraci.ad, slug },
    donem: { baslangic: aralik.baslangic, bitis: aralik.bitis, saatDilimi: "Europe/Istanbul" },
    cop,
    kayitlar,
    kampanyalar,
    gelenKutusu,
    googleTarama,
  };
}

// --- Okunur metin ---

const sayiYaz = (n: number) => n.toLocaleString("tr-TR");
const yuzdeYaz = (y: number | null) => (y === null ? "—" : `%${y.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);

/** 45 sn, 12 dk, 3,5 saat, 2,1 gün. */
export function sureYaz(sn: number | null): string {
  if (sn === null) return "—";
  const ondalik = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
  if (sn < 60) return `${sn} sn`;
  if (sn < 2 * 3600) return `${Math.round(sn / 60)} dk`;
  if (sn < 2 * 86_400) return `${ondalik(sn / 3600)} saat`;
  return `${ondalik(sn / 86_400)} gün`;
}

const KAYNAK_ETIKETI: Record<KayitKaynagi, string> = { ...KAYIT_KAYNAK_ADLARI, ice_aktarma: "Excel / CSV içe aktarma" };
const GIDEN_ETIKETI: Record<MesajKaynagi, string> = {
  musteri: "müşteri",
  temsilci: "temsilci",
  bot: "bot",
  kampanya: "kampanya",
  telefon: "telefondan",
  gecmis: "geçmiş aktarım",
};

export function istatistikMetni(r: Istatistik): string[] {
  const satir = (ad: string, n: number, girinti = 2) => `${" ".repeat(girinti)}${ad.padEnd(40 - girinti)}${sayiYaz(n).padStart(9)}`;
  const mesaj = (ad: string, m: MesajSayilari) =>
    `    ${ad}: gönderilen ${sayiYaz(m.gonderilen)} · teslim ${sayiYaz(m.teslimEdilen)} (${yuzdeYaz(m.oranlar.teslim)}) · okunan ${sayiYaz(m.okunan)} (${yuzdeYaz(
      m.oranlar.okunma,
    )}) · cevap ${sayiYaz(m.cevapGelen)} (${yuzdeYaz(m.oranlar.cevap)}) · RET ${sayiYaz(m.retAlan)} (${yuzdeYaz(m.oranlar.ret)})`;
  const donem =
    r.donem.baslangic || r.donem.bitis ? `${r.donem.baslangic ?? "başlangıç"} – ${r.donem.bitis ?? "bugün"} (İstanbul saati, bitiş günü dahil)` : "tümü";
  const k = r.kayitlar;
  const g = r.gelenKutusu;
  const gidenAyrinti = (Object.entries(g.gidenKaynaga) as [MesajKaynagi, number][])
    .filter(([, n]) => n > 0)
    .map(([kaynak, n]) => `${GIDEN_ETIKETI[kaynak]} ${sayiYaz(n)}`)
    .join(", ");
  return [
    `${r.calismaAlani.ad} (${r.calismaAlani.slug}) · istatistikler`,
    `Dönem: ${donem}`,
    `Çöp kutusundakiler sayılmadı: ${sayiYaz(r.cop.kayit)} kayıt, ${sayiYaz(r.cop.sohbet)} sohbet (şu an çöpte).`,
    "",
    "Kayıtlar",
    satir("Toplam kayıt", k.toplam),
    "  Kaynağa göre",
    ...KAYIT_KAYNAKLARI.map((x) => satir(KAYNAK_ETIKETI[x], k.kaynaklar[x], 4)),
    satir("WhatsApp izni olan", k.whatsappIzniOlan),
    satir("RET veren", k.retVeren),
    satir("Engel listesine giren adres", k.engelListesindekiAdres),
    "  Duruma göre",
    ...KAYIT_DURUMLARI.map((x) => satir(KAYIT_DURUM_ADLARI[x], k.durumlar[x], 4)),
    "  İncelemeye göre",
    ...INCELEME_DURUMLARI.map((x) => satir(INCELEME_ADLARI[x], k.inceleme[x], 4)),
    "  Reklamdan gelen",
    satir("Kaynağı reklam", k.reklamdanGelen.kaynagiReklam, 4),
    satir("Reklam bilgisi olan kişi", k.reklamdanGelen.reklamBilgisiOlan, 4),
    "",
    "Kampanyalar",
    satir("Kampanya", r.kampanyalar.sayi),
    satir("Test modunda (sayılmadı)", r.kampanyalar.testModunda),
    `  Mesajlar (oranlar gönderilene göre; cevap: gönderimden sonraki ${r.kampanyalar.cevapPenceresiGun} gün)`,
    mesaj("Tümü", r.kampanyalar.genel),
    ...r.kampanyalar.sablonlar.map((s) => mesaj(s.sablon, s)),
    "",
    "Gelen kutusu",
    satir("Sohbet", g.sohbet),
    satir("Müşterinin başlattığı", g.musterininBaslattigi),
    satir("Teklif / ilgi butonuna basılan", g.teklifIlgi),
    satir("Gelen mesaj", g.gelenMesaj),
    `${satir("Giden mesaj", g.gidenMesaj)}${gidenAyrinti ? `   (${gidenAyrinti})` : ""}`,
    `  Ortalama ilk yanıt süresi: ${sureYaz(g.ilkYanit.ortalamaSn)} (yanıtlanan ${sayiYaz(g.ilkYanit.yanitlanan)} sohbet, yanıtsız ${sayiYaz(g.ilkYanit.yanitsiz)})`,
    "",
    "Google tarama",
    satir("Tarama", r.googleTarama.tarama),
    satir("Bulunan işletme (tekil)", r.googleTarama.bulunanIsletme),
    satir("Kayda alınan (İlgilen)", r.googleTarama.kaydaAlinan),
    satir("Görüşme sonucu girilen", r.googleTarama.gorusmeSonucuGirilen),
    satir("Onay alınan (WhatsApp izni)", r.googleTarama.onayAlinan),
  ];
}
