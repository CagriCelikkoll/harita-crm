// Görüşme penceresi: Google'dan telefon. Sonuç YALNIZCA bu isteğin yanıtındadır; kayda, olaya ve denetim
// kaydına yazılmaz. Çağrıdan önce tahmin (kayıt × Place Details Enterprise) kotayla karşılaştırılır; yetmezse
// hiçbir çağrı yapılmaz. Başka çalışma alanının kaydı yok sayılır.
import { GORUSME_ONAY_AZAMI, GORUSME_ONAY_SINIRI_METNI } from "@/lib/mesajlasma";
import { telefonGetirTahmini } from "@/lib/places-birimleri";
import { KayitKuraliHatasi, type TenantContext } from "../repo/baglam";
import { kayitlariGetir } from "../repo/kayitlar";
import { kotaDurumu } from "../repo/kullanim";
import { canliBilgiGetir } from "./canli-bilgi";

export type GorusmeTelefonu = { telefon: string | null } | { hata: string };

export async function gorusmeTelefonlariGetir(
  ctx: TenantContext,
  idler: string[],
): Promise<{ durum: "kota" } | { durum: "tamam"; sonuclar: Record<string, GorusmeTelefonu>; kalan: number }> {
  const benzersiz = [...new Set(idler)];
  if (benzersiz.length > GORUSME_ONAY_AZAMI) throw new KayitKuraliHatasi(GORUSME_ONAY_SINIRI_METNI, 400);
  if (benzersiz.length === 0) throw new KayitKuraliHatasi("Kayıt seçin.", 400);

  const kayitlar = kayitlariGetir(ctx, benzersiz);
  // Numarası kayıtta olan satır çağrılmaz: kota tahmini yalnız boş Google kayıtlarıdır.
  const google = kayitlar.filter((k) => k.placeId && !k.ekTelefon?.trim());
  if (google.length > 0 && kotaDurumu(ctx).kalan < telefonGetirTahmini(google.length)) return { durum: "kota" };

  const canli = google.length ? await canliBilgiGetir(ctx, google.map((k) => k.placeId!), "telefon") : new Map();
  const sonuclar: Record<string, GorusmeTelefonu> = {};
  for (const k of kayitlar) {
    if (!k.placeId) {
      sonuclar[k.id] = { hata: "Google kaydı değil" };
      continue;
    }
    if (k.ekTelefon?.trim()) {
      sonuclar[k.id] = { hata: "Numarası olan satır getirilmez" };
      continue;
    }
    const c = canli.get(k.placeId);
    if (c?.durum === "tamam") sonuclar[k.id] = { telefon: c.yer.telefonUluslararasi ?? c.yer.telefon ?? null };
    else if (c?.durum === "kota") sonuclar[k.id] = { hata: "Aylık kotanız bu numarayı getirmeye yetmiyor." };
    else if (c?.durum === "bulunamadi") sonuclar[k.id] = { hata: "Google'da artık bulunmuyor" };
    else sonuclar[k.id] = { hata: c?.durum === "hata" ? c.mesaj : "Numara alınamadı" };
  }
  return { durum: "tamam", sonuclar, kalan: kotaDurumu(ctx).kalan };
}
