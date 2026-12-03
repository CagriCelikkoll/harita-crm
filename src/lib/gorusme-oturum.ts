// Görüşme penceresinde Google'dan gelen numaralar: yalnızca bu sayfa oturumunun belleği.
// Pencere kapanıp açılınca yeniden getirilmez. Sayfa yenilenince bellek silinir (tarayıcı depolamasına yazılmaz).
const numaralar = new Map<string, string>();

export function gorusmeOturumNumarasi(id: string): string | undefined {
  return numaralar.get(id);
}

export function gorusmeOturumYaz(id: string, telefon: string) {
  const t = telefon.trim();
  if (t) numaralar.set(id, t);
}
