import type { Metadata } from "next";
import Link from "next/link";
import { SayfaBasligi } from "@/components/sayfa-basligi";
import { ICE_AKTARMA_AZAMI_SATIR } from "@/lib/ice-aktarma";
import { sayfaBaglami } from "@/server/oturum";
import { iceAktarmaGecmisi } from "@/server/repo/ice-aktarmalar";
import { IceAktarmaGecmisi } from "./gecmis";
import { IceAktarmaSihirbazi } from "./sihirbaz";

export const metadata: Metadata = { title: "Kişileri içe aktar" };

export default async function IceAktarSayfasi() {
  const { ctx } = await sayfaBaglami();
  const gecmis = iceAktarmaGecmisi(ctx);
  return (
    <>
      <SayfaBasligi
        baslik="Kişileri içe aktar"
        aciklama={`CSV, XLSX ya da Google Kişiler CSV'si; tek seferde en fazla ${ICE_AKTARMA_AZAMI_SATIR.toLocaleString("tr")} satır. Ad ve telefon çalışma alanınızın verisi olarak saklanır.`}
      >
        <Link href="/kayitlar" className="dugme">
          Kayıtlara dön
        </Link>
      </SayfaBasligi>
      <div className="space-y-6">
        <IceAktarmaSihirbazi />
        <IceAktarmaGecmisi satirlar={gecmis} yonetici={ctx.rol === "yonetici"} />
      </div>
    </>
  );
}
