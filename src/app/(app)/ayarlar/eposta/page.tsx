import type { Metadata } from "next";
import { AyarBolumu } from "@/components/arayuz/kart";
import { BilgiNotu } from "@/components/arayuz/not";
import { DEMO_KAPALI, demoModu } from "@/lib/demo";
import { mesajlasmaAyarlariDto } from "@/server/servisler/ayarlar-dto";
import { ayarBolumuBaglami } from "../erisim";
import { EpostaAyarlari } from "../mesajlasma-ayarlari";

export const metadata: Metadata = { title: "E-posta · Ayarlar" };

export default async function Sayfa() {
  const { ctx } = await ayarBolumuBaglami("eposta");
  // Demo ortamı: SMTP bağlantısı kurulmaz/değiştirilmez (istekler de src/proxy.ts'te 403); e-posta gönderimleri simüle edilir.
  if (demoModu()) {
    return (
      <AyarBolumu baslik="E-posta" aciklama={`${DEMO_KAPALI}.`}>
        <BilgiNotu ton="uyari">
          <p className="font-semibold">{DEMO_KAPALI}</p>
          <p>SMTP ayarları bu tanıtım ortamında kullanılamaz. E-posta kampanyaları ve davet e-postaları gönderilmez; kampanyalar test modunda kaydedilir, davet bağlantısı ekranda gösterilir.</p>
        </BilgiNotu>
      </AyarBolumu>
    );
  }
  return (
    <AyarBolumu baslik="E-posta" aciklama="Kendi alan adınızdaki e-posta hesabıyla, kendi gönderen adresinizden gönderim yapılır.">
      <EpostaAyarlari ilk={mesajlasmaAyarlariDto(ctx)} />
    </AyarBolumu>
  );
}
