import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Emergency medical information", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

interface EmergencyInfo {
  name: string; age?: number; sex?: string; blood_group?: string; notes?: string; updated_at?: string;
  allergies?: { allergen: string; severity: string; reaction?: string }[];
  conditions?: string[];
  medications?: { name: string; strength?: string }[];
  emergency_contacts?: { name: string; relationship?: string; phone: string }[];
}

/**
 * Public page behind the Emergency ID QR code. Works without the app or an account.
 * Data comes from get_emergency_profile(), which returns only the fields the owner enabled,
 * logs the view (with a hashed IP) and notifies the owner.
 */
export default async function EmergencyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  const supabase = await createClient();
  const { data } = /^[a-f0-9]{48}$/.test(token)
    ? await supabase.rpc("get_emergency_profile", {
        p_token: token,
        p_user_agent: h.get("user-agent") ?? undefined,
        p_ip_hash: ip ? createHash("sha256").update(ip + (process.env.IP_HASH_SALT ?? "")).digest("hex") : undefined,
      })
    : { data: null };
  const info = data as unknown as EmergencyInfo | null;

  if (!info) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <h1 className="mt-16 text-xl font-bold">This emergency ID is not available.</h1>
        <p className="mt-2 text-ink-500">এই জরুরি আইডিটি বন্ধ বা বাতিল করা হয়েছে।</p>
        <a href="tel:999" className="mt-8 inline-block rounded-xl bg-red-600 px-6 py-3 font-bold text-white">Call 999 · ৯৯৯</a>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md p-4">
      <div className="rounded-2xl bg-red-600 p-5 text-white">
        <p className="text-sm font-semibold uppercase tracking-wide">Emergency medical ID · জরুরি মেডিকেল আইডি</p>
        <h1 className="mt-1 text-2xl font-bold">{info.name}</h1>
        <p className="text-sm opacity-90">{[info.age != null ? `${info.age} y` : null, info.sex && info.sex !== "unspecified" ? info.sex : null].filter(Boolean).join(" · ")}</p>
        {info.blood_group ? <p className="mt-3 inline-block rounded-xl bg-white px-4 py-2 text-2xl font-black text-red-700">{info.blood_group}</p> : null}
      </div>

      {info.allergies?.length ? (
        <section className="mt-4 rounded-2xl border-2 border-red-200 bg-white p-4">
          <h2 className="font-bold text-red-700">⚠ Allergies · অ্যালার্জি</h2>
          <ul className="mt-2 space-y-1">
            {info.allergies.map((a) => <li key={a.allergen}><strong>{a.allergen}</strong> <span className="text-sm text-ink-500">({a.severity.replace("_", " ")}{a.reaction ? ` — ${a.reaction}` : ""})</span></li>)}
          </ul>
        </section>
      ) : null}

      {info.conditions?.length ? (
        <section className="mt-4 rounded-2xl border border-line bg-white p-4">
          <h2 className="font-bold">Conditions · রোগ</h2>
          <p className="mt-1">{info.conditions.join(", ")}</p>
        </section>
      ) : null}

      {info.medications?.length ? (
        <section className="mt-4 rounded-2xl border border-line bg-white p-4">
          <h2 className="font-bold">Current medicines · চলমান ওষুধ</h2>
          <ul className="mt-1 list-inside list-disc">{info.medications.map((m) => <li key={m.name}>{m.name} {m.strength ?? ""}</li>)}</ul>
        </section>
      ) : null}

      {info.notes ? <section className="mt-4 rounded-2xl border border-line bg-white p-4"><h2 className="font-bold">Notes</h2><p className="mt-1 whitespace-pre-wrap">{info.notes}</p></section> : null}

      {info.emergency_contacts?.length ? (
        <section className="mt-4 space-y-2">
          {info.emergency_contacts.map((c) => (
            <a key={c.phone} href={`tel:${c.phone}`} className="flex items-center justify-between rounded-2xl bg-brand-700 p-4 text-white">
              <span><strong>{c.name}</strong>{c.relationship ? ` · ${c.relationship}` : ""}</span><span className="font-mono">{c.phone}</span>
            </a>
          ))}
        </section>
      ) : null}

      <a href="tel:999" className="mt-4 block rounded-2xl bg-red-600 p-4 text-center text-lg font-bold text-white">Call 999 · জাতীয় জরুরি সেবা</a>
      <p className="mt-6 text-center text-xs text-ink-500">Shared by the owner via MediBox. This view was logged and the owner was notified.</p>
    </main>
  );
}
