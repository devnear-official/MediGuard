import type { AllergyInput, CaregiverAccessLevel, ConditionInput, FamilyMemberInput, Tables } from "@medibox/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useUserId } from "@/stores/auth";

export type Member = Tables<"family_members">;


/** All members the user can see: own family + members shared with them as caregiver (RLS decides). */
export function useMembers() {
  return useQuery({
    queryKey: ["members"],
    queryFn: async () =>
      unwrap(await supabase.from("family_members").select("*").order("relationship", { ascending: true }).order("created_at")),
    select: (rows) => [...rows].sort((a, b) => (a.relationship === "self" ? -1 : b.relationship === "self" ? 1 : 0)),
  });
}

/** The member currently being viewed (defaults to the user's own "self" profile). */
export function useActiveMember() {
  const userId = useUserId();
  const activeId = useAppStore((s) => s.activeMemberId);
  const members = useMembers();
  const list = members.data ?? [];
  const member =
    list.find((m) => m.id === activeId) ??
    list.find((m) => m.relationship === "self" && m.owner_id === userId) ??
    list[0] ??
    null;
  return { member, members: list, isLoading: members.isLoading, error: members.error, refetch: members.refetch };
}

export function useMember(id: string | undefined) {
  return useQuery({
    queryKey: ["member", id],
    enabled: !!id,
    queryFn: async () => unwrap(await supabase.from("family_members").select("*").eq("id", id!).single()),
  });
}

export function useAccessLevel(memberId: string | undefined) {
  return useQuery({
    queryKey: ["access", memberId],
    enabled: !!memberId,
    staleTime: 5 * 60_000,
    queryFn: async () => Number(unwrap(await supabase.rpc("member_access_level", { p_member: memberId! })) ?? 0),
  });
}

export function useSaveMember() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: FamilyMemberInput }) => {
      const row = {
        full_name: values.full_name,
        relationship: values.relationship,
        date_of_birth: values.date_of_birth ?? null,
        sex: values.sex,
        blood_group: values.blood_group ?? null,
        height_cm: values.height_cm ?? null,
        notes: values.notes ?? null,
      };
      if (id) return unwrap(await supabase.from("family_members").update(row).eq("id", id).select().single());
      return unwrap(await supabase.from("family_members").insert({ ...row, owner_id: userId! }).select().single());
    },
    onSuccess: (m) => {
      qc.invalidateQueries({ queryKey: ["members"] });
      qc.setQueryData(["member", m.id], m);
    },
  });
}

export function useDeleteMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Remove files first (DB rows cascade, storage objects do not).
      const { data: files } = await supabase.storage.from("medical-records").list(id, { limit: 1000 });
      if (files?.length) await supabase.storage.from("medical-records").remove(files.map((f) => `${id}/${f.name}`));
      unwrap(await supabase.from("family_members").delete().eq("id", id));
    },
    onSuccess: () => {
      useAppStore.getState().setActiveMember(null);
      qc.invalidateQueries();
    },
  });
}

// ---------------------------------------------------------------- allergies & conditions
export function useAllergies(memberId: string | undefined) {
  return useQuery({
    queryKey: ["allergies", memberId],
    enabled: !!memberId,
    queryFn: async () => unwrap(await supabase.from("allergies").select("*").eq("family_member_id", memberId!).order("created_at")),
  });
}

export function useConditions(memberId: string | undefined) {
  return useQuery({
    queryKey: ["conditions", memberId],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("medical_conditions").select("*").eq("family_member_id", memberId!).order("is_active", { ascending: false }).order("diagnosed_date", { ascending: false })),
  });
}

export function useAddAllergy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: AllergyInput) =>
      unwrap(await supabase.from("allergies").insert({ ...v, reaction: v.reaction ?? null, noted_date: v.noted_date ?? null }).select().single()),
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ["allergies", v.family_member_id] }),
  });
}

export function useAddCondition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: ConditionInput) =>
      unwrap(await supabase.from("medical_conditions").insert({
        ...v, diagnosed_date: v.diagnosed_date ?? null, resolved_date: v.resolved_date ?? null, notes: v.notes ?? null,
      }).select().single()),
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ["conditions", v.family_member_id] }),
  });
}

export function useDeleteRow(table: "allergies" | "medical_conditions", key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from(table).delete().eq("id", id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: [key] }),
  });
}

// ---------------------------------------------------------------- caregivers
export function useCaregivers(memberId: string | undefined) {
  return useQuery({
    queryKey: ["caregivers", memberId],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("caregiver_permissions").select("*").eq("family_member_id", memberId!).in("status", ["pending", "accepted"]).order("created_at")),
  });
}

export function useInviteCaregiver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { memberId: string; email: string; level: CaregiverAccessLevel }) =>
      unwrap(await supabase.rpc("create_caregiver_invite", { p_member: v.memberId, p_email: v.email, p_level: v.level })) as string,
    onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ["caregivers", v.memberId] }),
  });
}

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => unwrap(await supabase.rpc("accept_caregiver_invite", { p_code: code.trim() })) as string,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["members"] }),
  });
}

export function useRevokeCaregiver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc("revoke_caregiver", { p_permission: id })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["caregivers"] }),
  });
}

export function useMemberSummary(memberId: string | undefined) {
  return useQuery({
    queryKey: ["summary", memberId],
    enabled: !!memberId,
    queryFn: async () => unwrap(await supabase.rpc("get_member_summary", { p_member: memberId! })),
  });
}
