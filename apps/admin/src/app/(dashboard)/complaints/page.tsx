import { COMPLAINT_STATUSES, type ComplaintStatus } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { Badge, fmtDate, PageHeader, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function update(fd: FormData) {
  "use server";
  const staff = await requireCapability("handleComplaints");
  const status = String(fd.get("status")) as ComplaintStatus;
  if (!COMPLAINT_STATUSES.includes(status)) return;
  const supabase = await createClient();
  await supabase.from("user_complaints").update({
    status, staff_note: String(fd.get("note") ?? "") || null, assigned_to: staff.id,
    resolved_at: status === "resolved" || status === "closed" ? new Date().toISOString() : null,
  }).eq("id", String(fd.get("id")));
  revalidatePath("/complaints");
}

export default async function Complaints({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireCapability("handleComplaints");
  const { all } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("user_complaints").select("*").order("created_at", { ascending: false }).limit(200);
  if (!all) q = q.in("status", ["open", "in_progress"]);
  const { data } = await q;
  return (
    <>
      <PageHeader title="User complaints & reports" description={all ? "All complaints" : "Open and in-progress"}
        action={<a href={all ? "/complaints" : "/complaints?all=1"} className="text-sm font-semibold text-brand-700">{all ? "Show open only" : "Show all"}</a>} />
      <Table head={["Complaint", "Received", "Status", "Update"]} empty={!data?.length}>
        {(data ?? []).map((c) => (
          <tr key={c.id}>
            <Td>
              <p className="font-medium">{c.subject}</p>
              <p className="whitespace-pre-wrap text-xs text-ink-700">{c.body}</p>
              {c.related_entity ? <p className="mt-1 text-xs text-ink-500">Re: {c.related_entity} {c.related_id}</p> : null}
              {c.staff_note ? <p className="mt-1 text-xs text-teal-700">Note: {c.staff_note}</p> : null}
            </Td>
            <Td>{fmtDate(c.created_at)}</Td>
            <Td><Badge tone={c.status === "open" ? "amber" : c.status === "in_progress" ? "brand" : "green"}>{c.status.replace("_", " ")}</Badge></Td>
            <Td>
              <form action={update} className="flex min-w-48 flex-col gap-1">
                <input type="hidden" name="id" value={c.id} />
                <select name="status" defaultValue={c.status} aria-label="Status" className="py-1 text-xs">{COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
                <input name="note" defaultValue={c.staff_note ?? ""} placeholder="Internal note" aria-label="Internal note" className="py-1 text-xs" />
                <button className="rounded-lg border border-line px-2 py-1 text-xs font-medium hover:bg-surface">Update</button>
              </form>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
