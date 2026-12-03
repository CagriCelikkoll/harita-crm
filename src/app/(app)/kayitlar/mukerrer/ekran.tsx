"use client";
// Mükerrer gruplar: önerilen ana kayıt, alan alan hangi kaydın değeri kalacak, birleştir ya da tüm gruplar.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Diyalog } from "@/components/arayuz/diyalog";
import { apiIstek } from "@/lib/api-istemci";
import { sayiYaz } from "@/lib/bicim";
import type { MukerrerAlan, MukerrerGrupGorunumu } from "@/server/repo/mukerrer";

const ALANLAR: { alan: MukerrerAlan; ad: string }[] = [
  { alan: "isletmeAdi", ad: "İşletme adı" },
  { alan: "yetkiliAdi", ad: "Yetkili" },
  { alan: "eposta", ad: "E-posta" },
  { alan: "ekTelefon", ad: "Telefon" },
  { alan: "aliciTuru", ad: "Alıcı türü" },
];

const etiket = (k: MukerrerGrupGorunumu["kayitlar"][number]) =>
  k.isletmeAdi?.trim() || k.yetkiliAdi?.trim() || k.ekTelefon || k.id.slice(0, 8);

export function MukerrerEkrani(props: { toplam: number; gruplar: MukerrerGrupGorunumu[] }) {
  const router = useRouter();
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [onay, setOnay] = useState(false);
  const [secim, setSecim] = useState<Record<string, Partial<Record<MukerrerAlan, string>>>>({});

  async function birlestir(govde: { tumu: true } | { anaId: string; alanlar?: Partial<Record<MukerrerAlan, string>> }) {
    setHata(null);
    setMesgul(true);
    const s = await apiIstek<{ sonuc: { grup: number; cop: number } }>("/api/kayitlar/mukerrer", { method: "POST", govde });
    setMesgul(false);
    setOnay(false);
    if (!s.ok) return setHata(s.hata);
    router.refresh();
  }

  if (!props.toplam) return <p className="text-sm text-soluk">Aynı telefon ya da place_id ile eşleşen kayıt yok.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {sayiYaz(props.toplam)} grup. Etiketler ve notlar her zaman birleşir. Diğer kayıtlar çöp kutusuna taşınır; geri
          yüklenebilir. Herhangi bir kayıtta RET varsa ana kayıt RET olur.
        </p>
        <button type="button" className="dugme-ana" disabled={mesgul} onClick={() => setOnay(true)}>
          Tüm grupları önerilen şekilde birleştir
        </button>
      </div>
      {hata && (
        <p role="alert" className="text-sm text-tehlike">
          {hata}
        </p>
      )}
      {props.gruplar.map((g) => {
        const alan = secim[g.anaId] ?? {};
        return (
          <section key={g.anaId} className="kart space-y-3">
            <h2 className="font-semibold">Önerilen ana kayıt: {etiket(g.kayitlar[0])}</h2>
            <ul className="space-y-1 text-sm">
              {g.kayitlar.map((k) => (
                <li key={k.id}>
                  {k.id === g.anaId ? "Ana · " : ""}
                  {etiket(k)} · {k.ekTelefon ?? "telefon yok"} · izin {k.izin} / {k.iletiIzni} · {k.dolu} dolu alan
                  {k.etiketler.length ? ` · etiket: ${k.etiketler.join(", ")}` : ""}
                  {k.notlar ? ` · not: ${k.notlar}` : ""}
                </li>
              ))}
            </ul>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ALANLAR.map((a) => (
                <label key={a.alan} className="etiket">
                  {a.ad}
                  <select
                    className="girdi"
                    value={alan[a.alan] ?? g.anaId}
                    onChange={(e) => setSecim((s) => ({ ...s, [g.anaId]: { ...s[g.anaId], [a.alan]: e.target.value } }))}
                  >
                    {g.kayitlar.map((k) => (
                      <option key={k.id} value={k.id}>
                        {etiket(k)}: {String(k[a.alan] ?? "—")}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              type="button"
              className="dugme"
              disabled={mesgul}
              onClick={() => void birlestir({ anaId: g.anaId, alanlar: { ...Object.fromEntries(ALANLAR.map((a) => [a.alan, g.anaId])), ...alan } })}
            >
              Birleştir
            </button>
          </section>
        );
      })}
      {props.toplam > props.gruplar.length && (
        <p className="text-sm text-soluk">İlk {props.gruplar.length} grup listeleniyor. Tümünü birleştir listedekilerin dışındakileri de alır.</p>
      )}
      <Diyalog
        acik={onay}
        onKapat={() => setOnay(false)}
        baslik="Tüm mükerrer gruplar birleştirilsin mi?"
        eylemler={
          <>
            <button type="button" className="dugme" onClick={() => setOnay(false)}>
              Vazgeç
            </button>
            <button type="button" className="dugme-ana" disabled={mesgul} onClick={() => void birlestir({ tumu: true })}>
              Birleştir
            </button>
          </>
        }
      >
        <p className="text-sm">
          {sayiYaz(props.toplam)} grubun önerilen ana kaydı kalır; diğer kayıtlar çöp kutusuna taşınır. Olaylar, sohbetler ve
          kampanya geçmişi ana kayda geçer. RET olan bir kayıt varsa ana kayıt RET olur. Bu işlem denetim kaydına yazılır.
        </p>
      </Diyalog>
    </div>
  );
}
