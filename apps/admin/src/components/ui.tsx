import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink-900">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-white p-5 ${className}`}>{children}</section>;
}

export function Stat({ label, value, tone = "brand" }: { label: string; value: ReactNode; tone?: "brand" | "teal" | "red" | "amber" }) {
  const c = { brand: "text-brand-700", teal: "text-teal-700", red: "text-red-700", amber: "text-amber-700" }[tone];
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${c}`}>{value}</p>
    </div>
  );
}

const BADGE = {
  neutral: "bg-surface text-ink-700 border border-line",
  brand: "bg-brand-50 text-brand-700",
  teal: "bg-teal-50 text-teal-700",
  green: "bg-green-50 text-green-700",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
} as const;
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: keyof typeof BADGE }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[tone]}`}>{children}</span>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-surface text-xs uppercase tracking-wide text-ink-500">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {empty ? (
            <tr><td colSpan={head.length} className="px-4 py-10 text-center text-ink-500">Nothing here yet.</td></tr>
          ) : children}
        </tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className = "" }: { children?: ReactNode; className?: string }) => (
  <td className={`px-4 py-3 align-top ${className}`}>{children}</td>
);

export function Pagination({ page, hasNext, base }: { page: number; hasNext: boolean; base: string }) {
  const href = (p: number) => `${base}${base.includes("?") ? "&" : "?"}page=${p}`;
  return (
    <nav className="mt-4 flex items-center justify-end gap-2 text-sm" aria-label="Pagination">
      {page > 1 ? <Link className="rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-surface" href={href(page - 1)}>← Previous</Link> : null}
      <span className="text-ink-500">Page {page}</span>
      {hasNext ? <Link className="rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-surface" href={href(page + 1)}>Next →</Link> : null}
    </nav>
  );
}

export function LinkButton({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "outline" }) {
  const cls = variant === "primary" ? "bg-brand-700 text-white hover:bg-brand-800" : "border border-line bg-white text-ink-900 hover:bg-surface";
  return <Link href={href} className={`inline-flex items-center rounded-lg px-4 py-2 text-sm font-semibold ${cls}`}>{children}</Link>;
}

export function Field({ label, name, children, hint, error }: { label: string; name: string; children: ReactNode; hint?: string; error?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name}>{label}</label>
      {children}
      {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : hint ? <p className="text-xs text-ink-500">{hint}</p> : null}
    </div>
  );
}

export function SearchBox({ defaultValue, placeholder = "Search…" }: { defaultValue?: string; placeholder?: string }) {
  return (
    <form className="mb-4 flex gap-2" role="search">
      <input name="q" defaultValue={defaultValue} placeholder={placeholder} aria-label="Search" className="w-full max-w-sm" />
      <button className="rounded-lg border border-line bg-white px-3 text-sm font-medium hover:bg-surface">Search</button>
    </form>
  );
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: iso.length > 10 ? "short" : undefined }) : "—";
