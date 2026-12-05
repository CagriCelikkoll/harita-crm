// Kampanya ve kuyruk satırlarının istemciye giden biçimi (alıcı adresi içermez).
import { demoGonderimiMi } from "@/lib/demo";
import { kaliteOnayNotu } from "@/lib/kalite-onay";
import type { KampanyaDurumu, KuyrukKanali, MesajDurumu } from "@/lib/mesajlasma";
import type { Kalite } from "@/lib/whatsapp-api";
import type { KampanyaFiltresi, kampanyaGetir, kampanyaMesajlari } from "../repo/kampanyalar";

export type KampanyaDto = {
  id: string;
  ad: string;
  kanal: KuyrukKanali;
  konu: string | null;
  sablon: string;
  bosIsimHitabi: string | null;
  filtre: KampanyaFiltresi;
  sandbox: boolean;
  /** Tek alıcılı kampanya (gelen kutusu "Şablon gönder"). */
  tekil: boolean;
  durum: KampanyaDurumu;
  planlananTarih: string | null;
  olusturmaTarihi: string;
  baslamaTarihi: string | null;
  tamamlanmaTarihi: string | null;
  sayilar: Record<MesajDurumu, number>;
  nedenler: { durum: MesajDurumu; neden: string | null; n: number }[];
  /** WhatsApp: sistemin duraklatma nedeni (DURAKLATMA_NEDEN_ADLARI). */
  duraklatmaNedeni: string | null;
  /** WhatsApp: Meta teslim bildirimleri (sent / delivered / read / failed + hata kodu). */
  teslim: { durum: string | null; kod: number | null; n: number }[];
  /** WhatsApp: Meta’nın ücretlendirdiği iletiler (kategori bazında). */
  ucretli: { kategori: string | null; n: number }[];
  /** WhatsApp: gönderen numaranın etiketi ("Merkez · …4567"; silinmişse "Silinmiş numara"). Diğer kanallarda null. */
  numara: string | null;
  /** WhatsApp: son bilinen kalite (devam ettirme onayı). Diğer kanallarda null. */
  numaraKalitesi: { kalite: Kalite | null; sonKontrol: string | null } | null;
  /** Düşük kalitede yönetici onayı notu; yoksa null. */
  kaliteOnayNotu: string | null;
};

type KampanyaSatiri = Omit<NonNullable<ReturnType<typeof kampanyaGetir>>, "nedenler" | "teslim" | "ucretli"> & {
  nedenler?: KampanyaDto["nedenler"];
  teslim?: KampanyaDto["teslim"];
  ucretli?: KampanyaDto["ucretli"];
};

export const kampanyaDto = (
  k: KampanyaSatiri,
  numara: string | null = null,
  kalite: { kalite: Kalite | null; sonKontrol: string | null } | null = null,
): KampanyaDto => ({
  id: k.id,
  ad: k.ad,
  kanal: k.kanal,
  konu: k.konu,
  sablon: k.sablon,
  bosIsimHitabi: k.bosIsimHitabi,
  filtre: k.filtre,
  sandbox: k.sandbox,
  tekil: k.tekil,
  durum: k.durum,
  planlananTarih: k.planlananTarih?.toISOString() ?? null,
  olusturmaTarihi: k.olusturmaTarihi.toISOString(),
  baslamaTarihi: k.baslamaTarihi?.toISOString() ?? null,
  tamamlanmaTarihi: k.tamamlanmaTarihi?.toISOString() ?? null,
  sayilar: k.sayilar,
  nedenler: k.nedenler ?? [],
  duraklatmaNedeni: k.duraklatmaNedeni,
  teslim: k.teslim ?? [],
  ucretli: k.ucretli ?? [],
  numara,
  numaraKalitesi: kalite,
  kaliteOnayNotu: kaliteOnayNotu(k),
});

type MesajSatiri = ReturnType<typeof kampanyaMesajlari>["mesajlar"][number];
export type MesajDto = Omit<MesajSatiri, "sonrakiDeneme" | "gonderimTarihi" | "saglayiciKimligi"> & {
  sonrakiDeneme: string | null;
  gonderimTarihi: string | null;
  /** Demo ortamında simüle edilen gönderim (Meta'ya gitmedi; lib/demo.ts). Yalnızca öyleyse alan bulunur. */
  demo?: true;
};

/** Sağlayıcı kimliği istemciye gitmez; yalnızca demo gönderimi işareti türetilir. */
export const mesajDto = ({ saglayiciKimligi, ...m }: MesajSatiri): MesajDto => ({
  ...m,
  sonrakiDeneme: m.sonrakiDeneme?.toISOString() ?? null,
  gonderimTarihi: m.gonderimTarihi?.toISOString() ?? null,
  ...(demoGonderimiMi(saglayiciKimligi) ? { demo: true as const } : {}),
});
