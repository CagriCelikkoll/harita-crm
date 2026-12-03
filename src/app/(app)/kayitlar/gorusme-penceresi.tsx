"use client";
// Görüşme sonucu: seçili kayıtlar (en fazla 20). Google numarası yalnızca bu penceredeki alanı doldurur;
// "Onay verdi" işaretlenmeden ve alttaki beyan onaylanmadan hiçbir şey kaydedilmez. RET / engel pasiftir.
import { useState } from "react";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { OnayKutusu } from "@/components/arayuz/onay-kutusu";
import { apiIstek } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import { gorusmePasifNedeni, type GorusmeOnaySonucu } from "@/lib/gorusme-onay";
import { GORUSME_ONAY_BEYANI } from "@/lib/mesajlasma";
import { PLACES_BIRIMLERI, telefonGetirTahmini } from "@/lib/places-birimleri";
import { satirAdi, type TabloSatiri } from "./kayit-tablosu";

const CAGRI = PLACES_BIRIMLERI.placeDetailsEnterprise;

type TelefonSonucu = { telefon: string | null } | { hata: string };

export function GorusmePenceresi(props: {
  acik: boolean;
  onKapat: () => void;
  kayitlar: TabloSatiri[];
  kotaKalan: number;
  onTamam: (metin: string) => void;
}) {
  const [telefon, setTelefon] = useState<Record<string, string>>(() => Object.fromEntries(props.kayitlar.map((k) => [k.id, k.ekTelefon ?? ""])));
  const [onay, setOnay] = useState<Record<string, boolean>>({});
  const [not, setNot] = useState<Record<string, string>>({});
  const [beyan, setBeyan] = useState(false);
  const [kalan, setKalan] = useState(props.kotaKalan);
  const [yuklenen, setYuklenen] = useState<ReadonlySet<string>>(new Set());
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const googleIdler = props.kayitlar.filter((k) => k.kaynak === "google" && !gorusmePasifNedeni(k)).map((k) => k.id);
  const tahmin = telefonGetirTahmini(googleIdler.length);
  const topluYetmez = googleIdler.length > 0 && kalan < tahmin;

  async function getir(idler: string[]) {
    if (!idler.length || yuklenen.size > 0) return;
    setYuklenen(new Set(idler));
    setHata(null);
    const y = await apiIstek<{ sonuclar: Record<string, TelefonSonucu>; kalan: number }>("/api/kayitlar/gorusme-onayi/telefon", {
      method: "POST",
      govde: { idler },
    });
    setYuklenen(new Set());
    if (!y.ok) {
      setHata(y.hata);
      return;
    }
    setKalan(y.veri.kalan);
    setTelefon((o) => {
      const n = { ...o };
      for (const [id, s] of Object.entries(y.veri.sonuclar)) {
        if ("telefon" in s && s.telefon) n[id] = s.telefon;
      }
      return n;
    });
    setNot((o) => {
      const n = { ...o };
      for (const [id, s] of Object.entries(y.veri.sonuclar)) {
        if ("hata" in s) n[id] = s.hata;
        else if (!s.telefon) n[id] = "Google'da numara yok";
        else delete n[id];
      }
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
        satirlar: props.kayitlar.map((k) => ({ id: k.id, telefon: telefon[k.id] ?? "", onay: Boolean(onay[k.id]) && !gorusmePasifNedeni(k) })),
      },
    });
    setKaydediliyor(false);
    if (!y.ok) {
      setHata(y.hata);
      return;
    }
    props.onKapat();
    props.onTamam(y.veri.metin);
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dugme
          boyut="kucuk"
          disabled={googleIdler.length === 0 || topluYetmez || yuklenen.size > 0}
          yukleniyor={yuklenen.size > 1}
          onClick={() => void getir(googleIdler)}
        >
          {`Tümünün numarasını Google'dan getir (${sayiYaz(googleIdler.length)} × ${sayiYaz(CAGRI)} birim)`}
        </Dugme>
        {topluYetmez && <span className="text-xs text-uyari">Aylık kotanız bu numaraları getirmeye yetmiyor.</span>}
      </div>
      <ul className="flex flex-col gap-3">
        {props.kayitlar.map((k) => {
          const pasif = gorusmePasifNedeni(k);
          const google = k.kaynak === "google" && !pasif;
          const tekYetmez = google && kalan < CAGRI;
          return (
            <li key={k.id} className={`flex flex-col gap-2 rounded-md border border-cizgi px-3 py-2 ${pasif ? "opacity-60" : ""}`}>
              <span className="font-semibold">{satirAdi(k)}</span>
              {pasif && <span className="text-ufak text-soluk">{pasif} — bu satır kaydedilmez.</span>}
              <label className="etiket">
                Telefon
                <input
                  className="girdi"
                  value={telefon[k.id] ?? ""}
                  maxLength={40}
                  disabled={Boolean(pasif)}
                  onChange={(e) => setTelefon((o) => ({ ...o, [k.id]: e.target.value }))}
                />
              </label>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <OnayKutusu disabled={Boolean(pasif)} checked={Boolean(onay[k.id])} onChange={(e) => setOnay((o) => ({ ...o, [k.id]: e.target.checked }))}>
                  Onay verdi
                </OnayKutusu>
                <Dugme tur="metin" disabled={!google || tekYetmez || yuklenen.size > 0} yukleniyor={yuklenen.has(k.id)} onClick={() => void getir([k.id])}>
                  {"Google'dan numarayı getir"}
                </Dugme>
              </div>
              {not[k.id] && <span className="text-ufak text-soluk">{not[k.id]}</span>}
            </li>
          );
        })}
      </ul>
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
