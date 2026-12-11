import Link from "next/link";
import {
  ArrowRight, CalendarDays, FileText, FlaskConical, HeartPulse, Lock, Pill, QrCode, ShieldCheck, Users, Wallet,
  Check, ScanLine, Bot, Share2, Eye,
} from "lucide-react";
import { Logo } from "@/components/logo";

const FEATURES = [
  { icon: Users, title: "Every family member, one account", body: "Create profiles for parents, children and grandparents. Each person gets their own records, medicines and history — kept separate and organised." },
  { icon: FileText, title: "Records that are easy to find", body: "Upload prescriptions, reports and scans. Search by title, filter by type, preview and download any time — in date order." },
  { icon: Pill, title: "Medicine schedule & stock", body: "Set doses and times, mark each dose taken, skipped or missed, and see when a medicine is about to run out." },
  { icon: CalendarDays, title: "Appointments & visit notes", body: "Keep upcoming appointments, write down questions for the doctor, and look back at every past visit." },
  { icon: HeartPulse, title: "Track what matters", body: "Weight, blood pressure, blood sugar, temperature and more — with clear charts for each person." },
  { icon: FlaskConical, title: "Lab results at a glance", body: "Enter report values and see which fall outside the printed reference range. Your original numbers are never changed." },
  { icon: Wallet, title: "Know what health costs", body: "Log medicine, doctor, lab and hospital expenses and see monthly and yearly totals by category." },
  { icon: ScanLine, title: "Scan a prescription — then you decide", body: "Upload a photo or PDF and we read it for you. You check every detail against the original before anything is saved, and no medicine schedule is created until you approve it." },
  { icon: Share2, title: "Share with caregivers, safely", body: "Invite a relative or caregiver as viewer, editor or manager. You can remove their access at any moment." },
];

const SOON = [
  { icon: Bot, label: "Health assistant" },
];

export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="MediBox home"><Logo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-7 text-sm font-medium text-ink-soft md:flex">
            <a href="#features" className="hover:text-teal-700">Features</a>
            <a href="#emergency" className="hover:text-teal-700">Emergency ID</a>
            <a href="#privacy" className="hover:text-teal-700">Privacy</a>
            <Link href="/directory" className="hover:text-teal-700">Hospital &amp; pharmacy finder</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="rounded-xl px-3.5 py-2 text-sm font-medium text-ink-soft hover:bg-teal-50">Sign in</Link>
            <Link href="/register" className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">Get started</Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ------------------------------------------------ hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden className="absolute -right-32 -top-32 size-[520px] rounded-full bg-teal-100/60 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-24">
            <div>
              <p className="rise inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-700">
                <ShieldCheck className="size-3.5" aria-hidden /> Private by design
              </p>
              <h1 className="rise rise-2 mt-5 font-display text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-teal-900 sm:text-6xl">
                Your family’s health,<br /><span className="italic text-teal-600">all in one place.</span>
              </h1>
              <p className="rise rise-3 mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
                Stop searching through photos, paper folders and old chats. MediBox keeps prescriptions, reports, medicines and appointments for everyone you care for — organised, searchable and ready when you need them.
              </p>
              <div className="rise rise-3 mt-8 flex flex-wrap items-center gap-3">
                <Link href="/register" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-600 px-6 font-medium text-white shadow-sm hover:bg-teal-700">
                  Create your account <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link href="/login" className="inline-flex min-h-12 items-center rounded-xl border border-line bg-white px-6 font-medium text-ink hover:bg-teal-50">Sign in</Link>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
                {["You control who sees what", "Export your data anytime", "Delete your account whenever you like"].map((t) => (
                  <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-teal-600" aria-hidden />{t}</li>
                ))}
              </ul>
            </div>

            {/* product preview — illustration of the real dashboard, no fake user data */}
            <div aria-hidden className="relative mx-auto w-full max-w-md">
              <div className="rotate-2 rounded-3xl border border-line bg-white p-5 shadow-pop">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-full bg-teal-100 font-display font-semibold text-teal-800">A</div>
                    <div><p className="text-sm font-semibold">Today’s medicines</p><p className="text-xs text-muted">3 doses scheduled</p></div>
                  </div>
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700">On track</span>
                </div>
                {[["08:00", "Morning dose", "Taken", "bg-ok-bg text-ok"], ["14:00", "After lunch", "Due soon", "bg-warn-bg text-warn"], ["21:00", "Night dose", "Upcoming", "bg-[#eef0ee] text-ink-soft"]].map(([t, n, s, c]) => (
                  <div key={t} className="mb-2 flex items-center justify-between rounded-xl border border-line px-3.5 py-3">
                    <div className="flex items-center gap-3"><Pill className="size-4 text-teal-600" /><div><p className="text-sm font-medium">{n}</p><p className="text-xs text-muted">{t}</p></div></div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>{s}</span>
                  </div>
                ))}
              </div>
              <div className="absolute -bottom-8 -left-6 w-56 -rotate-3 rounded-2xl border border-line bg-white p-4 shadow-pop">
                <div className="flex items-center gap-2 text-xs font-medium text-danger"><QrCode className="size-4" />Emergency ID</div>
                <p className="mt-2 text-sm font-semibold">Blood group · Allergies</p>
                <p className="text-xs text-muted">Shown only if you turn it on</p>
              </div>
              <div className="absolute -right-4 -top-5 rotate-6 rounded-2xl bg-teal-700 px-4 py-3 text-white shadow-pop">
                <p className="text-xs opacity-80">Family</p><p className="font-display text-lg font-semibold">4 profiles</p>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ features */}
        <section id="features" className="border-t border-line bg-white py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-4xl font-semibold tracking-tight text-teal-900">Everything for family healthcare, without the clutter.</h2>
              <p className="mt-3 text-ink-soft">Built around real situations: the pharmacy asks for an old prescription, the doctor asks about last year’s report, a parent needs their medicines on time.</p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <article key={title} className="rounded-2xl border border-line bg-paper/60 p-5 transition hover:-translate-y-0.5 hover:bg-white hover:shadow-card">
                  <div className="mb-4 grid size-11 place-items-center rounded-xl bg-teal-600 text-white"><Icon className="size-5" aria-hidden /></div>
                  <h3 className="font-semibold text-ink">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ how it works */}
        <section className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-4xl font-semibold tracking-tight text-teal-900">Up and running in three steps</h2>
            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              {[["1", "Create your account", "Sign up with your email. A profile for you is created automatically."], ["2", "Add your family", "Add each person you care for, with their blood group, allergies and conditions."], ["3", "Upload and organise", "Add records, medicines and appointments. Everything is searchable by person and date."]].map(([n, t, b]) => (
                <li key={n} className="relative rounded-2xl border border-line bg-white p-6">
                  <span className="font-display text-5xl font-semibold text-teal-200">{n}</span>
                  <h3 className="mt-2 font-semibold">{t}</h3>
                  <p className="mt-1 text-sm text-ink-soft">{b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ------------------------------------------------ emergency */}
        <section id="emergency" className="bg-teal-900 py-20 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-teal-200">Emergency Medical ID</p>
              <h2 className="mt-2 font-display text-4xl font-semibold tracking-tight">Help people help you — only if you choose.</h2>
              <p className="mt-4 leading-relaxed text-teal-100">
                Create a private link and QR code that shows only the details you pick: blood group, allergies, conditions and an emergency contact. Nothing is public until you turn it on, and you can switch it off or replace the link at any time.
              </p>
              <ul className="mt-6 space-y-2 text-sm text-teal-100">
                {["Off by default — nothing is public until you enable it", "Choose exactly which details appear", "Replace or disable the link in one tap"].map((t) => (
                  <li key={t} className="flex items-center gap-2"><Check className="size-4 text-amber-accent" aria-hidden />{t}</li>
                ))}
              </ul>
            </div>
            <div aria-hidden className="mx-auto w-full max-w-sm rounded-3xl bg-white p-6 text-ink shadow-pop">
              <div className="flex items-center gap-2 text-sm font-semibold text-danger"><HeartPulse className="size-4" />Emergency information</div>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between border-b border-line pb-2"><dt className="text-muted">Blood group</dt><dd className="font-semibold">Shown if enabled</dd></div>
                <div className="flex justify-between border-b border-line pb-2"><dt className="text-muted">Allergies</dt><dd className="font-semibold">Shown if enabled</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Emergency contact</dt><dd className="font-semibold">Shown if enabled</dd></div>
              </dl>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ privacy */}
        <section id="privacy" className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-4xl font-semibold tracking-tight text-teal-900">Health data deserves care.</h2>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {[
                [Lock, "Locked to you", "Every request is checked on our servers. Other accounts can’t see your family’s records — even by guessing links."],
                [Eye, "You decide who sees", "Share with caregivers at the level you choose, set an expiry, and remove access whenever you like."],
                [ShieldCheck, "Safe by default", "Strong password rules, sessions that expire, and uploads checked for file type. You can export or permanently delete your data."],
              ].map(([I, t, b]) => {
                const Icon = I as typeof Lock;
                return (
                  <div key={t as string} className="rounded-2xl border border-line bg-white p-6">
                    <Icon className="size-6 text-teal-600" aria-hidden />
                    <h3 className="mt-3 font-semibold">{t as string}</h3>
                    <p className="mt-1 text-sm text-ink-soft">{b as string}</p>
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-sm text-muted">MediBox has not been assessed against any healthcare compliance standard.</p>
          </div>
        </section>

        {/* ------------------------------------------------ coming soon + CTA */}
        <section className="border-t border-line bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p className="text-sm font-medium text-muted">On the way</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {SOON.map(({ icon: I, label }) => (
                <span key={label} className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 text-sm text-ink-soft"><I className="size-4" aria-hidden />{label}<span className="rounded-full bg-amber-accent/20 px-2 text-xs font-medium text-warn">Soon</span></span>
              ))}
            </div>
            <div className="mt-14 rounded-3xl bg-teal-600 px-6 py-12 text-center text-white sm:px-12">
              <h2 className="font-display text-3xl font-semibold sm:text-4xl">Bring your family’s health together today.</h2>
              <p className="mx-auto mt-3 max-w-xl text-teal-50">It takes a minute to start. Add records whenever you’re ready.</p>
              <Link href="/register" className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-7 font-semibold text-teal-800 hover:bg-teal-50">Create your account <ArrowRight className="size-4" aria-hidden /></Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 text-sm text-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <Logo />
          <p className="max-w-xl">MediBox helps you organise health information. It does not diagnose, prescribe or replace a doctor. In an emergency, call 999.</p>
          <nav aria-label="Legal" className="flex gap-5"><Link href="/privacy" className="hover:text-teal-700">Privacy</Link><Link href="/terms" className="hover:text-teal-700">Terms</Link><Link href="/directory" className="hover:text-teal-700">Directory</Link></nav>
        </div>
      </footer>
    </div>
  );
}
