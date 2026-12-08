import type { AssistantReply, ExpenseInput, HealthMetricInput, MetricType, Tables, Views } from "@medibox/shared";
import { METRIC_UNITS } from "@medibox/shared";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/db";
import { invokeFunction, supabase } from "@/lib/supabase";
import { useUserId } from "@/stores/auth";


// ---------------------------------------------------------------- health metrics
export function useMetrics(memberId: string | undefined, type: MetricType) {
  return useQuery({
    queryKey: ["metrics", memberId, type],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("health_metrics").select("*").eq("family_member_id", memberId!).eq("metric_type", type)
        .order("measured_at", { ascending: false }).limit(120)),
  });
}

export function useAddMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: HealthMetricInput) =>
      unwrap(await supabase.from("health_metrics").insert({
        family_member_id: v.family_member_id, metric_type: v.metric_type, value: v.value, value2: v.value2 ?? null,
        unit: METRIC_UNITS[v.metric_type], context: v.context ?? null, measured_at: v.measured_at, note: v.note ?? null,
      }).select().single()),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ["metrics", v.family_member_id] });
      qc.invalidateQueries({ queryKey: ["timeline"] });
    },
  });
}

export function useGoals(memberId: string | undefined) {
  return useQuery({
    queryKey: ["goals", memberId],
    enabled: !!memberId,
    queryFn: async () => unwrap(await supabase.from("health_goals").select("*").eq("family_member_id", memberId!).eq("active", true)),
  });
}

export function useSetGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { memberId: string; type: MetricType; target: number }) => {
      await supabase.from("health_goals").update({ active: false }).eq("family_member_id", v.memberId).eq("metric_type", v.type);
      return unwrap(await supabase.from("health_goals").insert({ family_member_id: v.memberId, metric_type: v.type, target_value: v.target }).select().single());
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

// ---------------------------------------------------------------- appointments
export function useUpcomingAppointments(memberId: string | undefined) {
  return useQuery({
    queryKey: ["appointments", memberId],
    enabled: !!memberId,
    queryFn: async () =>
      unwrap(await supabase.from("appointments").select("*").eq("family_member_id", memberId!).eq("status", "scheduled")
        .gte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(5)),
  });
}

// ---------------------------------------------------------------- expenses
export function useExpenses(memberId: string | null) {
  return useQuery({
    queryKey: ["expenses", memberId],
    queryFn: async () => {
      let q = supabase.from("health_expenses").select("*, family_members(full_name)");
      if (memberId) q = q.eq("family_member_id", memberId);
      return unwrap(await q.order("expense_date", { ascending: false }).limit(200));
    },
  });
}

export function useMonthlyExpenses(memberId: string | null) {
  return useQuery({
    queryKey: ["expenses", "monthly", memberId],
    queryFn: async () => unwrap(await supabase.rpc("monthly_expenses", { p_member: memberId ?? undefined, p_months: 6 })),
  });
}

export function useAddExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: ExpenseInput) =>
      unwrap(await supabase.from("health_expenses").insert({ ...v, description: v.description ?? null, vendor: v.vendor ?? null }).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expenses"] }),
  });
}

// ---------------------------------------------------------------- timeline
const PAGE = 30;
export function useTimeline(memberId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ["timeline", memberId],
    enabled: !!memberId,
    initialPageParam: 0,
    getNextPageParam: (last: Views<"health_timeline">[], all: Views<"health_timeline">[][]) => (last.length === PAGE ? all.length * PAGE : undefined),
    queryFn: async ({ pageParam }: { pageParam: number }): Promise<Views<"health_timeline">[]> =>
      unwrap(await supabase.from("health_timeline").select("*").eq("family_member_id", memberId!)
        .order("occurred_at", { ascending: false }).range(pageParam, pageParam + PAGE - 1)),
  });
}

// ---------------------------------------------------------------- articles
export function useArticles(category: string | null, search: string) {
  return useQuery({
    queryKey: ["articles", category, search],
    queryFn: async () => {
      let q = supabase.from("health_articles").select("id, slug, category, title_en, title_bn, summary_en, summary_bn, published_at, cover_path").eq("status", "published");
      if (category) q = q.eq("category", category);
      const s = search.replace(/[%_,()]/g, "").trim();
      if (s) q = q.or(`title_en.ilike.%${s}%,title_bn.ilike.%${s}%`);
      return unwrap(await q.order("published_at", { ascending: false }).limit(50));
    },
  });
}

export function useArticle(slug: string | undefined) {
  return useQuery({
    queryKey: ["article", slug],
    enabled: !!slug,
    queryFn: async () => unwrap(await supabase.from("health_articles").select("*").eq("slug", slug!).eq("status", "published").single()),
  });
}

export function useBookmarks() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["bookmarks", userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.from("article_bookmarks").select("article_id").eq("user_id", userId!)).map((b) => b.article_id),
  });
}

export function useToggleBookmark() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ articleId, on }: { articleId: string; on: boolean }) => {
      if (on) unwrap(await supabase.from("article_bookmarks").upsert({ user_id: userId!, article_id: articleId }));
      else unwrap(await supabase.from("article_bookmarks").delete().eq("user_id", userId!).eq("article_id", articleId));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bookmarks"] }),
  });
}

// ---------------------------------------------------------------- notifications inbox
export function useInbox() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["inbox", userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.from("notifications").select("*").eq("user_id", userId!).order("created_at", { ascending: false }).limit(100)),
  });
}

export function useUnreadCount() {
  const inbox = useInbox();
  return (inbox.data ?? []).filter((n) => !n.read_at).length;
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc("mark_all_notifications_read")),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox"] }),
  });
}

// ---------------------------------------------------------------- profile & settings
export function useProfile() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["profile", userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.from("profiles").select("*").eq("id", userId!).single()),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (patch: Partial<Pick<Tables<"profiles">, "full_name" | "phone" | "preferred_language" | "timezone" | "onboarding_completed">>) =>
      unwrap(await supabase.from("profiles").update(patch).eq("id", userId!).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["profile"] }),
  });
}

export function useNotificationPrefs() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["prefs", userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.from("notification_preferences").select("*").eq("user_id", userId!).maybeSingle()),
  });
}

export function useUpdatePrefs() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (patch: Partial<Tables<"notification_preferences">>) =>
      unwrap(await supabase.from("notification_preferences").upsert({ ...patch, user_id: userId! }).select().single()),
    onMutate: async (patch) => {
      qc.setQueryData(["prefs", userId], (old: Tables<"notification_preferences"> | null | undefined) => (old ? { ...old, ...patch } : old));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["prefs"] }),
  });
}

export function useSendComplaint() {
  const userId = useUserId();
  return useMutation({
    mutationFn: async (v: { subject: string; body: string }) =>
      unwrap(await supabase.from("user_complaints").insert({ ...v, user_id: userId! })),
  });
}

export const exportMyData = () => invokeFunction<Record<string, unknown>>("export-data", undefined, "GET");
export const deleteMyAccount = () => invokeFunction<{ deleted: boolean }>("delete-account", { confirm: "DELETE" });

// ---------------------------------------------------------------- emergency ID
export function useEmergencyProfile(memberId: string | undefined) {
  return useQuery({
    queryKey: ["emergency", memberId],
    enabled: !!memberId,
    queryFn: async () => unwrap(await supabase.from("emergency_profiles").select("*").eq("family_member_id", memberId!).maybeSingle()),
  });
}

export function useEmergencyAccessLog(profileId: string | undefined) {
  return useQuery({
    queryKey: ["emergencyLog", profileId],
    enabled: !!profileId,
    queryFn: async () => unwrap(await supabase.from("emergency_access_logs").select("id, accessed_at").eq("emergency_profile_id", profileId!).order("accessed_at", { ascending: false }).limit(10)),
  });
}

// ---------------------------------------------------------------- AI assistant
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  metadata?: { urgent?: boolean; out_of_scope?: boolean; sources?: AssistantReply["sources"]; used_records?: string[] };
}

export function useConversationMessages(conversationId: string | null) {
  return useQuery({
    queryKey: ["chat", conversationId],
    enabled: !!conversationId,
    queryFn: async () =>
      unwrap(await supabase.from("ai_messages").select("id, role, content, metadata").eq("conversation_id", conversationId!).order("created_at")) as ChatMessage[],
  });
}

export function useSendChat() {
  return useMutation({
    mutationFn: (v: { conversation_id?: string; family_member_id?: string; message: string; language: "bn" | "en"; share_records: boolean }) =>
      invokeFunction<{ conversation_id: string; message: AssistantReply & { id: string }; disclaimer: string; context_used: boolean }>("health-assistant", v),
  });
}
