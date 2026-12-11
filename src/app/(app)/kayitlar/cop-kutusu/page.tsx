import type { Metadata } from "next";
import Link from "next/link";
import { SayfaBasligi } from "@/components/sayfa-basligi";
import { COP_KUTUSU_GUN } from "@/lib/sabitler";
import { sayfaBaglami } from "@/server/oturum";
import { copKutusu } from "@/server/repo/cop-kutusu";
import { sohbetCopListesi } from "@/server/repo/gelen-kutusu";
import { CopKutusuEkrani } from "./ekran";

export const metadata: Metadata = { title: "Çöp kutusu" };

export default async function CopKutusuSayfasi({ searchParams }: PageProps<"/kayitlar/cop-kutusu">) {
  const { ctx } = await sayfaBaglami();
  const yonetici = ctx.rol === "yonetici";
  const sayfa = Number((await searchParams).sayfa ?? "1") || 1;
  return (
    <>
      <SayfaBasligi baslik="Çöp kutusu" aciklama={`Silinen kayıtlar ve sohbetler ${COP_KUTUSU_GUN} gün sonra kalıcı silinir. Yalnızca yönetici.`}>
        <Link href="/kayitlar" className="dugme">
          Kayıtlara dön
        </Link>
      </SayfaBasligi>
      {yonetici ? <CopKutusuEkrani {...copKutusu(ctx, { sayfa })} sohbetler={sohbetCopListesi(ctx)} /> : <p className="text-sm">Bu ekran yalnızca yöneticiye açıktır.</p>}
    </>
  );
}
