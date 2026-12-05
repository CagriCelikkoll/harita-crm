// İşlemsel e-posta (davet vb.). 1. aşamada yalnızca konsol adaptörü vardır: e-posta gönderilmez,
// sunucu günlüğüne yazılır; davet bağlantısı Ayarlar ekranında da gösterilir.
// Gerçek gönderim için (SMTP, Resend, SES…) bu arayüzü uygulayan bir adaptör eklenip
// postaciAl() içinde seçilmelidir.
// Demo ortamında (DEMO_MODU=1) hiçbir e-posta gönderilmez, günlüğe de yazılmaz (e-posta sunucusu yokmuş gibi);
// davet bağlantısı yine ekranda gösterilir. İleride gerçek adaptör eklense de demo bu dalda kalır.
import { demoModu } from "@/lib/demo";

export type Eposta = { kime: string; konu: string; metin: string };

export interface Postaci {
  readonly ad: string;
  gonder(eposta: Eposta): Promise<void>;
}

const konsolPostaci: Postaci = {
  ad: "konsol",
  async gonder(e) {
    console.info(`[e-posta:konsol] Kime: ${e.kime}\nKonu: ${e.konu}\n\n${e.metin}\n`);
  },
};

const demoPostaci: Postaci = {
  ad: "demo",
  async gonder() {},
};

export function postaciAl(): Postaci {
  if (demoModu()) return demoPostaci;
  return konsolPostaci;
}
