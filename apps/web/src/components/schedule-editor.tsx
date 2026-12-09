"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button, cn, Select } from "./ui";

export interface ScheduleDraft {
  frequency: "daily" | "specific_days" | "interval" | "as_needed";
  times: string[];
  daysOfWeek: number[];
  intervalDays: number;
  /** Preserved from the saved schedule so editing never shifts its start (matters for interval schedules). */
  startDate?: string;
  endDate?: string;
  timezone?: string;
}
export const emptySchedule = (): ScheduleDraft => ({ frequency: "daily", times: ["08:00"], daysOfWeek: [], intervalDays: 2 });
export const fromApi = (s: any): ScheduleDraft => ({ frequency: s.frequency, times: s.times?.length ? s.times : [], daysOfWeek: s.daysOfWeek ?? [], intervalDays: s.intervalDays ?? 2, startDate: s.startDate, endDate: s.endDate, timezone: s.timezone });

/** Validates in the same way the API will, so the user sees the problem next to the field. */
export function scheduleError(s: ScheduleDraft): string | null {
  if (s.frequency !== "as_needed" && s.times.length === 0) return "Add at least one dose time.";
  if (s.times.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return "Enter every time as HH:MM.";
  if (new Set(s.times).size !== s.times.length) return "Dose times must be different.";
  if (s.frequency === "specific_days" && !s.daysOfWeek.length) return "Choose at least one day.";
  if (s.frequency === "interval" && (!(s.intervalDays >= 1) || s.intervalDays > 90)) return "Interval must be 1–90 days.";
  return null;
}
export const toApi = (s: ScheduleDraft) => ({
  frequency: s.frequency,
  times: s.frequency === "as_needed" ? [] : [...s.times].sort(),
  ...(s.frequency === "specific_days" ? { daysOfWeek: s.daysOfWeek } : {}),
  ...(s.frequency === "interval" ? { intervalDays: s.intervalDays } : {}),
  ...(s.startDate ? { startDate: s.startDate } : {}),
  ...(s.endDate ? { endDate: s.endDate } : {}),
  ...(s.timezone ? { timezone: s.timezone } : {}),
});

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ScheduleEditor({ value, onChange }: { value: ScheduleDraft[]; onChange: (v: ScheduleDraft[]) => void }) {
  const set = (i: number, patch: Partial<ScheduleDraft>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-medium">When to take it</legend>
      {value.map((s, i) => {
        const err = scheduleError(s);
        return (
          <div key={i} className="space-y-3 rounded-xl border border-line bg-paper/60 p-4">
            <div className="flex items-end gap-2">
              <div className="flex-1"><Select label="Repeat" value={s.frequency} onChange={(e) => set(i, { frequency: e.target.value as ScheduleDraft["frequency"] })}
                options={[{ value: "daily", label: "Every day" }, { value: "specific_days", label: "On specific days" }, { value: "interval", label: "Every few days" }, { value: "as_needed", label: "Only when needed" }]} /></div>
              <button type="button" aria-label="Remove schedule" onClick={() => onChange(value.filter((_, j) => j !== i))} className="mb-0.5 grid size-11 place-items-center rounded-xl text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>
            </div>
            {s.frequency === "specific_days" && (
              <div role="group" aria-label="Days of the week" className="flex flex-wrap gap-1.5">
                {DAYS.map((d, n) => (
                  <button type="button" key={d} aria-pressed={s.daysOfWeek.includes(n)} onClick={() => set(i, { daysOfWeek: s.daysOfWeek.includes(n) ? s.daysOfWeek.filter((x) => x !== n) : [...s.daysOfWeek, n] })}
                    className={cn("min-h-10 min-w-12 rounded-lg border px-2 text-sm font-medium", s.daysOfWeek.includes(n) ? "border-teal-600 bg-teal-600 text-white" : "border-line bg-white")}>{d}</button>
                ))}
              </div>
            )}
            {s.frequency === "interval" && (
              <label className="flex items-center gap-2 text-sm">Every <input type="number" min={1} max={90} value={s.intervalDays} onChange={(e) => set(i, { intervalDays: Number(e.target.value) })} className="w-20 rounded-lg border border-line px-2 py-1.5" aria-label="Number of days" /> days</label>
            )}
            {s.frequency !== "as_needed" && (
              <div>
                <p className="mb-1.5 text-sm font-medium">Dose times</p>
                <div className="flex flex-wrap items-center gap-2">
                  {s.times.map((t, k) => (
                    <span key={k} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white pl-2">
                      <input type="time" aria-label={`Dose time ${k + 1}`} value={t} onChange={(e) => set(i, { times: s.times.map((x, y) => (y === k ? e.target.value : x)) })} className="border-0 bg-transparent py-2 text-sm outline-none" />
                      <button type="button" aria-label="Remove time" onClick={() => set(i, { times: s.times.filter((_, y) => y !== k) })} className="px-2 text-muted hover:text-danger">×</button>
                    </span>
                  ))}
                  {s.times.length < 8 && <Button type="button" variant="secondary" size="sm" onClick={() => set(i, { times: [...s.times, "12:00"] })}><Plus className="size-3.5" />Add time</Button>}
                </div>
              </div>
            )}
            {err && <p role="alert" className="text-xs text-danger">{err}</p>}
          </div>
        );
      })}
      {value.length < 6 && <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...value, emptySchedule()])}><Plus className="size-4" />Add a schedule</Button>}
    </fieldset>
  );
}
