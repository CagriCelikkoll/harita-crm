// KVKK silme talebi (yalnızca yönetici): kişinin tüm verisi çöp kutusu atlanarak hemen kalıcı silinir.
// engeldeKalsin (varsayılan true): numara engel listesinde kimliksiz kalır, tekrar mesaj gönderilmez.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ayniKaynakMi, bulunamadi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { kisiyiTamamenSil } from "@/server/repo/cop-kutusu";
import { medyaDosyalariniSil } from "@/server/servisler/medya-dosyalari";

const Govde = z.object({ engeldeKalsin: z.boolean().default(true) }).strict();

export async function POST(istek: Request, { params }: RouteContext<"/api/kayitlar/[id]/tam-sil">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const g = Govde.safeParse(await istek.json().catch(() => ({})));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz istek.");
  const sonuc = kisiyiTamamenSil(ctx, (await params).id, g.data);
  if (!sonuc) return bulunamadi();
  medyaDosyalariniSil(sonuc.dosyalar);
  return NextResponse.json({ silinen: sonuc.silinen, engeldeKalan: sonuc.engeldeKalan > 0 }, { headers: { "Cache-Control": "no-store" } });
}
