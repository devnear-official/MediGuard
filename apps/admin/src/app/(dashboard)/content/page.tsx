import { ARTICLE_STATUSES, type ArticleStatus } from "@medibox/shared";
import Link from "next/link";
import { Badge, fmtDate, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { roleCan } from "@medibox/shared";
import { redirect } from "next/navigation";

const TONE: Record<ArticleStatus, "neutral" | "amber" | "teal" | "green" | "red"> = {
  draft: "neutral", in_review: "amber", approved: "teal", published: "green", archived: "red",
};

export default async function Content({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const staff = await getStaff();
  if (!roleCan(staff.roles, "manageContent") && !roleCan(staff.roles, "reviewContent")) redirect("/?error=forbidden");
  const { status } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("health_articles").select("id, slug, category, title_en, title_bn, status, updated_at, reviewed_at");
  if (status && (ARTICLE_STATUSES as readonly string[]).includes(status)) q = q.eq("status", status as ArticleStatus);
  const { data } = await q.order("updated_at", { ascending: false }).limit(200);

  return (
    <>
      <PageHeader title="Health articles" description="Content managers write; only medical reviewers can approve or publish (enforced in the database)."
        action={roleCan(staff.roles, "manageContent") ? <LinkButton href="/content/new">New article</LinkButton> : undefined} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/content" className={`rounded-full px-3 py-1 ${!status ? "bg-brand-700 text-white" : "border border-line bg-white"}`}>All</Link>
        {ARTICLE_STATUSES.map((s) => (
          <Link key={s} href={`/content?status=${s}`} className={`rounded-full px-3 py-1 ${status === s ? "bg-brand-700 text-white" : "border border-line bg-white"}`}>{s.replace("_", " ")}</Link>
        ))}
      </div>
      <Table head={["Title", "Category", "Status", "Updated"]} empty={!data?.length}>
        {(data ?? []).map((a) => (
          <tr key={a.id}>
            <Td><Link href={`/content/${a.id}`} className="font-medium text-brand-700 hover:underline">{a.title_bn ?? a.title_en}</Link><p className="text-xs text-ink-500">{a.title_en && a.title_bn ? a.title_en : a.slug}</p></Td>
            <Td>{a.category}</Td>
            <Td><Badge tone={TONE[a.status]}>{a.status.replace("_", " ")}</Badge></Td>
            <Td>{fmtDate(a.updated_at)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
