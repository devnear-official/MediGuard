"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Check, Camera, Pill, ScanLine, Volume2, Wifi } from "lucide-react";
import { DeviceFront } from "./face-canvas";
import { VideoCard } from "./video-card";
import { LED, type Face, type LedKey } from "@/lib/face";

const STEPS: { key: string; title: string; body: string; face: Face; led: LedKey; icon: typeof Bell }[] = [
  { key: "Remind", title: "It’s 8:00 AM", body: "The box lights up, plays a chime — in Bangla if you like — and your phone buzzes at the same moment.", face: "reminder", led: "yellow", icon: Bell },
  { key: "Show", title: "It says exactly what to take", body: "Medicine name, dose and instructions appear on the screen. No guessing, no reading tiny print.", face: "clock", led: "yellow", icon: Pill },
  { key: "Verify", title: "The camera checks it’s the right one", body: "When you open the lid, the camera looks at the strip and matches it to the medicines enrolled for your family.", face: "scan", led: "blue", icon: Camera },
  { key: "Count", title: "It counts what changed", body: "A second look after you close the lid: one pocket went from sealed to popped. The weight sensor agrees.", face: "count", led: "blue", icon: ScanLine },
  { key: "Record", title: "Logged — and the family knows", body: "The dose is written to the history, stock goes down by one, and anyone you share with can see it was taken.", face: "done", led: "green", icon: Check },
];

const DURATION = 4400;

export function FlowSection() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0); // restarts CSS progress bar
  const root = useRef<HTMLElement>(null);
  const visible = useRef(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = !!e?.isIntersecting; }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => {
      if (!visible.current) { setTick((t) => t + 1); return; }
      setStep((s) => (s + 1) % STEPS.length);
    }, DURATION);
    return () => clearTimeout(id);
  }, [step, playing, tick]);

  const S = STEPS[step]!;
  const popped = step >= 3;
  const lid = step === 2 || step === 3 ? 1 : 0;
  const strip = step >= 2 && step <= 3;

  return (
    <section ref={root} id="how-it-works" aria-labelledby="flow-title" className="relative overflow-hidden bg-teal-900 py-24 text-white">
      <div aria-hidden className="absolute -left-40 top-10 size-[480px] rounded-full bg-teal-600/30 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-200/80">How it works</p>
        <h2 id="flow-title" className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          One dose, <span className="italic text-teal-200">start to finish.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-teal-100/80">Five quiet steps happen between “time for your medicine” and “done”. Watch them play out — or tap any step.</p>

        {/* step rail */}
        <ol className="mt-10 grid grid-cols-5 gap-2" aria-label="Dose steps">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => { setStep(i); setPlaying(false); }}
                aria-current={i === step ? "step" : undefined}
                className="group w-full text-left"
              >
                <span className="block h-1 overflow-hidden rounded-full bg-white/15">
                  <span
                    key={i === step ? `${step}-${tick}-${playing}` : i}
                    className="block h-full rounded-full bg-teal-200"
                    style={i < step ? { width: "100%" } : i === step ? (playing ? { animation: `fill ${DURATION}ms linear forwards` } : { width: "100%" }) : { width: 0 }}
                  />
                </span>
                <span className={`mt-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider transition sm:text-sm ${i === step ? "text-white" : "text-teal-100/50 group-hover:text-teal-100/80"}`}>
                  <span className="hidden sm:inline">{i + 1}.</span>{s.key}
                </span>
              </button>
            </li>
          ))}
        </ol>

        {/* motion stage */}
        <div className="mt-8 grid items-center gap-8 rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-5 sm:p-8 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="relative">
            <div className="relative mx-auto flex max-w-xl items-end justify-center gap-4 pb-6 pt-14">
              {/* sound / light rings when the reminder fires */}
              {step <= 1 && (
                <div aria-hidden className="pointer-events-none absolute left-1/2 top-[58%] size-40 -translate-x-1/2 -translate-y-1/2">
                  {[0, 1, 2].map((r) => (
                    <span key={r} className="absolute inset-0 rounded-full border border-amber-accent/60" style={{ animation: `ring 2.2s ${r * 0.7}s ease-out infinite` }} />
                  ))}
                </div>
              )}
              <div className="relative w-[78%] sm:w-[70%]">
                <DeviceFront face={S.face} led={S.led} lidOpen={lid} />
                {step <= 1 && (
                  <span className="absolute -left-2 top-[44%] z-20 grid size-9 place-items-center rounded-full bg-amber-accent text-teal-900 shadow-lg" style={{ animation: "wiggle 0.5s ease-in-out infinite" }}>
                    <Volume2 className="size-4" aria-hidden />
                  </span>
                )}
              </div>
              {/* blister strip — slides in at "Verify", one pocket pops at "Count" */}
              <div
                aria-hidden
                className="w-[22%] shrink-0 transition-all duration-700"
                style={{ opacity: strip || step === 4 ? 1 : 0, transform: strip || step === 4 ? "translateX(0) rotate(-3deg)" : "translateX(40px) rotate(6deg)" }}
              >
                <div className="rounded-xl border border-white/20 bg-white/90 p-2 shadow-pop">
                  <div className="rounded-md bg-teal-700 py-0.5 text-center text-[10px] font-bold tracking-wide text-white">NAPA 500</div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {Array.from({ length: 10 }).map((_, n) => {
                      const gone = popped && n === 0;
                      return (
                        <span key={n} className={`relative aspect-square rounded-full border transition-all duration-500 ${gone ? "border-amber-accent bg-amber-accent/15" : "border-slate-300 bg-slate-100"}`}>
                          {gone && <span className="absolute inset-0 grid place-items-center text-[10px] font-bold text-amber-accent">✕</span>}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {step === 2 && <div className="mt-1.5 flex items-center justify-center gap-1 text-[10px] font-medium text-teal-200"><Camera className="size-3" />reading…</div>}
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs text-teal-100/70">
              <span className="size-2.5 rounded-full" style={{ background: LED[S.led].hex, boxShadow: `0 0 10px ${LED[S.led].hex}` }} />
              LED: {LED[S.led].label} — {LED[S.led].meaning}
            </div>
          </div>

          {/* phone */}
          <div className="mx-auto w-full max-w-[250px]">
            <PhoneApp step={step} />
          </div>
        </div>

        <div key={step} className="rise mt-8 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-sm font-semibold text-teal-200"><S.icon className="size-4" aria-hidden />Step {step + 1} of 5 · {S.key}</p>
            <h3 className="mt-1.5 font-display text-3xl font-semibold">{S.title}</h3>
            <p className="mt-2 leading-relaxed text-teal-100/85">{S.body}</p>
          </div>
          <button type="button" onClick={() => setPlaying((p) => !p)} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-xl border border-white/20 px-4 text-sm font-medium hover:bg-white/10 lg:justify-self-end">
            {playing ? "Pause animation" : "Play animation"}
          </button>
        </div>

        <div className="mt-16 grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <h3 className="font-display text-2xl font-semibold">See it for real</h3>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-teal-100/80">The same five steps, recorded from the working demo: the box, the strip and the phone, side by side. The illustration above is a simplified version of it. Example medicines only — the clip is a demonstration, not a patient record.</p>
            <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs text-teal-100"><Wifi className="size-3.5" aria-hidden /> Box and app stay in sync over Wi-Fi / Bluetooth</p>
          </div>
          <VideoCard src="/media/working-demo.mp4" poster="/media/working-demo-poster.jpg" aspect="1700 / 780" caption="Working demo — remind, show, verify, count, record." className="text-teal-100" />
        </div>
      </div>
    </section>
  );
}

const MEDS = [
  { n: "Napa 500 mg", d: "1 tablet · morning", left: 10 },
  { n: "Losartan 50 mg", d: "1 tablet · afternoon", left: 22 },
  { n: "Metformin 500 mg", d: "1 tablet · night", left: 17 },
];

function PhoneApp({ step }: { step: number }) {
  const taken = step === 4;
  const banner = ["On schedule", "On schedule", "Verifying at the box…", "Counting tablets…", "Taken at 08:02 ✓"][step];
  return (
    <div className="relative rounded-[2.4rem] border-[6px] border-[#0b1412] bg-white p-3 pt-6 text-ink shadow-pop">
      <div className="absolute left-1/2 top-2 h-4 w-16 -translate-x-1/2 rounded-full bg-[#0b1412]" />
      {/* notification */}
      <div
        className="absolute inset-x-2 top-5 z-10 rounded-2xl bg-[#14212b] p-2.5 text-white shadow-lg transition-all duration-500"
        style={{ opacity: step === 0 ? 1 : 0, transform: step === 0 ? "translateY(0)" : "translateY(-24px)" }}
        aria-hidden
      >
        <p className="flex items-center gap-1.5 text-[10px] text-teal-200"><Bell className="size-3" />MediBox · now</p>
        <p className="mt-0.5 text-xs font-semibold">Time to take Napa 500 mg</p>
        <p className="text-[10px] opacity-70">1 tablet · after food</p>
      </div>
      <p className="px-1 text-[10px] font-semibold text-muted">9:41</p>
      <p className="mt-1 px-1 font-display text-lg font-semibold text-teal-800">MediBox</p>
      <p className="px-1 text-[11px] text-muted">Good morning</p>
      <div className="mt-2 rounded-2xl bg-teal-50 p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-teal-700">{taken ? "Next medicine" : "Next medicine"}</p>
        <p className="font-display text-2xl font-bold text-teal-800">{taken ? "02:00 PM" : "08:00 AM"}</p>
        <p className="text-[11px] text-ink-soft">{taken ? "Losartan 50 mg · 1 tablet" : "Napa 500 mg · 1 tablet"}</p>
      </div>
      <ul className="mt-2 space-y-1.5">
        {MEDS.map((m, i) => {
          const done = taken && i === 0;
          return (
            <li key={m.n} className="flex items-center gap-2 rounded-xl border border-line px-2.5 py-2">
              <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 transition-all duration-500 ${done ? "border-ok bg-ok text-white" : "border-teal-600"}`}>
                {done && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{m.n}</span>
                <span className="block text-[10px] text-muted">{m.d} · {done ? m.left - 1 : m.left} left</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className={`mt-2.5 rounded-xl py-2 text-center text-[11px] font-semibold transition-colors duration-500 ${step === 2 || step === 3 ? "bg-info-bg text-info" : taken ? "bg-ok-bg text-ok" : "bg-teal-100 text-teal-800"}`}>
        {banner}
      </div>
    </div>
  );
}
