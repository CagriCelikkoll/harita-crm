import type { Metadata } from "next";
import Link from "next/link";
import { SayfaBasligi } from "@/components/sayfa-basligi";
import { sayfaBaglami } from "@/server/oturum";
import { mukerrerGruplari } from "@/server/repo/mukerrer";
import { MukerrerEkrani } from "./ekran";

export const metadata: Metadata = { title: "Mükerrer kayıtlar" };

export default async function MukerrerSayfasi() {
  const { ctx } = await sayfaBaglami();
  const yonetici = ctx.rol === "yonetici";
  const veri = yonetici ? mukerrerGruplari(ctx) : { toplam: 0, gruplar: [] };
  return (
    <>
      <SayfaBasligi baslik="Mükerrer kayıtlar" aciklama="Aynı telefon ya da place_id. Yalnızca yönetici birleştirebilir.">
        <Link href="/kayitlar" className="dugme">
          Kayıtlara dön
        </Link>
      </SayfaBasligi>
      {yonetici ? <MukerrerEkrani toplam={veri.toplam} gruplar={veri.gruplar} /> : <p className="text-sm">Bu ekran yalnızca yöneticiye açıktır.</p>}
    </>
  );
}
