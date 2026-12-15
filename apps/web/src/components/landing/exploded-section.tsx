"use client";

import { useRef, useState } from "react";
import { BoxViewer } from "./box-viewer";
import { VideoCard } from "./video-card";
import { PART_INFO, type Anchor, type SceneState } from "@/lib/box-scene";
import { useScrollProgress } from "@/hooks/use-scroll-progress";

const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

const STAGES = [
  { at: 0, kicker: "Closed", title: "A calm, compact box", body: "12 × 12 × 7.5 cm of white ABS. One screen, one LED, one lid — it sits on a table or a shelf and looks like it belongs there." },
  { at: 0.14, kicker: "Open", title: "One large compartment", body: "No sorting into morning, afternoon and night. Drop all your medicines in together — the box and app keep track of which is which." },
  { at: 0.3, kicker: "Inside", title: "Eleven parts, one purpose", body: "A sealed, food-grade tray on top; an ESP32 brain, speaker, battery and charging board underneath." },
  { at: 0.82, kicker: "Explore", title: "Point at any part", body: "Hover a label to light up the part. Scroll back up to put the box together again." },
];

export function ExplodedSection() {
  const stage = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [hot, setHot] = useState<string | null>(null);
  const hotRef = useRef<string | null>(null);
  const labels = useRef<Record<string, HTMLDivElement | null>>({});
  const lines = useRef<Record<string, SVGLineElement | null>>({});
  const dots = useRef<Record<string, SVGGElement | null>>({});
  const box = useRef<HTMLDivElement>(null);

  const p = useScrollProgress(stage, (v) => {
    const n = STAGES.reduce((acc, s, i) => (v >= s.at ? i : acc), 0);
    setIdx((cur) => (cur === n ? cur : n));
  });

  const getState = (): SceneState => {
    const v = p.current;
    const lid = smooth((v - 0.1) / 0.1);
    const explode = smooth((v - 0.26) / 0.56);
    return {
      yaw: -0.55 + 0.55 * smooth(v / 0.18) + Math.sin(explode * Math.PI) * 0.35 + (v > 0.85 ? (v - 0.85) * 1.2 : 0),
      pitch: 0.3 + explode * 0.12 - lid * 0.04,
      explode,
      lid,
      face: "happy",
      led: "green",
      faceTime: performance.now() / 1000,
      highlight: hotRef.current,
      zoom: 1,
    };
  };

  const onFrame = (anchors: Anchor[]) => {
    const el = box.current;
    const canvas = el?.querySelector("canvas");
    if (!el || !canvas) return;
    const H = el.clientHeight;
    const alpha = smooth((p.current - 0.78) / 0.12);
    const sorted = [...anchors].sort((a, b) => a.y - b.y);
    const gap = 50;
    const ys: number[] = [];
    sorted.forEach((a, i) => ys.push(i === 0 ? Math.max(a.y, 36) : Math.max(a.y, ys[i - 1]! + gap)));
    const over = ys.length ? ys[ys.length - 1]! - (H - 40) : 0;
    if (over > 0) for (let i = 0; i < ys.length; i++) ys[i]! -= over;
    const canvasW = window.innerWidth >= 1024 ? el.clientWidth - 296 : canvas.clientWidth;
    sorted.forEach((a, i) => {
      const lab = labels.current[a.id];
      const ln = lines.current[a.id];
      const dot = dots.current[a.id];
      if (lab) { lab.style.transform = `translateY(${ys[i]! - 22}px)`; lab.style.opacity = String(alpha); }
      if (ln) {
        ln.setAttribute("x1", String(a.x)); ln.setAttribute("y1", String(a.y));
        ln.setAttribute("x2", String(canvasW)); ln.setAttribute("y2", String(ys[i]!));
        ln.style.opacity = String(alpha * 0.8);
      }
      if (dot) { dot.setAttribute("transform", `translate(${a.x} ${a.y})`); dot.style.opacity = String(alpha); }
    });
  };

  const s = STAGES[idx]!;
  return (
    <section id="box" aria-labelledby="box-title" className="relative bg-[#051a18] text-white">
      {/* blueprint grid */}
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#a3d8cf 1px,transparent 1px),linear-gradient(90deg,#a3d8cf 1px,transparent 1px)", backgroundSize: "48px 48px" }} />
      <div className="relative mx-auto max-w-6xl px-4 pt-24 sm:px-6">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-200/80">The MediBox device</p>
        <h2 id="box-title" className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          Take it apart. <span className="italic text-teal-200">Everything is there for a reason.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-teal-100/80">Scroll to open the lid and pull the box apart. This is the real CAD model of the prototype — not an illustration.</p>
      </div>

      <div ref={stage} className="relative h-[430vh]">
        <div className="sticky top-0 flex h-screen flex-col justify-end overflow-hidden pb-6 pt-16">
          <div ref={box} className="absolute inset-x-0 bottom-0 top-16 mx-auto max-w-6xl">
            <BoxViewer getState={getState} onFrame={onFrame} className="absolute inset-y-0 left-0 right-0 lg:right-[300px]" label="Interactive exploded 3D view of the MediBox" />
            <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
              {PART_INFO.map((part) => (
                <g key={part.id}>
                  <line ref={(e) => { lines.current[part.id] = e; }} stroke="#a3d8cf" strokeWidth="1" opacity="0" className="max-lg:hidden" />
                  <g ref={(e) => { dots.current[part.id] = e; }} opacity="0">
                    <circle r="3.5" fill="#47f1ff" />
                    <circle r="9" fill="none" stroke="#47f1ff" strokeOpacity="0.5" />
                    <text y="-14" textAnchor="middle" fontSize="11" fontWeight="600" fill="#cdeae4" className="lg:hidden">{part.n}</text>
                  </g>
                </g>
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[290px] lg:block">
              {PART_INFO.map((part) => (
                <div
                  key={part.id}
                  ref={(e) => { labels.current[part.id] = e; }}
                  onPointerEnter={() => { hotRef.current = part.id; setHot(part.id); }}
                  onPointerLeave={() => { hotRef.current = null; setHot(null); }}
                  className="pointer-events-auto absolute left-0 top-0 w-full cursor-default opacity-0 will-change-transform"
                >
                  <div className={`rounded-lg border px-3 py-1.5 transition ${hot === part.id ? "border-teal-200/60 bg-teal-200/10" : "border-transparent"}`}>
                    <p className="text-[13px] font-semibold"><span className="mr-1.5 text-teal-200">{part.n}.</span>{part.title}</p>
                    <p className="text-xs leading-snug text-teal-100/70">{part.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* stage caption */}
          <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
            <div key={idx} className="rise max-w-md rounded-2xl border border-white/10 bg-[#051a18]/80 p-5 backdrop-blur">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-200">{String(idx + 1).padStart(2, "0")} · {s.kicker}</p>
              <h3 className="mt-1.5 font-display text-2xl font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-teal-100/80">{s.body}</p>
              <div className="mt-4 flex gap-1.5" aria-hidden>
                {STAGES.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= idx ? "bg-teal-200" : "bg-white/15"}`} />)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* bill of materials + build video */}
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-24 pt-10 sm:px-6 lg:grid-cols-[1fr_280px]">
        <div>
          <h3 className="font-display text-2xl font-semibold">What’s inside</h3>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2">
            {PART_INFO.map((part) => (
              <li key={part.id} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-200/15 font-display text-sm font-semibold text-teal-200">{part.n}</span>
                <div><p className="text-sm font-semibold">{part.title}</p><p className="mt-0.5 text-xs text-teal-100/70">{part.body}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <VideoCard src="/media/exploded-rotation.mp4" poster="/media/exploded-rotation-poster.jpg" aspect="760 / 1240" caption="Build video — the exploded assembly, turning." className="mx-auto w-full max-w-[280px] text-teal-100" />
      </div>
    </section>
  );
}
