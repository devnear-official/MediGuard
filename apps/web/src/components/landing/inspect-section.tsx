"use client";

import { useRef, useState } from "react";
import { Hand } from "lucide-react";
import { BoxViewer } from "./box-viewer";
import type { SceneState } from "@/lib/box-scene";
import type { Face, LedKey } from "@/lib/face";

const VIEWS: { key: string; label: string; yaw: number; pitch: number; lid: number; face: Face; led: LedKey; title: string; body: string }[] = [
  { key: "front", label: "Front", yaw: 0, pitch: 0.08, lid: 0, face: "happy", led: "green", title: "Front — face, screen and LED", body: "A wide, easy-to-read screen shows the time, the medicine and the assistant’s mood. The LED on the left shows status from across the room." },
  { key: "side", label: "Side", yaw: -Math.PI / 2, pitch: 0.08, lid: 0, face: "clock", led: "yellow", title: "Side — speaker", body: "A grille lets reminders and Bangla voice guidance be heard clearly without being harsh." },
  { key: "back", label: "Back", yaw: Math.PI, pitch: 0.1, lid: 0, face: "sleep", led: "blue", title: "Back — hinge and charging", body: "A rear hinge keeps the lid steady. Charge over USB-C; the LED glows purple while charging." },
  { key: "top", label: "Top", yaw: -0.2, pitch: 1.3, lid: 0, face: "happy", led: "green", title: "Top — a clean, closed lid", body: "A sealed lid with a silicone gasket keeps moisture out. Nothing to snag, nothing to clean around." },
  { key: "open", label: "Open", yaw: -0.35, pitch: 0.55, lid: 1, face: "reminder", led: "yellow", title: "Open — one large compartment", body: "Everything goes in one place. No sorting by morning, afternoon and night." },
];

export function InspectSection() {
  const [k, setK] = useState(4);
  const cur = useRef({ yaw: -0.35, pitch: 0.55, lid: 1 });
  const target = useRef(VIEWS[4]!);
  const drag = useRef({ on: false, x: 0, y: 0, dyaw: 0, dpitch: 0 });
  const V = VIEWS[k]!;

  const getState = (): SceneState => {
    const c = cur.current, t = target.current, d = drag.current;
    // choose the shortest way round for yaw
    let dy = t.yaw + d.dyaw - c.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.yaw += dy * 0.08;
    c.pitch += (Math.min(1.45, Math.max(-0.05, t.pitch + d.dpitch)) - c.pitch) * 0.08;
    c.lid += (t.lid - c.lid) * 0.07;
    return { yaw: c.yaw, pitch: c.pitch, explode: 0, lid: c.lid, pills: c.lid > 0.6 ? (c.lid - 0.6) / 0.4 : 0, face: t.face, led: t.led, faceTime: performance.now() / 1000, zoom: 0.95 };
  };

  return (
    <section id="inspect" aria-labelledby="inspect-title" className="relative overflow-hidden bg-paper py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Inspect it</p>
          <h2 id="inspect-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">Pick it up. Turn it round.</h2>
          <p className="mt-4 text-ink-soft">Drag the box to look at it from any side, or jump straight to a view.</p>
        </div>

        <div className="mt-12 grid items-center gap-8 lg:grid-cols-[1.4fr_0.6fr]">
          <div
            className="relative cursor-grab touch-pan-y select-none overflow-hidden rounded-[2rem] border border-line bg-gradient-to-br from-white via-teal-50/60 to-white active:cursor-grabbing"
            onPointerDown={(e) => { const d = drag.current; d.on = true; d.x = e.clientX; d.y = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { const d = drag.current; if (!d.on) return; d.dyaw += (e.clientX - d.x) * 0.009; d.dpitch += (e.clientY - d.y) * 0.006; d.x = e.clientX; d.y = e.clientY; }}
            onPointerUp={() => { drag.current.on = false; }}
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50" style={{ backgroundImage: "radial-gradient(#a3d8cf 1px, transparent 1px)", backgroundSize: "22px 22px" }} />
            <BoxViewer getState={getState} className="relative aspect-[1/0.8] w-full" label="Draggable 3D model of the MediBox" />
            <span className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-teal-800 shadow-card backdrop-blur"><Hand className="size-3.5" aria-hidden />Drag to rotate</span>
            <span className="pointer-events-none absolute bottom-4 right-4 rounded-full bg-teal-900 px-3 py-1 text-xs font-medium text-teal-100">12 × 12 × 7.5 cm</span>
          </div>

          <div>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Views">
              {VIEWS.map((v, i) => (
                <button
                  key={v.key}
                  role="tab"
                  aria-selected={i === k}
                  type="button"
                  onClick={() => { setK(i); target.current = v; drag.current.dyaw = 0; drag.current.dpitch = 0; }}
                  className={`min-h-10 rounded-full border px-4 text-sm font-medium transition ${i === k ? "border-teal-700 bg-teal-700 text-white" : "border-line bg-white text-ink-soft hover:bg-teal-50"}`}
                >{v.label}</button>
              ))}
            </div>
            <div key={k} className="rise mt-6 rounded-2xl border border-line bg-white p-5 shadow-card">
              <h3 className="font-display text-xl font-semibold text-teal-900">{V.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{V.body}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
