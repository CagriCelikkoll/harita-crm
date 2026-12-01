// Tarama sonucunun incelenmesi: "İlgilen" / "Geç" / "Geri al" (tek kayıt, seçilenler ya da sayfadakilerin hepsi).
// Tek istekte en fazla bir sayfa (SAYFA_BOYUTU) kayıt. Yalnızca bu kiracının kayıtları güncellenir; başka kiracının
// kimliği yok sayılır. Zaten istenen kararda olan kayıt atlanır (yanıtta zatenAyni).
import { NextResponse } from "next/server";
import { z } from "zod";
import { INCELEME_DURUMLARI, SAYFA_BOYUTU } from "@/lib/sabitler";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { incelemeUygula } from "@/server/repo/kayitlar";

const Govde = z
  .object({
    idler: z.array(z.string().max(100)).min(1).max(SAYFA_BOYUTU, `Tek seferde en fazla ${SAYFA_BOYUTU} kayıt.`),
    inceleme: z.enum(INCELEME_DURUMLARI),
    /** İlgilen: ekrandaki ad, kaydın işletme adı boşsa o alana. Adres kabul edilmez. */
    adlar: z
      .record(z.string().max(100), z.string().max(160))
      .refine((a) => Object.keys(a).length <= SAYFA_BOYUTU, `Tek seferde en fazla ${SAYFA_BOYUTU} kayıt.`)
      .optional(),
  })
  .strict();

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const g = Govde.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz istek.");
  const s = incelemeUygula(ctx, g.data.idler, g.data.inceleme, g.data.adlar);
  return NextResponse.json(
    { guncellenen: s.guncellenenIdler.length, zatenAyni: s.zatenAyni, guncellenenIdler: s.guncellenenIdler },
    { headers: { "Cache-Control": "no-store" } },
  );
}
