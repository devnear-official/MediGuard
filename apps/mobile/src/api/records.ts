import type { DoctorVisitInput, MedicalRecordInput, PrescriptionExtraction, RecordType, Tables } from "@medibox/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/db";
import { invokeFunction, supabase } from "@/lib/supabase";
import { uploadRecordFile, type PickedFile } from "@/lib/upload";

export type MedicalRecord = Tables<"medical_records">;

export function useRecords(memberId: string | undefined, search: string, type: RecordType | null) {
  return useQuery({
    queryKey: ["records", memberId, search, type],
    enabled: !!memberId,
    queryFn: async () => {
      let q = supabase.from("medical_records")
        .select("id, family_member_id, record_type, title, record_date, provider_name, mime_type, storage_path, tags, in_offline_wallet, created_at")
        .eq("family_member_id", memberId!);
      if (type) q = q.eq("record_type", type);
      const s = search.trim();
      if (s.length >= 2) {
        // Full-text over title/provider/notes/OCR text, plus a prefix match on the title for Bangla.
        q = q.or(`search.wfts(simple).${s.replace(/[(),]/g, " ")},title.ilike.%${s.replace(/[%_,()]/g, "")}%`);
      }
      return unwrap(await q.order("record_date", { ascending: false }).limit(200));
    },
  });
}

export function useRecord(id: string | undefined) {
  return useQuery({
    queryKey: ["record", id],
    enabled: !!id,
    queryFn: async () => unwrap(await supabase.from("medical_records").select("*").eq("id", id!).single()),
  });
}

export function useCreateRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ values, file }: { values: MedicalRecordInput; file: PickedFile | null }) => {
      const path = file ? await uploadRecordFile(values.family_member_id, file) : null;
      const res = await supabase.from("medical_records").insert({
        family_member_id: values.family_member_id,
        record_type: values.record_type,
        title: values.title,
        description: values.description ?? null,
        record_date: values.record_date,
        provider_name: values.provider_name ?? null,
        tags: values.tags,
        in_offline_wallet: values.in_offline_wallet,
        storage_path: path,
        mime_type: file ? file.mimeType : null,
        file_size: file ? file.size || null : null,
      }).select().single();
      if (res.error && path) await supabase.storage.from("medical-records").remove([path]); // no orphan files
      return unwrap(res);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["records"] }),
  });
}

export function useDeleteRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { id: string; storage_path: string | null }) => {
      if (r.storage_path) await supabase.storage.from("medical-records").remove([r.storage_path]);
      unwrap(await supabase.from("medical_records").delete().eq("id", r.id));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["records"] }),
  });
}

export async function createShareLink(recordId: string, hours: number): Promise<string> {
  const token = unwrap(await supabase.rpc("create_record_share", { p_record: recordId, p_hours: hours, p_max_access: 20 })) as string;
  return `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/shared-record?t=${token}`;
}

// ---------------------------------------------------------------- doctor visits
export function useVisits(memberId: string | undefined) {
  return useQuery({
    queryKey: ["visits", memberId],
    enabled: !!memberId,
    queryFn: async () => unwrap(await supabase.from("doctor_visits").select("*").eq("family_member_id", memberId!).order("visit_date", { ascending: false })),
  });
}

export function useAddVisit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: DoctorVisitInput) =>
      unwrap(await supabase.from("doctor_visits").insert({
        family_member_id: v.family_member_id, doctor_name: v.doctor_name, specialty: v.specialty ?? null,
        facility_name: v.facility_name ?? null, visit_date: v.visit_date, reason: v.reason ?? null, notes: v.notes ?? null,
        follow_up_date: v.follow_up_date ?? null, fee: v.fee ?? null,
      }).select().single()),
    onSuccess: async (visit) => {
      // A doctor fee is also a health expense (one less thing to type).
      if (visit.fee) {
        await supabase.from("health_expenses").insert({
          family_member_id: visit.family_member_id, category: "doctor_fee", amount: visit.fee,
          expense_date: visit.visit_date, vendor: visit.doctor_name,
        });
        qc.invalidateQueries({ queryKey: ["expenses"] });
      }
      qc.invalidateQueries({ queryKey: ["visits"] });
    },
  });
}

// ---------------------------------------------------------------- prescriptions (AI scan)
export interface ScanResult {
  status: "needs_review";
  prescription_id: string;
  extraction: PrescriptionExtraction & {
    items: (PrescriptionExtraction["items"][number] & { suggested_catalog: { id: string; brand_name: string; generic_name: string } | null })[];
  };
}

export function useScanPrescription() {
  return useMutation({
    mutationFn: (recordId: string) => invokeFunction<ScanResult>("prescription-scan", { medical_record_id: recordId }),
  });
}

export function usePrescription(id: string | undefined) {
  return useQuery({
    queryKey: ["prescription", id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from("prescriptions").select("*, prescription_items(*)").eq("id", id!).order("position", { referencedTable: "prescription_items" }).single()),
  });
}

export function useCreateBlankPrescription() {
  return useMutation({
    mutationFn: async (v: { memberId: string; recordId?: string }) =>
      unwrap(await supabase.from("prescriptions").insert({
        family_member_id: v.memberId, medical_record_id: v.recordId ?? null, extraction_status: "needs_review",
      }).select("id").single()),
  });
}

export interface ConfirmItem {
  medicine_name: string;
  catalog_id?: string | null;
  strength?: string | null;
  dosage_form?: string | null;
  dose_pattern?: string | null;
  timing?: string | null;
  duration_days?: number | null;
  instructions?: string | null;
  ai_confidence?: number | null;
  create_medication: boolean;
  times: string[];
  dose_amount?: number;
}

export function useConfirmPrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; doctor_name?: string | null; issued_date?: string | null; items: ConfirmItem[] }) =>
      unwrap(await supabase.rpc("confirm_prescription", {
        p_prescription: v.id,
        p_payload: { doctor_name: v.doctor_name, issued_date: v.issued_date, timezone: "Asia/Dhaka", items: v.items } as never,
      })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["medications"] });
      qc.invalidateQueries({ queryKey: ["prescription"] });
      qc.invalidateQueries({ queryKey: ["timeline"] });
    },
  });
}
