import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Droplet, Phone } from "lucide-react";
import { API_BASE } from "@/lib/session";
import { LogoMark } from "@/components/logo";

export const metadata: Metadata = { title: "Emergency information", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

interface Emergency {
  name: string; bloodGroup: string | null; allergies: { allergen: string; severity: string; reaction: string | null }[];
  conditions: string[]; medications: string[]; contacts: { name: string; relationship?: string; phone: string }[]; note: string | null;
}

async function load(token: string): Promise<Emergency | null> {
  try {
    const r = await fetch(`${API_BASE}/public/emergency/${encodeURIComponent(token)}`, { cache: "no-store" });
    return r.ok ? ((await r.json()) as Emergency) : null;
  } catch {
    return null;
  }
}

/** Public page opened from the QR code. Shows only what the owner enabled; no navigation into the app. */
export default async function EmergencyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await load(token);
  return (
    <main id="main" className="mx-auto min-h-screen max-w-lg px-4 py-8">
      <div className="mb-6 flex items-center gap-2 text-sm font-medium text-ink-soft"><LogoMark size={24} />MediBox Emergency ID</div>
      {!d ? (
        <div className="rounded-2xl border border-line bg-white p-8 text-center">
          <h1 className="font-display text-2xl font-semibold text-teal-900">This link is not active</h1>
          <p className="mt-2 text-sm text-ink-soft">It may have been turned off or replaced by its owner. If this is an emergency, call <strong>999</strong>.</p>
          <Link href="/" className="mt-5 inline-block text-sm font-medium text-teal-700 underline">About MediBox</Link>
        </div>
      ) : (
        <article className="space-y-4">
          <header className="rounded-2xl bg-danger p-6 text-white">
            <p className="flex items-center gap-2 text-sm font-medium opacity-90"><AlertTriangle className="size-4" aria-hidden />Emergency medical information</p>
            <h1 className="mt-1 font-display text-3xl font-semibold">{d.name}</h1>
            {d.bloodGroup && <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-sm font-semibold"><Droplet className="size-4" aria-hidden />Blood group {d.bloodGroup}</p>}
          </header>
          {d.allergies.length > 0 && (
            <section className="rounded-2xl border border-line bg-white p-5"><h2 className="font-semibold text-danger">Allergies</h2>
              <ul className="mt-2 space-y-1.5 text-sm">{d.allergies.map((a) => <li key={a.allergen}><strong>{a.allergen}</strong> <span className="text-muted">({a.severity.replace("_", " ")}{a.reaction ? ` · ${a.reaction}` : ""})</span></li>)}</ul></section>
          )}
          {d.conditions.length > 0 && <section className="rounded-2xl border border-line bg-white p-5"><h2 className="font-semibold">Medical conditions</h2><ul className="mt-2 list-inside list-disc text-sm">{d.conditions.map((c) => <li key={c}>{c}</li>)}</ul></section>}
          {d.medications.length > 0 && <section className="rounded-2xl border border-line bg-white p-5"><h2 className="font-semibold">Current medicines</h2><ul className="mt-2 list-inside list-disc text-sm">{d.medications.map((c) => <li key={c}>{c}</li>)}</ul></section>}
          {d.note && <section className="rounded-2xl border border-line bg-white p-5 text-sm"><h2 className="font-semibold">Note</h2><p className="mt-1">{d.note}</p></section>}
          {d.contacts.length > 0 && (
            <section className="rounded-2xl border border-line bg-white p-5"><h2 className="font-semibold">Emergency contacts</h2>
              <ul className="mt-3 space-y-2">{d.contacts.map((c) => (
                <li key={c.phone}><a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} className="flex min-h-12 items-center justify-between rounded-xl bg-teal-50 px-4 text-teal-800"><span><strong>{c.name}</strong>{c.relationship ? <span className="text-sm"> · {c.relationship}</span> : null}</span><span className="inline-flex items-center gap-1.5 font-semibold"><Phone className="size-4" aria-hidden />{c.phone}</span></a></li>
              ))}</ul></section>
          )}
          <p className="px-1 text-xs text-muted">Information entered by the owner and not verified by MediBox. It is not a substitute for professional assessment. Call <strong>999</strong> in an emergency.</p>
        </article>
      )}
    </main>
  );
}
