// Çöp kutusundaki sohbeti geri yükler (yalnızca yönetici). Aynı kişi ve numarada açık sohbet varsa 409.
import { NextResponse } from "next/server";
import { ayniKaynakMi, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { GelenKutusuHatasi, sohbetiGeriYukle } from "@/server/servisler/gelen-kutusu";

const BASLIK = { "Cache-Control": "no-store" };

export async function POST(istek: Request, { params }: RouteContext<"/api/sohbetler/[id]/geri-yukle">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const { id } = await params;
  try {
    sohbetiGeriYukle(ctx, id);
    return NextResponse.json({ geriYuklendi: true }, { headers: BASLIK });
  } catch (hata) {
    if (hata instanceof GelenKutusuHatasi) return NextResponse.json({ hata: hata.message }, { status: hata.durum, headers: BASLIK });
    throw hata;
  }
}
