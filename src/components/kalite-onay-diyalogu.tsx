"use client";
// Düşük (RED) ve orta (YELLOW) kalitede kampanya onayı. Ortak Diyalog: uyarı, alıcı sayısı, son kalite bilgisi
// ve zorunlu onay kutusu. Kutu işaretlenmeden "Yine de başlat" pasiftir.
import { useState } from "react";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { OnayKutusu } from "@/components/arayuz/onay-kutusu";
import { sayiYaz, tarihYaz } from "@/lib/bicim";
import { KALITE_ONAY_KUTUSU } from "@/lib/kalite-onay";

export function KaliteOnayDiyalogu(props: {
  acik: boolean;
  onKapat: () => void;
  baslik: string;
  uyari: string;
  aliciSayisi: number;
  kaliteAdi: string;
  sonKontrol: string | null;
  onayEtiketi: string;
  mesgul?: boolean;
  onOnayla: () => void;
}) {
  const [kutu, setKutu] = useState(false);
  const [acikken, setAcikken] = useState(props.acik);
  // Her açılışta kutu sıfırlanır (önceki onay bir sonraki pencereye taşınmasın).
  if (props.acik !== acikken) {
    setAcikken(props.acik);
    if (props.acik) setKutu(false);
  }

  const hazir = kutu && !props.mesgul;

  return (
    <Diyalog
      acik={props.acik}
      onKapat={props.onKapat}
      baslik={props.baslik}
      genislik="orta"
      eylemler={
        <>
          <Dugme onClick={props.onKapat}>Vazgeç</Dugme>
          <Dugme tur="tehlike" disabled={!hazir} onClick={() => props.onOnayla()}>
            {props.onayEtiketi}
          </Dugme>
        </>
      }
    >
      <p>{props.uyari}</p>
      <dl className="grid gap-1 rounded-xl bg-ic-kutu px-3 py-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-soluk">Alıcı sayısı</dt>
          <dd className="font-semibold tabular-nums">{sayiYaz(props.aliciSayisi)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-soluk">Numara kalitesi</dt>
          <dd className="text-right font-semibold">
            {props.kaliteAdi}
            {props.sonKontrol ? <span className="block text-xs font-normal text-soluk">Son kontrol: {tarihYaz(props.sonKontrol)}</span> : null}
          </dd>
        </div>
      </dl>
      <OnayKutusu checked={kutu} onChange={(e) => setKutu(e.target.checked)}>
        {KALITE_ONAY_KUTUSU}
      </OnayKutusu>
    </Diyalog>
  );
}
