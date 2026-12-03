// Görüşme sonucu (WhatsApp onayı): sonuç metni. Sunucu ve pencere aynı cümleyi kullanır.
import { sayiYaz } from "@/lib/bicim";

export type GorusmeOnaySatiri = { id: string; telefon: string; onay: boolean };

export type GorusmeOnaySonucu = {
  /** İstekteki benzersiz kayıt sayısı (başka çalışma alanındakiler dahil). */
  istenen: number;
  /** Numarası ve WhatsApp onayı yazılan kayıt. */
  kaydedilen: number;
  /** İşaretsiz, RET, engelli ya da bulunamayan. */
  atlanan: number;
};

/** "12 kayda numara ve onay kaydedildi, 8 kayıt atlandı" */
export function gorusmeOnaySonucMetni(s: Pick<GorusmeOnaySonucu, "kaydedilen" | "atlanan">): string {
  return `${sayiYaz(s.kaydedilen)} kayda numara ve onay kaydedildi, ${sayiYaz(s.atlanan)} kayıt atlandı`;
}

/** RET ve engel listesi pencerede pasiftir. Neden metni; yazılabilir satırda null. */
export function gorusmePasifNedeni(s: { iletiIzni: string; whatsappIzni: string; engelli: boolean }): string | null {
  if (s.iletiIzni === "ret" || s.whatsappIzni === "ret") return "RET vermiş";
  if (s.engelli) return "Engel listesinde";
  return null;
}
