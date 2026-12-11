"use client";
// Görünür geri bildirim:
// - bildir(metin): ekranın sağ üstünde birkaç saniye görünen onay bildirimi (role="status", ekran okuyucuya duyurulur).
//   Sayfa değişse de (istemci gezinmesi) görünür kalır; (app) düzenindeki <BildirimAlani /> gösterir.
// - <SonucMesaji />: formun yanındaki sonuç / hata metni. Ekran dışında kalıyorsa görünür alana kaydırılır;
//   başarılıysa ayrıca bildirim olarak da gösterilir.
import { useEffect, useRef, useState } from "react";

const OLAY = "harita-bildirim";
const VARSAYILAN_SURE_MS = 4000;
type BildirimEylemi = { etiket: string; calistir: () => void };
type Bildirim = { id: number; metin: string; tur: "tamam" | "hata"; sureMs: number; eylem?: BildirimEylemi };

/** Aynı bildirim bu süre içinde yeniden gelirse gösterilmez (ör. geliştirmede efektlerin iki kez çalışması). */
export const TEKRAR_SURESI_MS = 1000;

export function tekrarMi(son: { metin: string; zaman: number } | null, metin: string, zaman: number): boolean {
  return son !== null && son.metin === metin && zaman - son.zaman < TEKRAR_SURESI_MS;
}

export function bildir(metin: string, tur: Bildirim["tur"] = "tamam", secenek?: { sureMs?: number; eylem?: BildirimEylemi }) {
  window.dispatchEvent(
    new CustomEvent<Omit<Bildirim, "id">>(OLAY, { detail: { metin, tur, sureMs: secenek?.sureMs ?? VARSAYILAN_SURE_MS, eylem: secenek?.eylem } }),
  );
}

export function BildirimAlani() {
  const [liste, setListe] = useState<Bildirim[]>([]);
  useEffect(() => {
    let sayac = 0;
    let son: { metin: string; zaman: number } | null = null;
    const dinle = (e: Event) => {
      const detay = (e as CustomEvent<Omit<Bildirim, "id">>).detail;
      const simdi = Date.now();
      if (tekrarMi(son, detay.metin, simdi)) return;
      son = { metin: detay.metin, zaman: simdi };
      const b = { ...detay, id: ++sayac };
      setListe((l) => [...l.slice(-2), b]);
      setTimeout(() => setListe((l) => l.filter((x) => x.id !== b.id)), detay.sureMs);
    };
    window.addEventListener(OLAY, dinle);
    return () => window.removeEventListener(OLAY, dinle);
  }, []);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed top-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {liste.map((b) => (
        <p
          key={b.id}
          className={`pointer-events-auto rounded-md border px-3 py-2 text-sm shadow-yukselti ${
            b.tur === "hata" ? "border-tehlike/40 bg-tehlike-acik text-tehlike" : "border-ana/30 bg-white text-ana"
          }`}
        >
          {b.tur === "tamam" ? "✓ " : ""}
          {b.metin}
          {b.eylem && (
            <>
              {" · "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  b.eylem?.calistir();
                  setListe((l) => l.filter((x) => x.id !== b.id));
                }}
              >
                {b.eylem.etiket}
              </button>
            </>
          )}
        </p>
      ))}
    </div>
  );
}

/** Formun yanındaki sonuç metni: görünür alana kaydırılır; başarılıysa bildirim olarak da (bir kez) gösterilir. */
export function SonucMesaji(props: { tur: "tamam" | "hata"; metin: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // Geliştirmede (StrictMode) efektler iki kez çalışır; bildirim her mesaj için yalnızca bir kez gönderilir.
  const bildirildi = useRef(false);
  const { tur, metin } = props;
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (tur === "tamam" && !bildirildi.current) {
      bildirildi.current = true;
      bildir(metin);
    }
  }, [tur, metin]);
  return (
    <p ref={ref} role={tur === "hata" ? "alert" : "status"} className={`text-sm ${tur === "hata" ? "text-tehlike" : "text-ana"} ${props.className ?? ""}`}>
      {metin}
    </p>
  );
}
