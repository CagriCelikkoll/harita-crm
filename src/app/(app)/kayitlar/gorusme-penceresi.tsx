"use client";
// Görüşme sonucu. Numarası boş Google kayıtlarının numarası açılışta getirilir (tek tahmin; kota yetmezse
// çağrı yok). Getir düğmeleri durur. Kaydet, tüm sayfalardaki işaretli ve numarası geçerli satırları yazar;
// boş, geçersiz ve engelli satırlar atlanır, kırmızı kenarla gösterilir. Beyan zorunludur.
import { useEffect, useState } from "react";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { OnayKutusu } from "@/components/arayuz/onay-kutusu";
import { apiIstek, type ApiSonucu } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import {
  GORUSME_ATLAMA_ADLARI,
  GORUSME_SAYFA_BOYUTU,
  gorusmeBosGoogleIdler,
  gorusmePasifNedeni,
  gorusmeSatirSorunu,
  gorusmeSayfaSayisi,
  gorusmeSayfasi,
  type GorusmeAtlamaNedeni,
  type GorusmeOnaySonucu,
} from "@/lib/gorusme-onay";
import { gorusmeOturumNumarasi, gorusmeOturumYaz } from "@/lib/gorusme-oturum";
import { GORUSME_ONAY_BEYANI } from "@/lib/mesajlasma";
import { PLACES_BIRIMLERI, telefonGetirTahmini } from "@/lib/places-birimleri";
import { satirAdi, type TabloSatiri } from "./kayit-tablosu";

const CAGRI = PLACES_BIRIMLERI.placeDetailsEnterprise;

type TelefonYaniti = { sonuclar: Record<string, { telefon: string | null } | { hata: string }>; kalan: number };

/** Aynı açılışta (nesil) otomatik getirme bir kez gider; katı mod ikinci kurulumu aynı sözü bekler. */
const otomatikUcus = new Map<string, Promise<ApiSonucu<TelefonYaniti>>>();

function paylasilanGetir(anahtar: string, calistir: () => Promise<ApiSonucu<TelefonYaniti>>) {
  const varOlan = otomatikUcus.get(anahtar);
  if (varOlan) return varOlan;
  const soz = calistir().finally(() => otomatikUcus.delete(anahtar));
  otomatikUcus.set(anahtar, soz);
  return soz;
}

export function GorusmePenceresi(props: {
  acik: boolean;
  /** Her açılışta artar: otomatik getirme bu açılışa aittir. */
  nesil: number;
  onKapat: () => void;
  kayitlar: TabloSatiri[];
  kotaKalan: number;
  onTamam: (metin: string) => void;
}) {
  const [telefon, setTelefon] = useState<Record<string, string>>(() =>
    Object.fromEntries(props.kayitlar.map((k) => [k.id, gorusmeOturumNumarasi(k.id) ?? k.ekTelefon ?? ""])),
  );
  const [onay, setOnay] = useState<Record<string, boolean>>({});
  const [not, setNot] = useState<Record<string, string>>({});
  const [sunucuNeden, setSunucuNeden] = useState<Record<string, GorusmeAtlamaNedeni>>({});
  const [beyan, setBeyan] = useState(false);
  const [kalan, setKalan] = useState(props.kotaKalan);
  const [yuklenen, setYuklenen] = useState<ReadonlySet<string>>(new Set());
  const [hata, setHata] = useState<string | null>(null);
  const [ozet, setOzet] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [sayfa, setSayfa] = useState(0);

  const boslar = () =>
    gorusmeBosGoogleIdler(
      props.kayitlar.map((k) => ({
        id: k.id,
        kaynak: k.kaynak,
        telefon: telefon[k.id] ?? "",
        pasif: Boolean(gorusmePasifNedeni(k)),
      })),
    );
  const bosIdler = boslar();
  const tahmin = telefonGetirTahmini(bosIdler.length);
  const topluYetmez = bosIdler.length > 0 && kalan < tahmin;
  const sayfaSayisi = gorusmeSayfaSayisi(props.kayitlar.length);
  const gorunen = gorusmeSayfasi(props.kayitlar, sayfa);

  function yanitiUygula(veri: TelefonYaniti) {
    setKalan(veri.kalan);
    setTelefon((o) => {
      const n = { ...o };
      for (const [id, s] of Object.entries(veri.sonuclar)) {
        if ("telefon" in s && s.telefon) {
          n[id] = s.telefon;
          gorusmeOturumYaz(id, s.telefon);
        }
      }
      return n;
    });
    setNot((o) => {
      const n = { ...o };
      for (const [id, s] of Object.entries(veri.sonuclar)) {
        if ("hata" in s) n[id] = s.hata;
        else if (!s.telefon) n[id] = "Google'da numara yok";
        else delete n[id];
      }
      return n;
    });
  }

  async function getir(idler: string[], anahtar?: string) {
    if (!idler.length || yuklenen.size > 0) return;
    setYuklenen(new Set(idler));
    setHata(null);
    const calistir = () =>
      apiIstek<TelefonYaniti>("/api/kayitlar/gorusme-onayi/telefon", { method: "POST", govde: { idler } });
    const y = await (anahtar ? paylasilanGetir(anahtar, calistir) : calistir());
    setYuklenen(new Set());
    if (!y.ok) {
      setHata(y.hata);
      return;
    }
    yanitiUygula(y.veri);
  }

  useEffect(() => {
    const idler = gorusmeBosGoogleIdler(
      props.kayitlar.map((k) => ({
        id: k.id,
        kaynak: k.kaynak,
        telefon: gorusmeOturumNumarasi(k.id) ?? k.ekTelefon ?? "",
        pasif: Boolean(gorusmePasifNedeni(k)),
      })),
    );
    if (!idler.length || props.kotaKalan < telefonGetirTahmini(idler.length)) return;
    let iptal = false;
    const anahtar = `${props.nesil}:${idler.join(",")}`;
    const zaman = setTimeout(() => {
      if (!iptal) setYuklenen(new Set(idler));
    }, 0);
    void paylasilanGetir(anahtar, () =>
      apiIstek<TelefonYaniti>("/api/kayitlar/gorusme-onayi/telefon", { method: "POST", govde: { idler } }),
    ).then((y) => {
      if (iptal) return;
      setYuklenen(new Set());
      if (!y.ok) setHata(y.hata);
      else yanitiUygula(y.veri);
    });
    return () => {
      iptal = true;
      clearTimeout(zaman);
    };
    // nesil her açılışı temsil eder; kayıt listesi o açılışta sabittir.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- otomatik getirme yalnız açılışta
  }, [props.nesil]);

  function tumunu(acik: boolean) {
    setOnay((o) => {
      const n = { ...o };
      for (const k of props.kayitlar) if (!gorusmePasifNedeni(k)) n[k.id] = acik;
      return n;
    });
  }

  async function kaydet() {
    if (!beyan || kaydediliyor) return;
    setKaydediliyor(true);
    setHata(null);
    const y = await apiIstek<{ sonuc: GorusmeOnaySonucu; metin: string }>("/api/kayitlar/gorusme-onayi", {
      method: "POST",
      govde: {
        beyan: true,
        satirlar: props.kayitlar.map((k) => ({
          id: k.id,
          telefon: telefon[k.id] ?? "",
          onay: Boolean(onay[k.id]) && !gorusmePasifNedeni(k),
        })),
      },
    });
    setKaydediliyor(false);
    if (!y.ok) {
      setHata(y.hata);
      return;
    }
    const sorunlu = new Set(y.veri.sonuc.sorunlar.map((s) => s.id));
    if (!sorunlu.size) {
      props.onKapat();
      props.onTamam(y.veri.metin);
      return;
    }
    setOzet(y.veri.metin);
    setSunucuNeden(Object.fromEntries(y.veri.sonuc.sorunlar.map((s) => [s.id, s.neden])));
    setOnay((o) => {
      const n = { ...o };
      for (const k of props.kayitlar) if (o[k.id] && !sorunlu.has(k.id)) n[k.id] = false;
      return n;
    });
    const ilk = props.kayitlar.findIndex((k) => sorunlu.has(k.id));
    if (ilk >= 0) setSayfa(Math.floor(ilk / GORUSME_SAYFA_BOYUTU));
  }

  return (
    <Diyalog
      acik={props.acik}
      onKapat={props.onKapat}
      genislik="genis"
      baslik="Görüşme sonucu: WhatsApp onayı"
      eylemler={
        <>
          <Dugme onClick={props.onKapat}>Vazgeç</Dugme>
          <Dugme tur="ana" disabled={!beyan} yukleniyor={kaydediliyor} onClick={() => void kaydet()}>
            Kaydet
          </Dugme>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Dugme tur="metin" onClick={() => tumunu(true)}>
          Tümünü işaretle
        </Dugme>
        <Dugme tur="metin" onClick={() => tumunu(false)}>
          Tümünü kaldır
        </Dugme>
        <Dugme
          boyut="kucuk"
          disabled={bosIdler.length === 0 || topluYetmez || yuklenen.size > 0}
          yukleniyor={yuklenen.size > 1}
          onClick={() => void getir(bosIdler)}
        >
          {`Tümünün numarasını Google'dan getir (${sayiYaz(bosIdler.length)} × ${sayiYaz(CAGRI)} birim)`}
        </Dugme>
      </div>
      {topluYetmez && <p className="text-xs text-uyari">Aylık kotanız bu numaraları getirmeye yetmiyor.</p>}
      {ozet && (
        <p role="status" className="rounded-md bg-ic-kutu px-3 py-2 font-medium">
          {ozet}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {gorunen.map((k) => {
          const pasif = gorusmePasifNedeni(k);
          const canliSorun = gorusmeSatirSorunu({ pasif, onay: Boolean(onay[k.id]), telefon: telefon[k.id] ?? "" });
          const neden = sunucuNeden[k.id] ? GORUSME_ATLAMA_ADLARI[sunucuNeden[k.id]] : canliSorun;
          const google = k.kaynak === "google" && !pasif;
          const bos = !(telefon[k.id] ?? "").trim();
          const tekYetmez = google && bos && kalan < CAGRI;
          return (
            <li
              key={k.id}
              className={`flex flex-col gap-2 rounded-md border px-3 py-2 ${neden ? "border-tehlike-kenar bg-tehlike-acik" : "border-cizgi"}`}
            >
              <span className="font-semibold">{satirAdi(k)}</span>
              {neden && <span className="text-ufak text-tehlike">{neden}</span>}
              <label className="etiket">
                Telefon
                <input
                  className="girdi"
                  value={telefon[k.id] ?? ""}
                  maxLength={40}
                  disabled={Boolean(pasif)}
                  onChange={(e) => {
                    const deger = e.target.value;
                    setTelefon((o) => ({ ...o, [k.id]: deger }));
                    setSunucuNeden((o) => {
                      if (!o[k.id]) return o;
                      const n = { ...o };
                      delete n[k.id];
                      return n;
                    });
                  }}
                />
              </label>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <OnayKutusu
                  disabled={Boolean(pasif)}
                  checked={Boolean(onay[k.id])}
                  onChange={(e) => setOnay((o) => ({ ...o, [k.id]: e.target.checked }))}
                >
                  Onay verdi
                </OnayKutusu>
                <Dugme
                  tur="metin"
                  disabled={!google || !bos || tekYetmez || yuklenen.size > 0}
                  yukleniyor={yuklenen.has(k.id)}
                  onClick={() => void getir([k.id])}
                >
                  {"Google'dan numarayı getir"}
                </Dugme>
              </div>
              {not[k.id] && <span className="text-ufak text-soluk">{not[k.id]}</span>}
            </li>
          );
        })}
      </ul>
      {sayfaSayisi > 1 && (
        <div className="flex items-center justify-between gap-2">
          <Dugme disabled={sayfa === 0} onClick={() => setSayfa((s) => s - 1)}>
            Önceki
          </Dugme>
          <span className="text-ufak text-soluk">
            {sayiYaz(sayfa + 1)} / {sayiYaz(sayfaSayisi)}
          </span>
          <Dugme disabled={sayfa >= sayfaSayisi - 1} onClick={() => setSayfa((s) => s + 1)}>
            Sonraki
          </Dugme>
        </div>
      )}
      <p className="text-xs text-soluk">
        Google&apos;dan gelen numara yalnızca bu pencerede durur. Onay verdi işaretlenmeyen satıra hiçbir şey yazılmaz; numarayı düzeltebilir ya da elle yazabilirsiniz.
      </p>
      <OnayKutusu checked={beyan} onChange={(e) => setBeyan(e.target.checked)}>
        {GORUSME_ONAY_BEYANI}
      </OnayKutusu>
      {hata && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
    </Diyalog>
  );
}
