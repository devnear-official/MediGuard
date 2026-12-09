"use client";

import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";

export const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

// ------------------------------------------------------------------ buttons
type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-teal-600 text-white hover:bg-teal-700 shadow-sm",
  secondary: "bg-white text-ink border border-line hover:bg-teal-50",
  ghost: "text-ink-soft hover:bg-teal-50",
  danger: "bg-danger text-white hover:bg-[#9c2f21]",
};
export function Button({ variant = "primary", loading, className, children, disabled, size = "md", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55",
        size === "md" ? "min-h-11 px-4 text-sm" : "min-h-9 px-3 text-sm",
        VARIANTS[variant], className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ surfaces
export function Card({ className, children, as: Tag = "div" }: { className?: string; children: ReactNode; as?: "div" | "section" | "article" }) {
  return <Tag className={cn("rounded-2xl border border-line bg-card shadow-card", className)}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-teal-900">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  neutral: "bg-[#eef0ee] text-ink-soft", ok: "bg-ok-bg text-ok", warn: "bg-warn-bg text-warn",
  danger: "bg-danger-bg text-danger", info: "bg-info-bg text-info", teal: "bg-teal-50 text-teal-700",
} as const;
export type Tone = keyof typeof TONES;
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger" | "ok"; title?: string; children: ReactNode }) {
  const Icon = tone === "ok" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  const t = { info: "bg-info-bg text-info", warn: "bg-warn-bg text-warn", danger: "bg-danger-bg text-danger", ok: "bg-ok-bg text-ok" }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "note"} className={cn("flex gap-3 rounded-xl p-3.5 text-sm", t)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="text-ink">{title && <p className="font-semibold">{title}</p>}<div className={title ? "mt-0.5 text-ink-soft" : ""}>{children}</div></div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white/60 px-6 py-12 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-teal-50 text-teal-600">{icon}</div>
      <h3 className="font-display text-lg font-semibold text-teal-900">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-soft">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-danger/20 bg-danger-bg p-5 text-sm">
      <p className="font-medium text-danger">We couldn’t load this.</p>
      <p className="mt-0.5 text-ink-soft">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4 w-full", className)} aria-hidden />;
}
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

// ------------------------------------------------------------------ form controls
const control = "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-100 disabled:bg-paper aria-[invalid=true]:border-danger";

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
export function Input({ label, hint, error, className, id, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const auto = useId();
  const i = id ?? auto;
  return <Field label={label} hint={hint} error={error} htmlFor={i}><input id={i} aria-invalid={!!error} className={cn(control, className)} {...p} /></Field>;
}
export function Select({ label, hint, error, options, className, id, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string; options: { value: string; label: string }[] }) {
  const auto = useId();
  const i = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} htmlFor={i}>
      <select id={i} aria-invalid={!!error} className={cn(control, className)} {...p}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}
export function Textarea({ label, hint, error, className, id, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  const auto = useId();
  const i = id ?? auto;
  return <Field label={label} hint={hint} error={error} htmlFor={i}><textarea id={i} rows={3} aria-invalid={!!error} className={cn(control, className)} {...p} /></Field>;
}
export const SearchBox = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input type="search" aria-label={p.placeholder ?? "Search"} {...p} className={cn(control, "min-h-11 sm:max-w-xs", p.className)} />
);

// ------------------------------------------------------------------ modal (native <dialog>: focus trap + Esc for free)
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="modal-title"
      className={cn("m-auto w-[calc(100%-2rem)] rounded-2xl border border-line bg-card p-0 shadow-pop", wide ? "max-w-2xl" : "max-w-lg")}
    >
      {open && (
        <div className="max-h-[85vh] overflow-y-auto p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id="modal-title" className="font-display text-xl font-semibold text-teal-900">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-teal-50"><X className="size-5" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel = "Delete", onConfirm, onClose, busy }: { open: boolean; title: string; body: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-ink-soft">{body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ tabs
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string }[] }) {
  return (
    <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-[#eceae2] p-1">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn("min-h-9 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium transition", value === t.id ? "bg-white text-teal-800 shadow-sm" : "text-ink-soft hover:text-ink")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ toasts
interface Toast { id: number; tone: "ok" | "danger"; text: string }
const ToastCtx = createContext<(text: string, tone?: "ok" | "danger") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "danger" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  const value = useMemo(() => push, [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((t) => (
          <div key={t.id} role={t.tone === "danger" ? "alert" : "status"}
            className={cn("pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-pop", t.tone === "ok" ? "bg-teal-800" : "bg-danger")}>
            {t.tone === "ok" ? <CheckCircle2 className="size-4" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const DISCLAIMER =
  "MediBox helps you organise health information. It does not diagnose, prescribe or replace a doctor. In an emergency, call 999.";

export function fmtDate(d?: string | Date | null, withTime = false) {
  if (!d) return "—";
  const x = new Date(d);
  if (Number.isNaN(+x)) return "—";
  return x.toLocaleString("en-GB", withTime ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const toInputDate = (d?: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
export const money = (n: number, c = "BDT") => `${c === "BDT" ? "৳" : `${c} `}${Math.round(n).toLocaleString("en-IN")}`;
