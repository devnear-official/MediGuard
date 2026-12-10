import Link from "next/link";
import type { Metadata } from "next";
import { Ambulance, Building2, Clock, Droplets, ExternalLink, FlaskConical, Hospital, MapPin, Phone, Pill, Siren, Stethoscope } from "lucide-react";
import { Logo } from "@/components/logo";
import { API_BASE } from "@/lib/session";

export const metadata: Metadata = { title: "Hospital & pharmacy directory · MediBox" };
export const dynamic = "force-dynamic"; // always the live list from the database; never a build-time snapshot

const TYPES = [
  { value: "", label: "All" }, { value: "hospital", label: "Hospitals" }, { value: "clinic", label: "Clinics" }, { value: "pharmacy", label: "Pharmacies" },
  { value: "blood_bank", label: "Blood banks" }, { value: "diagnostic_center", label: "Diagnostic centres" }, { value: "ambulance", label: "Ambulance" }, { value: "other", label: "Other" },
];
const ICON: Record<string, typeof Hospital> = { hospital: Hospital, clinic: Stethoscope, pharmacy: Pill, blood_bank: Droplets, diagnostic_center: FlaskConical, ambulance: Ambulance, other: Building2 };

interface Org {
  id: string; type: string; name: string; address: string | null; division: string | null; district: string | null; phone: string | null; website: string | null;
  services: string[]; emergency24h: boolean; openingHours: string | null; location: { lat: number; lng: number } | null;
}
type Search = { q?: string; type?: string; district?: string; emergency?: string; page?: string };

async function load(sp: Search): Promise<{ items: Org[]; total: number; page: number; limit: number } | { error: string }> {
  const qs = new URLSearchParams();
  if (sp.q?.trim()) qs.set("q", sp.q.trim().slice(0, 100));
  if (sp.type) qs.set("type", sp.type);
  if (sp.district?.trim()) qs.set("district", sp.district.trim().slice(0, 60));
  if (sp.emergency === "1") qs.set("emergency", "1");
  qs.set("page", String(Math.max(1, Number(sp.page) || 1)));
  qs.set("limit", "20");
  try {
    const res = await fetch(`${API_BASE}/public/organizations?${qs}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { error: "The directory could not be loaded. Please try again in a moment." };
    return await res.json();
  } catch {
    return { error: "The directory service is not reachable right now. Please try again in a moment." };
  }
}

const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export default async function Directory({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const data = await load(sp);
  const link = (over: Partial<Search>) => {
    const p = new URLSearchParams();
    const m = { ...sp, ...over };
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, String(v));
    return `/directory?${p}`;
  };
  return (
    <div className="min-h-screen">
      <header className="border-b border-line/70 bg-paper/85">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="MediBox home"><Logo /></Link>
          <Link href="/login" className="rounded-xl px-3.5 py-2 text-sm font-medium text-ink-soft hover:bg-teal-50">Sign in</Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-teal-900">Hospital &amp; pharmacy directory</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-soft">Places added and checked by MediBox administrators. Always call ahead to confirm opening times and availability. <strong>In an emergency call 999.</strong></p>

        <form method="get" className="mt-6 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[1fr_12rem_auto]" role="search">
          <label className="sr-only" htmlFor="q">Search by name or place</label>
          <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Search name or place…" className="rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100" />
          <label className="sr-only" htmlFor="district">District</label>
          <input id="district" name="district" defaultValue={sp.district ?? ""} placeholder="District (exact)" className="rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100" />
          <button className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700">Search</button>
          {sp.type && <input type="hidden" name="type" value={sp.type} />}
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="emergency" value="1" defaultChecked={sp.emergency === "1"} className="size-4 accent-teal-600" />Only places with 24-hour emergency service</label>
        </form>

        <nav aria-label="Category" className="mt-4 flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <Link key={t.value} href={link({ type: t.value, page: undefined })} aria-current={(sp.type ?? "") === t.value ? "page" : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${(sp.type ?? "") === t.value ? "border-teal-600 bg-teal-600 text-white" : "border-line bg-white text-ink-soft hover:bg-teal-50"}`}>{t.label}</Link>
          ))}
        </nav>

        <div className="mt-6" aria-live="polite">
          {"error" in data ? (
            <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-bg p-5 text-sm text-danger">{data.error} <Link href={link({})} className="font-medium underline">Retry</Link></div>
          ) : data.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center">
              <p className="font-medium">No places match.</p>
              <p className="mt-1 text-sm text-ink-soft">Try a different category or spelling{data.total === 0 && !sp.q && !sp.type && !sp.district ? ". No places have been published yet." : "."}</p>
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-soft">{data.total} place{data.total === 1 ? "" : "s"} found</p>
              <ul className="space-y-3">
                {data.items.map((o) => {
                  const Icon = ICON[o.type] ?? Building2;
                  const site = safeUrl(o.website);
                  return (
                    <li key={o.id} className="rounded-2xl border border-line bg-white p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Icon className="size-5 text-teal-600" aria-hidden />
                        <h2 className="font-semibold">{o.name}</h2>
                        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">{o.type.replace("_", " ")}</span>
                        {o.emergency24h && <span className="inline-flex items-center gap-1 rounded-full bg-warn-bg px-2.5 py-0.5 text-xs font-medium text-warn"><Siren className="size-3" aria-hidden />24h emergency</span>}
                      </div>
                      <ul className="mt-2 space-y-1 text-sm text-ink-soft">
                        {(o.address || o.district) && <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{[o.address, o.district, o.division].filter(Boolean).join(", ")}</li>}
                        {o.phone && <li className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0" aria-hidden /><a className="font-medium text-teal-700 underline" href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>{o.phone}</a></li>}
                        {o.openingHours && <li className="flex gap-2"><Clock className="mt-0.5 size-4 shrink-0" aria-hidden />{o.openingHours}</li>}
                        {site && <li className="flex gap-2"><ExternalLink className="mt-0.5 size-4 shrink-0" aria-hidden /><a className="text-teal-700 underline" href={site} target="_blank" rel="noopener noreferrer nofollow">Website</a></li>}
                      </ul>
                      {o.services.length > 0 && <p className="mt-2 text-xs text-muted">Services: {o.services.join(" · ")}</p>}
                      {o.location && <a className="mt-2 inline-block text-xs font-medium text-teal-700 underline" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/?mlat=${o.location.lat}&mlon=${o.location.lng}#map=16/${o.location.lat}/${o.location.lng}`}>View on map</a>}
                    </li>
                  );
                })}
              </ul>
              {data.total > data.page * data.limit && <p className="mt-5 text-center"><Link className="rounded-xl border border-line bg-white px-5 py-2.5 text-sm font-medium hover:bg-teal-50" href={link({ page: String(data.page + 1) })}>Show more</Link></p>}
              {data.page > 1 && <p className="mt-3 text-center text-sm"><Link className="text-teal-700 underline" href={link({ page: String(data.page - 1) })}>Previous page</Link></p>}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
