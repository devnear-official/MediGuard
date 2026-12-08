import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addDaysIso,
  expandSchedules,
  localDateIso,
  type DoseOccurrence,
  type DoseStatus,
  type MedicationInput,
  type MedicationStatus,
  type ScheduleInput,
  type ScheduleLike,
  type Tables,
} from "@medibox/shared";
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { unwrap } from "@/lib/db";
import { supabase } from "@/lib/supabase";

export type Medication = Tables<"medications"> & { medication_schedules: Tables<"medication_schedules">[] };
export type DoseLog = Tables<"medication_logs">;


const TZ = "Asia/Dhaka";
export const toScheduleLike = (s: Tables<"medication_schedules">): ScheduleLike => ({
  ...s,
  times: (s.times ?? []).map((t) => t.slice(0, 5)),
  days_of_week: s.days_of_week,
});

export function useMedications(memberId: string | undefined, status: "active" | "all" = "all") {
  return useQuery({
    queryKey: ["medications", memberId, status],
    enabled: !!memberId,
    queryFn: async () => {
      let q = supabase.from("medications").select("*, medication_schedules(*)").eq("family_member_id", memberId!);
      if (status === "active") q = q.eq("status", "active");
      return unwrap(await q.order("status").order("name")) as Medication[];
    },
  });
}

export function useMedication(id: string | undefined) {
  return useQuery({
    queryKey: ["medication", id],
    enabled: !!id,
    queryFn: async () => unwrap(await supabase.from("medications").select("*, medication_schedules(*)").eq("id", id!).single()) as Medication,
  });
}

export function useDoseLogs(memberId: string | undefined, fromIso: string, toIso: string) {
  return useQuery({
    queryKey: ["doseLogs", memberId, fromIso, toIso],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("medication_logs").select("*").eq("family_member_id", memberId!)
        .gte("scheduled_for", fromIso).lte("scheduled_for", toIso).order("scheduled_for")),
  });
}

export interface TodayDose extends DoseOccurrence {
  medication: Medication;
  status: DoseStatus | "pending" | "due";
  logId?: string;
}

/** Today's doses for a member, merged with logs and the offline queue. */
export function useTodayDoses(memberId: string | undefined) {
  const today = localDateIso(new Date(), TZ);
  const meds = useMedications(memberId, "active");
  const from = new Date(`${today}T00:00:00+06:00`).toISOString();
  const to = new Date(`${addDaysIso(today, 1)}T00:00:00+06:00`).toISOString();
  const logs = useDoseLogs(memberId, from, to);
  const queue = useDoseQueue((s) => s.items);

  const doses: TodayDose[] = [];
  if (meds.data) {
    const byId = new Map(meds.data.map((m) => [m.id, m]));
    const occ = expandSchedules(meds.data.flatMap((m) => m.medication_schedules.map(toScheduleLike)), today, today);
    const logMap = new Map((logs.data ?? []).map((l) => [`${l.medication_id}|${new Date(l.scheduled_for).toISOString()}`, l]));
    const now = Date.now();
    for (const o of occ) {
      const key = `${o.medicationId}|${o.at.toISOString()}`;
      const queued = queue.find((q) => `${q.medication_id}|${q.scheduled_for}` === key);
      const log = logMap.get(key);
      const status = queued?.status ?? log?.status ?? (o.at.getTime() < now ? "due" : "pending");
      doses.push({ ...o, medication: byId.get(o.medicationId)!, status, logId: log?.id });
    }
  }
  return { doses, isLoading: meds.isLoading || logs.isLoading, error: meds.error ?? logs.error, refetch: () => { meds.refetch(); logs.refetch(); } };
}

// ---------------------------------------------------------------- offline dose queue
interface QueuedLog { medication_id: string; scheduled_for: string; status: DoseStatus; queued_at: string }
interface DoseQueue { items: QueuedLog[]; add: (i: QueuedLog) => void; remove: (key: string) => void }

/** Dose check-offs made offline are queued and synced on reconnect (upsert is idempotent). */
export const useDoseQueue = create<DoseQueue>()(
  persist(
    (set) => ({
      items: [],
      add: (i) => set((s) => ({ items: [...s.items.filter((x) => !(x.medication_id === i.medication_id && x.scheduled_for === i.scheduled_for)), i] })),
      remove: (key) => set((s) => ({ items: s.items.filter((x) => `${x.medication_id}|${x.scheduled_for}` !== key) })),
    }),
    { name: "medibox-dose-queue", storage: createJSONStorage(() => AsyncStorage) },
  ),
);

async function upsertLog(l: Omit<QueuedLog, "queued_at">) {
  // family_member_id is overwritten server-side from the medication (trigger); placeholder satisfies the type.
  unwrap(await supabase.from("medication_logs").upsert(
    { medication_id: l.medication_id, scheduled_for: l.scheduled_for, status: l.status, family_member_id: "00000000-0000-0000-0000-000000000000" },
    { onConflict: "medication_id,scheduled_for" },
  ));
}

export async function flushDoseQueue(): Promise<number> {
  const { items, remove } = useDoseQueue.getState();
  let synced = 0;
  for (const i of items) {
    try {
      await upsertLog(i);
      remove(`${i.medication_id}|${i.scheduled_for}`);
      synced++;
    } catch {
      break; // still offline or failing; try again later
    }
  }
  return synced;
}

export function useLogDose() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (v: { medication_id: string; scheduled_for: string; status: DoseStatus | null; logId?: string }) => {
      if (v.status === null) {
        if (v.logId) unwrap(await supabase.from("medication_logs").delete().eq("id", v.logId));
        useDoseQueue.getState().remove(`${v.medication_id}|${v.scheduled_for}`);
        return;
      }
      if (!onlineManager.isOnline()) {
        useDoseQueue.getState().add({ ...v, status: v.status, queued_at: new Date().toISOString() });
        return;
      }
      try {
        await upsertLog({ medication_id: v.medication_id, scheduled_for: v.scheduled_for, status: v.status });
      } catch (e) {
        if ((e as Error)?.message?.toLowerCase().includes("network")) {
          useDoseQueue.getState().add({ ...v, status: v.status, queued_at: new Date().toISOString() });
          return;
        }
        throw e;
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["doseLogs"] });
      qc.invalidateQueries({ queryKey: ["medications"] }); // stock changes
    },
  });
}

// ---------------------------------------------------------------- create / update
export function useCreateMedication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ med, schedule, generic }: { med: MedicationInput; schedule: ScheduleInput; generic?: string | null }) => {
      const created = unwrap(await supabase.from("medications").insert({
        family_member_id: med.family_member_id,
        name: med.name,
        generic_name: generic?.toLowerCase() ?? null,
        catalog_id: med.catalog_id ?? null,
        strength: med.strength ?? null,
        dosage_form: med.dosage_form ?? null,
        dose_amount: med.dose_amount,
        dose_unit: med.dose_unit,
        instructions: med.instructions ?? null,
        start_date: med.start_date,
        end_date: med.end_date ?? null,
        stock_quantity: med.stock_quantity ?? null,
        refill_threshold_days: med.refill_threshold_days,
        expiry_date: med.expiry_date ?? null,
      }).select().single());
      const sch = await supabase.from("medication_schedules").insert({
        medication_id: created.id,
        frequency: schedule.frequency,
        times: schedule.frequency === "as_needed" ? [] : schedule.times,
        days_of_week: schedule.frequency === "specific_days" ? schedule.days_of_week ?? null : null,
        interval_days: schedule.frequency === "interval" ? schedule.interval_days ?? null : null,
        timezone: schedule.timezone,
        start_date: med.start_date,
        end_date: med.end_date ?? null,
      });
      if (sch.error) {
        await supabase.from("medications").delete().eq("id", created.id); // keep it atomic from the user's view
        throw sch.error;
      }
      return created;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["medications"] }),
  });
}

export function useUpdateMedication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<{ status: MedicationStatus; stock_quantity: number | null; expiry_date: string | null }> }) =>
      unwrap(await supabase.from("medications").update(patch).eq("id", id).select().single()),
    onSuccess: (m) => {
      qc.invalidateQueries({ queryKey: ["medications"] });
      qc.invalidateQueries({ queryKey: ["medication", m.id] });
    },
  });
}

export function useDeleteMedication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from("medications").delete().eq("id", id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["medications"] }),
  });
}

export interface SafetyResult {
  allergy_matches: { allergen: string; severity: string }[];
  interactions: { with_medication: string; severity: string; description_en: string; description_bn: string | null; source: string }[];
}

export async function checkSafety(memberId: string, name: string, generic?: string | null): Promise<SafetyResult> {
  const data = unwrap(await supabase.rpc("check_medication_safety", { p_member: memberId, p_name: name, p_generic: generic ?? undefined }));
  return data as unknown as SafetyResult;
}
