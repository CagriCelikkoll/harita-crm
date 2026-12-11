"use client";
// Gelen kutusu fotoğraf görüntüleyicisi (lightbox): sohbetteki görsele tıklanınca sayfanın üstünde tam ekran açılır.
// - Yakınlaştırma: iki parmak, fare tekerleği, çift tıklama / dokunma (1x ↔ 2.5x); yakınken sürükleyerek kaydırma, görsel
//   ekran dışına taşmaz (hesaplar: lib/gorsel-goruntuleyici).
// - Geçiş: ‹ › düğmeleri, ← / → tuşları, 1x'te yana kaydırma. Yalnızca indirilmiş görseller (galeriOgeleri); üstte
//   "3 / 7", gönderen, tarih. İndir (/api/medya/{id}?indir=1) ve Kapat; Esc ve 1x'te aşağı kaydırma kapatır.
// - Ortak modal (ModalPencere, components/arayuz/diyalog): arka plan etkisiz; Tab pencerede döner; kapanınca odak tıklanan
//   görsele döner.
// - iPhone (Safari / PWA): sayfa yakınlaşmasın diye görüntüleyicide touch-action: none ve gesture* olayları engellenir
//   (sayfanın viewport ayarı değişmez); açıkken sayfa kaymaz. prefers-reduced-motion'da geçiş animasyonu yok.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ModalPencere } from "@/components/arayuz/diyalog";
import { Simge } from "@/components/arayuz/simge";
import { tarihYaz } from "@/lib/bicim";
import {
  BASLANGIC,
  ciftDokunma,
  ciftDokunmaMi,
  hareketSonucu,
  kaydirmaSiniri,
  komsuIndeks,
  noktadaYakinlastir,
  sayacMetni,
  sigdir,
  tekerlekCarpani,
  type Boyut,
  type Donusum,
  type GaleriOgesi,
  type Hareket,
} from "@/lib/gorsel-goruntuleyici";

const DUGME = "flex size-11 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 active:bg-black/80";
const engelle = (e: Event) => e.preventDefault();

export function GorselGoruntuleyici(props: {
  ogeler: GaleriOgesi[];
  medyaId: string;
  /** Kapanınca odağın döneceği öğe (tıklanan görsel). */
  donus: HTMLElement | null;
  onGec: (medyaId: string) => void;
  onKapat: () => void;
}) {
  const { ogeler, medyaId, onGec, onKapat } = props;
  const i = ogeler.findIndex((o) => o.medyaId === medyaId);
  const oge = i >= 0 ? ogeler[i] : null;

  useEffect(() => {
    const kok = document.documentElement;
    const eskiTasma = kok.style.overflow;
    kok.style.overflow = "hidden";
    // Safari'nin sayfa yakınlaştırması (iki parmak): yalnızca görüntüleyici açıkken.
    for (const ad of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ad, engelle, { passive: false });
    return () => {
      for (const ad of ["gesturestart", "gesturechange", "gestureend"]) document.removeEventListener(ad, engelle);
      kok.style.overflow = eskiTasma;
    };
  }, []);

  // Görsel listeden çıktı (ör. saklama süresi doldu): görüntüleyici kapanır.
  useEffect(() => {
    if (!oge) onKapat();
  }, [oge, onKapat]);

  const gec = (yon: "onceki" | "sonraki") => {
    const j = komsuIndeks(i, ogeler.length, yon);
    if (j !== null) onGec(ogeler[j].medyaId);
  };
  const hareket = (h: Hareket) => {
    if (h === "kapat") onKapat();
    else if (h !== "yok") gec(h);
  };

  const oncekiVar = komsuIndeks(i, ogeler.length, "onceki") !== null;
  const sonrakiVar = komsuIndeks(i, ogeler.length, "sonraki") !== null;
  // Ortak modal çekirdeği (components/arayuz/diyalog ModalPencere): showModal, Esc, odak tuzağı ve odak dönüşü.
  return (
    <ModalPencere
      acik
      onKapat={onKapat}
      donus={props.donus}
      aria-label="Fotoğraf görüntüleyici"
      aria-describedby="gorsel-goruntuleyici-ipucu"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden overscroll-contain bg-black/95 p-0 text-white backdrop:bg-black/80 open:flex"
      style={{ touchAction: "none" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          gec("sonraki");
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          gec("onceki");
        }
      }}
    >
      <p id="gorsel-goruntuleyici-ipucu" className="sr-only">
        Sol ve sağ ok tuşlarıyla fotoğraflar arasında geçin, Esc ile kapatın. Çift tıklayarak ya da tekerlekle yakınlaştırın.
      </p>
      {oge && (
        <>
          <header className="flex items-center gap-3 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-semibold">{oge.gonderen}</p>
              <p className="text-xs text-white/70">{tarihYaz(oge.tarih)}</p>
            </div>
            <span aria-live="polite" className="shrink-0 text-sm tabular-nums" aria-label={`${ogeler.length} fotoğraftan ${i + 1}.`}>
              {sayacMetni(i, ogeler.length)}
            </span>
            <a href={oge.indirme} download className={DUGME} aria-label="Fotoğrafı indir" title="İndir">
              <Simge ad="indir" boyut={20} />
            </a>
            <button type="button" className={DUGME} aria-label="Görüntüleyiciyi kapat" title="Kapat (Esc)" onClick={onKapat}>
              <Simge ad="kapat" boyut={20} />
            </button>
          </header>
          <div className="relative min-h-0 flex-1">
            {/* Her görsel kendi yakınlaştırma durumuyla açılır (geçişte 1x'e döner). */}
            <Sahne key={oge.medyaId} oge={oge} onHareket={hareket} />
            {oncekiVar && (
              <button type="button" className={`${DUGME} absolute top-1/2 left-2 -translate-y-1/2`} aria-label="Önceki fotoğraf" onClick={() => gec("onceki")}>
                <Simge ad="onceki" boyut={24} />
              </button>
            )}
            {sonrakiVar && (
              <button type="button" className={`${DUGME} absolute top-1/2 right-2 -translate-y-1/2`} aria-label="Sonraki fotoğraf" onClick={() => gec("sonraki")}>
                <Simge ad="sonraki" boyut={24} />
              </button>
            )}
          </div>
        </>
      )}
    </ModalPencere>
  );
}

type Nokta = { x: number; y: number };

/** Tek görsel: yakınlaştırma, kaydırma ve 1x'teki kaydırma hareketi (geçiş / kapatma). */
function Sahne(props: { oge: GaleriOgesi; onHareket: (h: Hareket) => void }) {
  const kap = useRef<HTMLDivElement>(null);
  const [donusum, setDonusumState] = useState<Donusum>(BASLANGIC);
  const [dogal, setDogal] = useState<Boyut | null>(null);
  const [ekran, setEkran] = useState<Boyut>({ w: 0, h: 0 });
  const [kayma, setKayma] = useState<Nokta | null>(null);
  const [etkilesim, setEtkilesim] = useState(false);
  const taban = dogal ? sigdir(dogal, ekran) : { w: 0, h: 0 };

  // Olay işleyicileri en güncel değerleri ref'ten okur (tekerlek dinleyicisi bir kez bağlanır).
  const son = useRef({ donusum, taban, ekran });
  useEffect(() => {
    son.current = { donusum, taban, ekran };
  });
  const setDonusum = (d: Donusum) => {
    son.current.donusum = d;
    setDonusumState(d);
  };
  const isaretciler = useRef(new Map<number, Nokta>());
  const baslangic = useRef<(Nokta & { t: number }) | null>(null);
  const iki = useRef<{ mesafe: number; orta: Nokta } | null>(null);
  const cokluOldu = useRef(false);
  const sonDokunma = useRef<{ t: number; x: number; y: number } | null>(null);

  const merkezeGore = (x: number, y: number): Nokta => {
    const r = kap.current?.getBoundingClientRect();
    return r ? { x: x - (r.left + r.width / 2), y: y - (r.top + r.height / 2) } : { x: 0, y: 0 };
  };

  useEffect(() => {
    const el = kap.current;
    if (!el) return;
    const olc = () => setEkran({ w: el.clientWidth, h: el.clientHeight });
    olc();
    const g = new ResizeObserver(olc);
    g.observe(el);
    const tekerlek = (e: WheelEvent) => {
      e.preventDefault();
      const { donusum: d, taban: t, ekran: s } = son.current;
      const r = el.getBoundingClientRect();
      const p = { x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) };
      const yeni = noktadaYakinlastir(d, d.olcek * tekerlekCarpani(e.deltaY), p, t, s);
      son.current.donusum = yeni;
      setDonusumState(yeni);
    };
    el.addEventListener("wheel", tekerlek, { passive: false });
    return () => {
      g.disconnect();
      el.removeEventListener("wheel", tekerlek);
    };
  }, []);

  const ikiParmak = () => {
    const [a, b] = [...isaretciler.current.values()];
    return { mesafe: Math.hypot(a.x - b.x, a.y - b.y) || 1, orta: merkezeGore((a.x + b.x) / 2, (a.y + b.y) / 2) };
  };

  const asagi = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isaretciler.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setEtkilesim(true);
    if (isaretciler.current.size === 1) {
      baslangic.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    } else if (isaretciler.current.size === 2) {
      cokluOldu.current = true;
      iki.current = ikiParmak();
      setKayma(null);
    }
  };

  const hareket = (e: ReactPointerEvent<HTMLDivElement>) => {
    const onceki = isaretciler.current.get(e.pointerId);
    if (!onceki) return;
    isaretciler.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = son.current.donusum;
    const { taban: t, ekran: s } = son.current;
    if (isaretciler.current.size >= 2) {
      const simdi = ikiParmak();
      const once = iki.current ?? simdi;
      const yakin = noktadaYakinlastir(d, (d.olcek * simdi.mesafe) / once.mesafe, simdi.orta, t, s);
      setDonusum(kaydirmaSiniri({ ...yakin, x: yakin.x + simdi.orta.x - once.orta.x, y: yakin.y + simdi.orta.y - once.orta.y }, t, s));
      iki.current = simdi;
      return;
    }
    if (cokluOldu.current) return;
    if (d.olcek > 1.01) {
      setDonusum(kaydirmaSiniri({ ...d, x: d.x + e.clientX - onceki.x, y: d.y + e.clientY - onceki.y }, t, s));
    } else if (baslangic.current) {
      setKayma({ x: e.clientX - baslangic.current.x, y: e.clientY - baslangic.current.y });
    }
  };

  const yukari = (e: ReactPointerEvent<HTMLDivElement>, iptal: boolean) => {
    if (!isaretciler.current.delete(e.pointerId)) return;
    if (isaretciler.current.size === 1) {
      // İki parmaktan biri kalktı: kalan parmak yeni kaydırmanın başlangıcı.
      const [kalan] = [...isaretciler.current.values()];
      baslangic.current = { ...kalan, t: e.timeStamp };
      iki.current = null;
      return;
    }
    if (isaretciler.current.size > 1) return;
    setEtkilesim(false);
    const bas = baslangic.current;
    baslangic.current = null;
    iki.current = null;
    if (cokluOldu.current) {
      cokluOldu.current = false;
      if (son.current.donusum.olcek <= 1.01) setDonusum(BASLANGIC);
      setKayma(null);
      return;
    }
    setKayma(null);
    if (iptal || !bas) return;
    const dx = e.clientX - bas.x;
    const dy = e.clientY - bas.y;
    if (Math.hypot(dx, dy) < 10) {
      const dokunma = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (ciftDokunmaMi(sonDokunma.current, dokunma)) {
        sonDokunma.current = null;
        const { donusum: d, taban: t, ekran: s } = son.current;
        setDonusum(ciftDokunma(d, merkezeGore(e.clientX, e.clientY), t, s));
      } else sonDokunma.current = dokunma;
      return;
    }
    if (son.current.donusum.olcek <= 1.01) props.onHareket(hareketSonucu(dx, dy, son.current.ekran.w));
  };

  // 1x'te sürükleme geri bildirimi: yana kayar ya da aşağı inip solar.
  const yatay = kayma !== null && Math.abs(kayma.x) > Math.abs(kayma.y);
  const kx = kayma && yatay ? kayma.x : 0;
  const ky = kayma && !yatay ? Math.max(0, kayma.y) : 0;
  const boyut = dogal ? { width: taban.w, height: taban.h } : { maxWidth: "100%", maxHeight: "100%" };
  return (
    <div
      ref={kap}
      className="absolute inset-0 cursor-grab overflow-hidden select-none active:cursor-grabbing"
      style={{ touchAction: "none", opacity: ky ? Math.max(0.4, 1 - ky / 400) : 1 }}
      onPointerDown={asagi}
      onPointerMove={hareket}
      onPointerUp={(e) => yukari(e, false)}
      onPointerCancel={(e) => yukari(e, true)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- oturumlu API'den gelen dosya; next/image optimizasyonu kullanılmaz */}
      <img
        ref={(el) => {
          // Önbellekteki görselde load, işleyici bağlanmadan bitmiş olabilir.
          if (el?.complete && el.naturalWidth && !dogal) setDogal({ w: el.naturalWidth, h: el.naturalHeight });
        }}
        src={props.oge.adres}
        alt={`${props.oge.gonderen} gönderdi, ${tarihYaz(props.oge.tarih)}`}
        draggable={false}
        onLoad={(e) => setDogal({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        className={`absolute top-1/2 left-1/2 max-w-none ${etkilesim ? "" : "transition-transform duration-150 ease-out motion-reduce:transition-none"}`}
        style={{
          ...boyut,
          transform: `translate(-50%, -50%) translate(${donusum.x + kx}px, ${donusum.y + ky}px) scale(${donusum.olcek})`,
        }}
      />
    </div>
  );
}
