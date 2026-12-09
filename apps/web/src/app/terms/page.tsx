import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Terms" };

export default function Terms() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/" className="inline-block"><Logo /></Link>
      <h1 className="mt-8 font-display text-4xl font-semibold text-teal-900">Terms of use</h1>
      <p className="mt-3 rounded-xl bg-warn-bg p-3 text-sm text-ink"><strong>Draft for review.</strong> Not yet reviewed by a lawyer; must be finalised before public launch.</p>
      <div className="mt-6 space-y-5 text-sm text-ink-soft [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-ink">
        <section><h2>Not medical advice</h2><p>MediBox helps you organise health information. It does not diagnose conditions, prescribe medicines or replace a qualified health professional. Calculated flags and trackers are informational only. In an emergency, call 999.</p></section>
        <section><h2>Your information</h2><p>You are responsible for the accuracy of what you enter and for having the right to store information about the family members you add.</p></section>
        <section><h2>Your account</h2><p>Keep your password private. You may delete your account at any time from Settings.</p></section>
      </div>
    </main>
  );
}
