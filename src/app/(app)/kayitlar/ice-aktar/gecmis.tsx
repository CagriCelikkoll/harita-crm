"use client";
// İçe aktarma geçmişi (parti listesi): kim, ne zaman, dosya, eklenen / güncellenen / atlanan. Yönetici "Bu içe aktarmayı
// geri al": onay penceresinde çöpe gidecek yeni kayıtlar ve kampanya almış / sohbeti olanların sayısı.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { apiIstek } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import { COP_KUTUSU_GUN } from "@/lib/sabitler";
import type { IceAktarmaGecmisSatiri, IceAktarmaGeriAlmaSonucu } from "@/server/repo/ice-aktarmalar";

type Etki = { eklenen: number; kampanyali: number; sohbetli: number; guncellenen: number; geriAlindi: boolean };

const tarihYaz = (iso: string) => new Date(iso).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });

export function IceAktarmaGecmisi(props: { satirlar: IceAktarmaGecmisSatiri[]; yonetici: boolean }) {
  const router = useRouter();
  const [secili, setSecili] = useState<IceAktarmaGecmisSatiri | null>(null);
  const [etki, setEtki] = useState<Etki | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [rapor, setRapor] = useState<{ dosya: string; sonuc: IceAktarmaGeriAlmaSonucu } | null>(null);

  if (!props.satirlar.length) return null;

  async function ac(s: IceAktarmaGecmisSatiri) {
    setSecili(s);
    setEtki(null);
    setHata(null);
    const y = await apiIstek<{ etki: Etki }>(`/api/ice-aktarma/${s.id}/geri-al`);
    if (y.ok) setEtki(y.veri.etki);
    else setHata(y.hata);
  }

  async function geriAl() {
    if (!secili) return;
    setMesgul(true);
    const y = await apiIstek<{ sonuc: IceAktarmaGeriAlmaSonucu }>(`/api/ice-aktarma/${secili.id}/geri-al`, { method: "POST" });
    setMesgul(false);
    if (!y.ok) return setHata(y.hata);
    setRapor({ dosya: secili.dosyaAdi, sonuc: y.veri.sonuc });
    setSecili(null);
    router.refresh();
  }

  return (
    <section className="kart max-w-3xl space-y-3">
      <h2 className="font-semibold">İçe aktarma geçmişi</h2>
      {rapor && (
        <div role="status" className="rounded-md bg-ic-kutu px-3 py-2 text-sm">
          <p>
            &quot;{rapor.dosya}&quot; geri alındı: {sayiYaz(rapor.sonuc.copeTasinan)} yeni kayıt çöp kutusuna taşındı,{" "}
            {sayiYaz(rapor.sonuc.geriAlinanKayit)} kayıt eski değerine döndü.
          </p>
          {rapor.sonuc.korunan.length > 0 && (
            <>
              <p className="mt-1">Sonradan elle değiştirildiği için geri alınmayan alanlar:</p>
              <ul className="ml-4 list-disc">
                {rapor.sonuc.korunan.map((k) => (
                  <li key={k.leadId}>
                    {k.ad}: {k.alanlar.join(", ")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-soluk">
            <tr>
              <th className="py-1 pr-3 font-normal">Tarih</th>
              <th className="py-1 pr-3 font-normal">Kim</th>
              <th className="py-1 pr-3 font-normal">Dosya</th>
              <th className="py-1 pr-3 font-normal">Eklenen</th>
              <th className="py-1 pr-3 font-normal">Güncellenen</th>
              <th className="py-1 pr-3 font-normal">Atlanan</th>
              <th className="py-1 font-normal" />
            </tr>
          </thead>
          <tbody>
            {props.satirlar.map((s) => (
              <tr key={s.id} className="border-t border-cizgi">
                <td className="py-1 pr-3 whitespace-nowrap">{tarihYaz(s.tarih)}</td>
                <td className="py-1 pr-3">{s.kullaniciAdi ?? "—"}</td>
                <td className="py-1 pr-3 break-all">{s.dosyaAdi}</td>
                <td className="py-1 pr-3">{sayiYaz(s.eklenen)}</td>
                <td className="py-1 pr-3">{sayiYaz(s.guncellenen)}</td>
                <td className="py-1 pr-3">{sayiYaz(s.atlanan)}</td>
                <td className="py-1 text-right whitespace-nowrap">
                  {s.geriAlmaTarihi ? (
                    <span className="text-soluk">Geri alındı ({tarihYaz(s.geriAlmaTarihi)})</span>
                  ) : props.yonetici ? (
                    <Dugme tur="metin" onClick={() => void ac(s)}>
                      Bu içe aktarmayı geri al
                    </Dugme>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Diyalog
        acik={secili !== null}
        onKapat={() => setSecili(null)}
        baslik={`"${secili?.dosyaAdi ?? ""}" geri alınsın mı?`}
        eylemler={
          <>
            <Dugme onClick={() => setSecili(null)}>Vazgeç</Dugme>
            <Dugme tur="tehlike" disabled={!etki || etki.geriAlindi} yukleniyor={mesgul} onClick={() => void geriAl()}>
              Geri al
            </Dugme>
          </>
        }
      >
        {etki ? (
          <>
            <p>
              Bu içe aktarmada eklenen {sayiYaz(etki.eklenen)} kayıt çöp kutusuna taşınır ({COP_KUTUSU_GUN} gün içinde geri
              yüklenebilir). Güncellenen {sayiYaz(etki.guncellenen)} kaydın değişen alanları eski değerine döner; sonradan elle
              değiştirilmiş alanlar geri alınmaz ve raporda listelenir. RET hiçbir koşulda kalkmaz.
            </p>
            {(etki.kampanyali > 0 || etki.sohbetli > 0) && (
              <p className="text-uyari">
                Dikkat: çöpe gidecek kayıtlardan {sayiYaz(etki.kampanyali)} tanesi kampanya almış, {sayiYaz(etki.sohbetli)} tanesinin
                sohbeti var. Kampanya istatistikleri ve sohbetler çöp kutusunda korunur.
              </p>
            )}
          </>
        ) : (
          !hata && <p>Etkilenecek kayıtlar sayılıyor…</p>
        )}
        {hata && (
          <p role="alert" className="text-tehlike">
            {hata}
          </p>
        )}
      </Diyalog>
    </section>
  );
}
