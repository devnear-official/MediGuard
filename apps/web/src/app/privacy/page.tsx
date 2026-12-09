import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/" className="inline-block"><Logo /></Link>
      <h1 className="mt-8 font-display text-4xl font-semibold text-teal-900">Privacy</h1>
      <p className="mt-3 rounded-xl bg-warn-bg p-3 text-sm text-ink">
        <strong>Draft for review.</strong> This page describes how the product currently handles data. It has not been reviewed by a lawyer and must be reviewed against the data-protection laws that apply to your users before public launch.
      </p>
      <div className="prose-sm mt-6 space-y-5 text-ink-soft [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-ink">
        <section><h2>What we store</h2><p>Your account (name, email, hashed password), the family profiles you create, and the health information you add: records and uploaded files, medicines and dose history, appointments, measurements, lab values and expenses.</p></section>
        <section><h2>Who can see it</h2><p>Only you, and caregivers you invite at a level you choose (viewer, editor or manager). You can remove a caregiver at any time. Staff accounts cannot read your medical data through the admin panel.</p></section>
        <section><h2>Emergency ID</h2><p>Off by default. When you turn it on, anyone with the link or QR code can see only the details you selected. You can replace or disable the link at any time, and access to it is logged.</p></section>
        <section><h2>Your controls</h2><p>You can export your data and permanently delete your account and all associated data from Settings.</p></section>
        <section><h2>Security</h2><p>Passwords are hashed, sessions expire and are renewed securely, requests are authorised on the server, and uploads are checked for file type. No online service is perfectly secure.</p></section>
      </div>
    </main>
  );
}
