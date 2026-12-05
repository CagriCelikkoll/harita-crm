import type { Metadata } from "next";
import { AyarBolumu } from "@/components/arayuz/kart";
import { BilgiNotu } from "@/components/arayuz/not";
import { DEMO_KAPALI, demoModu } from "@/lib/demo";
import { mesajlasmaAyarlariDto } from "@/server/servisler/ayarlar-dto";
import { ayarBolumuBaglami } from "../erisim";
import { SmsAyarlari } from "../mesajlasma-ayarlari";

export const metadata: Metadata = { title: "SMS · Ayarlar" };

export default async function Sayfa() {
  const { ctx } = await ayarBolumuBaglami("sms");
  // Demo ortamı: Netgsm bağlantısı kurulmaz/değiştirilmez (istekler de src/proxy.ts'te 403); SMS gönderimleri simüle edilir.
  if (demoModu()) {
    return (
      <AyarBolumu baslik="SMS" aciklama={`${DEMO_KAPALI}.`}>
        <BilgiNotu ton="uyari">
          <p className="font-semibold">{DEMO_KAPALI}</p>
          <p>Netgsm ayarları bu tanıtım ortamında kullanılamaz. SMS kampanyaları Netgsm&apos;e gitmez; test modunda kaydedilir.</p>
        </BilgiNotu>
      </AyarBolumu>
    );
  }
  return (
    <AyarBolumu baslik="SMS" aciklama="Netgsm hesabınız ve onaylı SMS başlığınızla gönderim yapılır.">
      <SmsAyarlari ilk={mesajlasmaAyarlariDto(ctx)} />
    </AyarBolumu>
  );
}
