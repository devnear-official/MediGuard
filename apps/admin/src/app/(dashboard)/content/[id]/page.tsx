import { articleSchema, roleCan, type ArticleStatus } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, fmtDate, PageHeader } from "@/components/ui";
import { dbError, formObject, parseForm, type ActionResult } from "@/lib/actions";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function saveArticle(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  "use server";
  const staff = await getStaff();
  const id = String(fd.get("id") ?? "");
  const raw = formObject(fd);
  let sources: unknown = [];
  try {
    sources = String(raw.sources ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const [title, url] = l.split("|").map((x) => x.trim());
      return { title, url };
    });
  } catch { /* validated below */ }
  const parsed = parseForm(articleSchema, {
    ...raw,
    tags: String(raw.tags ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    sources,
  });
  if (parsed.error) return parsed.error;
  const v = parsed.data!;
  // Only reviewers may move an article to approved/published; content staff are limited to draft/in_review.
  if (["approved", "published"].includes(v.status) && !roleCan(staff.roles, "reviewContent")) {
    return { ok: false, message: "Only a medical reviewer can approve or publish." };
  }
  const supabase = await createClient();
  const row = {
    slug: v.slug, category: v.category, title_en: v.title_en ?? null, title_bn: v.title_bn ?? null,
    summary_en: v.summary_en ?? null, summary_bn: v.summary_bn ?? null, body_en: v.body_en ?? null, body_bn: v.body_bn ?? null,
    status: v.status, tags: v.tags, sources: v.sources,
  };
  const res = id && id !== "new"
    ? await supabase.from("health_articles").update(row).eq("id", id).select("id").single()
    : await supabase.from("health_articles").insert(row).select("id").single();
  if (res.error) return dbError(res.error);
  revalidatePath("/content");
  if (id === "new") redirect(`/content/${res.data.id}`);
  return { ok: true, message: "Saved." };
}

async function deleteArticle(fd: FormData) {
  "use server";
  const supabase = await createClient();
  await supabase.from("health_articles").delete().eq("id", String(fd.get("id")));
  revalidatePath("/content");
  redirect("/content");
}

export default async function ArticleEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await getStaff();
  const canWrite = roleCan(staff.roles, "manageContent");
  const canReview = roleCan(staff.roles, "reviewContent");
  if (!canWrite && !canReview) redirect("/?error=forbidden");
  const supabase = await createClient();
  const { data: a } = id === "new" ? { data: null } : await supabase.from("health_articles").select("*").eq("id", id).maybeSingle();
  if (id !== "new" && !a) notFound();
  const statuses: ArticleStatus[] = canReview ? ["draft", "in_review", "approved", "published", "archived"] : ["draft", "in_review", "archived"];
  const sources = ((a?.sources ?? []) as { title: string; url: string }[]).map((s) => `${s.title} | ${s.url}`).join("\n");

  return (
    <>
      <PageHeader title={id === "new" ? "New article" : "Edit article"}
        description={a?.reviewed_at ? `Medically reviewed ${fmtDate(a.reviewed_at)}` : "Not yet medically reviewed."}
        action={a ? <Badge tone={a.status === "published" ? "green" : "amber"}>{a.status}</Badge> : undefined} />
      <ActionForm action={saveArticle} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <Card className="grid gap-4 md:grid-cols-3">
          <Field label="Slug" name="slug" hint="lowercase-with-dashes"><input id="slug" name="slug" defaultValue={a?.slug ?? ""} required pattern="[a-z0-9-]{3,120}" /></Field>
          <Field label="Category" name="category"><input id="category" name="category" defaultValue={a?.category ?? ""} required /></Field>
          <Field label="Status" name="status">
            <select id="status" name="status" defaultValue={a?.status ?? "draft"}>{statuses.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
          </Field>
          <Field label="Tags" name="tags" hint="Comma separated"><input id="tags" name="tags" defaultValue={(a?.tags ?? []).join(", ")} /></Field>
        </Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="font-semibold">বাংলা</h2>
            <Field label="Title (Bangla)" name="title_bn"><input id="title_bn" name="title_bn" defaultValue={a?.title_bn ?? ""} lang="bn" /></Field>
            <Field label="Summary (Bangla)" name="summary_bn"><textarea id="summary_bn" name="summary_bn" rows={3} defaultValue={a?.summary_bn ?? ""} lang="bn" /></Field>
            <Field label="Body (Bangla)" name="body_bn" hint="Blank line between paragraphs. ## for headings, - for bullets."><textarea id="body_bn" name="body_bn" rows={16} defaultValue={a?.body_bn ?? ""} lang="bn" /></Field>
          </Card>
          <Card className="space-y-3">
            <h2 className="font-semibold">English</h2>
            <Field label="Title (English)" name="title_en"><input id="title_en" name="title_en" defaultValue={a?.title_en ?? ""} /></Field>
            <Field label="Summary (English)" name="summary_en"><textarea id="summary_en" name="summary_en" rows={3} defaultValue={a?.summary_en ?? ""} /></Field>
            <Field label="Body (English)" name="body_en"><textarea id="body_en" name="body_en" rows={16} defaultValue={a?.body_en ?? ""} /></Field>
          </Card>
        </div>
        <Card>
          <Field label="Sources" name="sources" hint="One per line: Title | https://url (WHO, DGHS, CDC, NHS…)">
            <textarea id="sources" name="sources" rows={4} defaultValue={sources} />
          </Field>
        </Card>
        <div className="flex gap-2"><SubmitButton>Save</SubmitButton></div>
      </ActionForm>
      {a && roleCan(staff.roles, "manageUsers") ? (
        <form action={deleteArticle} className="mt-6"><input type="hidden" name="id" value={a.id} /><SubmitButton variant="danger" confirm="Delete this article?">Delete</SubmitButton></form>
      ) : null}
    </>
  );
}
