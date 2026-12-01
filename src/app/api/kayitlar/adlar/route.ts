// Tarama sonuçları: zaten Kayıtlar'a eklenmiş (ilgilenilmiş) ama işletme adı boş kayıtlara ekrandaki adı yazar
// ("Adı kayda yaz" / "Bu sayfadaki adları kayıtlara yaz"). Tek istekte en fazla bir sayfa (SAYFA_BOYUTU).
// Ad yalnızca boşsa yazılır, dolu ad ezilmez; adres kabul edilmez. Başka kiracının kimliği yok sayılır.
import { NextResponse } from "next/server";
import { z } from "zod";
import { SAYFA_BOYUTU } from "@/lib/sabitler";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { ilgilenilenAdlariYaz } from "@/server/repo/kayitlar";

const Govde = z
  .object({
    adlar: z
      .record(z.string().max(100), z.string().max(160))
      .refine((a) => Object.keys(a).length >= 1, "En az bir ad gönderin.")
      .refine((a) => Object.keys(a).length <= SAYFA_BOYUTU, `Tek seferde en fazla ${SAYFA_BOYUTU} kayıt.`),
  })
  .strict();

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const g = Govde.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz istek.");
  const yazilanIdler = ilgilenilenAdlariYaz(ctx, g.data.adlar);
  return NextResponse.json({ yazilan: yazilanIdler.length, yazilanIdler }, { headers: { "Cache-Control": "no-store" } });
}
