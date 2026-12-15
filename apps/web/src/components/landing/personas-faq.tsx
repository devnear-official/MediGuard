"use client";

import { useState } from "react";
import { HeartHandshake, Home, Plus, Stethoscope, UserRound } from "lucide-react";
import { Reveal } from "./reveal";

const PEOPLE = [
  { icon: UserRound, tab: "Elderly parents", head: "Independence, with a gentle nudge", box: "A big, clear screen and a friendly face. It speaks in Bangla, so there are no tiny buttons or apps to learn.", app: "Their children see each dose as taken or missed — no worried phone calls." },
  { icon: Stethoscope, tab: "Long-term conditions", head: "Never lose track of a long course", box: "Counts every tablet, warns before stock runs out and before anything expires.", app: "Keeps prescriptions, lab reports and a clear history ready for the next doctor visit." },
  { icon: Home, tab: "Busy families", head: "One shelf, everyone’s medicines", box: "One large compartment for the whole household. Multi-user schedules keep each person’s doses separate.", app: "Every family member has their own profile, records and reminders under one account." },
  { icon: HeartHandshake, tab: "Caregivers", head: "Care from a distance", box: "Confirms the right medicine was taken, using the camera and the weight sensor.", app: "Share as viewer, editor or manager — with an expiry — and revoke it whenever you like." },
];

const FAQ = [
  { q: "Is MediBox a medical device?", a: "No. It is a medication management and reminder assistant. It does not diagnose, prescribe or replace a doctor, and in an emergency you should call 999." },
  { q: "Do I need the box to use MediBox?", a: "No. The app works on its own for records, medicines, appointments and lab results. The box adds reminders, checking and counting at home. The box is currently a prototype." },
  { q: "What happens if the internet is down?", a: "The prototype includes local microSD storage and a rechargeable battery, so the box is designed to keep its schedule and still remind you. It syncs with the app when it reconnects." },
  { q: "Who can see my family’s data?", a: "Only you, and people you invite. Sharing is off by default, has an expiry you set, and can be removed at any moment. You can export or permanently delete your data." },
  { q: "Does it speak Bangla?", a: "Yes — Bangla voice reminders and guidance are part of the design, alongside the on-screen messages." },
  { q: "How does it know which medicine I took?", a: "The camera looks at the strip when the lid opens and again when it closes, and the weight sensor confirms the change. You always stay in control: the app lets you correct any record." },
];

export function PersonasSection() {
  const [i, setI] = useState(0);
  const P = PEOPLE[i]!;
  return (
    <section id="who" aria-labelledby="who-title" className="bg-white py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Made for real homes</p>
          <h2 id="who-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900 sm:text-5xl">Who is MediBox for?</h2>
        </Reveal>
        <div className="mt-10 grid gap-6 lg:grid-cols-[320px_1fr]">
          <div role="tablist" aria-label="Who it helps" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {PEOPLE.map(({ icon: Icon, tab }, n) => (
              <button key={tab} role="tab" aria-selected={n === i} type="button" onClick={() => setI(n)}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left font-medium transition ${n === i ? "border-teal-700 bg-teal-700 text-white shadow-card" : "border-line bg-paper/60 text-ink hover:bg-teal-50"}`}>
                <Icon className="size-5" aria-hidden />{tab}
              </button>
            ))}
          </div>
          <div key={i} className="rise rounded-3xl border border-line bg-gradient-to-br from-paper to-teal-50/60 p-6 sm:p-10">
            <h3 className="font-display text-3xl font-semibold text-teal-900">{P.head}</h3>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl bg-white p-5 shadow-card"><p className="text-xs font-semibold uppercase tracking-wider text-teal-600">The box</p><p className="mt-2 text-sm leading-relaxed text-ink-soft">{P.box}</p></div>
              <div className="rounded-2xl bg-white p-5 shadow-card"><p className="text-xs font-semibold uppercase tracking-wider text-teal-600">The app</p><p className="mt-2 text-sm leading-relaxed text-ink-soft">{P.app}</p></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="py-24">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Reveal>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-teal-600">Questions</p>
          <h2 id="faq-title" className="mt-3 font-display text-4xl font-semibold tracking-tight text-teal-900">Honest answers.</h2>
          <p className="mt-4 text-ink-soft">What the box does, what it doesn’t, and how your information is handled.</p>
        </Reveal>
        <div className="divide-y divide-line rounded-3xl border border-line bg-white">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="group px-6 py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {q}<Plus className="size-5 shrink-0 text-teal-600 transition group-open:rotate-45" aria-hidden />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
