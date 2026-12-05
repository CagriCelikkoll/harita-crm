// İstemci seçimi: demo ortamında (DEMO_MODU=1) demo istemci (Meta'ya hiç gidilmez; gönderimler simüle edilir);
// testlerde (VITEST) ve WHATSAPP_API_MOCK=1 iken sahte istemci; aksi halde gerçek Graph API.
// Testler hiçbir koşulda gerçek ağa çıkmaz. Meta'ya giden her çağrı bu fabrikadan geçer.
import "server-only";
import { demoModu } from "@/lib/demo";
import { demoWhatsappIstemcisi } from "./demo";
import { gercekWhatsappIstemcisi } from "./istemci";
import { mockWhatsappIstemcisi } from "./mock";
import type { GraphBaglantisi, WhatsappApiIstemcisi } from "./tipler";

export * from "./tipler";

export const mockKullaniliyor = () => process.env.VITEST === "true" || process.env.WHATSAPP_API_MOCK === "1";

export function whatsappApiIstemcisi(b: GraphBaglantisi): WhatsappApiIstemcisi {
  if (demoModu()) return demoWhatsappIstemcisi(b);
  return mockKullaniliyor() ? mockWhatsappIstemcisi(b) : gercekWhatsappIstemcisi(b);
}
