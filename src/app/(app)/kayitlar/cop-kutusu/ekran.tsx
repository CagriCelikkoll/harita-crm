"use client";
// Çöp kutusu: seçili kayıtları geri yükle ya da kalıcı sil. Kalıcı silme penceresi RET / engelli kayıtların numarasının
// engel listesinde kaldığını açıkça söyler.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Diyalog } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { OnayKutusu } from "@/components/arayuz/onay-kutusu";
import { apiIstek } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import type { CopKaydi } from "@/server/repo/cop-kutusu";
import type { CopSohbeti } from "@/server/repo/gelen-kutusu";

type Etki = { kayit: number; kampanyali: number; sohbetli: number; retli: number };

/** Sayfadaki "tümünü seç": hiç seçim yoksa boş, bir kısmı seçiliyse ara durum, hepsi seçiliyse dolu. */
export function tumunuSecDurumu(secili: number, sayfa: number): "bos" | "kismi" | "dolu" {
  if (secili <= 0 || sayfa <= 0) return "bos";
  if (secili >= sayfa) return "dolu";
  return "kismi";
}

export function CopKutusuEkrani(props: { toplam: number; sayfa: number; sayfaSayisi: number; kayitlar: CopKaydi[]; sohbetler: CopSohbeti[] }) {
  const router = useRouter();
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [etki, setEtki] = useState<Etki | null>(null);
  const [pencere, setPencere] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const idler = [...secili];

  async function sohbetGeri(id: string) {
    setMesgul(true);
    setHata(null);
    const y = await apiIstek(`/api/sohbetler/${id}/geri-yukle`, { method: "POST" });
    setMesgul(false);
    if (!y.ok) return setHata(y.hata);
    setBilgi("Sohbet geri yüklendi.");
    router.refresh();
  }

  const kayitVar = props.toplam > 0;
  const sohbetVar = props.sohbetler.length > 0;
  if (!kayitVar && !sohbetVar) {
    return <p className="text-sm text-soluk">Çöp kutusu boş. Silinen kayıtlar ve sohbetler burada 30 gün saklanır.</p>;
  }

  async function geriYukle() {
    setMesgul(true);
    setHata(null);
    const y = await apiIstek<{ geriYuklenen: number }>("/api/kayitlar/cop", { method: "POST", govde: { islem: "geri_yukle", idler } });
    setMesgul(false);
    if (!y.ok) return setHata(y.hata);
    setBilgi(`${sayiYaz(y.veri.geriYuklenen)} kayıt geri yüklendi.`);
    setSecili(new Set());
    router.refresh();
  }

  async function kaliciAc() {
    setEtki(null);
    setHata(null);
    setPencere(true);
    const y = await apiIstek<{ etki: Etki }>("/api/kayitlar/cop", { method: "POST", govde: { islem: "kalici_sil", idler, onizleme: true } });
    if (y.ok) setEtki(y.veri.etki);
    else setHata(y.hata);
  }

  async function kaliciSil() {
    setMesgul(true);
    const y = await apiIstek<{ silinen: number; engeldeKalan: number }>("/api/kayitlar/cop", { method: "POST", govde: { islem: "kalici_sil", idler } });
    setMesgul(false);
    setPencere(false);
    if (!y.ok) return setHata(y.hata);
    setBilgi(`${sayiYaz(y.veri.silinen)} kayıt kalıcı silindi; ${sayiYaz(y.veri.engeldeKalan)} kaydın numarası engel listesinde kaldı.`);
    setSecili(new Set());
    router.refresh();
  }

  const sayfadaSecili = props.kayitlar.filter((k) => secili.has(k.id)).length;
  const tumu = tumunuSecDurumu(sayfadaSecili, props.kayitlar.length);
  return (
    <div className="space-y-6">
      {bilgi && (
        <p role="status" className="text-sm">
          {bilgi}
        </p>
      )}
      {hata && !pencere && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Kayıtlar</h2>
        {kayitVar ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">
              {sayiYaz(props.toplam)} kayıt · {sayiYaz(secili.size)} seçili
            </span>
            <Dugme disabled={!secili.size || mesgul} onClick={() => void geriYukle()}>
              Geri yükle
            </Dugme>
            <Dugme tur="tehlike" disabled={!secili.size || mesgul} onClick={() => void kaliciAc()}>
              Kalıcı sil
            </Dugme>
          </div>
        ) : (
          <p className="text-sm text-soluk">Çöp kutusunda kayıt yok.</p>
        )}
      {kayitVar && (
      <table className="kart w-full text-left text-sm">
        <thead className="text-soluk">
          <tr>
            <th className="py-1 pr-3 font-normal">
              <OnayKutusu
                etiket="Sayfadakilerin tümünü seç"
                checked={tumu === "dolu"}
                belirsiz={tumu === "kismi"}
                onChange={(e) => setSecili(e.target.checked ? new Set(props.kayitlar.map((k) => k.id)) : new Set())}
              />
            </th>
            <th className="py-1 pr-3 font-normal">Kayıt</th>
            <th className="py-1 pr-3 font-normal">Telefon</th>
            <th className="py-1 pr-3 font-normal">Silinme</th>
            <th className="py-1 font-normal">Kalıcı silinmeye</th>
          </tr>
        </thead>
        <tbody>
          {props.kayitlar.map((k) => (
            <tr key={k.id} className="border-t border-cizgi">
              <td className="py-1 pr-3">
                <input
                  type="checkbox"
                  aria-label={`${k.ad} seç`}
                  checked={secili.has(k.id)}
                  onChange={(e) =>
                    setSecili((s) => {
                      const y = new Set(s);
                      if (e.target.checked) y.add(k.id);
                      else y.delete(k.id);
                      return y;
                    })
                  }
                />
              </td>
              <td className="py-1 pr-3">{k.ad}</td>
              <td className="py-1 pr-3">{k.telefon ?? "—"}</td>
              <td className="py-1 pr-3">{new Date(k.silindiTarihi).toLocaleDateString("tr-TR")}</td>
              <td className="py-1">{k.kalanGun} gün</td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
        {kayitVar && props.sayfaSayisi > 1 && (
          <nav className="flex gap-3 text-sm" aria-label="Sayfalar">
            {props.sayfa > 1 && <Link href={`?sayfa=${props.sayfa - 1}`}>Önceki</Link>}
            <span>
              {props.sayfa} / {props.sayfaSayisi}
            </span>
            {props.sayfa < props.sayfaSayisi && <Link href={`?sayfa=${props.sayfa + 1}`}>Sonraki</Link>}
          </nav>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Sohbetler</h2>
        {sohbetVar ? (
          <table className="kart w-full text-left text-sm">
            <thead className="text-soluk">
              <tr>
                <th className="py-1 pr-3 font-normal">Kişi</th>
                <th className="py-1 pr-3 font-normal">Telefon</th>
                <th className="py-1 pr-3 font-normal">Silinme</th>
                <th className="py-1 pr-3 font-normal">Kalıcı silinmeye</th>
                <th className="py-1 font-normal" />
              </tr>
            </thead>
            <tbody>
              {props.sohbetler.map((s) => (
                <tr key={s.id} className="border-t border-cizgi">
                  <td className="py-1 pr-3">{s.ad}</td>
                  <td className="py-1 pr-3">{s.telefon ?? "—"}</td>
                  <td className="py-1 pr-3">{new Date(s.silindiTarihi).toLocaleDateString("tr-TR")}</td>
                  <td className="py-1 pr-3">{s.kalanGun} gün</td>
                  <td className="py-1">
                    <button type="button" className="dugme-metin" disabled={mesgul} onClick={() => void sohbetGeri(s.id)}>
                      Geri yükle
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-soluk">Çöp kutusunda sohbet yok.</p>
        )}
      </section>
      <Diyalog
        acik={pencere}
        onKapat={() => setPencere(false)}
        baslik={`${sayiYaz(secili.size)} kayıt kalıcı olarak silinsin mi?`}
        eylemler={
          <>
            <Dugme onClick={() => setPencere(false)}>Vazgeç</Dugme>
            <Dugme tur="tehlike" disabled={!etki} yukleniyor={mesgul} onClick={() => void kaliciSil()}>
              Kalıcı sil
            </Dugme>
          </>
        }
      >
        <p>
          Kayıtlar, sohbetleri, medya dosyaları, notları ve etkinlik geçmişi geri getirilemez şekilde silinir. Kampanya istatistik
          sayıları değişmez.
        </p>
        {etki && (
          <>
            {(etki.kampanyali > 0 || etki.sohbetli > 0) && (
              <p className="text-uyari">
                {sayiYaz(etki.kampanyali)} kayıt kampanya almış, {sayiYaz(etki.sohbetli)} kaydın sohbeti var.
              </p>
            )}
            <p className="font-medium">
              RET vermiş ya da engel listesindeki {sayiYaz(etki.retli)} kaydın numarası engel listesinde kimliksiz olarak kalır: aynı
              numara yeniden içe aktarılsa da izin &quot;var&quot; yazılamaz ve mesaj gönderilmez.
            </p>
          </>
        )}
        {hata && (
          <p role="alert" className="text-tehlike">
            {hata}
          </p>
        )}
      </Diyalog>
    </div>
  );
}
