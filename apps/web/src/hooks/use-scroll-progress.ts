"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Progress (0‒1) of a tall "scroll stage" element: 0 when its top reaches the
 * viewport top, 1 when its bottom reaches the viewport bottom. Returned as a ref
 * so per-frame consumers never trigger React renders.
 */
export function useScrollProgress(target: RefObject<HTMLElement | null>, onChange?: (p: number) => void) {
  const progress = useRef(0);
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      if (p !== progress.current) { progress.current = p; cb.current?.(p); }
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => { window.removeEventListener("scroll", read); window.removeEventListener("resize", read); };
  }, [target]);
  return progress;
}

export function usePrefersReducedMotion() {
  const ref = useRef(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    ref.current = mq.matches;
    const on = () => { ref.current = mq.matches; };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return ref;
}
