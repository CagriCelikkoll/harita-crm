// Ayarlar → WhatsApp: düşük kalitede 24 saatte en fazla bir onaylı kampanya. Yalnızca yönetici.
// Her gerçek değişim denetim kaydına yazılır (repo/ileti-ayarlari.dusukKaliteSaatSiniriDegistir).
import { NextResponse } from "next/server";
import { z } from "zod";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { dusukKaliteSaatSiniriDegistir } from "@/server/repo/ileti-ayarlari";
import { dusukKaliteSaatSiniriDto } from "@/server/servisler/ayarlar-dto";

const Girdi = z.object({ acik: z.boolean() }).strict();

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const g = Girdi.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz değer.");
  let degisti = false;
  try {
    degisti = dusukKaliteSaatSiniriDegistir(ctx, g.data.acik);
  } catch (hata) {
    if (hata instanceof YetkiHatasi) return yasak("Bu ayarı yalnızca yönetici değiştirebilir.");
    throw hata;
  }
  const mesaj = !degisti
    ? "Ayar zaten bu değerde."
    : g.data.acik
      ? "Düşük kalitede 24 saat sınırı açıldı."
      : "Düşük kalitede 24 saat sınırı kapatıldı.";
  return NextResponse.json({ ...dusukKaliteSaatSiniriDto(ctx), mesaj }, { headers: { "Cache-Control": "no-store" } });
}
