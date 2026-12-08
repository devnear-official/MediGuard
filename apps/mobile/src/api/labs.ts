import type { LabExplanation, Tables } from "@medibox/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/db";
import { invokeFunction, supabase } from "@/lib/supabase";

export type LabReport = Tables<"lab_reports"> & { lab_report_results: Tables<"lab_report_results">[] };

export function useLabReports(memberId: string | undefined) {
  return useQuery({
    queryKey: ["labs", memberId],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("lab_reports").select("id, lab_name, report_date, extraction_status, confirmed_at, created_at, lab_report_results(flag)")
        .eq("family_member_id", memberId!).order("report_date", { ascending: false, nullsFirst: false })),
  });
}

export function useLabReport(id: string | undefined) {
  return useQuery({
    queryKey: ["lab", id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from("lab_reports").select("*, lab_report_results(*)").eq("id", id!)
        .order("position", { referencedTable: "lab_report_results" }).single()) as LabReport,
  });
}

export function useAnalyzeLab() {
  return useMutation({
    mutationFn: (recordId: string) =>
      invokeFunction<{ status: string; lab_report_id: string; count: number }>("lab-report-analyze", { medical_record_id: recordId }),
  });
}

export interface ResultEdit {
  id: string;
  test_name: string;
  value_numeric: number | null;
  value_text: string | null;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
}

/** Saves user corrections and marks the report confirmed (only confirmed values are used in trends/AI). */
export function useConfirmLab() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ reportId, edits, original }: { reportId: string; edits: ResultEdit[]; original: Tables<"lab_report_results">[] }) => {
      const byId = new Map(original.map((r) => [r.id, r]));
      for (const e of edits) {
        const o = byId.get(e.id);
        const changed = !o || o.test_name !== e.test_name || o.value_numeric !== e.value_numeric || o.unit !== e.unit
          || o.ref_low !== e.ref_low || o.ref_high !== e.ref_high || o.value_text !== e.value_text;
        if (changed) {
          unwrap(await supabase.from("lab_report_results").update({ ...e, user_corrected: true }).eq("id", e.id));
        }
      }
      unwrap(await supabase.from("lab_reports").update({ extraction_status: "confirmed", confirmed_at: new Date().toISOString() }).eq("id", reportId));
    },
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ["lab", v.reportId] });
      qc.invalidateQueries({ queryKey: ["labs"] });
    },
  });
}

export function useExplainLab() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) => invokeFunction<{ explanation: LabExplanation }>("lab-report-explain", { lab_report_id: reportId }),
    onSuccess: (_, id) => qc.invalidateQueries({ queryKey: ["lab", id] }),
  });
}

export function useLabTrend(memberId: string | undefined, testKey: string | undefined) {
  return useQuery({
    queryKey: ["labTrend", memberId, testKey],
    enabled: !!memberId && !!testKey,
    queryFn: async () => unwrap(await supabase.rpc("lab_trend", { p_member: memberId!, p_test_key: testKey! })),
  });
}
