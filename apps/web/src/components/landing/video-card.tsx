"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/** Muted looping clip that plays only while on screen; user can pause. */
export function VideoCard({ src, poster, caption, className = "", aspect }: { src: string; poster: string; caption: string; className?: string; aspect: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const userPaused = useRef(false);

  useEffect(() => {
    const el = v.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !userPaused.current && !reduce) el.play().catch(() => {});
      else el.pause();
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <figure className={className}>
      <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-black shadow-pop" style={{ aspectRatio: aspect }}>
        <video ref={v} src={src} poster={poster} muted loop playsInline preload="metadata" className="size-full object-cover"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        <button
          type="button"
          onClick={() => { const el = v.current!; if (el.paused) { userPaused.current = false; el.play(); } else { userPaused.current = true; el.pause(); } }}
          className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-black/75"
          aria-label={playing ? "Pause video" : "Play video"}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
      </div>
      <figcaption className="mt-3 text-sm opacity-70">{caption}</figcaption>
    </figure>
  );
}
