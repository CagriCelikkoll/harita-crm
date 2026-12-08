// Gelen medyayı hemen yeniden indir (Meta'dan adres yeniden alınır). Bekleyen ya da "alınamadı" satırlar.
// Başka çalışma alanının ya da başka sohbetin medyası 404 (servis, oturum bağlamıyla bakar).
import { NextResponse } from "next/server";
import { ayniKaynakMi, yasak, yetkisiz } from "@/server/api-yardimci";
import { mesajSatiriGetir } from "@/server/repo/gelen-kutusu";
import { apiBaglami } from "@/server/oturum";
import { mesajDto } from "@/server/servisler/gelen-kutusu";
import { gelenMedyayiYenidenIndir, MedyaIslemHatasi } from "@/server/servisler/medya";

export async function POST(istek: Request, { params }: RouteContext<"/api/sohbetler/[id]/medya/[medyaId]/tekrar">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const { id, medyaId } = await params;
  try {
    const mesajId = await gelenMedyayiYenidenIndir(ctx, id, medyaId);
    const satir = mesajSatiriGetir(ctx, mesajId);
    if (!satir) return NextResponse.json({ hata: "Medya bulunamadı." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ mesaj: mesajDto(satir) }, { headers: { "Cache-Control": "no-store" } });
  } catch (hata) {
    if (hata instanceof MedyaIslemHatasi) return NextResponse.json({ hata: hata.message }, { status: hata.durum, headers: { "Cache-Control": "no-store" } });
    throw hata;
  }
}
