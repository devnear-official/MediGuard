"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle, CalendarDays, Check, Clock, FileText, FlaskConical, HeartPulse, MapPin, Pill, QrCode, ScanLine, Search, Share2, Users, Wallet,
} from "lucide-react";

/* ---------- small helpers ---------- */
const Chip = ({ children, tone = "teal" }: { children: React.ReactNode; tone?: "teal" | "ok" | "warn" | "danger" | "info" | "gray" }) => {
  const t = { teal: "bg-teal-50 text-teal-700", ok: "bg-ok-bg text-ok", warn: "bg-warn-bg text-warn", danger: "bg-danger-bg text-danger", info: "bg-info-bg text-info", gray: "bg-[#eef0ee] text-ink-soft" }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${t}`}>{children}</span>;
};
const Row = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 ${className}`}>{children}</div>
);
const Avatar = ({ n, c = "bg-teal-100 text-teal-800" }: { n: string; c?: string }) => <span className={`grid size-9 shrink-0 place-items-center rounded-full font-display text-sm font-semibold ${c}`}>{n}</span>;

/* ---------- mock screens ---------- */
function MockFamily() {
  return (
    <div className="space-y-2.5">
      {[["A", "Abbu", "Father · 68", "B+", "Hypertension"], ["A", "Ammu", "Mother · 64", "O+", "Diabetes"], ["R", "Rafi", "Son · 12", "A+", "Peanut allergy"], ["Y", "You", "Owner", "AB+", "—"]].map(([i, n, r, b, c], k) => (
        <Row key={n} className="rise" ><div className="flex items-center gap-3" style={{ animationDelay: `${k * 70}ms` }}><Avatar n={i!} c={["bg-teal-100 text-teal-800", "bg-amber-accent/25 text-warn", "bg-info-bg text-info", "bg-ok-bg text-ok"][k]} /><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">{r}</p></div></div><div className="flex items-center gap-1.5"><Chip tone="danger">{b}</Chip>{c !== "—" && <Chip tone="gray">{c}</Chip>}</div></Row>
      ))}
      <button type="button" tabIndex={-1} className="w-full rounded-xl border border-dashed border-teal-300 py-2.5 text-sm font-medium text-teal-700">+ Add a family member</button>
    </div>
  );
}
function MockRecords() {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm text-muted"><Search className="size-4" />Search records…<span className="ml-auto flex gap-1"><Chip>All</Chip><Chip tone="gray">Prescription</Chip><Chip tone="gray">Report</Chip></span></div>
      {[["Prescription — Dr. Rahman", "12 Mar 2026", "Prescription", "info"], ["CBC blood report", "02 Mar 2026", "Lab report", "ok"], ["Chest X-ray", "18 Jan 2026", "Scan", "warn"], ["Discharge summary", "05 Dec 2025", "Hospital", "gray"]].map(([t, d, k, tone], i) => (
        <Row key={t} className="rise"><div className="flex items-center gap-3" style={{ animationDelay: `${i * 70}ms` }}><span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700"><FileText className="size-4" /></span><div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted">{d}</p></div></div><Chip tone={tone as "info"}>{k}</Chip></Row>
      ))}
    </div>
  );
}
function MockScan() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="relative overflow-hidden rounded-xl border border-line bg-[#fbfaf5] p-3">
        <p className="font-display text-sm font-semibold text-teal-900">Dr. A. Rahman · MBBS</p>
        <p className="text-[10px] text-muted">Reg. No. ••••••</p>
        {["Tab. Napa 500mg  1+1+1", "Tab. Losartan 50mg  0+0+1", "Cap. Omeprazole 20mg  1+0+0"].map((l) => <p key={l} className="mt-2 border-b border-dashed border-line pb-1 font-[cursive] text-[13px] italic text-ink-soft">{l}</p>)}
        <div className="absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-teal-400/30 to-transparent" style={{ animation: "scanline 2.6s ease-in-out infinite" }} />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Check before saving</p>
        {[["Napa 500 mg", "1+1+1", true], ["Losartan 50 mg", "0+0+1", true], ["Omeprazole 20 mg", "1+0+0", false]].map(([n, d, ok]) => (
          <Row key={n as string}><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">Dose {d}</p></div>{ok ? <Chip tone="ok">Matches</Chip> : <Chip tone="warn">Please check</Chip>}</Row>
        ))}
        <p className="rounded-lg bg-warn-bg px-3 py-2 text-xs text-warn">No schedule is created until you approve it.</p>
      </div>
    </div>
  );
}
function MockMedicines() {
  return (
    <div className="space-y-2.5">
      {[["08:00", "Napa 500 mg", "Taken", "ok", 80], ["14:00", "Losartan 50 mg", "Due soon", "warn", 55], ["21:00", "Metformin 500 mg", "Upcoming", "gray", 22]].map(([t, n, s, tone, left], i) => (
        <Row key={n as string} className="rise"><div className="flex items-center gap-3" style={{ animationDelay: `${i * 80}ms` }}><span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700"><Pill className="size-4" /></span><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">{t} · 1 tablet</p></div></div>
          <div className="flex items-center gap-3"><div className="hidden w-20 sm:block"><div className="h-1.5 rounded-full bg-teal-50"><div className="h-full rounded-full" style={{ width: `${left}%`, background: (left as number) < 30 ? "#b83a2a" : "#12917f" }} /></div><p className="mt-0.5 text-[10px] text-muted">{left}% stock</p></div><Chip tone={tone as "ok"}>{s}</Chip></div></Row>
      ))}
      <div className="flex gap-2 text-xs"><Chip tone="ok">Taken</Chip><Chip tone="gray">Skipped</Chip><Chip tone="danger">Missed</Chip><span className="text-muted">— mark every dose</span></div>
    </div>
  );
}
function MockAppointments() {
  return (
    <div className="space-y-2.5">
      {[["18", "Mar", "Cardiology follow-up", "Dr. Rahman · 10:30 AM", "Questions: 3"], ["27", "Mar", "Diabetes check", "Dr. Sultana · 4:00 PM", "Questions: 1"], ["09", "Apr", "Eye examination", "City Eye Hospital · 11:00 AM", "Questions: 0"]].map(([d, m, t, s, q], i) => (
        <Row key={t as string} className="rise"><div className="flex items-center gap-3" style={{ animationDelay: `${i * 80}ms` }}><span className="grid size-12 place-items-center rounded-xl bg-teal-600 text-white"><span className="text-center leading-none"><span className="block font-display text-lg font-semibold">{d}</span><span className="text-[10px] uppercase opacity-80">{m}</span></span></span><div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted">{s}</p></div></div><Chip>{q}</Chip></Row>
      ))}
      <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">Write down questions for the doctor — and look back at every past visit.</p>
    </div>
  );
}
function MockHealth() {
  const sys = "M0,70 C30,60 50,40 80,48 S130,30 160,38 S220,20 260,28 S310,36 340,22";
  const dia = "M0,100 C30,96 50,88 80,92 S130,82 160,86 S220,78 260,82 S310,86 340,76";
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5"><Chip>Blood pressure</Chip><Chip tone="gray">Sugar</Chip><Chip tone="gray">Weight</Chip><Chip tone="gray">Temperature</Chip></div>
      <div className="rounded-xl border border-line bg-white p-3">
        <div className="flex items-baseline justify-between"><p className="text-sm font-semibold">Blood pressure · 30 days</p><p className="text-xs text-muted">Latest <b className="text-ink">128/82</b></p></div>
        <svg viewBox="0 0 340 120" className="mt-2 w-full" aria-hidden>
          {[20, 50, 80, 110].map((y) => <line key={y} x1="0" x2="340" y1={y} y2={y} stroke="#eceae2" />)}
          <path d={sys} fill="none" stroke="#0b7a6b" strokeWidth="3" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset="1" style={{ animation: "draw 1.6s ease-out forwards" }} />
          <path d={dia} fill="none" stroke="#e9a23b" strokeWidth="3" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset="1" style={{ animation: "draw 1.6s .2s ease-out forwards" }} />
        </svg>
        <div className="flex gap-4 text-xs text-muted"><span><i className="mr-1 inline-block size-2 rounded-full bg-teal-600" />Systolic</span><span><i className="mr-1 inline-block size-2 rounded-full bg-amber-accent" />Diastolic</span></div>
      </div>
    </div>
  );
}
function MockLabs() {
  const rows = [["Haemoglobin", "13.2", "g/dL", "12.0 – 16.0", 55, false], ["Fasting glucose", "6.9", "mmol/L", "3.9 – 5.6", 92, true], ["Creatinine", "0.9", "mg/dL", "0.6 – 1.2", 50, false], ["Cholesterol", "5.8", "mmol/L", "< 5.2", 84, true]] as const;
  return (
    <div className="space-y-2.5">
      {rows.map(([n, v, u, r, pos, out], i) => (
        <div key={n} className="rise rounded-xl border border-line bg-white px-3.5 py-2.5" style={{ animationDelay: `${i * 70}ms` }}>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold">{n}</p><p className="text-sm"><b className={out ? "text-warn" : "text-ok"}>{v}</b> <span className="text-xs text-muted">{u}</span></p></div>
          <div className="relative mt-2 h-1.5 rounded-full bg-[#eef0ee]"><div className="absolute inset-y-0 left-[28%] right-[28%] rounded-full bg-ok/30" /><span className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${pos}%`, background: out ? "#9a6200" : "#1b7a50" }} /></div>
          <p className="mt-1 text-[10px] text-muted">Printed range {r}{out && <b className="ml-2 text-warn">outside range</b>}</p>
        </div>
      ))}
      <p className="text-xs text-muted">Your original numbers are never changed.</p>
    </div>
  );
}
function MockExpenses() {
  const bars = [38, 52, 30, 70, 44, 90];
  return (
    <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
      <div className="rounded-xl border border-line bg-white p-3">
        <p className="text-sm font-semibold">Monthly spend</p>
        <div className="mt-3 flex h-32 items-end gap-2">{bars.map((h, i) => <div key={i} className="flex flex-1 flex-col items-center gap-1"><div className="w-full rounded-t-md bg-gradient-to-t from-teal-600 to-teal-400" style={{ height: `${h}%`, animation: `grow .8s ${i * 0.08}s ease-out both`, transformOrigin: "bottom" }} /><span className="text-[10px] text-muted">{["Oct", "Nov", "Dec", "Jan", "Feb", "Mar"][i]}</span></div>)}</div>
      </div>
      <div className="space-y-2">{[["Medicine", "৳ 4,200", "bg-teal-600"], ["Doctor", "৳ 2,500", "bg-amber-accent"], ["Lab tests", "৳ 1,800", "bg-info"], ["Hospital", "৳ 800", "bg-danger"]].map(([c, a, col]) => <Row key={c}><span className="flex items-center gap-2 text-sm"><i className={`size-2.5 rounded-full ${col}`} />{c}</span><b className="text-sm">{a}</b></Row>)}</div>
    </div>
  );
}
function MockTimeline() {
  return (
    <ol className="relative ml-3 space-y-4 border-l-2 border-teal-100 pl-6">
      {[["12 Mar", "Prescription added", "Dr. Rahman · 3 medicines", FileText], ["02 Mar", "Lab report entered", "CBC · 2 values flagged", FlaskConical], ["18 Feb", "Visit — Cardiology", "BP review, notes saved", CalendarDays], ["30 Jan", "Weight logged", "68.4 kg", HeartPulse]].map(([d, t, s, Icon], i) => {
        const I = Icon as typeof FileText;
        return <li key={t as string} className="rise relative" style={{ animationDelay: `${i * 90}ms` }}><span className="absolute -left-[39px] grid size-7 place-items-center rounded-full bg-teal-600 text-white"><I className="size-3.5" /></span><p className="text-xs text-muted">{d as string}</p><p className="text-sm font-semibold">{t as string}</p><p className="text-xs text-ink-soft">{s as string}</p></li>;
      })}
    </ol>
  );
}
function MockEmergency() {
  const cells = Array.from({ length: 169 }, (_, i) => { const x = i % 13, y = Math.floor(i / 13); const f = (x < 4 && y < 4) || (x > 8 && y < 4) || (x < 4 && y > 8); return f || ((x * 7 + y * 13 + x * y) % 3 === 0); });
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[auto_1fr]">
      <div className="mx-auto w-36 rounded-2xl border border-line bg-white p-3 shadow-card"><div className="grid grid-cols-13 gap-px" style={{ gridTemplateColumns: "repeat(13,1fr)" }}>{cells.map((on, i) => <i key={i} className={`aspect-square ${on ? "bg-teal-900" : "bg-white"}`} />)}</div><p className="mt-2 flex items-center justify-center gap-1 text-[10px] font-semibold text-danger"><QrCode className="size-3" />Emergency ID</p></div>
      <div className="space-y-2">{[["Blood group", true], ["Allergies", true], ["Conditions", false], ["Emergency contact", true]].map(([l, on]) => <Row key={l as string}><span className="text-sm">{l}</span><span className={`relative h-5 w-9 rounded-full transition ${on ? "bg-teal-600" : "bg-[#d5d9d6]"}`}><i className={`absolute top-0.5 size-4 rounded-full bg-white shadow ${on ? "left-[18px]" : "left-0.5"}`} /></span></Row>)}<p className="text-xs text-muted">Off by default. Replace or disable the link in one tap.</p></div>
    </div>
  );
}
function MockSharing() {
  return (
    <div className="space-y-2.5">
      {[["N", "Nadia (daughter)", "Manager", "No expiry", "bg-ok-bg text-ok"], ["K", "Karim (nephew)", "Editor", "Expires 30 Apr", "bg-info-bg text-info"], ["S", "Nurse Salma", "Viewer", "Expires 15 Mar", "bg-warn-bg text-warn"]].map(([i, n, r, e, c]) => (
        <Row key={n as string}><div className="flex items-center gap-3"><Avatar n={i as string} c={c as string} /><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">{e}</p></div></div><div className="flex items-center gap-2"><Chip tone="teal">{r}</Chip><span className="text-xs text-danger">Remove</span></div></Row>
      ))}
      <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">Viewer, editor or manager — you can remove access at any moment.</p>
    </div>
  );
}
function MockDirectory() {
  return (
    <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
      <div className="relative h-44 overflow-hidden rounded-xl border border-line bg-[#e8f1ee]">
        <svg viewBox="0 0 300 180" className="size-full" aria-hidden>
          <path d="M0 120 C60 90 90 140 150 110 S240 70 300 100" stroke="#fff" strokeWidth="10" fill="none" /><path d="M110 0 C120 60 90 110 130 180" stroke="#fff" strokeWidth="8" fill="none" /><path d="M0 40 L300 60" stroke="#fff" strokeWidth="5" fill="none" />
          {[[80, 70, "#b83a2a"], [190, 100, "#0b7a6b"], [150, 40, "#b83a2a"], [230, 50, "#0b7a6b"]].map(([x, y, c], i) => <g key={i} transform={`translate(${x} ${y})`}><circle r="9" fill={c as string} /><circle r="14" fill="none" stroke={c as string} strokeOpacity=".4" style={{ transformOrigin: "center", animation: `pulse-dot 2s ${i * 0.4}s infinite` }} /></g>)}
        </svg>
      </div>
      <div className="space-y-2">{[["City General Hospital", "1.2 km · Emergency 24h", "danger"], ["Lazz Pharma", "0.6 km · Open now", "ok"], ["Care Diagnostic", "2.4 km · Lab tests", "info"]].map(([n, s, t]) => <Row key={n as string}><div><p className="text-sm font-semibold">{n}</p><p className="text-xs text-muted">{s}</p></div><MapPin className={`size-4 ${t === "danger" ? "text-danger" : t === "ok" ? "text-ok" : "text-info"}`} /></Row>)}</div>
    </div>
  );
}

const MODULES = [
  { key: "family", icon: Users, title: "Family profiles", body: "Create profiles for parents, children and grandparents. Each person gets their own records, medicines and history — kept separate and organised.", pts: ["One account, unlimited family members", "Blood group, allergies, conditions per person"], Mock: MockFamily },
  { key: "records", icon: FileText, title: "Records", body: "Upload prescriptions, reports and scans. Search by title, filter by type, preview and download any time — in date order.", pts: ["Search and filter in seconds", "Preview and download anywhere"], Mock: MockRecords },
  { key: "scan", icon: ScanLine, title: "Prescription scanner", body: "Upload a photo or PDF and we read it for you. You check every detail against the original before anything is saved.", pts: ["Works with handwritten prescriptions", "Nothing is scheduled until you approve"], Mock: MockScan },
  { key: "medicines", icon: Pill, title: "Medicine schedule & stock", body: "Set doses and times, mark each dose taken, skipped or missed, and see when a medicine is about to run out.", pts: ["Daily dose checklist", "Low-stock warnings"], Mock: MockMedicines },
  { key: "appointments", icon: CalendarDays, title: "Appointments & visit notes", body: "Keep upcoming appointments, write down questions for the doctor, and look back at every past visit.", pts: ["Questions ready for the doctor", "Past visit notes in one place"], Mock: MockAppointments },
  { key: "health", icon: HeartPulse, title: "Health tracking", body: "Weight, blood pressure, blood sugar, temperature and more — with clear charts for each person.", pts: ["Trends over days, weeks and months", "Separate charts per person"], Mock: MockHealth },
  { key: "labs", icon: FlaskConical, title: "Lab results", body: "Enter report values and see which fall outside the printed reference range. Your original numbers are never changed.", pts: ["Out-of-range values highlighted", "Compare reports over time"], Mock: MockLabs },
  { key: "expenses", icon: Wallet, title: "Health expenses", body: "Log medicine, doctor, lab and hospital expenses and see monthly and yearly totals by category.", pts: ["Monthly and yearly totals", "Spend by category"], Mock: MockExpenses },
  { key: "timeline", icon: Clock, title: "Health timeline", body: "Every prescription, report, visit and reading in one scrollable story — so nothing is forgotten at the next appointment.", pts: ["Everything in date order", "Share the full picture with a doctor"], Mock: MockTimeline },
  { key: "emergency", icon: QrCode, title: "Emergency Medical ID", body: "A private link and QR code that shows only the details you pick. Nothing is public until you turn it on.", pts: ["Off by default", "Replace or disable any time"], Mock: MockEmergency },
  { key: "sharing", icon: Share2, title: "Caregiver sharing", body: "Invite a relative or caregiver as viewer, editor or manager. You can remove their access at any moment.", pts: ["Three access levels", "Optional expiry date"], Mock: MockSharing },
  { key: "directory", icon: MapPin, title: "Hospital & pharmacy finder", body: "A public directory of hospitals, pharmacies and labs near you — no account needed.", pts: ["Open without signing in", "Emergency numbers at hand"], Mock: MockDirectory },
];

export function AppShowcase() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const visible = useRef(false);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = !!e?.isIntersecting; }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => { if (visible.current) setI((n) => (n + 1) % MODULES.length); }, 5200);
    return () => clearInterval(id);
  }, [auto]);

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // on phones the tabs are a horizontal strip: keep the active one in view
    const l = list.current;
    const b = l?.children[i] as HTMLElement | undefined;
    if (l && b && l.scrollWidth > l.clientWidth) l.scrollTo({ left: b.offsetLeft - 12, behavior: "smooth" });
  }, [i]);

  const M = MODULES[i]!;
  return (
    <section ref={root} id="features" aria-labelledby="app-title" className="relative overflow-hidden bg-white py-24">
      <div aria-hidden className="absolute -right-40 top-20 size-[520px] rounded-full bg-teal-100/60 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">The MediBox app</p>
          <h2 id="app-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">Everything for family healthcare, without the clutter.</h2>
          <p className="mt-4 text-ink-soft">Built around real situations: the pharmacy asks for an old prescription, the doctor asks about last year’s report, a parent needs their medicines on time. Pick a feature to see it.</p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-[300px_1fr]">
          <div ref={list} role="tablist" aria-label="App features" className="flex gap-2 overflow-x-auto pb-2 lg:grid lg:overflow-visible lg:pb-0">
            {MODULES.map(({ key, icon: Icon, title }, n) => (
              <button
                key={key}
                role="tab"
                aria-selected={n === i}
                type="button"
                onClick={() => { setI(n); setAuto(false); }}
                className={`flex shrink-0 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition lg:shrink ${n === i ? "border-teal-700 bg-teal-700 text-white shadow-card" : "border-line bg-paper/60 text-ink hover:bg-teal-50"}`}
              >
                <Icon className="size-4 shrink-0" aria-hidden />{title}
              </button>
            ))}
          </div>

          <div className="flex flex-col rounded-3xl border border-line bg-paper shadow-pop">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <i className="size-2.5 rounded-full bg-[#e8b4ad]" /><i className="size-2.5 rounded-full bg-[#ecd39a]" /><i className="size-2.5 rounded-full bg-[#b5dcc3]" />
              <span className="ml-3 truncate rounded-full bg-white px-3 py-1 text-xs text-muted">medibox · {M.title}</span>
              <span className="ml-auto hidden text-[11px] text-muted sm:inline">Illustration — sample data</span>
            </div>
            <div key={M.key} className="rise my-auto grid gap-6 p-5 sm:p-7 xl:grid-cols-[0.8fr_1.2fr]">
              <div>
                <span className="grid size-11 place-items-center rounded-xl bg-teal-600 text-white"><M.icon className="size-5" aria-hidden /></span>
                <h3 className="mt-4 font-display text-2xl font-semibold text-teal-900">{M.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{M.body}</p>
                <ul className="mt-4 space-y-1.5 text-sm text-ink-soft">{M.pts.map((p) => <li key={p} className="flex items-center gap-2"><Check className="size-4 text-teal-600" aria-hidden />{p}</li>)}</ul>
              </div>
              <div className="min-w-0 rounded-2xl bg-white/70 p-4 ring-1 ring-line"><M.Mock /></div>
            </div>
            <div className="flex gap-1 px-5 pb-5" aria-hidden>
              {MODULES.map((_, n) => <span key={n} className={`h-1 flex-1 rounded-full transition-colors ${n === i ? "bg-teal-600" : "bg-line"}`} />)}
            </div>
          </div>
        </div>
        <p className="mt-6 flex items-center gap-2 text-sm text-muted"><AlertTriangle className="size-4 text-warn" aria-hidden />MediBox helps you organise health information. It does not diagnose or replace a doctor.</p>
      </div>
    </section>
  );
}
