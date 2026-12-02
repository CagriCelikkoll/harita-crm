"use client";
// Ayarlar → WhatsApp: çalışma alanı anahtarı. Sayfa yalnızca yöneticiye açıktır; sunucu da yetkiyi denetler.
import { useState } from "react";
import { AyarSatiri, Kart } from "@/components/arayuz/kart";
import { BilgiNotu } from "@/components/arayuz/not";
import { DurumRozeti } from "@/components/arayuz/rozet";
import { SonucMesaji } from "@/components/bildirim";
import { DenetimGecmisi } from "@/components/denetim-gecmisi";
import { apiIstek } from "@/lib/api-istemci";
import { tarihYaz } from "@/lib/bicim";
import { acikKapaliAdi } from "@/lib/denetim";
import { DENETIM_DUSUK_KALITE_SAAT_SINIRI } from "@/lib/kalite-onay";
import type { DusukKaliteSaatSiniriDto } from "@/server/servisler/ayarlar-dto";

const BASLIK = "Düşük kalitede 24 saatte en fazla 1 onaylı kampanya";

type Mesaj = { tur: "hata" | "tamam"; metin: string } | null;

export function DusukKaliteSaatSiniriAyari(props: { ilk: DusukKaliteSaatSiniriDto }) {
  const [acik, setAcik] = useState(props.ilk.acik);
  const [son, setSon] = useState(props.ilk.sonDegisiklik);
  const [mesaj, setMesaj] = useState<Mesaj>(null);
  const [mesgul, setMesgul] = useState(false);

  async function kaydet(yeni: boolean) {
    setMesgul(true);
    setMesaj(null);
    const s = await apiIstek<DusukKaliteSaatSiniriDto & { mesaj: string }>("/api/ayarlar/dusuk-kalite-saat-siniri", {
      method: "POST",
      govde: { acik: yeni },
    });
    setMesgul(false);
    if (!s.ok) {
      setMesaj({ tur: "hata", metin: s.hata });
      return;
    }
    setAcik(s.veri.acik);
    setSon(s.veri.sonDegisiklik);
    setMesaj({ tur: "tamam", metin: s.veri.mesaj });
  }

  return (
    <Kart etiket={BASLIK}>
      <AyarSatiri
        baslik={BASLIK}
        aciklama={
          son
            ? `Son değişiklik: ${son.acik ? "açıldı" : "kapatıldı"} · ${son.kullanici ?? "Silinmiş kullanıcı"} · ${tarihYaz(son.tarih)}`
            : "Açıkken aynı numarada 24 saat içinde en fazla bir düşük kalite onayı verilir."
        }
      >
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            role="switch"
            aria-label={BASLIK}
            aria-checked={acik}
            checked={acik}
            disabled={mesgul}
            onChange={(e) => void kaydet(e.target.checked)}
            className="size-5 shrink-0 accent-ana"
          />
          <span>{acik ? "Açık" : "Kapalı"}</span>
          {!acik && <DurumRozeti ton="uyari">Kapalı</DurumRozeti>}
        </label>
      </AyarSatiri>
      {!acik && (
        <div className="px-7 pb-4">
          <BilgiNotu ton="uyari">
            Kapalıyken 24 saat sayacı uygulanmaz. Onay yine yalnızca yöneticidedir; onay kutusu ve kampanya başına 50 alıcı sınırı durur.
          </BilgiNotu>
        </div>
      )}
      <DenetimGecmisi olay={DENETIM_DUSUK_KALITE_SAAT_SINIRI} degerAdi={acikKapaliAdi} className="px-7 pb-4" />
      {mesaj && (
        <div className="px-7 pb-4">
          <SonucMesaji tur={mesaj.tur} metin={mesaj.metin} />
        </div>
      )}
    </Kart>
  );
}
