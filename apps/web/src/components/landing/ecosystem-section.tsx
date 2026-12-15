import { Bell, Eye, HeartPulse, Smartphone, Users } from "lucide-react";
import { Reveal } from "./reveal";

/** Animated diagram: the box at the centre, data pulses flowing to everyone who needs to know. */
const NODES = [
  { id: "me", x: 90, y: 90, icon: Smartphone, title: "You", note: "Schedule, stock, history" },
  { id: "parent", x: 90, y: 310, icon: Bell, title: "Parent at home", note: "Hears the reminder" },
  { id: "care", x: 710, y: 90, icon: Eye, title: "Caregiver", note: "Sees “taken” or “missed”" },
  { id: "family", x: 710, y: 310, icon: Users, title: "Family", note: "Low-stock & expiry alerts" },
];

export function EcosystemSection() {
  return (
    <section id="together" aria-labelledby="eco-title" className="py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Everyone in the loop</p>
          <h2 id="eco-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">One box at home. The whole family, informed.</h2>
          <p className="mt-4 text-ink-soft">When Ammu takes her morning tablet, you don’t need to call. The box tells the app — and the app tells the people you chose.</p>
        </Reveal>

        <Reveal className="mt-14">
          <div className="relative mx-auto max-w-4xl rounded-[2rem] border border-line bg-white p-4 shadow-card sm:p-8">
            <svg viewBox="0 0 800 400" role="img" aria-label="Diagram: the MediBox sends dose events to the app, which notifies you, the caregiver and family" className="w-full">
              <defs>
                <linearGradient id="eco-line" x1="0" x2="1"><stop offset="0" stopColor="#12917f" /><stop offset="1" stopColor="#e9a23b" /></linearGradient>
                <radialGradient id="eco-glow"><stop offset="0" stopColor="#12917f" stopOpacity="0.28" /><stop offset="1" stopColor="#12917f" stopOpacity="0" /></radialGradient>
              </defs>
              <circle cx="400" cy="200" r="150" fill="url(#eco-glow)" />
              {NODES.map((n, i) => {
                const d = `M${n.x} ${n.y} C ${(n.x + 400) / 2} ${n.y}, ${(n.x + 400) / 2} 200, 400 200`;
                return (
                  <g key={n.id}>
                    <path d={d} fill="none" stroke="#cdeae4" strokeWidth="2" />
                    <path d={d} fill="none" stroke="url(#eco-line)" strokeWidth="2" strokeDasharray="6 10" style={{ animation: `dash 2.4s linear infinite` }} strokeDashoffset="0" />
                    <circle cx={n.x} cy={n.y} r="26" fill="#0b7a6b" />
                    <circle cx={n.x} cy={n.y} r="26" fill="none" stroke="#12917f" style={{ transformOrigin: `${n.x}px ${n.y}px`, animation: "pulse-dot 2.4s ease-out infinite", animationDelay: `${i * 0.6}s` }} />
                    <text x={n.x} y={n.y + 46} textAnchor="middle" className="max-sm:hidden" fontSize="14" fontWeight="600" fill="#08332f">{n.title}</text>
                    <circle r="5" fill="#e9a23b">
                      <animateMotion dur="3.2s" begin={`${i * 0.8}s`} repeatCount="indefinite" path={d} keyPoints={i < 2 ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear" />
                    </circle>
                  </g>
                );
              })}
              {/* the box */}
              <g transform="translate(400 200)">
                <circle r="64" fill="#fff" stroke="#a3d8cf" />
                <circle r="64" fill="none" stroke="#12917f" strokeWidth="2" strokeDasharray="4 8" style={{ transformOrigin: "center", animation: "spin 24s linear infinite" }} />
                <rect x="-34" y="-24" width="68" height="50" rx="12" fill="#f4f4f0" stroke="#d9d9d3" />
                <rect x="-26" y="-12" width="52" height="24" rx="8" fill="#0a1015" />
                <path d="M-16 -4 a6 6 0 0 1 12 0 M4 -4 a6 6 0 0 1 12 0" stroke="#47f1ff" strokeWidth="3" fill="none" strokeLinecap="round" />
                <path d="M-6 4 a6 5 0 0 0 12 0 z" fill="#47f1ff" />
                <rect x="-39" y="-8" width="3" height="16" rx="1.5" fill="#43e871" />
                <text y="92" textAnchor="middle" fontSize="15" fontWeight="600" fill="#08332f">MediBox</text>
              </g>
            </svg>
            {/* nodes as HTML so text stays crisp and accessible */}
            <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {NODES.map(({ id, icon: Icon, title, note }) => (
                <li key={id} className="flex items-center gap-3 rounded-2xl border border-line bg-paper/60 p-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-600 text-white"><Icon className="size-5" aria-hidden /></span>
                  <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-ink-soft">{note}</span></span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted"><HeartPulse className="size-3.5 text-danger" aria-hidden />You choose who sees what — and can remove access any time.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
