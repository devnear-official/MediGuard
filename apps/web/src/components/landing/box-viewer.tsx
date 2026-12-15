"use client";

import { useEffect, useRef, useState } from "react";
import type { Anchor, SceneState } from "@/lib/box-scene";

/**
 * Renders the 3D MediBox. State is read from `getState()` every frame (no React
 * re-renders while animating). `onFrame` receives projected part anchors so
 * callers can draw labels / leader lines in the DOM.
 */
export function BoxViewer({
  getState, onFrame, className = "", label = "3D model of the MediBox smart medicine box",
}: {
  getState: () => SceneState;
  onFrame?: (anchors: Anchor[]) => void;
  className?: string;
  label?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unsupported">("loading");
  const stateRef = useRef(getState);
  const frameRef = useRef(onFrame);
  useEffect(() => { stateRef.current = getState; frameRef.current = onFrame; });

  useEffect(() => {
    const el = canvas.current, box = wrap.current;
    if (!el || !box) return;
    let alive = true, visible = true, raf = 0;
    let handle: { dispose(): void; project(): Anchor[] } | null = null;

    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; }, { rootMargin: "120px" });
    io.observe(box);

    import("@/lib/box-scene")
      .then(({ createBoxScene }) => createBoxScene(el, () => stateRef.current(), { isActive: () => visible && !document.hidden }))
      .then((h) => {
        if (!alive) { h.dispose(); return; }
        handle = h;
        setStatus("ready");
        const tick = () => {
          raf = requestAnimationFrame(tick);
          if (visible && frameRef.current) frameRef.current(h.project());
        };
        tick();
      })
      .catch(() => alive && setStatus("unsupported"));

    return () => { alive = false; io.disconnect(); cancelAnimationFrame(raf); handle?.dispose(); };
  }, []);

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <canvas ref={canvas} role="img" aria-label={label} className={`size-full transition-opacity duration-700 ${status === "ready" ? "opacity-100" : "opacity-0"}`} />
      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex items-center gap-3 text-sm text-teal-200/80"><span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />Assembling the box…</div>
        </div>
      )}
      {status === "unsupported" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/media/box-views.webp" alt="MediBox smart medicine box, open and closed" className="absolute inset-0 size-full object-contain" />
      )}
    </div>
  );
}
