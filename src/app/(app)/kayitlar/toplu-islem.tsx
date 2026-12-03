"use client";
// Kayıtlar listesinde toplu işlem çubuğu (yalnızca yönetici görür; sunucu da 403 verir): seçili kayıt sayısı,
// "filtreye uyan tümünü seç", işlem (etiket ekle / kaldır, alıcı türü, WhatsApp iznini kaydet, görüşme sonucu) ve
// onay penceresi. WhatsApp izninde pencerede izin kaynağı ("Diğer" ise açıklama) ve beyan onay kutusu zorunludur.
// En fazla TOPLU_ISLEM_AZAMI kayıt: fazlası seçiliyse uyarı gösterilir, işlem başlatılamaz (sunucu da 400 verir).
// Görüşme sonucu en fazla 200 seçili kayıt (filtreye uyan tümü değil) ve üye rolüne de açıktır.
// Pencere document.body'ye taşınır (ret-onayi.tsx).
import { useId, useState } from "react";
import { DonerGosterge } from "@/components/arayuz/doner-gosterge";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { Secim } from "@/components/arayuz/secim";
import { apiIstek } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import {
  ALICI_TURLERI,
  ALICI_TURU_ADLARI,
  TOPLU_IZIN_KAYNAKLARI,
  WHATSAPP_IZIN_KAYNAK_ADLARI,
  WHATSAPP_TOPLU_IZIN_BEYANI,
  GORUSME_ONAY_AZAMI,
  GORUSME_ONAY_SINIRI_METNI,
  type AliciTuru,
} from "@/lib/mesajlasma";
import { COP_KUTUSU_GUN, TOPLU_ATLAMA_NEDENLERI, TOPLU_ISLEM_AZAMI, TOPLU_ISLEM_SINIRI_METNI, type TopluAtlamaNedeni } from "@/lib/sabitler";
import type { TopluSonuc } from "@/server/repo/kayitlar";
import { GorusmePenceresi } from "./gorusme-penceresi";
import type { TabloSatiri } from "./kayit-tablosu";

export type TopluSecimGovdesi = { tur: "idler"; idler: string[] } | { tur: "filtre"; sorgu: string; beklenenToplam: number };

type IslemTuru = "etiket_ekle" | "etiket_kaldir" | "alici_turu" | "whatsapp_izni" | "gorusme_onayi" | "sil";
const ISLEM_ADLARI: Record<IslemTuru, string> = {
  etiket_ekle: "Etiket ekle",
  etiket_kaldir: "Etiket kaldır",
  alici_turu: "Alıcı türünü değiştir",
  whatsapp_izni: "WhatsApp iznini kaydet",
  gorusme_onayi: "Görüşme sonucu gir",
  sil: "Sil (çöp kutusuna taşı)",
};
type IzinKaynagi = (typeof TOPLU_IZIN_KAYNAKLARI)[number];

const ATLAMA_ADLARI: Record<TopluAtlamaNedeni, string> = {
  ayni: "zaten aynıydı",
  ret: "RET vermiş",
  engelli: "engel listesinde",
  whatsapp_yok: "numarada WhatsApp yok (Meta bildirdi)",
  meta_reklam: "Meta reklamından gelen bireysel kişi (tek tek, açıklamayla değiştirilir)",
  etiket_siniri: "etiket sınırı (20) dolu",
};

/** "12 kayıt değişti. 3 kayıt atlandı: 2 RET vermiş, 1 engel listesinde." */
export function topluOzetMetni(s: TopluSonuc): string {
  const nedenler = TOPLU_ATLAMA_NEDENLERI.filter((n) => s.atlanan[n] > 0);
  const atlanan = nedenler.reduce((t, n) => t + s.atlanan[n], 0) + s.bulunamayan;
  const parcalar = [
    ...nedenler.map((n) => `${sayiYaz(s.atlanan[n])} ${ATLAMA_ADLARI[n]}`),
    ...(s.bulunamayan ? [`${sayiYaz(s.bulunamayan)} bulunamadı (silinmiş)`] : []),
  ];
  return `${sayiYaz(s.degisen)} kayıt değişti.${atlanan ? ` ${sayiYaz(atlanan)} kayıt atlandı: ${parcalar.join(", ")}.` : ""}`;
}

/** Önizlemede "aynı" nedeninin işleme göre adı. */
const AYNI_ADLARI: Record<IslemTuru, string> = {
  etiket_ekle: "etiket zaten var",
  etiket_kaldir: "etiketi yok",
  alici_turu: "zaten bu türde",
  whatsapp_izni: "zaten izinli",
  gorusme_onayi: "onay verilmedi",
  sil: "zaten silinmiş",
};
const DEGISIM_ADLARI: Record<IslemTuru, (n: string) => string> = {
  etiket_ekle: (n) => `${n} kayda eklenecek`,
  etiket_kaldir: (n) => `${n} kayıttan kaldırılacak`,
  alici_turu: (n) => `${n} kaydın türü değişecek`,
  whatsapp_izni: (n) => `${n} kayda kaydedilecek`,
  gorusme_onayi: (n) => `${n} kayda kaydedilecek`,
  sil: (n) => `${n} kayıt çöp kutusuna taşınacak`,
};

/**
 * Onay penceresinin ön sayımı (sunucuda aynı kurallarla, hiçbir şey yazılmadan):
 * "4 seçili · 3 kayda kaydedilecek, 1 atlanacak: zaten izinli". Birden çok neden varsa sayılarıyla.
 */
export function onizlemeMetni(tur: IslemTuru, secili: number, s: TopluSonuc): string {
  const nedenler = TOPLU_ATLAMA_NEDENLERI.filter((n) => s.atlanan[n] > 0);
  const atlanan = nedenler.reduce((t, n) => t + s.atlanan[n], 0) + s.bulunamayan;
  const ad = (n: TopluAtlamaNedeni) => (n === "ayni" ? AYNI_ADLARI[tur] : ATLAMA_ADLARI[n]);
  const parcalar = [...nedenler.map((n) => ({ ad: ad(n), n: s.atlanan[n] })), ...(s.bulunamayan ? [{ ad: "bulunamadı (silinmiş)", n: s.bulunamayan }] : [])];
  const nedenMetni = parcalar.length === 1 ? parcalar[0].ad : parcalar.map((p) => `${sayiYaz(p.n)} ${p.ad}`).join(", ");
  return `${sayiYaz(secili)} seçili · ${DEGISIM_ADLARI[tur](sayiYaz(s.degisen))}${atlanan ? `, ${sayiYaz(atlanan)} atlanacak: ${nedenMetni}` : ""}.`;
}


export function TopluIslemCubugu(props: {
  /** Seçili kayıt sayısı ("filtreye uyan tümü" seçiliyse filtrenin toplamı). */
  sayi: number;
  tumFiltre: boolean;
  /** "Filtreye uyan tümünü seç" önerilsin mi (filtrede seçilenden fazla kayıt var). */
  tumunuOner: boolean;
  toplam: number;
  etiketler: string[];
  /** Sayfada seçili satırlar (görüşme penceresi). "Filtreye uyan tümü" için boş. */
  kayitlar: TabloSatiri[];
  kotaKalan: number;
  /** Etiket, alıcı türü ve WhatsApp izni yalnızca yöneticiye. Görüşme sonucu üyeye de açık. */
  yonetici: boolean;
  secim: TopluSecimGovdesi;
  onTumFiltreSec: () => void;
  onTemizle: () => void;
  onTamam: (metin: string) => void;
  /** 409: filtreye uyan sayı değişti; liste yenilenir. */
  onSayiDegisti: () => void;
}) {
  const [tur, setTur] = useState<IslemTuru>(props.yonetici ? "etiket_ekle" : "gorusme_onayi");
  const [etiket, setEtiket] = useState("");
  const [aliciTuru, setAliciTuru] = useState<AliciTuru | "">("");
  const [izinKaynagi, setIzinKaynagi] = useState<IzinKaynagi | "">("");
  const [izinAciklamasi, setIzinAciklamasi] = useState("");
  const [beyan, setBeyan] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  // Onay penceresinin ön sayımı (null: istenmedi / alınamadı → yalnızca seçili sayı gösterilir).
  const [onizleme, setOnizleme] = useState<{ durum: "yukleniyor" } | { durum: "tamam"; sonuc: TopluSonuc } | null>(null);
  const [pencereAcik, setPencereAcik] = useState(false);
  const [gorusmeAcik, setGorusmeAcik] = useState(false);
  const [gorusmeNesil, setGorusmeNesil] = useState(0);
  const listeId = useId();
  // Toplu silme: onay penceresinde etkilenen kayıt sayıları; kullanıcı kayıt sayısını aynen yazar.
  const [silAcik, setSilAcik] = useState(false);
  const [silEtki, setSilEtki] = useState<{ kayit: number; kampanyali: number; sohbetli: number; retli: number } | null>(null);
  const [silOnay, setSilOnay] = useState("");

  async function silmeOnizle() {
    setSilEtki(null);
    setSilOnay("");
    setSilAcik(true);
    const y = await apiIstek<{ etki: NonNullable<typeof silEtki> }>("/api/kayitlar/cop", {
      method: "POST",
      govde: { islem: "tasi", secim: props.secim, onizleme: true },
    });
    if (y.ok) return setSilEtki(y.veri.etki);
    setSilAcik(false);
    setHata(y.hata);
    if (y.durum === 409) props.onSayiDegisti();
  }

  async function silmeUygula() {
    if (!silEtki) return;
    setSilAcik(false);
    setGonderiliyor(true);
    setHata(null);
    const y = await apiIstek<{ tasinan: number }>("/api/kayitlar/cop", {
      method: "POST",
      govde: { islem: "tasi", secim: props.secim, onay: Number(silOnay) },
    });
    setGonderiliyor(false);
    if (y.ok) return props.onTamam(`${sayiYaz(y.veri.tasinan)} kayıt çöp kutusuna taşındı.`);
    setHata(y.hata);
    if (y.durum === 409) props.onSayiDegisti();
  }

  // Sunucu ve tek kayıt düzenlemesiyle aynı biçim (trim + küçük harf).
  const temizEtiket = etiket.trim().toLowerCase();
  const sinirAsildi = props.sayi > TOPLU_ISLEM_AZAMI;
  const gorusmeUygun = !props.tumFiltre && props.sayi > 0 && props.sayi <= GORUSME_ONAY_AZAMI;
  const hazir =
    (tur === "gorusme_onayi" ? gorusmeUygun : !sinirAsildi) &&
    (tur === "gorusme_onayi" || tur === "whatsapp_izni" || tur === "sil" ? true : tur === "alici_turu" ? aliciTuru !== "" : temizEtiket.length > 0 && temizEtiket.length <= 40);
  // WhatsApp izni: kaynak, "Diğer" ise açıklama ve beyan onay penceresinde zorunlu.
  const izinHazir = izinKaynagi !== "" && (izinKaynagi !== "diger" || izinAciklamasi.trim().length > 0) && beyan;
  const degisecekYok = onizleme?.durum === "tamam" && onizleme.sonuc.degisen === 0;
  const onaylanabilir = (tur !== "whatsapp_izni" || izinHazir) && !degisecekYok;
  const n = sayiYaz(props.sayi);
  const islemGovdesi = () =>
    tur === "whatsapp_izni"
      ? { tur, kaynak: izinKaynagi, aciklama: izinAciklamasi.trim() || null, beyan }
      : tur === "alici_turu"
        ? { tur, aliciTuru }
        : { tur, etiket: temizEtiket };

  /** Pencere açılınca: kaç kaydın değişeceği / atlanacağı (sunucuda, yazmadan). */
  async function onizlemeAl() {
    setOnizleme({ durum: "yukleniyor" });
    const islem = tur === "whatsapp_izni" ? { tur } : islemGovdesi();
    const y = await apiIstek<{ sonuc: TopluSonuc }>("/api/kayitlar/toplu", { method: "POST", govde: { onizleme: true, secim: props.secim, islem } });
    if (y.ok) return setOnizleme({ durum: "tamam", sonuc: y.veri.sonuc });
    setOnizleme(null);
    if (y.durum === 409) {
      setPencereAcik(false);
      setHata(y.hata);
      props.onSayiDegisti();
    }
  }
  // Ne yapılacağı; kaç kaydın değişeceği / atlanacağı altındaki önizlemede (sunucunun ön sayımı).
  const onayMetni =
    tur === "etiket_ekle"
      ? `"${temizEtiket}" etiketi eklenecek.`
      : tur === "etiket_kaldir"
        ? `"${temizEtiket}" etiketi kaldırılacak.`
        : tur === "whatsapp_izni"
          ? "WhatsApp izni kaydedilecek."
          : `Alıcı türü "${aliciTuru ? ALICI_TURU_ADLARI[aliciTuru] : ""}" olarak değiştirilecek.`;

  async function uygula() {
    if (!onaylanabilir) return;
    setPencereAcik(false);
    setGonderiliyor(true);
    setHata(null);
    const y = await apiIstek<{ sonuc: TopluSonuc }>("/api/kayitlar/toplu", { method: "POST", govde: { secim: props.secim, islem: islemGovdesi() } });
    setGonderiliyor(false);
    if (y.ok) {
      setEtiket("");
      setIzinAciklamasi("");
      setBeyan(false);
      props.onTamam(topluOzetMetni(y.veri.sonuc));
      return;
    }
    setHata(y.hata);
    if (y.durum === 409) props.onSayiDegisti();
  }

  return (
    <div role="region" aria-label="Toplu işlem" className="flex flex-col gap-2 border-b border-cizgi bg-secili-satir px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span className="font-semibold" aria-live="polite">
          {props.tumFiltre ? `Filtreye uyan tüm kayıtlar seçili (${n} kayıt)` : `${n} kayıt seçili`}
        </span>
        {props.yonetici && props.tumunuOner && (
          <Dugme tur="metin" onClick={props.onTumFiltreSec}>
            Filtreye uyan tümünü seç ({sayiYaz(props.toplam)} kayıt)
          </Dugme>
        )}
        <Dugme tur="metin" className="!text-soluk" onClick={props.onTemizle}>
          Seçimi kaldır
        </Dugme>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!hazir || gonderiliyor) return;
          setBeyan(false); // beyan her işlemde yeniden onaylanır
          if (tur === "sil") {
            void silmeOnizle();
            return;
          }
          if (tur === "gorusme_onayi") {
            setGorusmeNesil((n) => n + 1);
            setGorusmeAcik(true);
            return;
          }
          setPencereAcik(true);
          void onizlemeAl();
        }}
      >
        <label className="etiket">
          İşlem
          <Secim value={tur} onChange={(e) => setTur(e.target.value as IslemTuru)}>
            {(props.yonetici ? (Object.keys(ISLEM_ADLARI) as IslemTuru[]) : (["gorusme_onayi"] as const)).map((t) => (
              <option key={t} value={t}>
                {ISLEM_ADLARI[t]}
              </option>
            ))}
          </Secim>
        </label>
        {tur === "whatsapp_izni" || tur === "gorusme_onayi" || tur === "sil" ? null : tur === "alici_turu" ? (
          <label className="etiket">
            Yeni alıcı türü
            <Secim value={aliciTuru} onChange={(e) => setAliciTuru(e.target.value as AliciTuru | "")}>
              <option value="">Seçin</option>
              {ALICI_TURLERI.map((a) => (
                <option key={a} value={a}>
                  {ALICI_TURU_ADLARI[a]}
                </option>
              ))}
            </Secim>
          </label>
        ) : (
          <label className="etiket">
            Etiket
            <input className="girdi" list={listeId} value={etiket} maxLength={40} onChange={(e) => setEtiket(e.target.value)} />
            <datalist id={listeId}>
              {props.etiketler.map((e) => (
                <option key={e} value={e} />
              ))}
            </datalist>
          </label>
        )}
        <Dugme type="submit" tur="ana" disabled={!hazir} yukleniyor={gonderiliyor}>
          Uygula
        </Dugme>
      </form>
      {tur === "alici_turu" && (
        <p className="text-xs text-soluk">RET vermiş ve engel listesindeki kayıtlar atlanır. WhatsApp izni ve ret bilgileri değişmez.</p>
      )}
      {tur === "whatsapp_izni" && (
        <p className="text-xs text-soluk">
          RET vermiş, engel listesinde, ileti reddi olan ve numarasında WhatsApp olmadığı bildirilen kayıtlar atlanır; izni zaten
          kayıtlı olanlara dokunulmaz. İYS beyanı değişmez. Kaynak ve beyan onay penceresinde istenir.
        </p>
      )}
      {tur === "gorusme_onayi" && (
        <p className="text-xs text-soluk">
          Her satırda numara ve “Onay verdi”. Google numarası kayda yazılmaz; yalnızca işaretlenen satırlar ve beyan ile kaydedilir.
          RET vermiş ve engel listesindeki kayıtlar pasiftir. En fazla {GORUSME_ONAY_AZAMI} seçili kayıt.
        </p>
      )}
      {tur === "gorusme_onayi" && !gorusmeUygun && (
        <p role="alert" className="text-sm text-uyari">
          {props.tumFiltre
            ? `Görüşme sonucu, sayfada seçilen kayıtlarda girilir (en fazla ${GORUSME_ONAY_AZAMI}). Filtreye uyan tümü için kullanılamaz.`
            : `${sayiYaz(props.sayi)} kayıt seçili. ${GORUSME_ONAY_SINIRI_METNI}`}
        </p>
      )}
      {tur !== "gorusme_onayi" && sinirAsildi && (
        <p role="alert" className="text-sm text-uyari">
          {sayiYaz(props.sayi)} kayıt seçili. {TOPLU_ISLEM_SINIRI_METNI}
        </p>
      )}
      {hata && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
      <Diyalog
        acik={pencereAcik}
        onKapat={() => setPencereAcik(false)}
        baslik={`Toplu işlem: ${ISLEM_ADLARI[tur]}`}
        eylemler={
          <>
            <Dugme onClick={() => setPencereAcik(false)}>Vazgeç</Dugme>
            <Dugme tur="ana" disabled={!onaylanabilir} onClick={uygula}>
              Onayla
            </Dugme>
          </>
        }
      >
        <p>{onayMetni}</p>
        <p role="status" aria-live="polite" className="rounded-md bg-ic-kutu px-3 py-2 font-medium">
          {onizleme?.durum === "tamam"
            ? onizlemeMetni(tur, props.sayi, onizleme.sonuc)
            : onizleme?.durum === "yukleniyor"
              ? <DonerGosterge boyut={14} etiket="Etkilenecek kayıtlar sayılıyor…" />
              : `${n} seçili.`}
        </p>
        {degisecekYok && <p className="text-uyari">Seçili kayıtlarda değişecek bir şey yok.</p>}
        {tur === "alici_turu" && <p className="text-soluk">RET vermiş ve engel listesindeki kayıtlara dokunulmaz.</p>}
        {tur === "whatsapp_izni" && (
          <>
            <label className="etiket">
              İzin kaynağı
              <Secim required value={izinKaynagi} onChange={(e) => setIzinKaynagi(e.target.value as IzinKaynagi | "")}>
                <option value="">Seçin</option>
                {TOPLU_IZIN_KAYNAKLARI.map((k) => (
                  <option key={k} value={k}>
                    {WHATSAPP_IZIN_KAYNAK_ADLARI[k]}
                  </option>
                ))}
              </Secim>
            </label>
            {izinKaynagi === "diger" && (
              <label className="etiket">
                Açıklama (zorunlu)
                <textarea
                  className="girdi"
                  rows={2}
                  maxLength={500}
                  required
                  value={izinAciklamasi}
                  onChange={(e) => setIzinAciklamasi(e.target.value)}
                />
              </label>
            )}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={beyan} onChange={(e) => setBeyan(e.target.checked)} />
              <span>{WHATSAPP_TOPLU_IZIN_BEYANI}</span>
            </label>
            <p className="text-soluk">
              Her kayda izin tarihi (şimdi), kaynak ve işlemi yapan kullanıcı yazılır; RET vermiş ve engel listesindeki kayıtlar
              atlanır.
            </p>
          </>
        )}
      </Diyalog>
      <Diyalog
        acik={silAcik}
        onKapat={() => setSilAcik(false)}
        baslik="Seçili kayıtlar silinsin mi?"
        eylemler={
          <>
            <Dugme onClick={() => setSilAcik(false)}>Vazgeç</Dugme>
            <Dugme tur="tehlike" disabled={!silEtki || Number(silOnay) !== silEtki.kayit || silEtki.kayit === 0} onClick={silmeUygula}>
              Sil
            </Dugme>
          </>
        }
      >
        {silEtki ? (
          <>
            <p>
              {sayiYaz(silEtki.kayit)} kayıt çöp kutusuna taşınacak. Kayıtlar listelerden, kampanyalardan ve gönderimden çıkar; {COP_KUTUSU_GUN} gün
              içinde Çöp kutusu&apos;ndan geri yüklenebilir, sonra kalıcı silinir.
            </p>
            {(silEtki.kampanyali > 0 || silEtki.sohbetli > 0) && (
              <p className="text-uyari">
                {sayiYaz(silEtki.kampanyali)} kayıt kampanya almış, {sayiYaz(silEtki.sohbetli)} kaydın sohbeti var.
              </p>
            )}
            {silEtki.retli > 0 && (
              <p>
                RET vermiş ya da engel listesindeki {sayiYaz(silEtki.retli)} kaydın numarası kalıcı silmede engel listesinde kalır; aynı
                numaraya yeniden izin yazılamaz.
              </p>
            )}
            <label className="etiket">
              Onaylamak için kayıt sayısını yazın: {silEtki.kayit}
              <input className="girdi" inputMode="numeric" value={silOnay} onChange={(e) => setSilOnay(e.target.value.trim())} />
            </label>
          </>
        ) : (
          <DonerGosterge boyut={14} etiket="Etkilenecek kayıtlar sayılıyor…" />
        )}
      </Diyalog>
      {gorusmeAcik && (
        <GorusmePenceresi
          acik
          nesil={gorusmeNesil}
          kayitlar={props.kayitlar}
          kotaKalan={props.kotaKalan}
          onKapat={() => setGorusmeAcik(false)}
          onTamam={(metin) => {
            setGorusmeAcik(false);
            props.onTamam(metin);
          }}
        />
      )}
    </div>
  );
}
