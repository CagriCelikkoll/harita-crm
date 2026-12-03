// Görüşme sonucu: seçili kayıtlarda numara + WhatsApp onayı. Yalnızca yönetici (403). Beyan zorunlu.
// İşaretsiz satırlar ve RET / engel listesi yazılmaz. Ayrıntı: repo/kayitlar.ts > gorusmeOnayiKaydet.
import { NextResponse } from "next/server";
import { z } from "zod";
import { gorusmeOnaySonucMetni } from "@/lib/gorusme-onay";
import { GORUSME_ONAY_AZAMI, GORUSME_ONAY_SINIRI_METNI } from "@/lib/mesajlasma";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { KayitKuraliHatasi, YetkiHatasi } from "@/server/repo/baglam";
import { gorusmeOnayiKaydet } from "@/server/repo/kayitlar";

const BASLIK = { "Cache-Control": "no-store" };

const Istek = z
  .object({
    beyan: z.literal(true, "Görüşme sonucu için beyan onay kutusunu işaretleyin."),
    satirlar: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          telefon: z.string().max(40),
          onay: z.boolean(),
        }),
      )
      .min(1, "Kayıt seçin.")
      .max(GORUSME_ONAY_AZAMI, GORUSME_ONAY_SINIRI_METNI),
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
    const sonuc = gorusmeOnayiKaydet(ctx, g.data.satirlar, g.data.beyan);
    return NextResponse.json({ sonuc, metin: gorusmeOnaySonucMetni(sonuc) }, { headers: BASLIK });
  } catch (h) {
    if (h instanceof YetkiHatasi) return yasak(h.message);
    if (h instanceof KayitKuraliHatasi) return NextResponse.json({ hata: h.message }, { status: h.durum, headers: BASLIK });
    throw h;
  }
}
