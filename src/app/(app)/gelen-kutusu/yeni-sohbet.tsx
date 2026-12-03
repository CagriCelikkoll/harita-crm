"use client";
// Gelen kutusu "Yeni sohbet" ve kayıt ayrıntısı "Şablon gönder": numara (Türkiye cep) ve isteğe bağlı ad,
// ardından mevcut tekil şablon penceresi. Yönlendiren sohbet yoktur; kayıt yoksa kaynak "Elle başlatılan sohbet".
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { cepMi, telefonNormallestir } from "@/lib/adres-normal";
import { apiIstek } from "@/lib/api-istemci";
import { yerelTelefon } from "@/lib/telefon-algilama";
import type { YonlendirmeBilgisi, YonlendirmeSonucu } from "@/server/servisler/yonlendirme";
import { SablonGonderPenceresi } from "./sablon-gonder-penceresi";

export function YeniSohbetPenceresi(props: { onKapat: () => void; onSohbetAc: (id: string) => void }) {
  const [telefon, setTelefon] = useState("");
  const [ad, setAd] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [bilgi, setBilgi] = useState<YonlendirmeBilgisi | null>(null);
  const normal = telefonNormallestir(telefon);
  const gecerli = cepMi(normal);

  async function devam() {
    if (!gecerli || !normal) return setHata("Türkiye cep telefonu numarası girin (ör. 0532 123 45 67).");
    setYukleniyor(true);
    setHata(null);
    const y = await apiIstek<YonlendirmeBilgisi>("/api/yonlendirme/bilgi", { method: "POST", govde: { telefon: normal } });
    setYukleniyor(false);
    if (!y.ok) return setHata(y.hata);
    setBilgi(y.veri);
  }

  if (bilgi) {
    return (
      <SablonGonderPenceresi
        bilgi={bilgi}
        sohbetId={null}
        baslangicAd={ad.trim()}
        onKapat={props.onKapat}
        onGonderildi={(s) => {
          props.onKapat();
          props.onSohbetAc(s.sohbetId);
        }}
      />
    );
  }

  return (
    <Diyalog
      acik
      onKapat={props.onKapat}
      baslik="Yeni sohbet"
      eylemler={
        <>
          <Dugme onClick={props.onKapat}>Vazgeç</Dugme>
          <Dugme tur="ana" yukleniyor={yukleniyor} disabled={!gecerli} onClick={() => void devam()}>
            Devam
          </Dugme>
        </>
      }
    >
      <p className="text-xs text-soluk">Numara ve ad alındıktan sonra şablon gönder penceresi açılır. Kurallar tekil gönderimle aynıdır.</p>
      <label className="etiket">
        Numara
        <input value={telefon} onChange={(e) => setTelefon(e.target.value)} inputMode="tel" maxLength={40} className="girdi" autoFocus />
        <span className={`text-xs font-normal ${telefon && !gecerli ? "text-tehlike" : "text-soluk"}`}>
          {gecerli && normal ? `Gönderilecek: ${yerelTelefon(normal)}` : "Türkiye cep biçimi (0532…, +90 532…, 532…)."}
        </span>
      </label>
      <label className="etiket">
        <span>
          Ad <span className="text-xs font-normal text-soluk">(isteğe bağlı)</span>
        </span>
        <input value={ad} onChange={(e) => setAd(e.target.value)} maxLength={120} className="girdi" />
      </label>
      {hata && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
    </Diyalog>
  );
}

/** Kayıt ayrıntısı: aynı şablon penceresi, bu kayda bağlı. Yalnızca düğmeye basılınca yüklenir. */
export function KayitSablonGonder(props: { leadId: string; telefon: string; ad: string; onKapat: () => void }) {
  const router = useRouter();
  const normal = telefonNormallestir(props.telefon);
  const [bilgi, setBilgi] = useState<YonlendirmeBilgisi | null>(null);
  const cepYok = !cepMi(normal);
  const [hata, setHata] = useState<string | null>(cepYok ? "Bu kayıtta Türkiye cep numarası yok. Gelen kutusundan Yeni sohbet ile numara girin." : null);

  useEffect(() => {
    if (cepYok || !normal) return;
    let iptal = false;
    void apiIstek<YonlendirmeBilgisi>("/api/yonlendirme/bilgi", {
      method: "POST",
      govde: { telefon: normal, leadId: props.leadId },
    }).then((y) => {
      if (iptal) return;
      if (!y.ok) setHata(y.hata);
      else setBilgi(y.veri);
    });
    return () => {
      iptal = true;
    };
  }, [cepYok, normal, props.leadId]);

  if (bilgi) {
    return (
      <SablonGonderPenceresi
        bilgi={bilgi}
        sohbetId={null}
        leadId={props.leadId}
        baslangicAd={props.ad}
        onKapat={props.onKapat}
        onGonderildi={(s: YonlendirmeSonucu) => {
          props.onKapat();
          router.push(`/gelen-kutusu?sohbet=${s.sohbetId}`);
        }}
      />
    );
  }
  return (
    <Diyalog acik onKapat={props.onKapat} baslik="Şablon gönder" eylemler={<Dugme onClick={props.onKapat}>Kapat</Dugme>}>
      <p role={hata ? "alert" : "status"} className={`text-sm ${hata ? "text-tehlike" : "text-soluk"}`}>
        {hata ?? "Yükleniyor…"}
      </p>
    </Diyalog>
  );
}
