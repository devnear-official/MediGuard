import Link from "next/link";
import {
  ArrowRight, HeartPulse, Lock, ShieldCheck, Check, Bot, Eye, ChevronDown, Menu, X,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { HeroBox } from "@/components/landing/hero-box";
import { ExplodedSection } from "@/components/landing/exploded-section";
import { FacesSection } from "@/components/landing/faces-section";
import { FlowSection } from "@/components/landing/flow-section";
import { BoxFeatures, SetupGuide } from "@/components/landing/box-guide";
import { Reveal } from "@/components/landing/reveal";
import { SyncSection } from "@/components/landing/sync-section";
import { AppShowcase } from "@/components/landing/app-showcase";
import { InspectSection } from "@/components/landing/inspect-section";
import { EcosystemSection } from "@/components/landing/ecosystem-section";
import { PersonasSection, FaqSection } from "@/components/landing/personas-faq";

const MARQUEE = ["Smart reminders", "Bangla voice", "Camera verification", "Weight-based stock tracking", "Expiry alerts", "Family sharing", "Prescription scanning", "Emergency medical ID", "USB-C rechargeable", "One large compartment"];

const SOON = [
  { icon: Bot, label: "Health assistant" },
];


export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="MediBox home"><Logo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-6 text-sm font-medium text-ink-soft lg:flex">
            <a href="#features" className="hover:text-teal-700">App</a>
            <a href="#privacy" className="hover:text-teal-700">Privacy</a>
            <a href="#emergency" className="hover:text-teal-700">Emergency ID</a>
            <a href="#box" className="hover:text-teal-700">The box</a>
            <a href="#how-it-works" className="hover:text-teal-700">How the box works</a>
            <Link href="/directory" className="hover:text-teal-700">Hospital &amp; pharmacy finder</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="hidden rounded-xl px-3.5 py-2 text-sm font-medium text-ink-soft hover:bg-teal-50 sm:inline-flex">Sign in</Link>
            <Link href="/register" className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">Get started</Link>
            <details className="group relative lg:hidden">
              <summary aria-label="Menu" className="grid size-10 cursor-pointer list-none place-items-center rounded-xl border border-line bg-white text-ink [&::-webkit-details-marker]:hidden"><Menu className="size-5 group-open:hidden" aria-hidden /><X className="hidden size-5 group-open:block" aria-hidden /></summary>
              <nav aria-label="Mobile" className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-line bg-white p-2 text-sm font-medium shadow-pop">
                {[["#features", "App"], ["#privacy", "Privacy"], ["#emergency", "Emergency ID"], ["#box", "The box"], ["#how-it-works", "How the box works"], ["#faq", "FAQ"]].map(([h, t]) => <a key={h} href={h} className="block rounded-xl px-3 py-2.5 hover:bg-teal-50">{t}</a>)}
                <Link href="/directory" className="block rounded-xl px-3 py-2.5 hover:bg-teal-50">Hospital &amp; pharmacy finder</Link>
                <Link href="/login" className="block rounded-xl px-3 py-2.5 hover:bg-teal-50 sm:hidden">Sign in</Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ------------------------------------------------ hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden className="absolute -right-32 -top-32 size-[620px] rounded-full bg-teal-100/70 blur-3xl" />
          <div aria-hidden className="absolute -left-40 bottom-0 size-[420px] rounded-full bg-amber-accent/10 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:pb-24 lg:pt-16">
            <div>
              <p className="rise inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-700">
                <ShieldCheck className="size-3.5" aria-hidden /> Smart box + family health app · Private by design
              </p>
              <h1 className="rise rise-2 mt-5 font-display text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-teal-900 sm:text-6xl">
                Your family’s health,<br /><span className="italic text-teal-600">all in one place.</span>
              </h1>
              <p className="rise rise-3 mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
                Prescriptions, reports, medicines and appointments for everyone you care for — organised in the app, and watched over by a small friendly box that reminds, checks and records every dose.
              </p>
              <div className="rise rise-3 mt-8 flex flex-wrap items-center gap-3">
                <Link href="/register" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-teal-600 px-6 font-medium text-white shadow-sm hover:bg-teal-700">
                  Create your account <ArrowRight className="size-4" aria-hidden />
                </Link>
                <a href="#features" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-white px-6 font-medium text-ink hover:bg-teal-50">
                  See what it does <ChevronDown className="size-4" aria-hidden />
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
                {["You control who sees what", "Export your data anytime", "Delete your account whenever you like"].map((t) => (
                  <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-teal-600" aria-hidden />{t}</li>
                ))}
              </ul>
            </div>
            <div className="rise rise-2"><HeroBox /></div>
          </div>
          <dl className="relative mx-auto grid max-w-6xl grid-cols-2 gap-px overflow-hidden border-y border-line bg-line sm:grid-cols-4 sm:rounded-2xl sm:border">
            {[["12 × 12 × 7.5 cm", "Fits any shelf"], ["5 LED colours", "Status at a glance"], ["Bangla voice", "Spoken reminders"], ["1 compartment", "No sorting needed"]].map(([k, v]) => (
              <div key={k} className="bg-white/90 px-5 py-4"><dt className="font-display text-xl font-semibold text-teal-900">{k}</dt><dd className="text-sm text-muted">{v}</dd></div>
            ))}
          </dl>
        </section>

        <div aria-hidden className="overflow-hidden border-b border-line bg-teal-900 py-3 text-sm text-teal-100">
          <div className="flex w-max gap-10 whitespace-nowrap" style={{ animation: "marquee 40s linear infinite" }}>
            {[...MARQUEE, ...MARQUEE].map((t, i) => (<span key={i} className="flex items-center gap-10">{t}<span className="size-1.5 rounded-full bg-amber-accent" /></span>))}
          </div>
        </div>

        <AppShowcase />

        {/* ------------------------------------------------ privacy */}
        <section id="privacy" className="py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <Reveal><h2 className="font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">Health data deserves care.</h2></Reveal>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {[
                [Lock, "Locked to you", "Every request is checked on our servers. Other accounts can’t see your family’s records — even by guessing links."],
                [Eye, "You decide who sees", "Share with caregivers at the level you choose, set an expiry, and remove access whenever you like."],
                [ShieldCheck, "Safe by default", "Strong password rules, sessions that expire, and uploads checked for file type. You can export or permanently delete your data."],
              ].map(([I, t, b], i) => {
                const Icon = I as typeof Lock;
                return (
                  <Reveal key={t as string} delay={i * 90}>
                    <div className="h-full rounded-2xl border border-line bg-white p-6">
                      <Icon className="size-6 text-teal-600" aria-hidden />
                      <h3 className="mt-3 font-semibold">{t as string}</h3>
                      <p className="mt-1 text-sm text-ink-soft">{b as string}</p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
            <p className="mt-6 text-sm text-muted">MediBox has not been assessed against any healthcare compliance standard.</p>
          </div>
        </section>

        {/* ------------------------------------------------ emergency */}
        <section id="emergency" className="bg-teal-900 py-24 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2">
            <Reveal>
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
            </Reveal>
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

        {/* ------------------------------------------------ part two: the box */}
        <section aria-labelledby="box-intro" className="relative overflow-hidden bg-[#051a18] pb-4 pt-24 text-white">
          <div aria-hidden className="absolute left-1/2 top-0 h-px w-2/3 -translate-x-1/2 bg-gradient-to-r from-transparent via-teal-200/60 to-transparent" />
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-200/80">Part two</p>
            <h2 id="box-intro" className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-6xl">The app works on its own.<br /><span className="italic text-teal-200">Add the box to bring it home.</span></h2>
            <p className="mx-auto mt-5 max-w-2xl text-teal-100/80">MediBox is also a small smart medicine box that sits on your shelf, reminds the whole family, checks the right medicine was taken and tells the app. Here is everything about it.</p>
          </div>
        </section>

        {/* ------------------------------------------------ the device */}
        <ExplodedSection />
        <InspectSection />
        <FacesSection />
        <FlowSection />
        <SyncSection />
        <EcosystemSection />
        <BoxFeatures />
        <SetupGuide />
        <PersonasSection />

        <FaqSection />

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
