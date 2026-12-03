"use client";
// Kayıt ayrıntısında silme: "Çöp kutusuna taşı" (geri yüklenebilir) ve yalnızca yöneticiye "Kişinin tüm verisini sil"
// (KVKK talebi; çöp kutusu atlanır, hemen kalıcı). Numaranın engel listesinde kalması varsayılan olarak seçilidir.
import { useState } from "react";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { apiIstek } from "@/lib/api-istemci";
import { COP_KUTUSU_GUN } from "@/lib/sabitler";

export function KisiSilme(props: { id: string; yonetici: boolean; onSilindi: (id: string) => void }) {
  const [pencere, setPencere] = useState<"cop" | "tam" | null>(null);
  const [engeldeKalsin, setEngeldeKalsin] = useState(true);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function sil() {
    setMesgul(true);
    setHata(null);
    const s =
      pencere === "tam"
        ? await apiIstek(`/api/kayitlar/${props.id}/tam-sil`, { method: "POST", govde: { engeldeKalsin } })
        : await apiIstek(`/api/kayitlar/${props.id}`, { method: "DELETE" });
    setMesgul(false);
    setPencere(null);
    if (s.ok || s.durum === 404) props.onSilindi(props.id);
    else setHata(s.hata);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="dugme-tehlike" disabled={mesgul} onClick={() => setPencere("cop")}>
          Çöp kutusuna taşı
        </button>
        {props.yonetici && (
          <button
            type="button"
            className="dugme-tehlike"
            disabled={mesgul}
            onClick={() => {
              setEngeldeKalsin(true);
              setPencere("tam");
            }}
          >
            Kişinin tüm verisini sil
          </button>
        )}
      </div>
      {hata && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
      <Diyalog
        acik={pencere !== null}
        onKapat={() => setPencere(null)}
        baslik={pencere === "tam" ? "Kişinin tüm verisi kalıcı olarak silinsin mi?" : "Kayıt çöp kutusuna taşınsın mı?"}
        eylemler={
          <>
            <Dugme onClick={() => setPencere(null)}>Vazgeç</Dugme>
            <Dugme tur="tehlike" yukleniyor={mesgul} onClick={() => void sil()}>
              {pencere === "tam" ? "Kalıcı olarak sil" : "Çöp kutusuna taşı"}
            </Dugme>
          </>
        }
      >
        {pencere === "tam" ? (
          <>
            <p>
              KVKK silme talebi: kayıt çöp kutusuna uğramadan hemen silinir. Sohbetler, medya dosyaları, notlar, etkinlik geçmişi ve
              izin bilgisi geri getirilemez. Kampanya istatistik sayıları değişmez.
            </p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={engeldeKalsin} onChange={(e) => setEngeldeKalsin(e.target.checked)} />
              <span>
                Numarası engel listesinde kalsın (tekrar mesaj gönderilmemesi için). Kişiyi tanımlayan bilgi tutulmaz; yalnızca
                numaranın şifreli özeti kalır, aynı numara yeniden içe aktarılsa da izin yazılamaz.
              </span>
            </label>
          </>
        ) : (
          <p>
            Kayıt listelerden, kampanyalardan ve gönderimden çıkar; {COP_KUTUSU_GUN} gün içinde Kayıtlar → Çöp kutusu&apos;ndan geri
            yüklenebilir, sonra kalıcı silinir. RET vermiş ya da engel listesindeki numaralar kalıcı silmede engel listesinde kalır.
          </p>
        )}
      </Diyalog>
    </div>
  );
}
