"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BatteryMedium, Bell, Camera, Pill, Scale, Smartphone, Users, Wifi } from "lucide-react";
import { DeviceFront } from "./face-canvas";
import { PhoneMini } from "./hero-box";
import type { Face, LedKey } from "@/lib/face";

type Ev = { dir: "app-box" | "box-app"; title: string; body: string; face: Face; led: LedKey; phone: number; data: string };

const EVENTS: Ev[] = [
  { dir: "app-box", title: "You set the schedule", body: "Add Paracetamol at 08:00 in the app. The box receives it over Wi-Fi within seconds — and keeps a copy on its own memory card.", face: "clock", led: "blue", phone: 0, data: "schedule · Paracetamol 08:00" },
  { dir: "box-app", title: "The reminder fires", body: "At 08:00 the box lights up and speaks. In the same moment it tells the app, and your phone buzzes too.", face: "reminder", led: "yellow", phone: 1, data: "event · reminder fired" },
  { dir: "box-app", title: "Lid opened, strip checked", body: "The camera looks at the strip and the weight sensor reads the tray. The result is sent as a single small message.", face: "scan", led: "blue", phone: 1, data: "event · lid open · strip matched" },
  { dir: "box-app", title: "Dose counted and logged", body: "One tablet is gone. The app ticks the dose, writes it to the history and lowers the stock by one — for everyone you share with.", face: "done", led: "green", phone: 2, data: "event · taken 08:02 · 9 left" },
  { dir: "box-app", title: "Stock is running low", body: "When the weight says three tablets are left, both the box and the app warn you — before you run out.", face: "low", led: "red", phone: 3, data: "alert · low stock · 3 left" },
];

const GOES = {
  "app-box": [["Schedules & doses", Pill], ["Changes from caregivers", Users], ["Wi-Fi & pairing", Wifi], ["Language & voice settings", Bell]] as const,
  "box-app": [["Reminder fired", Bell], ["Lid opened, strip checked", Camera], ["Tablets counted · weight", Scale], ["Battery & status", BatteryMedium]] as const,
};

export function SyncSection() {
  const [n, setN] = useState(0);
  const [auto, setAuto] = useState(true);
  const root = useRef<HTMLElement>(null);
  const visible = useRef(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = !!e?.isIntersecting; }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => { if (visible.current) setN((v) => (v + 1) % EVENTS.length); }, 5200);
    return () => clearInterval(id);
  }, [auto]);

  const E = EVENTS[n]!;
  const toBox = E.dir === "app-box";

  return (
    <section ref={root} id="sync" aria-labelledby="sync-title" className="relative overflow-hidden bg-gradient-to-b from-paper to-teal-50 py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Box ↔ phone</p>
          <h2 id="sync-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">The box and your phone are always talking.</h2>
          <p className="mt-4 text-ink-soft">You manage everything in the app. The box does the work at home. Small messages travel both ways, so each always knows what the other sees.</p>
        </div>

        {/* live stage */}
        <div className="mt-12 grid items-center gap-8 rounded-[2rem] border border-line bg-white p-5 shadow-card sm:p-8 lg:grid-cols-[1fr_minmax(160px,0.55fr)_auto]">
          <div className="relative mx-auto w-full max-w-sm">
            <DeviceFront face={E.face} led={E.led} lidOpen={E.face === "scan" ? 1 : 0} />
            <p className="mt-5 text-center text-xs font-semibold uppercase tracking-wider text-muted">MediBox · at home</p>
          </div>

          {/* the link */}
          <div className="relative flex flex-col items-center gap-3">
            <div className="relative hidden h-12 w-full lg:block" aria-hidden>
              <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-teal-100" />
              <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded" style={{ background: "repeating-linear-gradient(90deg,#12917f 0 6px,transparent 6px 14px)", animation: `${toBox ? "slide-rev" : "slide"} 1s linear infinite`, opacity: 0.55 }} />
              {[0, 1, 2].map((k) => (
                <span key={`${n}-${k}`} className="absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-amber-accent shadow-[0_0_14px_#e9a23b]" style={{ animation: `${toBox ? "travel-rev" : "travel"} 2.4s ${k * 0.8}s ease-in-out infinite`, left: 0 }} />
              ))}
            </div>
            <div key={n} className="rise flex flex-col items-center gap-2 text-center">
              <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${toBox ? "bg-info-bg text-info" : "bg-ok-bg text-ok"}`}>
                {toBox ? <><Smartphone className="size-3.5" />App<ArrowRight className="size-3.5" />Box</> : <>Box<ArrowRight className="size-3.5" /><Smartphone className="size-3.5" />App</>}
              </span>
              <code className="rounded-lg bg-teal-900 px-2.5 py-1 text-[11px] text-teal-100">{E.data}</code>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted"><Wifi className="size-3" />Wi-Fi / Bluetooth</span>
            </div>
          </div>

          <div className="mx-auto">
            <div className="origin-top scale-90 sm:scale-100"><PhoneMini i={E.phone} /></div>
            <p className="mt-3 text-center text-xs font-semibold uppercase tracking-wider text-muted">MediBox app · anywhere</p>
          </div>
        </div>

        {/* event steps */}
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1fr]">
          <div>
            <div role="tablist" aria-label="Sync events" className="flex flex-wrap gap-2">
              {EVENTS.map((ev, k) => (
                <button key={ev.title} role="tab" aria-selected={k === n} type="button" onClick={() => { setN(k); setAuto(false); }}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition ${k === n ? "border-teal-700 bg-teal-700 text-white" : "border-line bg-white text-ink-soft hover:bg-teal-50"}`}>
                  <span className="opacity-70">{k + 1}</span>{ev.title}
                </button>
              ))}
            </div>
            <div key={n} className="rise mt-5 rounded-2xl border border-line bg-white p-5">
              <p className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${toBox ? "text-info" : "text-ok"}`}>{toBox ? <><ArrowRight className="size-3.5" />App tells the box</> : <><ArrowLeft className="size-3.5" />Box tells the app</>}</p>
              <h3 className="mt-1.5 font-display text-2xl font-semibold text-teal-900">{E.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{E.body}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(["app-box", "box-app"] as const).map((d) => (
              <div key={d} className="rounded-2xl border border-line bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">{d === "app-box" ? "App → Box" : "Box → App"}</p>
                <ul className="mt-3 space-y-2.5">
                  {GOES[d].map(([label, Icon]) => <li key={label} className="flex items-center gap-2.5 text-sm"><span className="grid size-7 place-items-center rounded-lg bg-teal-50 text-teal-700"><Icon className="size-3.5" aria-hidden /></span>{label}</li>)}
                </ul>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-muted sm:col-span-2">Prototype: the box is designed to keep its schedule on a local memory card, so reminders still work if the internet drops, and to catch up with the app when it reconnects.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
