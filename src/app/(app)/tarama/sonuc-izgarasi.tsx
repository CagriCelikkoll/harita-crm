"use client";
// Bölge tara > taramanın sonuçları (docs/tasarim/Tarama.dc.html): 280 px'lik kart ızgarası, kartta Google'daki ad,
// adres ve merkeze mesafe; İlgilen / Geç, karar sonrası etiket ve Geri al.
// Kartlar Google'dan kendiliğinden veri çekmez. Tarama sırasında gelen ad/adres yalnızca bellek Map'indedir
// (sayfa yenilenince silinir; sunucuda saklanmaz). Yoksa "Bu sayfadakileri getir" (en fazla 20, Place Details)
// ya da kayıt başına "Google'dan getir".
// İlgilen, ekrandaki adı kullanıcının işletme adı alanına yazar (yalnızca o alan boşsa); adres yazılmaz. Zaten
// ilgilenilmiş ama adı boş kayda "Adı kayda yaz" / "Bu sayfadaki adları kayıtlara yaz" (/api/kayitlar/adlar).
// Toplu: kartlardaki seçim kutusu → "Seçilenlerle ilgilen / Seçilenleri geç", ayrıca "Bu sayfadakilerin tümüyle
// ilgilen". Tekli ile aynı uç (/api/kayitlar/inceleme, en fazla bir sayfa); son toplu işlem "Geri al" ile döner.
import { Dugme } from "@/components/arayuz/dugme";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Sayfalama } from "@/components/arayuz/sayfalama";
import { useRouter } from "next/navigation";
import { GoogleEtiketi } from "@/components/arayuz/rozet";
import { SekmeGrubu } from "@/components/arayuz/sekmeler";
import { GoogleAtfi } from "@/components/google-atfi";
import { useGoogleBilgisi } from "@/components/google-bilgisi";
import { apiIstek } from "@/lib/api-istemci";
import { mesafeMetni } from "@/lib/arayuz";
import { googleKaynakNotu } from "@/lib/google-kaynak-notu";
import { sayiYaz } from "@/lib/bicim";
import { OnayKutusu } from "@/components/arayuz/onay-kutusu";
import { TOPLU_GETIR_AZAMI, topluGetirTahmini } from "@/lib/places-birimleri";
import { geriAlGruplari, topluSonucMetni } from "@/lib/tarama-toplu";
import { taramaIsimAbone, taramaIsimAnlik, taramaIsimleriYaz, type TaramaIsmi } from "@/lib/tarama-isimleri";
import {
  GOOGLE_ADSIZ,
  TARAMA_KARAR_ADLARI,
  TARAMA_KARARLARI,
  type IncelemeDurumu,
  type TaramaKarari,
  SAYFA_BOYUTU,
} from "@/lib/sabitler";

export type SonucSatiri = { id: string; isletmeAdi: string | null; inceleme: IncelemeDurumu };

export function SonucIzgarasi(props: {
  taramaId: string;
  baslik: string;
  merkez: { lat: number; lng: number } | null;
  satirlar: SonucSatiri[];
  sayilar: { bulunan: number; incelenmedi: number; ilgilenilen: number; gecilen: number };
  karar: TaramaKarari;
  /** Süzgeç ve sayfa bağlantıları sunucuda üretilir (adres ?tarama=&karar=&sonuc=). */
  kararBaglantisi: Record<TaramaKarari, string>;
  /** Sayfalama: sayfasız adres (?tarama=&karar=), sayfa ?sonuc= parametresinde. */
  sayfalama: { sayfa: number; sayfaSayisi: number; toplam: number; boyut: number; taban: string };
  kotaKalan: number;
}) {
  const router = useRouter();
  // Otomatik istek yok: yalnızca önbellekte olanlar hemen görünür (istek yapılmaz); gerisi "Google'dan getir" ile.
  const google = useGoogleBilgisi(props.satirlar.map((s) => s.id));
  const ham = useSyncExternalStore(taramaIsimAbone, () => taramaIsimAnlik(props.taramaId), () => "{}");
  let oturum: Record<string, TaramaIsmi> = {};
  try {
    oturum = ham ? (JSON.parse(ham) as Record<string, TaramaIsmi>) : {};
  } catch {
    oturum = {};
  }
  const [getirilenler, setGetirilenler] = useState<ReadonlySet<string>>(new Set());
  const [kararlar, setKararlar] = useState<Record<string, IncelemeDurumu>>(() =>
    Object.fromEntries(props.satirlar.map((s) => [s.id, s.inceleme])),
  );
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [secili, setSecili] = useState<ReadonlySet<string>>(new Set());
  const [sonToplu, setSonToplu] = useState<{ metin: string; idler: string[]; onceki: Record<string, IncelemeDurumu> } | null>(null);
  const kararsiz = props.satirlar.filter((s) => kararlar[s.id] === "incelenmedi").map((s) => s.id);
  // "Tümüyle ilgilen": geçilenler hariç sayfadakiler (zaten ilgilenilenler sunucuda "zaten kayıtlıydı" sayılır).
  const sayfaIlgilen = props.satirlar.filter((s) => kararlar[s.id] !== "ilgilenmiyor").map((s) => s.id);
  const seciliIdler = props.satirlar.filter((s) => secili.has(s.id)).map((s) => s.id);
  const [yazilanAdlar, setYazilanAdlar] = useState<Record<string, string>>({});
  const [adBildirimi, setAdBildirimi] = useState<string | null>(null);
  /** Kaydın kendi adı (sunucudan ya da bu sayfada "Adı kayda yaz" ile yazılan). */
  const kayitliAd = (s: SonucSatiri) => s.isletmeAdi?.trim() || yazilanAdlar[s.id] || null;
  const isimsiz = props.satirlar.filter((s) => !kayitliAd(s) && !oturum[s.id]?.ad).map((s) => s.id).slice(0, TOPLU_GETIR_AZAMI);
  const topluBirim = topluGetirTahmini(isimsiz.length);
  const topluKotaYetmez = isimsiz.length > 0 && props.kotaKalan < topluBirim;

  function ekrandakiAd(id: string): string {
    const oturumAd = oturum[id]?.ad?.trim();
    if (oturumAd) return oturumAd;
    const b = google.bilgi.get(id);
    return b && !("hata" in b) ? b.ad.trim() : "";
  }

  type IncelemeYaniti = { guncellenen: number; zatenAyni: number; guncellenenIdler: string[] };

  /** Tekli ve toplu aynı yol. Toplu işlemde sonuç metni ve "Geri al" için önceki kararlar tutulur. */
  async function isaretle(idler: string[], inceleme: IncelemeDurumu, toplu = false) {
    if (!idler.length) return;
    setHata(null);
    setSonToplu(null); // yeni işlem: önceki toplu işlem artık geri alınamaz
    setMesgul(true);
    const adlar: Record<string, string> = {};
    if (inceleme === "ilgileniyor") {
      for (const id of idler) {
        const satir = props.satirlar.find((s) => s.id === id);
        if (satir?.isletmeAdi?.trim()) continue;
        const ad = ekrandakiAd(id);
        if (ad) adlar[id] = ad;
      }
    }
    const s = await apiIstek<IncelemeYaniti>("/api/kayitlar/inceleme", {
      method: "POST",
      govde: { idler, inceleme, ...(Object.keys(adlar).length ? { adlar } : {}) },
    });
    setMesgul(false);
    if (!s.ok) return setHata(s.hata);
    const degisen = s.veri.guncellenenIdler;
    if (toplu) {
      setSonToplu({
        metin: topluSonucMetni(inceleme, s.veri.guncellenen, s.veri.zatenAyni),
        idler: degisen,
        onceki: Object.fromEntries(degisen.map((id) => [id, kararlar[id] ?? "incelenmedi"])),
      });
      setSecili(new Set());
    }
    setKararlar((k) => ({ ...k, ...Object.fromEntries(degisen.map((id) => [id, inceleme])) }));
    router.refresh(); // özet sayıları (Places'a gitmez)
  }

  /** Son toplu işlemi geri alır: kararı değişen her kayıt önceki kararına döner (ad alanına dokunulmaz). */
  async function topluGeriAl() {
    if (!sonToplu) return;
    setHata(null);
    setMesgul(true);
    const donen: Record<string, IncelemeDurumu> = {};
    for (const [durum, idler] of geriAlGruplari(sonToplu.onceki, sonToplu.idler)) {
      const s = await apiIstek<IncelemeYaniti>("/api/kayitlar/inceleme", { method: "POST", govde: { idler, inceleme: durum } });
      if (!s.ok) {
        setHata(s.hata);
        break;
      }
      for (const id of idler) donen[id] = durum;
    }
    setMesgul(false);
    setKararlar((k) => ({ ...k, ...donen }));
    setSonToplu(null);
    router.refresh();
  }

  /** İlgilenilmiş + adı boş + ekranda adı olan kayıtlar ("Adı kayda yaz"; en fazla bir sayfa). */
  const adiYazilacak = props.satirlar
    .filter((s) => kararlar[s.id] === "ilgileniyor" && !kayitliAd(s) && ekrandakiAd(s.id))
    .map((s) => s.id)
    .slice(0, SAYFA_BOYUTU);

  /** Ekrandaki adı kayda yazar; sunucu yalnızca ilgilenilmiş ve adı boş kayda yazar (dolu ad ezilmez, adres yok). */
  async function adlariYaz(idler: string[]) {
    const adlar = Object.fromEntries(idler.map((id) => [id, ekrandakiAd(id)]).filter(([, ad]) => ad));
    if (!Object.keys(adlar).length) return;
    setHata(null);
    setAdBildirimi(null);
    setMesgul(true);
    const s = await apiIstek<{ yazilan: number; yazilanIdler: string[] }>("/api/kayitlar/adlar", { method: "POST", govde: { adlar } });
    setMesgul(false);
    if (!s.ok) return setHata(s.hata);
    setYazilanAdlar((y) => ({ ...y, ...Object.fromEntries(s.veri.yazilanIdler.map((id) => [id, adlar[id]])) }));
    if (idler.length > 1) setAdBildirimi(`${sayiYaz(s.veri.yazilan)} kaydın adı kayıtlara yazıldı.`);
    router.refresh();
  }

  function secimDegistir(id: string, isaretli: boolean) {
    setSecili((onceki) => {
      const yeni = new Set(onceki);
      if (isaretli) yeni.add(id);
      else yeni.delete(id);
      return yeni;
    });
  }

  return (
    <section aria-labelledby="sonuclar-baslik" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="sonuclar-baslik" className="text-xl font-semibold">
            Son tarama: {props.baslik}
          </h2>
          <p className="text-soluk">
            {sayiYaz(props.sayilar.bulunan)} işletme bulundu ·{" "}
            <strong className="text-metin">{sayiYaz(props.sayilar.incelenmedi)} incelenmedi</strong> ·{" "}
            {sayiYaz(props.sayilar.ilgilenilen)} ilgilenilen
          </p>
        </div>
        <SekmeGrubu
          etiket="Sonuç süzgeci"
          secili={props.karar}
          secenekler={TARAMA_KARARLARI.map((k) => ({ deger: k, ad: TARAMA_KARAR_ADLARI[k], href: props.kararBaglantisi[k] }))}
        />
      </div>

      {(hata || google.hata) && (
        <p role="alert" className="text-sm text-tehlike">
          {hata ?? google.hata}
        </p>
      )}

      {adBildirimi && (
        <p role="status" className="rounded-xl bg-ana-acik px-4 py-2.5 text-sm">
          {adBildirimi}
        </p>
      )}

      {sonToplu && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-ana-acik px-4 py-2.5 text-sm">
          {sonToplu.metin}.
          {sonToplu.idler.length > 0 && (
            <Dugme tur="metin" disabled={mesgul} onClick={() => void topluGeriAl()}>
              Geri al
            </Dugme>
          )}
        </p>
      )}

      {seciliIdler.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Seçilen sonuçlar">
          <Dugme tur="ana" boyut="kucuk" disabled={mesgul} onClick={() => void isaretle(seciliIdler, "ilgileniyor", true)}>
            Seçilenlerle ilgilen ({sayiYaz(seciliIdler.length)})
          </Dugme>
          <Dugme boyut="kucuk" disabled={mesgul} onClick={() => void isaretle(seciliIdler, "ilgilenmiyor", true)}>
            Seçilenleri geç ({sayiYaz(seciliIdler.length)})
          </Dugme>
          <Dugme tur="metin" disabled={mesgul} onClick={() => setSecili(new Set())}>
            Seçimi kaldır
          </Dugme>
        </div>
      )}

      {props.satirlar.length === 0 ? (
        <p className="kart text-soluk">Bu süzgeçte sonuç yok.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {props.satirlar.map((s) => {
            const b = google.bilgi.get(s.id);
            const onbellek = b && !("hata" in b) ? b : null;
            const saklanan = oturum[s.id];
            const yer = onbellek ?? (saklanan ? { ad: saklanan.ad, adres: saklanan.adres, konum: null } : null);
            const karar = kararlar[s.id];
            const yukleniyor = google.yukleniyor.has(s.id);
            return (
              <li
                key={s.id}
                className={`flex flex-col gap-3.5 rounded-kart bg-white p-5 ${
                  karar === "ilgileniyor" ? "border-2 border-ana" : karar === "ilgilenmiyor" ? "border border-kenar opacity-60" : "border border-kenar"
                }`}
              >
                <div className="flex items-start gap-3">
                  <OnayKutusu
                    className="mt-1 shrink-0"
                    etiket={`Seç: ${s.isletmeAdi ?? yer?.ad ?? GOOGLE_ADSIZ}`}
                    checked={secili.has(s.id)}
                    disabled={mesgul}
                    onChange={(e) => secimDegistir(s.id, e.target.checked)}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {kayitliAd(s) ? (
                      <span className="text-base font-semibold">{kayitliAd(s)}</span>
                    ) : yer ? (
                      <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
                        {yer.ad} <GoogleEtiketi />
                      </span>
                    ) : (
                      <span className="text-soluk">{GOOGLE_ADSIZ}</span>
                    )}
                    {yer ? (
                      <>
                        {yer.adres && <span className="text-ufak text-soluk">{yer.adres}</span>}
                        <span role="note" className="text-xs text-soluk">
                          {googleKaynakNotu(getirilenler.has(s.id) ? { tur: "google" } : { tur: "onbellek" })}
                        </span>
                      </>
                    ) : b && "hata" in b ? (
                      <span className="text-ufak text-soluk">{b.hata}</span>
                    ) : (
                      !kayitliAd(s) && (
                        <span className="flex flex-wrap items-baseline gap-x-2 text-ufak">
                          <Dugme
                            tur="metin"
                            yukleniyor={yukleniyor}
                            onClick={() => {
                              setGetirilenler((g) => new Set(g).add(s.id));
                              void google.goster([s.id]);
                            }}
                          >
                            {"Google'dan getir"}
                          </Dugme>
                          <span className="text-xs text-soluk">aylık kullanımdan düşer</span>
                        </span>
                      )
                    )}
                  </div>
                  {yer?.konum && props.merkez && (
                    <span className="text-ufak whitespace-nowrap text-soluk">{mesafeMetni(props.merkez, yer.konum)}</span>
                  )}
                </div>
                {karar === "incelenmedi" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="dugme-ana dugme-kucuk" disabled={mesgul} onClick={() => void isaretle([s.id], "ilgileniyor")}>
                      İlgilen
                    </button>
                    <button type="button" className="dugme dugme-kucuk" disabled={mesgul} onClick={() => void isaretle([s.id], "ilgilenmiyor")}>
                      Geç
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    {karar === "ilgileniyor" ? (
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link href={`/kayitlar?grup=tum&secili=${s.id}`} className="text-ufak font-semibold text-ana-koyu hover:underline">
                          Kayıtlara eklendi
                        </Link>
                        {adiYazilacak.includes(s.id) && (
                          <Dugme tur="metin" className="text-ufak" disabled={mesgul} onClick={() => void adlariYaz([s.id])}>
                            Adı kayda yaz
                          </Dugme>
                        )}
                      </span>
                    ) : (
                      <span className="text-ufak text-soluk">Geçildi</span>
                    )}
                    <Dugme tur="metin" className="text-ufak" disabled={mesgul} onClick={() => void isaretle([s.id], "incelenmedi")}>
                      Geri al
                    </Dugme>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ufak text-soluk">
          Google bilgileri yalnızca istediğiniz kayıt için getirilir, kaydedilmez. İlgilendikleriniz Kayıtlar&apos;a eklenir.
          <GoogleAtfi />
        </span>
        <div className="flex flex-wrap gap-2">
          {isimsiz.length > 0 && (
            <button
              type="button"
              className="dugme dugme-kucuk"
              disabled={mesgul || topluKotaYetmez || google.yukleniyor.size > 0}
              onClick={() => {
                if (topluKotaYetmez) return;
                setGetirilenler((g) => new Set([...g, ...isimsiz]));
                void (async () => {
                  const s = await apiIstek<{ sonuclar: Record<string, { ad: string; adres: string | null } | { hata: string }> }>(
                    "/api/kayitlar/canli",
                    { method: "POST", govde: { idler: isimsiz, toplu: true } },
                  );
                  if (!s.ok) return setHata(s.hata);
                  const ek: Record<string, TaramaIsmi> = {};
                  for (const [id, b] of Object.entries(s.veri.sonuclar)) {
                    if (!("hata" in b)) ek[id] = { ad: b.ad, adres: b.adres };
                  }
                  taramaIsimleriYaz(props.taramaId, ek);
                  const bos = props.satirlar.filter((x) => kararlar[x.id] === "ilgileniyor" && !kayitliAd(x) && ek[x.id]?.ad).length;
                  setAdBildirimi(
                    bos ? `${sayiYaz(bos)} kaydın adı boş — kayıtlara yazmak için 'Bu sayfadaki adları kayıtlara yaz'` : null,
                  );
                })();
              }}
            >
              Bu sayfadakileri getir · {sayiYaz(topluBirim)} birim
            </button>
          )}
          {adiYazilacak.length > 0 && (
            <Dugme boyut="kucuk" disabled={mesgul} onClick={() => void adlariYaz(adiYazilacak)}>
              Bu sayfadaki adları kayıtlara yaz ({sayiYaz(adiYazilacak.length)})
            </Dugme>
          )}
          {kararsiz.length > 0 && (
            <>
              <Dugme boyut="kucuk" disabled={mesgul} onClick={() => void isaretle(kararsiz, "ilgilenmiyor", true)}>
                Bu sayfadakileri geç
              </Dugme>
              <Dugme tur="ana" boyut="kucuk" disabled={mesgul} onClick={() => void isaretle(sayfaIlgilen, "ilgileniyor", true)}>
                Bu sayfadakilerin tümüyle ilgilen
              </Dugme>
            </>
          )}
        </div>
      </div>
      <Sayfalama className="mt-3" {...props.sayfalama} param="sonuc" kayitAdi="sonuç" />
    </section>
  );
}
