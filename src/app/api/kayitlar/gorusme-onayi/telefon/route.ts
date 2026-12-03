// Görüşme penceresi: Google'dan telefon getir. Yanıt saklanmaz (no-store). Tahmin kotayı aşarsa 409 ve hiçbir
// çağrı yok. Başka çalışma alanının kaydı yanıtta yer almaz.
import { NextResponse } from "next/server";
import { z } from "zod";
import { GORUSME_ONAY_AZAMI, GORUSME_ONAY_SINIRI_METNI } from "@/lib/mesajlasma";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { KayitKuraliHatasi, YetkiHatasi } from "@/server/repo/baglam";
import { gorusmeTelefonlariGetir } from "@/server/servisler/gorusme-telefon";

const BASLIK = { "Cache-Control": "no-store" };

const Istek = z
  .object({
    idler: z.array(z.string().min(1).max(64)).min(1, "Kayıt seçin.").max(GORUSME_ONAY_AZAMI, GORUSME_ONAY_SINIRI_METNI),
  })
  .strict();

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const g = Istek.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz değer.");
  try {
    const sonuc = await gorusmeTelefonlariGetir(ctx, g.data.idler);
    if (sonuc.durum === "kota") {
      return NextResponse.json({ hata: "Aylık kotanız bu numaraları getirmeye yetmiyor." }, { status: 409, headers: BASLIK });
    }
    return NextResponse.json({ sonuclar: sonuc.sonuclar, kalan: sonuc.kalan }, { headers: BASLIK });
  } catch (h) {
    if (h instanceof YetkiHatasi) return yasak(h.message);
    if (h instanceof KayitKuraliHatasi) return NextResponse.json({ hata: h.message }, { status: h.durum, headers: BASLIK });
    throw h;
  }
}
