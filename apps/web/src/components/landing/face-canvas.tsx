"use client";

import { useEffect, useRef } from "react";
import { drawFace, FACE_ASPECT, LED, type Face, type LedKey } from "@/lib/face";

/** Live 2D render of the assistant screen (same drawing code as the 3D display). */
export function FaceCanvas({ face, className = "", width = 640, resetKey }: { face: Face; className?: string; width?: number; resetKey?: unknown }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const faceRef = useRef(face);
  const t0 = useRef(0);
  useEffect(() => { faceRef.current = face; t0.current = performance.now(); }, [face, resetKey]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    let raf = 0, visible = true, last = 0;
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; });
    io.observe(c);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || now - last < 33) return;
      last = now;
      drawFace(ctx, c.width, c.height, faceRef.current, (now - t0.current) / 1000 + 0.01);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, []);
  return <canvas ref={ref} width={width} height={Math.round(width / FACE_ASPECT)} className={className} aria-hidden />;
}

/** The front of the device: white shell, glowing screen, status LED. Pure CSS + canvas. */
export function DeviceFront({ face, led, className = "", lidOpen = 0, children }: { face: Face; led: LedKey; className?: string; lidOpen?: number; children?: React.ReactNode }) {
  const hex = LED[led].hex;
  return (
    <div className={`relative ${className}`} style={{ aspectRatio: "1 / 0.82" }}>
      {/* lid */}
      <div
        className="absolute inset-x-[1.5%] top-0 z-10 h-[22%] origin-bottom rounded-[18%/50%] bg-gradient-to-b from-white to-[#e9e9e4] shadow-[0_2px_0_#d3d3cd,0_10px_18px_-8px_rgba(0,0,0,0.35)] transition-transform duration-700"
        style={{ transform: `translateY(${-lidOpen * 38}%) perspective(600px) rotateX(${lidOpen * 38}deg)` }}
      >
        <div className="absolute left-1/2 top-[62%] h-[10%] w-[18%] -translate-x-1/2 rounded-full bg-[#d9d9d3]" />
      </div>
      {/* body */}
      <div className="absolute inset-x-0 bottom-0 top-[18%] rounded-[12%/14%] bg-gradient-to-b from-[#fbfbf9] via-[#f1f1ed] to-[#dcdcd6] shadow-[inset_0_-10px_20px_rgba(0,0,0,0.07),0_28px_40px_-22px_rgba(8,51,47,0.55)]">
        <div className="absolute inset-x-[1%] top-[2%] h-[4%] rounded-full bg-[#b9bcbf]/70" />
        <div className="absolute left-[4%] top-[28%] h-[44%] w-[2%] rounded-full" style={{ background: hex, boxShadow: `0 0 18px 3px ${hex}99`, transition: "background .4s, box-shadow .4s" }} />
        <div className="absolute inset-x-[10%] top-1/2 -translate-y-1/2 overflow-hidden rounded-[10%/28%] bg-black shadow-[inset_0_0_0_3px_#0e1418,0_0_0_5px_#f6f6f3]">
          <FaceCanvas face={face} className="block w-full" />
        </div>
        <div className="absolute bottom-[6%] left-1/2 h-[3%] w-[16%] -translate-x-1/2 rounded-full bg-[#cfcfc9]/60" />
      </div>
      {children}
    </div>
  );
}
