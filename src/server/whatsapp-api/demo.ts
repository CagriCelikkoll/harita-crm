// Demo ortamının (DEMO_MODU=1) WhatsApp istemcisi: Meta'ya (graph.facebook.com) HİÇBİR istek yapmaz.
// whatsappApiIstemcisi (index.ts) demo modunda yalnızca bunu döner; mesaj, kampanya, medya ve okundu gönderimlerinin
// hepsi bu tek noktadan geçtiği için başka yerde demo denetimi gerekmez.
//  - Gönderimler (şablon, metin, medya) simüle edilir: "wamid.DEMO.…" kimliği döner; kayıt "gönderildi" olur ve
//    arayüzde "Gönderildi (demo)" görünür (lib/demo.ts demoGonderimiMi).
//  - Numara bilgisi sabittir (kalite yeşil); WABA'da yalnızca bağlantının kendi numarası vardır.
//  - Şablon listesi sabit iki demo şablonudur (örnek veri betiği senkronize eder).
//  - Webhook aboneliği ve Meta'dan medya indirme kapalıdır (hata döner).
import { randomBytes } from "node:crypto";
import { DEMO_KAPALI, DEMO_KIMLIK_ONEKI } from "@/lib/demo";
import { GraphHatasi, type GraphBaglantisi, type MetaSablon, type WhatsappApiIstemcisi } from "./tipler";

/** Demo şablonları (Meta'da onaylı gibi). */
export const DEMO_SABLONLARI: readonly MetaSablon[] = [
  {
    id: "demo-sablon-1",
    name: "demo_tanitim",
    language: "tr",
    status: "APPROVED",
    category: "MARKETING",
    parameter_format: "POSITIONAL",
    components: [
      { type: "BODY", text: "Merhaba {{1}}, bu ay seçili ürünlerde %15 indirim var. Ayrıntılar için bu mesaja yanıt verebilirsiniz." },
      { type: "FOOTER", text: "Almak istemiyorsanız aşağıdaki butona dokunun." },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Abonelikten çık" }] },
    ],
  },
  {
    id: "demo-sablon-2",
    name: "demo_randevu_hatirlatma",
    language: "tr",
    status: "APPROVED",
    category: "UTILITY",
    parameter_format: "POSITIONAL",
    components: [{ type: "BODY", text: "Sayın {{1}}, yarınki randevunuzu hatırlatırız. Değişiklik için bize yazabilirsiniz." }],
  },
];

const kapali = () => new GraphHatasi(`${DEMO_KAPALI}: Meta bağlantısı yok.`, 403);
const demoKimligi = () => `${DEMO_KIMLIK_ONEKI}${randomBytes(12).toString("hex").toUpperCase()}`;

export function demoWhatsappIstemcisi(b: GraphBaglantisi): WhatsappApiIstemcisi {
  const gonderildi = async () => ({ wamid: demoKimligi(), durum: "accepted" });
  return {
    async medyaBilgisi() {
      throw kapali();
    },
    async medyaAkisi() {
      throw kapali();
    },
    async medyaYukle() {
      return `demo-medya-${randomBytes(8).toString("hex")}`;
    },
    mesajGonder: gonderildi,
    metinGonder: gonderildi,
    medyaGonder: gonderildi,
    async okunduBildir() {},
    async numaraBilgisi() {
      return {
        id: b.phoneNumberId,
        gorunenNumara: "+90 555 000 00 00",
        dogrulanmisAd: "Demo İşletmesi",
        kalite: "GREEN",
        limitKatmani: "TIER_1K",
        gonderimDurumu: "AVAILABLE",
        metaDurumu: "CONNECTED",
        kodDogrulamaDurumu: "VERIFIED",
      };
    },
    async wabaNumaralari() {
      return [b.phoneNumberId];
    },
    async sablonlar() {
      return structuredClone([...DEMO_SABLONLARI]);
    },
    async uygulamayiAboneEt() {
      throw kapali();
    },
  };
}
