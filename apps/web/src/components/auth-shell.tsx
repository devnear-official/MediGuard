import Link from "next/link";
import type { ReactNode } from "react";
import { HeartPulse, ShieldCheck, Users } from "lucide-react";
import { Logo } from "./logo";

/** Two-column auth layout: form on the left, calm brand panel on the right (hidden on mobile). */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_0.85fr]">
      <main id="main" className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" aria-label="MediBox home" className="w-fit"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-teal-900">{title}</h1>
          <p className="mt-2 text-ink-soft">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-ink-soft">{footer}</div>
        </div>
        <p className="text-center text-xs text-muted">MediBox does not replace a doctor. In an emergency, call 999.</p>
      </main>
      <aside aria-hidden className="relative hidden overflow-hidden bg-teal-800 p-12 text-white lg:flex lg:flex-col lg:justify-center">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-teal-600/40 blur-3xl" />
        <div className="relative max-w-sm">
          <p className="font-display text-3xl font-semibold leading-snug">“Everything about my family’s health, finally in one place.”</p>
          <ul className="mt-10 space-y-5 text-teal-100">
            {[[Users, "A profile for every family member"], [HeartPulse, "Medicines, records and appointments together"], [ShieldCheck, "Your data, your rules"]].map(([I, t]) => {
              const Icon = I as typeof Users;
              return <li key={t as string} className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-white/10"><Icon className="size-4" /></span>{t as string}</li>;
            })}
          </ul>
        </div>
      </aside>
    </div>
  );
}
