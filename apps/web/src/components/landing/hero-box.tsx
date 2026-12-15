"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Check, Pill, Wifi } from "lucide-react";
import { BoxViewer } from "./box-viewer";
import type { SceneState } from "@/lib/box-scene";
import { LED, type Face, type LedKey } from "@/lib/face";
import { usePrefersReducedMotion } from "@/hooks/use-scroll-progress";

const SEQ: { face: Face; led: LedKey; name: string; line: string }[] = [
  { face: "happy", led: "green", name: "Happy", line: "Everything is on schedule" },
  { face: "clock", led: "yellow", name: "Reminder", line: "08:00 — time for Paracetamol" },
  { face: "thanks", led: "green", name: "Thank you", line: "Dose taken on time" },
  { face: "low", led: "red", name: "Low medicine", line: "Only 3 tablets left" },
  { face: "sleep", led: "blue", name: "Sleeping", line: "Power-saving mode" },
];

const RING = "REMIND · SHOW · VERIFY · COUNT · RECORD · ";

export function HeroBox() {
  const [i, setI] = useState(0);
  const reduce = usePrefersReducedMotion();
  const hover = useRef(false);
  const pointer = useRef({ x: 0, y: 0 });
  const drag = useRef({ on: false, x: 0, yaw: 0 });
  const lid = useRef(0);
  const iRef = useRef(0);
  const t0 = useRef(0);
  const born = useRef(0);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => { iRef.current = i; t0.current = performance.now(); }, [i]);
  useEffect(() => { born.current = performance.now(); }, []);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % SEQ.length), 3800);
    return () => clearInterval(id);
  }, []);

  const getState = (): SceneState => {
    const now = performance.now();
    const t = (now - born.current) / 1000;
    const s = SEQ[iRef.current]!;
    // Closed at first; opens on hover/drag OR as the page is scrolled.
    const scrolled = typeof window === "undefined" ? 0 : Math.min(1, Math.max(0, (window.scrollY - 40) / 220));
    const target = hover.current || drag.current.on ? 1 : scrolled;
    lid.current += (target - lid.current) * 0.06;
    if (!drag.current.on) drag.current.yaw *= 0.985;
    const spin = reduce.current ? 0 : Math.sin(t * 0.32) * 0.3;
    return {
      yaw: -0.38 + spin + pointer.current.x * 0.25 + drag.current.yaw,
      pitch: 0.3 - pointer.current.y * 0.06 + lid.current * 0.16,
      explode: 0,
      lid: lid.current,
      pills: lid.current > 0.55 ? (lid.current - 0.55) / 0.45 : 0,
      face: s.face,
      led: s.led,
      faceTime: (now - t0.current) / 1000,
      zoom: 1,
    };
  };

  const s = SEQ[i]!;
  const stockLeft = [9, 8, 8, 3, 3][i]!;
  return (
    <div
      ref={stage}
      className="relative touch-pan-y select-none"
      style={{ ["--mx" as string]: 0, ["--my" as string]: 0 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
        const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
        pointer.current = { x, y };
        stage.current?.style.setProperty("--mx", String(x));
        stage.current?.style.setProperty("--my", String(y));
        if (drag.current.on) { drag.current.yaw += (e.clientX - drag.current.x) * 0.008; drag.current.x = e.clientX; }
      }}
      onPointerDown={(e) => { drag.current.on = true; drag.current.x = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={() => { drag.current.on = false; }}
      onPointerEnter={() => { hover.current = true; }}
      onPointerLeave={() => { hover.current = false; drag.current.on = false; pointer.current = { x: 0, y: 0 }; stage.current?.style.setProperty("--mx", "0"); stage.current?.style.setProperty("--my", "0"); }}
    >
      {/* spotlight + rotating ring */}
      <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="absolute size-[92%] rounded-full bg-[radial-gradient(circle,rgba(18,145,127,0.26)_0%,rgba(18,145,127,0.08)_45%,transparent_70%)]" />
        <svg viewBox="0 0 400 400" className="absolute size-[88%] opacity-60" style={{ animation: "spin 70s linear infinite" }}>
          <defs><path id="ringpath" d="M200,200 m-176,0 a176,176 0 1,1 352,0 a176,176 0 1,1 -352,0" /></defs>
          <circle cx="200" cy="200" r="196" fill="none" stroke="#a3d8cf" strokeWidth="1" strokeDasharray="2 7" />
          <text fontSize="11.5" letterSpacing="5.2" fill="#0b7a6b" fontWeight="600"><textPath href="#ringpath">{RING.repeat(3)}</textPath></text>
        </svg>
        <div className="absolute size-[62%] rounded-full border border-teal-200/70" />
      </div>

      <BoxViewer getState={getState} className="relative -ml-[10%] aspect-[1/0.95] w-[94%] cursor-grab active:cursor-grabbing sm:-ml-[6%] sm:w-[92%]" />

      {/* floating glass cards — slight parallax with the pointer */}
      <Glass className="left-0 top-[6%] w-52 sm:-left-4" depth={16} delay="0s">
        <div key={i} className="rise flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: LED[s.led].hex }}>{s.face === "low" ? <Pill className="size-4" /> : <Bell className="size-4" />}</span>
          <span className="min-w-0"><span className="block text-[11px] font-medium uppercase tracking-wider text-muted">Box says</span><span className="block truncate text-sm font-semibold text-teal-900">{s.name}</span><span className="block text-[11px] leading-tight text-ink-soft">{s.line}</span></span>
        </div>
      </Glass>
      <Glass className="bottom-[16%] left-0 hidden w-44 sm:block sm:-left-6" depth={20} delay="-4s">
        <p className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted"><span>Paracetamol</span><span className={stockLeft <= 3 ? "text-danger" : "text-ok"}>{stockLeft} left</span></p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-teal-50"><div className="h-full rounded-full transition-all duration-1000" style={{ width: `${stockLeft * 10}%`, background: stockLeft <= 3 ? "#b83a2a" : "#12917f" }} /></div>
        <p className="mt-1.5 text-[11px] text-ink-soft">Stock tracked by weight + camera</p>
      </Glass>
      {/* the phone: same moment, seen from the app */}
      <div aria-hidden className="pointer-events-none absolute right-0 top-[6%] z-10 hidden sm:block">
        <svg viewBox="0 0 100 20" className="absolute -left-[70px] top-[34%] w-[80px] overflow-visible">
          <path d="M0 10 C 30 -6, 60 26, 100 10" fill="none" stroke="#12917f" strokeWidth="1.2" strokeDasharray="3 4" style={{ animation: "dash 1.6s linear infinite" }} strokeDashoffset="14" />
          <circle r="2.4" fill="#e9a23b"><animateMotion dur="2.4s" repeatCount="indefinite" path="M0 10 C 30 -6, 60 26, 100 10" /></circle>
        </svg>
        <span key={i} className="rise absolute -left-[118px] top-[19%] z-20 whitespace-nowrap rounded-full bg-teal-900 px-2.5 py-1 text-[10px] font-medium text-teal-100 shadow-lg">{["Schedule synced", "Reminder → app", "Dose logged → app", "Low-stock alert → app", "Standing by"][i]}</span>
        <div style={{ transform: "translate(calc(var(--mx) * -26px), calc(var(--my) * -14px)) rotate(4deg)" }}>
          <div style={{ animation: "floaty 7s ease-in-out infinite" }}><PhoneMini i={i} /></div>
        </div>
      </div>
      <div aria-hidden className="pointer-events-none absolute -bottom-2 right-0 z-10 origin-bottom-right scale-[0.62] sm:hidden"><PhoneMini i={i} /></div>

      <p className="pointer-events-none absolute inset-x-0 bottom-0 text-center text-xs text-muted">Drag to turn · hover or scroll to lift the lid</p>
    </div>
  );
}

function Glass({ children, className, depth, delay }: { children: React.ReactNode; className: string; depth: number; delay: string }) {
  return (
    <div
      className={`pointer-events-none absolute z-10 rounded-2xl border border-white/80 bg-white/70 px-3.5 py-3 shadow-pop backdrop-blur-md ${className}`}
      style={{ transform: `translate(calc(var(--mx) * ${depth}px), calc(var(--my) * ${depth * 0.6}px))` }}
    >
      <div style={{ animation: `floaty 6s ${delay} ease-in-out infinite` }}>{children}</div>
    </div>
  );
}

const MEDS = [["Paracetamol", "08:00"], ["Losartan 50 mg", "14:00"], ["Metformin 500 mg", "21:00"]] as const;

/** The app at the same moment as the box (step i of SEQ). Real-phone proportions: 9 : 19.5, 160 px wide. */
export function PhoneMini({ i }: { i: number }) {
  const taken = i >= 2;
  const low = i === 3;
  return (
    <div className="relative aspect-[9/19.5] w-[160px] rounded-[30px] bg-gradient-to-b from-[#2a3432] to-[#0b1412] p-[3.5px] shadow-[0_30px_50px_-18px_rgba(8,51,47,0.55),inset_0_0_0_1px_rgba(255,255,255,0.12)]">
      {/* side buttons */}
      <i className="absolute -left-[2px] top-[62px] h-6 w-[2px] rounded-l bg-[#1a2321]" />
      <i className="absolute -left-[2px] top-[96px] h-9 w-[2px] rounded-l bg-[#1a2321]" />
      <i className="absolute -right-[2px] top-[84px] h-12 w-[2px] rounded-r bg-[#1a2321]" />
      <div className="relative flex size-full flex-col overflow-hidden rounded-[26.5px] bg-[#fbfbf9] text-ink">
        <div className="absolute left-1/2 top-[6px] z-20 h-[10px] w-[44px] -translate-x-1/2 rounded-full bg-[#0b1412]" />
        {/* notification */}
        <div
          className="absolute inset-x-2 top-[22px] z-20 rounded-2xl bg-[#14212b]/95 p-2 text-white shadow-lg backdrop-blur transition-all duration-500"
          style={{ opacity: i === 1 ? 1 : 0, transform: i === 1 ? "none" : "translateY(-16px) scale(.96)" }}
        >
          <p className="flex items-center gap-1 text-[7px] text-teal-200"><Bell className="size-2" />MediBox · now</p>
          <p className="mt-0.5 text-[9px] font-semibold leading-tight">Time to take Paracetamol</p>
          <p className="text-[7px] opacity-70">1 tablet · after food</p>
        </div>
        {/* status bar */}
        <div className="flex items-center justify-between px-4 pt-[7px] text-[8px] font-semibold"><span>9:41</span><span className="flex items-center gap-1"><Wifi className="size-2.5" /><span className="h-[6px] w-[11px] rounded-[2px] border border-ink/70 p-[1px]"><i className="block size-full rounded-[1px] bg-ink/80" /></span></span></div>
        <div className="px-3.5 pt-2.5">
          <p className="font-display text-[15px] font-semibold leading-none text-teal-800">MediBox</p>
          <p className="mt-0.5 text-[8px] text-muted">Good morning</p>
          <div className="mt-2 rounded-2xl bg-teal-50 p-2.5">
            <p className="text-[6.5px] font-bold uppercase tracking-wider text-teal-700">Next medicine</p>
            <p className="mt-0.5 font-display text-[20px] font-bold leading-none text-teal-800">{taken ? "02:00 PM" : "08:00 AM"}</p>
            <p className="mt-0.5 text-[8px] text-ink-soft">{taken ? "Losartan 50 mg · 1 tablet" : "Paracetamol · 1 tablet"}</p>
          </div>
          <ul className="mt-2 space-y-1.5">
            {MEDS.map(([n, t], k) => {
              const done = taken && k === 0;
              return (
                <li key={n} className="flex items-center gap-2 rounded-xl border border-line bg-white px-2 py-1.5">
                  <span className={`grid size-3.5 shrink-0 place-items-center rounded-full border-[1.5px] transition-all duration-500 ${done ? "border-ok bg-ok text-white" : "border-teal-600"}`}>{done && <Check className="size-2" strokeWidth={4} />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[9px] font-semibold leading-tight">{n}</span><span className="block text-[7px] text-muted">{t} · 1 tablet</span></span>
                </li>
              );
            })}
          </ul>
          <div className={`mt-2 flex items-center justify-center gap-1 rounded-xl py-1.5 text-[8px] font-semibold transition-colors duration-500 ${low ? "bg-danger-bg text-danger" : taken ? "bg-ok-bg text-ok" : "bg-teal-100 text-teal-800"}`}>
            {low ? <><Pill className="size-2.5" />Paracetamol · 3 left</> : taken ? "Taken ✓ logged at 08:02" : "On schedule"}
          </div>
        </div>
        {/* tab bar + home indicator */}
        <div className="mt-auto border-t border-line bg-white px-3 pb-1.5 pt-1.5">
          <div className="flex justify-between text-[6.5px] font-medium text-muted">
            {["Home", "Medicines", "History", "More"].map((t, k) => <span key={t} className={`flex flex-col items-center gap-0.5 ${k === 0 ? "text-teal-700" : ""}`}><i className={`size-2.5 rounded-[3px] ${k === 0 ? "bg-teal-600" : "bg-[#cfd5d2]"}`} />{t}</span>)}
          </div>
          <i className="mx-auto mt-1.5 block h-[3px] w-12 rounded-full bg-ink/80" />
        </div>
      </div>
    </div>
  );
}
