"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Pill } from "lucide-react";
import { DeviceFront, FaceCanvas } from "./face-canvas";
import { LED, type Face, type LedKey } from "@/lib/face";

const MOODS: { face: Face; led: LedKey; name: string; when: string; say: string; icon?: "pill" | "warn" | "ok" }[] = [
  { face: "happy", led: "green", name: "Happy", when: "Normal state", say: "Hi! I’m your medicine assistant." },
  { face: "reminder", led: "yellow", name: "Reminder", when: "Time to take medicine", say: "It’s time to take your medicine.", icon: "pill" },
  { face: "low", led: "red", name: "Low medicine", when: "Stock is running low", say: "Medicine is running low.", icon: "warn" },
  { face: "sleep", led: "blue", name: "Sleeping", when: "Power-saving mode", say: "Zzz… I’ll wake you for the next dose." },
  { face: "thanks", led: "green", name: "Thank you", when: "After taking medicine", say: "Great! Medicine taken on time.", icon: "ok" },
];

export function FacesSection() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [ledOverride, setLedOverride] = useState<LedKey | null>(null);

  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => setI((n) => (n + 1) % MOODS.length), 3400);
    return () => clearInterval(id);
  }, [auto]);

  const m = MOODS[i]!;
  const led = ledOverride ?? m.led;

  return (
    <section id="assistant" aria-labelledby="assistant-title" className="relative overflow-hidden bg-gradient-to-b from-paper via-teal-50 to-paper py-24">
      <div aria-hidden className="absolute left-1/2 top-24 size-[620px] -translate-x-1/2 rounded-full bg-teal-100/70 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">The assistant</p>
          <h2 id="assistant-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">A face that tells you what’s going on.</h2>
          <p className="mt-4 text-ink-soft">No menus to learn. The box shows how it feels — and a colour LED backs it up from across the room. Tap a mood or a colour to try it.</p>
        </div>

        <div className="mt-14 grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          {/* stage */}
          <div className="relative">
            <DeviceFront face={m.face} led={led} className="mx-auto w-full max-w-xl" />
            <div key={i} className="rise relative mb-4 ml-auto w-fit max-w-[15rem] sm:absolute sm:-top-12 sm:right-4 sm:mb-0 rounded-2xl rounded-bl-sm border border-line bg-white p-3.5 text-sm shadow-pop sm:max-w-xs">
              <div className="flex items-start gap-2.5">
                <p className="flex-1 font-medium text-ink">{m.say}</p>
                {m.icon === "pill" && <Pill className="size-5 shrink-0 text-amber-accent" aria-hidden />}
                {m.icon === "warn" && <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden />}
                {m.icon === "ok" && <Check className="size-5 shrink-0 text-ok" aria-hidden />}
              </div>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Status LED colour">
              {(Object.keys(LED) as LedKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setLedOverride(k); setAuto(false); }}
                  aria-pressed={led === k}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${led === k ? "border-teal-700 bg-white shadow-card" : "border-line bg-white/60 hover:bg-white"}`}
                >
                  <span className="size-2.5 rounded-full" style={{ background: LED[k].hex, boxShadow: `0 0 8px ${LED[k].hex}` }} />
                  <span className="text-ink">{LED[k].label}</span>
                  <span className="hidden text-muted sm:inline">· {LED[k].meaning}</span>
                </button>
              ))}
            </div>
          </div>

          {/* mood picker */}
          <ul className="grid gap-3">
            {MOODS.map((mood, n) => (
              <li key={mood.name}>
                <button
                  type="button"
                  onClick={() => { setI(n); setAuto(false); setLedOverride(null); }}
                  aria-pressed={i === n}
                  className={`flex w-full items-center gap-4 rounded-2xl border p-3 text-left transition ${i === n ? "border-teal-600 bg-white shadow-card" : "border-line bg-white/50 hover:bg-white"}`}
                >
                  <FaceCanvas face={mood.face} width={220} className="h-auto w-28 shrink-0 rounded-xl" />
                  <span>
                    <span className="block font-semibold text-teal-900">{mood.name}</span>
                    <span className="block text-sm text-ink-soft">{mood.when}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
