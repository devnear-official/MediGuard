"use client";

import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, api, errorText } from "./api";
import { ToastProvider, useToast } from "@/components/ui";

export interface Member {
  id: string; fullName: string; relationship: string; accessLevel: "owner" | "manager" | "editor" | "viewer"; isOwner: boolean;
  dateOfBirth: string | null; sex: string; bloodGroup: string | null; heightCm: number | null; notes: string | null;
}
const LEVEL = { viewer: 1, editor: 2, manager: 3, owner: 4 } as const;

interface MemberCtx {
  members: Member[]; current: Member | null; setCurrentId: (id: string) => void;
  loading: boolean; error: string | null; reload: () => void;
  canEdit: boolean; canDelete: boolean; isOwner: boolean;
}
const Ctx = createContext<MemberCtx | null>(null);
export const useMembers = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMembers must be used inside <Providers>");
  return c;
};

function MemberProvider({ children }: { children: ReactNode }) {
  const q = useQuery({ queryKey: ["family-members"], queryFn: () => api<{ members: Member[] }>("family-members"), select: (d) => d.members });
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { try { setId(localStorage.getItem("mb_member")); } catch { /* storage unavailable */ } }, []);
  const members = q.data ?? [];
  const current = members.find((m) => m.id === id) ?? members[0] ?? null;
  const setCurrentId = useCallback((v: string) => { setId(v); try { localStorage.setItem("mb_member", v); } catch { /* ignore */ } }, []);
  const lvl = current ? LEVEL[current.accessLevel] : 0;
  const value = useMemo<MemberCtx>(() => ({
    members, current, setCurrentId, loading: q.isLoading, error: q.error ? errorText(q.error) : null, reload: () => void q.refetch(),
    canEdit: lvl >= 2, canDelete: lvl >= 3, isOwner: lvl >= 4,
  }), [members, current, setCurrentId, q.isLoading, q.error, lvl, q]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000, refetchOnWindowFocus: false,
        retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
      },
    },
  }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider><MemberProvider>{children}</MemberProvider></ToastProvider>
    </QueryClientProvider>
  );
}

/** Query scoped to the selected family member: path is relative to /members/:id/ */
export function useMemberQuery<T>(resource: string, params?: Record<string, string | number | undefined>, enabled = true) {
  const { current } = useMembers();
  const qs = params ? "?" + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  return useQuery({
    queryKey: ["m", current?.id, resource, params ?? null],
    queryFn: () => api<T>(`members/${current!.id}/${resource}${qs === "?" ? "" : qs}`),
    enabled: !!current && enabled,
  });
}

/** Mutation against a member resource; invalidates that member's cached data and toasts the result. */
export function useMemberMutation<TBody = unknown, TRes = unknown>(resource: string, opts: { method?: "POST" | "PATCH" | "PUT" | "DELETE"; success?: string; invalidate?: string[] } = {}) {
  const { current } = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (v: { body?: TBody; id?: string; sub?: string }) =>
      api<TRes>(`members/${current!.id}/${resource}${v.id ? `/${v.id}` : ""}${v.sub ? `/${v.sub}` : ""}`, { method: opts.method ?? "POST", body: v.body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["m", current?.id] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      if (opts.success) toast(opts.success);
    },
    onError: (e) => toast(errorText(e), "danger"),
  });
}

export { useQuery, useMutation, useQueryClient };
