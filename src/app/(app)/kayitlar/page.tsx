import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BilgiNotu } from "@/components/arayuz/not";
import { SekmeGrubu } from "@/components/arayuz/sekmeler";
import { Simge } from "@/components/arayuz/simge";
import { SayfaBasligi } from "@/components/sayfa-basligi";
import { AcilirPanel } from "@/components/arayuz/acilir-panel";
import { ListeTercihi } from "@/components/liste-tercihi";
import { etkinSuzgecEtiketleri, etkinSuzgecSayisi, kayitFiltresiCoz, kayitSorgusu } from "@/lib/kayit-filtresi";
import { KAYIT_TERCIH_ALANLARI } from "@/lib/liste-tercihi";
import { sayfaAdresi } from "@/lib/sayfalama";
import { WHATSAPP_IZINLERI, WHATSAPP_IZNI_ADLARI, whatsappDonusMetni } from "@/lib/mesajlasma";
import {
  ILETI_IZINLERI,
  ILETI_IZNI_ADLARI,
  KAYIT_DURUM_ADLARI,
  KAYIT_DURUMLARI,
  KAYIT_GRUP_ADLARI,
  KAYIT_GRUPLARI,
  KAYIT_KAMPANYA_DURUM_ADLARI,
  KAYIT_KAMPANYA_DURUMLARI,
  KAYIT_KAYNAK_ADLARI,
  KAYIT_KAYNAKLARI,
  KAYIT_SAYFA_BOYUTLARI,
  KAYIT_SIRALARI,
  KULLANIM_DOLDU_METNI,
  OTOMATIK_GOSTERIM_SINIRI_METNI,
} from "@/lib/sabitler";
import { pencereAcikMi } from "@/lib/whatsapp-api";
import { sayfaBaglami } from "@/server/oturum";
import { engelliKayitlar } from "@/server/repo/engel-listesi";
import { etiketleriListele, grupSayilari, kayitGetir, kayitlariListele } from "@/server/repo/kayitlar";
import { kotaDurumu } from "@/server/repo/kullanim";
import { whatsappKisileriGetir } from "@/server/repo/whatsapp-kisileri";
import type { TabloSatiri } from "./kayit-tablosu";
import { KayitlarEkrani } from "./kayitlar-ekrani";

export const metadata: Metadata = { title: "Kayıtlar" };

const tek = (d: string | string[] | undefined) => (Array.isArray(d) ? d[0] : d);
/** Gelen adres sorgusunun metni (liste tercihi için). */
const adresSorgusu = (p: Record<string, string | string[] | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) for (const d of Array.isArray(v) ? v : v === undefined ? [] : [v]) s.append(k, d);
  return s.toString();
};

// Kayıtlar (docs/tasarim/Kayitlar.dc.html): sekmeler (İlgilendiklerim / İncelenmemiş / Tümü), arama, Filtreler,
// tablo ve sağda ayrıntı paneli. Bu sunucu sayfası da liste de Places'a GİTMEZ (listede yalnızca kayıtlı ad / yetkili;
// Google ayrıntısı yalnızca bir kaydın ayrıntı paneli açılınca o kayıt için getirilir: detay-paneli.tsx).
export default async function KayitlarSayfasi({ searchParams }: PageProps<"/kayitlar">) {
  const { ctx } = await sayfaBaglami();
  const p = await searchParams;
  const filtre = kayitFiltresiCoz((ad) => tek(p[ad]), "ilgi");
  const seciliId = tek(p.secili);
  const waDonus = whatsappDonusMetni(tek(p.wa), tek(p.neden));

  const liste = kayitlariListele(ctx, filtre);
  // Paylaşılan ?secili= bağlantısı: başka kiracının veya silinmiş kayıt → 404. (Detayın kendisi
  // istemcide /api/kayitlar/[id] ile yüklenir.)
  if (seciliId && !kayitGetir(ctx, seciliId)) notFound();

  const kota = kotaDurumu(ctx);
  const wa = whatsappKisileriGetir(ctx, liste.kayitlar.map((k) => k.id));
  const engelli = engelliKayitlar(ctx, liste.kayitlar);
  const satirlar: TabloSatiri[] = liste.kayitlar.map((k) => ({
    id: k.id,
    durum: k.durum,
    iletiIzni: k.iletiIzni,
    etiketler: k.etiketler,
    isletmeAdi: k.isletmeAdi,
    yetkiliAdi: k.yetkiliAdi,
    ekTelefon: k.ekTelefon,
    guncellemeTarihi: k.guncellemeTarihi.toISOString(),
    kaynak: k.kaynak,
    inceleme: k.inceleme,
    whatsappIzni: wa.get(k.id)?.izin ?? "yok",
    waPencereAcik: pencereAcikMi(wa.get(k.id)?.pencereBitis),
    engelli: engelli.has(k.id),
  }));

  const sayilar = grupSayilari(ctx, filtre); // sekme ve sayfa sayımda yok sayılır
  const etiketler = etiketleriListele(ctx);
  const sorgu = kayitSorgusu(filtre);
  const adres = (s: URLSearchParams) => `/kayitlar${s.size ? `?${s}` : ""}`;
  const sayfaTabani = adres(sorgu);
  const sayfaBaglantisi = (sayfa: number) => sayfaAdresi(sayfaTabani, sayfa);
  // Aralık dışı ya da geçersiz ?sayfa= (0, harf, toplamdan büyük): en yakın geçerli sayfanın adresine geçilir.
  const istenenSayfa = tek(p.sayfa);
  if (istenenSayfa !== undefined && istenenSayfa !== String(liste.sayfa) && !(liste.sayfa === 1 && istenenSayfa === "")) {
    const s = new URLSearchParams(sayfaBaglantisi(liste.sayfa).split("?")[1] ?? "");
    if (seciliId) s.set("secili", seciliId);
    redirect(adres(s));
  }
  const suzgecSayisi = etkinSuzgecSayisi(filtre);
  // Sekme, arama, sıra ve boyut korunur; yalnızca süzgeçler temizlenir.
  const temizAdres = adres(kayitSorgusu({ grup: filtre.grup, arama: filtre.arama, sira: filtre.sira, boyut: filtre.boyut }));
  const etkinSuzgecler = etkinSuzgecEtiketleri(filtre);
  // Arama ve Filtreler formları sekmeyi ve diğer süzgeci korur.
  const gizliAlanlar = (haric: string[]) =>
    [...sorgu.entries()].filter(([k]) => !haric.includes(k)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const secim = "girdi";

  return (
    <>
      <ListeTercihi
        liste="kayitlar"
        tenantId={ctx.tenantId}
        kullaniciId={ctx.userId}
        yol="/kayitlar"
        arama={adresSorgusu(p)}
        alanlar={KAYIT_TERCIH_ALANLARI}
      />
      <SayfaBasligi baslik="Kayıtlar" aciklama="İlgilendiğiniz işletmeler ve kişiler. Bir satıra tıklayınca ayrıntılar sağda açılır.">
        {ctx.rol === "yonetici" && (
          <Link href="/kayitlar/toplu-gecmisi" className="dugme">
            Toplu işlem geçmişi
          </Link>
        )}
        {ctx.rol === "yonetici" && (
          <>
            <Link href="/kayitlar/mukerrer" className="dugme">
              Mükerrerleri bul
            </Link>
            <Link href="/kayitlar/cop-kutusu" className="dugme">
              Çöp kutusu
            </Link>
            {/* Yalnızca yönetici (uç da denetler); her indirme denetim kaydına yazılır. */}
            <AcilirPanel
              dugme="Dışa aktar"
              panelSinifi="absolute right-0 z-20 mt-2 w-[min(320px,calc(100vw-2rem))] rounded-kart border border-kenar bg-white p-4 shadow-yukselti"
            >
              <div className="flex flex-col gap-2 text-sm">
                <a href="/api/kayitlar/disa-aktar/yonetici?tur=tum" download className="text-ana underline">
                  Tüm kayıtlar (CSV)
                </a>
                <a href="/api/kayitlar/disa-aktar/yonetici?tur=ret" download className="text-ana underline">
                  Yalnızca RET olanlar (CSV)
                </a>
                <p className="text-xs text-soluk">
                  Çöptekiler hariç. Google&apos;dan gelen bilgiler dosyada yer almaz; yalnızca place_id. Her indirme denetim kaydına
                  yazılır.
                </p>
              </div>
            </AcilirPanel>
          </>
        )}
        <Link href="/kayitlar/ice-aktar" className="dugme">
          İçe aktar
        </Link>
        <Link href="/kayitlar/yeni" className="dugme-ana">
          Kişi ekle
        </Link>
      </SayfaBasligi>

      {(kota.doldu || kota.uyari) && (
        // Kullanım yalnızca menüde yüzde olarak görünür; burada sayı yazmadan davranış değişikliği açıklanır.
        <BilgiNotu ton={kota.doldu ? "tehlike" : "uyari"} uyariRolu className="mb-4">
          {kota.doldu ? KULLANIM_DOLDU_METNI : OTOMATIK_GOSTERIM_SINIRI_METNI}
        </BilgiNotu>
      )}

      {waDonus && (
        <BilgiNotu ton="uyari" uyariRolu className="mb-4">
          WhatsApp: {waDonus}
        </BilgiNotu>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <SekmeGrubu
          etiket="Kayıt grubu"
          secili={filtre.grup ?? "tum"}
          secenekler={KAYIT_GRUPLARI.map((g) => ({
            deger: g,
            ad: KAYIT_GRUP_ADLARI[g],
            sayi: sayilar[g],
            href: adres(kayitSorgusu({ ...filtre, sayfa: undefined }, { grup: g })),
          }))}
        />
        <form key={`ara-${sorgu}`} method="get" role="search" className="flex min-w-0 flex-[1_1_240px] gap-2 sm:max-w-[420px]">
          {gizliAlanlar(["q"])}
          <input
            type="search"
            name="q"
            defaultValue={filtre.arama}
            aria-label="Kayıtlarda ara"
            placeholder="Ad, yetkili, e-posta, etiket veya not ara"
            className="girdi"
          />
          <button type="submit" className="dugme">
            Ara
          </button>
        </form>
        <AcilirPanel
          dugme={
            <>
              <Simge ad="filtre" boyut={16} />
              Filtreler{suzgecSayisi > 0 && <span className="rozet ml-1">{suzgecSayisi}</span>}
            </>
          }
          panelSinifi="absolute right-0 z-20 mt-2 w-[min(360px,calc(100vw-2rem))] rounded-kart border border-kenar bg-white p-5 shadow-yukselti"
        >
          <form key={`suzgec-${sorgu}`} method="get" className="flex flex-col gap-3">
            {gizliAlanlar(["durum", "izin", "kaynak", "wa_izin", "etiket", "etiketsiz", "wa_kampanya", "ad"])}
            <label className="etiket">
              Durum
              <select name="durum" defaultValue={filtre.durum ?? ""} className={secim}>
                <option value="">Tümü</option>
                {KAYIT_DURUMLARI.map((d) => (
                  <option key={d} value={d}>
                    {KAYIT_DURUM_ADLARI[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiket">
              İleti izni
              <select name="izin" defaultValue={filtre.iletiIzni ?? ""} className={secim}>
                <option value="">Tümü</option>
                {ILETI_IZINLERI.map((d) => (
                  <option key={d} value={d}>
                    {ILETI_IZNI_ADLARI[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiket">
              Kaynak
              <select name="kaynak" defaultValue={filtre.kaynak ?? ""} className={secim}>
                <option value="">Tümü</option>
                {KAYIT_KAYNAKLARI.map((d) => (
                  <option key={d} value={d}>
                    {KAYIT_KAYNAK_ADLARI[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiket">
              WhatsApp izni
              <select name="wa_izin" defaultValue={filtre.whatsappIzni ?? ""} className={secim}>
                <option value="">Tümü</option>
                {WHATSAPP_IZINLERI.map((d) => (
                  <option key={d} value={d}>
                    {WHATSAPP_IZNI_ADLARI[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="etiket">
              Etiket
              <select name="etiket" defaultValue={filtre.etiket ?? ""} className={secim}>
                <option value="">Tümü</option>
                {etiketler.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="etiketsiz" value="1" defaultChecked={filtre.etiketsiz} className="size-4 accent-ana" />
              Etiket yok (hiç etiketi olmayan kayıtlar)
            </label>
            <label className="etiket">
              Kampanya durumu
              <select name="wa_kampanya" defaultValue={filtre.kampanyaDurumu ?? ""} className={secim}>
                <option value="">Tümü</option>
                {KAYIT_KAMPANYA_DURUMLARI.map((d) => (
                  <option key={d} value={d}>
                    {KAYIT_KAMPANYA_DURUM_ADLARI[d]}
                  </option>
                ))}
              </select>
              <span className="text-xs font-normal text-soluk">
                Meta&apos;nın kabul ettiği WhatsApp kampanya iletileri sayılır (teslim edilemese de); hariç tutulan, Meta&apos;nın
                reddettiği ya da test modundaki alıcılar &quot;almamış&quot; sayılır.
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ad" value="bos" defaultChecked={filtre.adsizGoogle} className="size-4 accent-ana" />
              Yalnızca adını girmediğim Google kayıtları
            </label>
            {/* Panel ekrandan uzunsa içi kayar; Uygula / Temizle panelin altına yapışık kalır. */}
            <div className="sticky -bottom-5 z-10 -mx-5 flex flex-wrap gap-2 border-t border-cizgi bg-white px-5 pt-3 pb-5">
              <button type="submit" className="dugme-ana">
                Uygula
              </button>
              {suzgecSayisi > 0 && (
                <Link href={temizAdres} className="dugme">
                  Temizle
                </Link>
              )}
            </div>
            <a href={`/api/kayitlar/disa-aktar${sorgu.size ? `?${sorgu}` : ""}`} download className="text-sm text-ana underline">
              Bu listeyi CSV olarak indir
            </a>
            {ctx.rol === "yonetici" && (
              <a
                href={`/api/kayitlar/disa-aktar?${new URLSearchParams([...sorgu, ["bicim", "google"]])}`}
                download
                className="text-sm text-ana underline"
              >
                Google Kişiler CSV olarak indir (yalnızca girdiğiniz ad, telefon, e-posta, etiket, not)
              </a>
            )}
            <p className="text-xs text-soluk">
              Arama ve süzgeçler yalnızca sizin girdiğiniz bilgilerde çalışır; Google&apos;dan gelen ad ve adres saklanmadığı için
              aranamaz.
            </p>
          </form>
        </AcilirPanel>
      </div>

      {etkinSuzgecler.length > 0 && (
        // Süzgeçler hatırlandığı için (lib/liste-tercihi) etkin süzgeç her zaman açıkça görünür.
        <p role="status" className="-mt-3 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-uyari-acik px-3 py-2 text-sm text-uyari">
          <span className="font-semibold">Filtre aktif:</span>
          <span>{etkinSuzgecler.join(" · ")}</span>
          <span aria-hidden="true">·</span>
          <Link href={temizAdres} className="font-semibold underline">
            Temizle
          </Link>
        </p>
      )}

      <KayitlarEkrani
        key={sayfaBaglantisi(liste.sayfa)}
        satirlar={satirlar}
        toplam={liste.toplam}
        seciliIlk={seciliId ?? null}
        kullaniciId={ctx.userId}
        sorgu={new URLSearchParams(sayfaBaglantisi(liste.sayfa).split("?")[1] ?? "").toString()}
        sayfa={liste.sayfa}
        sayfaSayisi={liste.sayfaSayisi}
        sayfaTabani={sayfaTabani}
        yonetici={ctx.rol === "yonetici"}
        filtreSorgusu={kayitSorgusu({ ...filtre, sira: undefined, boyut: undefined }).toString()}
        sira={filtre.sira ?? KAYIT_SIRALARI[0]}
        boyut={filtre.boyut ?? KAYIT_SAYFA_BOYUTLARI[0]}
        etiketler={etiketler}
        kotaKalan={kota.kalan}
        bosListe={suzgecSayisi > 0 || filtre.arama ? { temizAdres: adres(kayitSorgusu({ grup: filtre.grup, sira: filtre.sira, boyut: filtre.boyut })) } : null}
      />
    </>
  );
}
