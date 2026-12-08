import { MODERATION_STATUSES, type ModerationStatus } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { Badge, fmtDate, PageHeader, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function moderate(fd: FormData) {
  "use server";
  await requireCapability("moderateDonors");
  const table = fd.get("table") === "blood_requests" ? "blood_requests" : "blood_donors";
  const status = String(fd.get("status")) as ModerationStatus;
  if (!MODERATION_STATUSES.includes(status)) return;
  const supabase = await createClient();
  if (table === "blood_donors") {
    await supabase.from("blood_donors").update({ moderation_status: status, moderation_note: String(fd.get("note") ?? "") || null }).eq("id", String(fd.get("id")));
  } else {
    await supabase.from("blood_requests").update({ moderation_status: status }).eq("id", String(fd.get("id")));
  }
  revalidatePath("/moderation");
}

const tone = (s: ModerationStatus) => (s === "approved" ? "green" : s === "pending" ? "amber" : "red");

export default async function Moderation() {
  await requireCapability("moderateDonors");
  const supabase = await createClient();
  const [{ data: requests }, { data: donors }, { data: reports }] = await Promise.all([
    supabase.from("blood_requests").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("blood_donors").select("id, blood_group, district, upazila, is_available, moderation_status, moderation_note, created_at, share_phone").order("created_at", { ascending: false }).limit(200),
    supabase.from("user_complaints").select("related_id").eq("related_entity", "blood_request").in("status", ["open", "in_progress"]),
  ]);
  const reported = new Set((reports ?? []).map((r) => r.related_id));

  const Actions = ({ table, id, current }: { table: string; id: string; current: ModerationStatus }) => (
    <form action={moderate} className="flex flex-wrap gap-1">
      <input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={id} />
      {current !== "approved" ? <button name="status" value="approved" className="rounded-lg border border-line px-2 py-1 text-xs hover:bg-surface">Approve</button> : null}
      {current !== "suspended" ? <button name="status" value="suspended" className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700 hover:bg-red-100">Suspend</button> : null}
      {current !== "rejected" ? <button name="status" value="rejected" className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700 hover:bg-red-100">Reject</button> : null}
    </form>
  );

  return (
    <>
      <PageHeader title="Blood donor moderation" description="Phone numbers are hidden here; donors control whether they are shared with people searching." />
      <h2 className="mb-3 text-lg font-semibold">Blood requests</h2>
      <Table head={["Request", "Needed by", "Status", "Moderation", ""]} empty={!requests?.length}>
        {(requests ?? []).map((r) => (
          <tr key={r.id} className={reported.has(r.id) ? "bg-amber-50" : ""}>
            <Td><p className="font-medium">{r.blood_group} × {r.units_needed} · {r.hospital_name}</p><p className="text-xs text-ink-500">{r.district} · {r.patient_note}</p>{reported.has(r.id) ? <Badge tone="amber">reported</Badge> : null}</Td>
            <Td>{fmtDate(r.needed_by)}</Td>
            <Td><Badge>{r.status}</Badge></Td>
            <Td><Badge tone={tone(r.moderation_status)}>{r.moderation_status}</Badge></Td>
            <Td><Actions table="blood_requests" id={r.id} current={r.moderation_status} /></Td>
          </tr>
        ))}
      </Table>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Donors</h2>
      <Table head={["Donor", "Joined", "Available", "Moderation", ""]} empty={!donors?.length}>
        {(donors ?? []).map((d) => (
          <tr key={d.id}>
            <Td><p className="font-medium">{d.blood_group} · {[d.upazila, d.district].filter(Boolean).join(", ")}</p><p className="text-xs text-ink-500">{d.share_phone ? "shares phone" : "phone private"}{d.moderation_note ? ` · ${d.moderation_note}` : ""}</p></Td>
            <Td>{fmtDate(d.created_at)}</Td>
            <Td>{d.is_available ? <Badge tone="green">yes</Badge> : <Badge>no</Badge>}</Td>
            <Td><Badge tone={tone(d.moderation_status)}>{d.moderation_status}</Badge></Td>
            <Td><Actions table="blood_donors" id={d.id} current={d.moderation_status} /></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
