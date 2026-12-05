import type { Metadata } from "next";
import { AyarBolumu } from "@/components/arayuz/kart";
import { BilgiNotu } from "@/components/arayuz/not";
import { DEMO_KAPALI, demoModu } from "@/lib/demo";
import { dusukKaliteSaatSiniriDto } from "@/server/servisler/ayarlar-dto";
import { baglantilarDurumu, sablonlar } from "@/server/servisler/whatsapp-api";
import { DusukKaliteSaatSiniriAyari } from "../dusuk-kalite-saat-siniri";
import { ayarBolumuBaglami } from "../erisim";
import { WhatsappNumaralari } from "../whatsapp-numaralari";

export const metadata: Metadata = { title: "WhatsApp (Meta) · Ayarlar" };

export default async function WhatsappSayfasi({ searchParams }: PageProps<"/ayarlar/whatsapp">) {
  const { ctx } = await ayarBolumuBaglami("whatsapp");
  // Demo ortamı: Meta bağlantısı kurulmaz/değiştirilmez (istekler de src/proxy.ts'te 403); gönderimler simüle edilir.
  if (demoModu()) {
    return (
      <AyarBolumu baslik="WhatsApp (Meta Business)" aciklama={`${DEMO_KAPALI}.`}>
        <BilgiNotu ton="uyari">
          <p className="font-semibold">{DEMO_KAPALI}</p>
          <p>Meta bağlantı ayarları bu tanıtım ortamında kullanılamaz. WhatsApp mesajları ve kampanyalar Meta&apos;ya gitmez; &quot;Gönderildi (demo)&quot; olarak kaydedilir.</p>
        </BilgiNotu>
      </AyarBolumu>
    );
  }
  const p = await searchParams;
  const numara = typeof p.numara === "string" ? p.numara : null;
  const liste = baglantilarDurumu(ctx);
  return (
    <AyarBolumu
      baslik="WhatsApp (Meta Business)"
      aciklama="Meta Business hesabınızdaki WhatsApp numaralarıyla onaylı şablon mesajları gönderin. Her numaranın kurulumu ve test modu ayrıdır. Meta mesaj ücretini doğrudan işletmenizin hesabından keser."
    >
      <DusukKaliteSaatSiniriAyari ilk={dusukKaliteSaatSiniriDto(ctx)} />
      <WhatsappNumaralari
        ilk={liste}
        ilkSablonlar={Object.fromEntries(liste.map((b) => [b.id!, sablonlar(ctx, b.id!)]))}
        ilkSecili={numara}
      />
    </AyarBolumu>
  );
}
