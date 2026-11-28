import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { cn } from './ui';

/** Bir tam turun süresi (saniye): içerik genişliği ne olursa olsun hız buna göre ayarlanır. */
const LOOP_SECONDS = { normal: 38, slow: 60 } as const;
/** Fare/tekerlekle elle kaydırma bittikten sonra kendiliğinden kaymaya dönmeden önce beklenen süre. */
const RESUME_DELAY_MS = 1500;
/** Parmak kalktıktan sonra kısa bir bekleme; iOS'un ivmeli kaydırması da bitince (aşağıda) devam eder. */
const TOUCH_RESUME_DELAY_MS = 350;
/** Bu kadar süredir kullanıcı kaydırması yoksa ivme bitmiş sayılır. */
const MOMENTUM_SETTLE_MS = 250;

/**
 * Sonsuz kayan bant. İçerik iki kez basılır; ikinci kopya ekran okuyuculardan gizlenir.
 * Kendiliğinden kayar. Parmak üstündeyken ya da fare üzerindeyken durur ve elle kaydırılabilir (parmak, iz paneli,
 * tekerlek, fareyle sürükleme). Parmak kalkınca (ivmeli kaydırma da bitince) kaldığı yerden devam eder; iki yönde
 * de sonsuzdur.
 * "Hareketi azalt" tercihinde kendiliğinden kaymaz, elle kaydırılabilir.
 */
export function Marquee({ children, slow = false, className }: { children: ReactNode; slow?: boolean; className?: string }) {
  const viewport = useRef<HTMLDivElement>(null);
  const hovering = useRef(false);
  const touching = useRef(false);
  const resumeAt = useRef(0);
  const drag = useRef<{ x: number; scrollLeft: number } | null>(null);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const direction = slow ? -1 : 1;
    // scrollLeft tam sayıya yuvarlanır; yavaş hızlarda takılmasın diye konum kesirli tutulur.
    let position = slow ? el.scrollWidth / 2 : 0;
    let last = performance.now();
    let frame = 0;
    // Kendi yazdığımız konumu bilmek, kullanıcının (ve iOS ivmesinin) kaydırmasını ayırt etmeyi sağlar.
    let lastWritten = -1;
    let userScrolledAt = 0;

    // Kopya iki yarıdan oluşur: bir yarının sonuna gelince başa sarılır, elle kaydırmada da bant bitmez.
    const onScroll = () => {
      if (Math.abs(el.scrollLeft - lastWritten) > 2) userScrolledAt = performance.now();
      const half = el.scrollWidth / 2;
      if (half <= el.clientWidth) return;
      if (el.scrollLeft >= half) el.scrollLeft -= half;
      else if (el.scrollLeft <= 0) el.scrollLeft += half;
    };

    const tick = (now: number) => {
      const seconds = (now - last) / 1000;
      last = now;
      const half = el.scrollWidth / 2;
      // Parmak üstündeyken, fare üstündeyken, sürüklenirken ve ivmeli kaydırma sürerken bant durur.
      const idle =
        !hovering.current &&
        !touching.current &&
        !drag.current &&
        now >= resumeAt.current &&
        now - userScrolledAt >= MOMENTUM_SETTLE_MS;
      if (idle && !reduceMotion && half > el.clientWidth) {
        position += direction * (half / (slow ? LOOP_SECONDS.slow : LOOP_SECONDS.normal)) * seconds;
        if (position >= half) position -= half;
        if (position < 0) position += half;
        el.scrollLeft = position;
        lastWritten = el.scrollLeft;
      } else {
        position = el.scrollLeft;
      }
      frame = requestAnimationFrame(tick);
    };

    const onWheel = () => {
      resumeAt.current = performance.now() + RESUME_DELAY_MS;
    };
    const onTouchStart = () => {
      touching.current = true;
    };
    const onTouchEnd = () => {
      touching.current = false;
      resumeAt.current = performance.now() + TOUCH_RESUME_DELAY_MS;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.scrollLeft = position;
    lastWritten = el.scrollLeft;
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [slow]);

  // Fareyle sürükleme (dokunmatikte tarayıcının kendi kaydırması kullanılır).
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || !viewport.current) return;
    drag.current = { x: event.clientX, scrollLeft: viewport.current.scrollLeft };
    viewport.current.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !viewport.current) return;
    viewport.current.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.x);
  };
  const endDrag = () => {
    drag.current = null;
    resumeAt.current = performance.now() + RESUME_DELAY_MS;
  };

  return (
    <div
      ref={viewport}
      className={cn(
        'flex cursor-grab overflow-x-auto overscroll-x-contain select-none active:cursor-grabbing',
        '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
      onPointerEnter={(event) => {
        // Yalnızca gerçek fareli cihazlarda: iOS bir dokunuşu "fare üstünde" diye bildirip ayrılışı hiç bildirmeyebilir,
        // o zaman bant sonsuza dek dururdu (uygulamada "durunca niye tam kalıyor", 2026-11-28).
        if (event.pointerType === 'mouse' && window.matchMedia('(hover: hover) and (pointer: fine)').matches) hovering.current = true;
      }}
      onPointerLeave={() => {
        hovering.current = false;
        if (drag.current) endDrag();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDragStart={(event) => event.preventDefault()}
    >
      <div className="flex shrink-0">{children}</div>
      <div className="flex shrink-0" aria-hidden>
        {children}
      </div>
    </div>
  );
}
