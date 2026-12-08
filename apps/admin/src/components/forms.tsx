"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/actions";

export function SubmitButton({ children, variant = "primary", confirm }: { children: ReactNode; variant?: "primary" | "danger" | "outline"; confirm?: string }) {
  const { pending } = useFormStatus();
  const cls = {
    primary: "bg-brand-700 text-white hover:bg-brand-800",
    danger: "bg-red-50 text-red-700 hover:bg-red-100",
    outline: "border border-line bg-white hover:bg-surface",
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
      className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${cls}`}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

/** A form bound to a server action that shows the action's success/error message inline. */
export function ActionForm({ action, children, className = "" }: {
  action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {state?.message ? (
        <p role="status" className={`mb-3 rounded-lg px-3 py-2 text-sm ${state.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>{state.message}</p>
      ) : null}
      {state?.errors ? (
        <ul className="mb-3 list-inside list-disc rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {Object.entries(state.errors).map(([k, v]) => <li key={k}><strong>{k}</strong>: {v}</li>)}
        </ul>
      ) : null}
      {children}
    </form>
  );
}
