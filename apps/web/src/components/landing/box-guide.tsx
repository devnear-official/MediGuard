import Link from "next/link";
import {
  ArrowRight, Bell, BatteryCharging, Camera, ClipboardList, Cpu, Fingerprint, HardDrive, Languages, Package, Pill, Plug, ScanLine, Smartphone, Users, Weight, Wifi, Mic, Hourglass, Monitor,
} from "lucide-react";
import { Reveal } from "./reveal";

const BOX_FEATURES = [
  { icon: Bell, title: "Smart reminders", body: "Sound, light and screen together — at the right time, every time." },
  { icon: Pill, title: "Medicine information", body: "Shows the purpose, dose and instructions for what you’re about to take." },
  { icon: Weight, title: "Stock monitoring", body: "Tracks what’s left using a weight sensor and the camera." },
  { icon: Hourglass, title: "Expiry alerts", body: "Warns you before a medicine expires — on the box and in the app." },
  { icon: Smartphone, title: "Mobile app sync", body: "View, manage and control everything from your phone." },
  { icon: Users, title: "Multi-user support", body: "Separate schedules for each family member (optional)." },
  { icon: Languages, title: "Bangla voice support", body: "Spoken reminders and guidance in Bangla." },
];

const SETUP = [
  { icon: Plug, title: "Plug in & charge", body: "Connect the USB-C cable. The LED glows purple while it charges; green means ready.", tag: "2 min" },
  { icon: Wifi, title: "Connect to the app", body: "Sign in to MediBox, choose “Add a box”, and pair over Wi-Fi or Bluetooth.", tag: "1 min" },
  { icon: Package, title: "Put your medicines in", body: "Open the lid and drop everything into the one large compartment. No sorting by time of day.", tag: "1 min" },
  { icon: ScanLine, title: "Add them in the app", body: "Scan the prescription or type the medicine. You check every detail before anything is saved.", tag: "3 min" },
  { icon: ClipboardList, title: "That’s it — it takes over", body: "The box reminds, checks, counts and records. You just take your medicine.", tag: "Every day" },
];

const SPECS = [
  { icon: Cpu, k: "Controller", v: "ESP32-S3" },
  { icon: Camera, k: "Camera", v: "OV2640 / ESP32-CAM" },
  { icon: Weight, k: "Weight sensor", v: "Load cell + HX711" },
  { icon: Monitor, k: "Display", v: "2.8″ TFT touch" },
  { icon: Fingerprint, k: "Fingerprint", v: "GT-S21F32" },
  { icon: Wifi, k: "Connectivity", v: "Wi-Fi / Bluetooth" },
  { icon: HardDrive, k: "Storage", v: "MicroSD (local)" },
  { icon: BatteryCharging, k: "Power", v: "Rechargeable Li-ion + USB-C" },
  { icon: Mic, k: "Voice", v: "Bangla alerts" },
];

export function BoxFeatures() {
  return (
    <section id="box-features" aria-labelledby="bf-title" className="bg-white py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">What the box does</p>
          <h2 id="bf-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">All your medicines. One smart box.</h2>
          <p className="mt-4 text-ink-soft">A smart medicine box that helps you take the right medicine, at the right time, with the right information.</p>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BOX_FEATURES.map(({ icon: Icon, title, body }, i) => (
            <Reveal key={title} delay={(i % 4) * 70}>
              <article className="group h-full rounded-2xl border border-line bg-paper/60 p-5 transition hover:-translate-y-1 hover:bg-white hover:shadow-card">
                <div className="mb-4 grid size-11 place-items-center rounded-xl bg-teal-900 text-teal-100 transition group-hover:bg-teal-600"><Icon className="size-5" aria-hidden /></div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{body}</p>
              </article>
            </Reveal>
          ))}
          <Reveal delay={210}>
            <Link href="/register" className="flex h-full min-h-40 flex-col justify-between rounded-2xl bg-teal-600 p-5 text-white transition hover:bg-teal-700">
              <p className="font-display text-xl font-semibold leading-snug">Start with the app today — the box connects to the same account.</p>
              <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold">Create an account <ArrowRight className="size-4" aria-hidden /></span>
            </Link>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function SetupGuide() {
  return (
    <section id="setup" aria-labelledby="setup-title" className="py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Easy as 1-2-3-4-5</p>
          <h2 id="setup-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">From the box to your first reminder in about ten minutes.</h2>
        </Reveal>
        <ol className="relative mt-14 grid gap-5 md:grid-cols-5">
          <div aria-hidden className="absolute left-0 right-0 top-[26px] hidden h-px bg-gradient-to-r from-transparent via-teal-200 to-transparent md:block" />
          {SETUP.map(({ icon: Icon, title, body, tag }, i) => (
            <li key={title} className="relative">
              <Reveal delay={i * 90} className="h-full">
                <div className="h-full rounded-2xl border border-line bg-white p-5 shadow-card">
                  <span className="relative grid size-[52px] place-items-center rounded-2xl bg-teal-600 text-white shadow-md"><Icon className="size-6" aria-hidden />
                    <span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-amber-accent text-xs font-bold text-teal-900">{i + 1}</span>
                  </span>
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{body}</p>
                  <p className="mt-3 inline-block rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">{tag}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>

        <Reveal className="mt-20">
          <div className="rounded-[2rem] border border-line bg-white p-6 sm:p-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Technical specifications</p>
                <h3 className="mt-2 font-display text-3xl font-semibold text-teal-900">Prototype hardware</h3>
              </div>
              <p className="rounded-full bg-warn-bg px-3 py-1 text-xs font-medium text-warn">Prototype — specifications may change</p>
            </div>
            <dl className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
              {SPECS.map(({ icon: Icon, k, v }) => (
                <div key={k} className="flex items-center gap-3 border-b border-line pb-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon className="size-5" aria-hidden /></span>
                  <div><dt className="text-xs text-muted">{k}</dt><dd className="text-sm font-semibold">{v}</dd></div>
                </div>
              ))}
            </dl>
            <div className="mt-8 flex flex-wrap items-center gap-x-10 gap-y-3 rounded-2xl bg-paper px-5 py-4 text-sm">
              <span className="font-semibold text-teal-900">Size</span>
              <span>12 cm wide</span><span>12 cm deep</span><span>7.5 cm tall</span>
              <span className="text-muted">Durable ABS shell · BPA-free food-grade tray · USB-C</span>
            </div>
            <p className="mt-5 text-xs text-muted">This system does not replace a doctor or medical professional. It is a medication management and reminder assistant.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
