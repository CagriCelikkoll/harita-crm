// Gelen mesajdaki numaranın menüsü: numara bu çalışma alanında kayıtlı mı, gönderen numaralar ve şablonlar (yönetici).
// POST: numara gövdede (adreste / erişim günlüğünde görünmez). Hiçbir şey yazmaz.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YonlendirmeHatasi, yeniSohbetBilgisi, yonlendirmeBilgisi } from "@/server/servisler/yonlendirme";

const Girdi = z
  .object({
    sohbetId: z.string().min(1).max(64).nullish(),
    leadId: z.string().min(1).max(64).nullish(),
    telefon: z.string().trim().min(1).max(40),
  })
  .strict();

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const g = Girdi.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz("Geçersiz istek.");
  try {
    const bilgi = g.data.sohbetId
      ? yonlendirmeBilgisi(ctx, g.data.sohbetId, g.data.telefon)
      : yeniSohbetBilgisi(ctx, g.data.telefon, g.data.leadId ?? null);
    return NextResponse.json(bilgi, { headers: { "Cache-Control": "no-store" } });
  } catch (hata) {
    if (hata instanceof YonlendirmeHatasi) return NextResponse.json({ hata: hata.message }, { status: hata.durum });
    throw hata;
  }
}
