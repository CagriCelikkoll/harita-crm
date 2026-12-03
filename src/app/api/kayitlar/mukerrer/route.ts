// Mükerrer kayıtlar: liste ve birleştirme. Yalnızca yönetici.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { mukerrerBirlestir, mukerrerGruplari } from "@/server/repo/mukerrer";

const BASLIK = { "Cache-Control": "no-store" };

const Alan = z.enum(["isletmeAdi", "yetkiliAdi", "eposta", "ekTelefon", "aliciTuru"]);

const Govde = z.union([
  z.object({ tumu: z.literal(true) }).strict(),
  z
    .object({
      anaId: z.string().min(1).max(64),
      alanlar: z.partialRecord(Alan, z.string().min(1).max(64)).optional(),
    })
    .strict(),
]);

export async function GET() {
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  return NextResponse.json(mukerrerGruplari(ctx), { headers: BASLIK });
}

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const g = Govde.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz istek.");
  const sonuc = mukerrerBirlestir(ctx, g.data);
  return NextResponse.json({ sonuc }, { headers: BASLIK });
}
