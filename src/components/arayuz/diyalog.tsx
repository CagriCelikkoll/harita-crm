"use client";
// Diyalog: tek modal pencere bileşeni (ret onayı, toplu işlem onayı, İYS kontrolünü kapatma). Yerleşik <dialog> modal
// açılır (arka plan etkisizleşir), aria-modal, odak tuzağı (Tab / Shift+Tab pencerede döner), Esc ile kapanır, arka
// plana tıklayınca kapanır; kapanınca odak pencereyi açan öğeye döner. document.body'ye taşınır (portal): kendi formu
// olmadığından dıştaki bir formun içinde açılsa da iç içe form oluşmaz.
// ModalPencere aynı çekirdektir (başlıksız, sınıfı çağıran verir): gelen kutusu fotoğraf görüntüleyicisi bunu kullanır.
import { useEffect, useId, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { noktaDisindaMi, pencereDisinaTiklaninca } from "@/lib/disari-tiklama";

const bosAbone = () => () => {};
const ODAKLANABILIR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Chrome art arda Esc'te `cancel` olmadan dialog'u kapatır (Esc tek başına kullanıcı etkileşimi sayılmaz).
 * Kapanışı çağıran kendisi yönetiyorsa ve `acik` hâlâ true ise bu kapanış yok sayılır: pencere yeniden açılır.
 */
export function kendiligindenKapanis(girdi: { istekVar: boolean; acik: boolean }): "yeniden-ac" | "birak" {
  if (girdi.istekVar && girdi.acik) return "yeniden-ac";
  return "birak";
}

type DialogBenzeri = Pick<HTMLDialogElement, "open" | "showModal" | "close">;

/**
 * `acik`ı pencereye uygular. Yalnızca `acik` değişince çağrılır (her render'da değil): yerleşik kapanışla (Esc, arka
 * plan) `close` olayı gelmeden araya bir render girerse pencere yeniden açılmamalıdır.
 */
export function acikligiUygula(d: DialogBenzeri, acik: boolean): "acildi" | "kapandi" | null {
  if (acik && !d.open) {
    d.showModal();
    return "acildi";
  }
  if (!acik && d.open) {
    d.close();
    return "kapandi";
  }
  return null;
}

/**
 * `close` olayı. Kapanışı çağıran yönetiyorsa (onKapanisIstegi) ve `acik` hâlâ true ise pencere yeniden açılır, karar
 * Esc olarak çağırana gider; değilse `acik` true iken onKapat çağrılır.
 */
export function kapanisOlayi(
  d: DialogBenzeri,
  g: { acik: boolean; onKapat: () => void; onKapanisIstegi?: (neden: "esc") => void },
): "yeniden-acildi" | "kapandi" {
  if (kendiligindenKapanis({ istekVar: Boolean(g.onKapanisIstegi), acik: g.acik }) === "yeniden-ac") {
    if (!d.open) d.showModal();
    g.onKapanisIstegi?.("esc");
    return "yeniden-acildi";
  }
  if (g.acik) g.onKapat();
  return "kapandi";
}

/** Tab'ın pencere içinde dönmesi için sıradaki odak (saf işlev): ilkten geri → son, sondan ileri → ilk; aksi halde null. */
export function tuzakHedefi<T>(ogeler: T[], aktif: T | null, geri: boolean): T | null {
  if (!ogeler.length) return null;
  const ilk = ogeler[0];
  const son = ogeler[ogeler.length - 1];
  if (geri && (aktif === ilk || aktif === null || !ogeler.includes(aktif))) return son;
  if (!geri && (aktif === son || aktif === null || !ogeler.includes(aktif))) return ilk;
  return null;
}

/**
 * Modal çekirdeği: <dialog> showModal, aria-modal, odak tuzağı, Esc ve arka plan tıklaması kapatır; kapanınca (bileşen
 * açıkken kaldırılsa da) odak `donus`a, verilmediyse açan öğeye döner.
 */
export function ModalPencere(props: {
  acik: boolean;
  onKapat: () => void;
  className: string;
  children: ReactNode;
  style?: CSSProperties;
  /** Odağın döneceği öğe (ör. tıklanan görsel; Safari bağlantıya tıklayınca odaklamaz). */
  donus?: HTMLElement | null;
  /** Tab dışındaki tuşlar (ör. ← / →). */
  onKeyDown?: (e: KeyboardEvent<HTMLDialogElement>) => void;
  /**
   * Esc (dialog `cancel`) ve arka plan tıklaması. Verilirse pencere kendiliğinden kapanmaz; çağıran karar verir.
   * Verilmezse ikisi de pencereyi kapatır.
   */
  onKapanisIstegi?: (neden: "esc" | "arka-plan") => void;
  "aria-labelledby"?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const pencere = useRef<HTMLDialogElement>(null);
  const acan = useRef<Element | null>(null);
  const tarayicida = useSyncExternalStore(bosAbone, () => true, () => false);
  const { acik } = props;
  const acikRef = useRef(acik);
  const kapatRef = useRef(props.onKapat);
  const kapanisRef = useRef(props.onKapanisIstegi);
  const donus = useRef(props.donus);
  // Güncel değerler her render'dan sonra ref'lere yazılır (bağımlılıksız). Aç/kapat effect'i bunlara bağlı değildir:
  // satır içi onKapat her render'da değişse de pencere yeniden açılıp kapanmaz. `donus` sonradan değişebilir (başka
  // görsele geçiş); kapanışta güncel öğe odaklanır.
  useEffect(() => {
    acikRef.current = props.acik;
    kapatRef.current = props.onKapat;
    kapanisRef.current = props.onKapanisIstegi;
    donus.current = props.donus;
  });
  /** showModal ile açıldı, henüz kapanmadı. */
  const modalAcik = useRef(false);
  const odakDondur = () => {
    modalAcik.current = false;
    ((donus.current ?? acan.current) as HTMLElement | null)?.focus?.();
  };

  useEffect(() => {
    const d = pencere.current;
    if (!d) return;
    acikRef.current = acik;
    if (acik && !d.open) acan.current = document.activeElement;
    acikligiUygula(d, acik);
    modalAcik.current = d.open;
  }, [acik, tarayicida]);

  // Pencere açıkken bileşen kaldırılırsa (onClose gelmez) odak yine geri döner.
  useEffect(() => {
    const acikMi = modalAcik;
    const hedef = donus;
    const acanOge = acan;
    return () => {
      if (!acikMi.current) return;
      acikMi.current = false;
      ((hedef.current ?? acanOge.current) as HTMLElement | null)?.focus?.();
    };
  }, []);

  if (!tarayicida) return null;
  return createPortal(
    <dialog
      ref={pencere}
      aria-modal="true"
      aria-labelledby={props["aria-labelledby"]}
      aria-label={props["aria-label"]}
      aria-describedby={props["aria-describedby"]}
      onClick={
        props.onKapanisIstegi
          ? (e: MouseEvent<HTMLDialogElement>) => {
              if (e.target !== e.currentTarget || e.detail === 0) return;
              if (noktaDisindaMi(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY)) props.onKapanisIstegi!("arka-plan");
            }
          : pencereDisinaTiklaninca
      }
      onCancel={(e) => {
        if (!props.onKapanisIstegi) return;
        e.preventDefault();
        props.onKapanisIstegi("esc");
      }}
      onClose={() => {
        // acik=false ile kapatmadıysak Chrome cancel'sız kapatmış olabilir: yeniden aç, kararı Esc say.
        const d = pencere.current;
        if (!d) return;
        const sonuc = kapanisOlayi(d, { acik: acikRef.current, onKapat: kapatRef.current, onKapanisIstegi: kapanisRef.current });
        if (sonuc === "yeniden-acildi") {
          modalAcik.current = d.open;
          return;
        }
        odakDondur();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return props.onKeyDown?.(e);
        const ogeler = [...e.currentTarget.querySelectorAll<HTMLElement>(ODAKLANABILIR)];
        const hedef = tuzakHedefi(ogeler, document.activeElement as HTMLElement | null, e.shiftKey);
        if (hedef) {
          e.preventDefault();
          hedef.focus();
        }
      }}
      className={props.className}
      style={props.style}
    >
      {props.children}
    </dialog>,
    document.body,
  );
}

export function Diyalog(props: {
  acik: boolean;
  onKapat: () => void;
  baslik: ReactNode;
  children: ReactNode;
  /** Alt sağdaki düğmeler (Vazgeç / Onayla). */
  eylemler?: ReactNode;
  /** genis: uzun form (ör. gelen kutusu Şablon gönder); pencere ekran yüksekliğiyle sınırlı, içi kayar. */
  genislik?: "dar" | "orta" | "genis";
}) {
  const baslikId = useId();
  return (
    <ModalPencere
      acik={props.acik}
      onKapat={props.onKapat}
      aria-labelledby={baslikId}
      className={`m-auto ${props.genislik === "genis" ? "max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100vw-2rem))] overflow-y-auto" : props.genislik === "orta" ? "w-[min(30rem,calc(100vw-2rem))]" : "w-[min(28rem,calc(100vw-2rem))]"} rounded-kart border border-kenar bg-white p-5 text-sm shadow-yukselti backdrop:bg-black/40`}
    >
      <div className="flex flex-col gap-3">
        <h2 id={baslikId} className="text-base font-semibold">
          {props.baslik}
        </h2>
        {props.children}
        {props.eylemler && <div className="flex flex-wrap justify-end gap-2">{props.eylemler}</div>}
      </div>
    </ModalPencere>
  );
}
