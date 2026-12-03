// "Bu içe aktarmayı geri al" (yalnızca yönetici). GET: onay penceresinin sayıları (çöpe gidecek yeni kayıtlar; kampanya
// almış / sohbeti olan; geri alınacak güncellemeler). POST: geri alır, raporu döner (elle değişmiş alanlar korunur).
import { NextResponse } from "next/server";
import { ayniKaynakMi, bulunamadi, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { iceAktarmaGeriAl, iceAktarmaGeriAlmaEtkisi } from "@/server/repo/ice-aktarmalar";

const BASLIK = { "Cache-Control": "no-store" };

export async function GET(_istek: Request, { params }: RouteContext<"/api/ice-aktarma/[id]/geri-al">) {
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const etki = iceAktarmaGeriAlmaEtkisi(ctx, (await params).id);
  return etki ? NextResponse.json({ etki }, { headers: BASLIK }) : bulunamadi();
}

export async function POST(istek: Request, { params }: RouteContext<"/api/ice-aktarma/[id]/geri-al">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const sonuc = iceAktarmaGeriAl(ctx, (await params).id);
  if (!sonuc) return NextResponse.json({ hata: "İçe aktarma bulunamadı ya da zaten geri alındı." }, { status: 409, headers: BASLIK });
  return NextResponse.json({ sonuc }, { headers: BASLIK });
}
