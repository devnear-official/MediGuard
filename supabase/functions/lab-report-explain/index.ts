// POST { lab_report_id } → plain-language Bangla + English explanation of a CONFIRMED lab report.
// The explanation is labelled AI-generated and educational in the app.
import { z } from "zod";
import { labExplanationSchema } from "../_shared/ai-schemas.ts";
import { generateStructured, geminiModel } from "../_shared/gemini.ts";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { LAB_EXPLAIN_SYSTEM } from "../_shared/prompts.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";

const Body = z.object({ lab_report_id: z.string().uuid() });

Deno.serve(handler("lab-report-explain", ["POST"], async (req) => {
  const { lab_report_id } = await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const user = await requireUser(sb);

  const { data: report } = await sb
    .from("lab_reports")
    .select("id, family_member_id, report_date, confirmed_at, family_members(sex, date_of_birth)")
    .eq("id", lab_report_id)
    .maybeSingle();
  if (!report) throw new HttpError(404, "not_found");
  if (!report.confirmed_at) throw new HttpError(409, "not_confirmed", "Please review and confirm the values first.");

  const { data: results } = await sb
    .from("lab_report_results")
    .select("test_name, value_numeric, value_text, unit, ref_low, ref_high, ref_text, flag")
    .eq("lab_report_id", lab_report_id)
    .order("position");
  if (!results?.length) throw new HttpError(422, "no_results");

  // Minimal context: sex and age only (no name) — data minimisation.
  const member = report.family_members as unknown as { sex: string; date_of_birth: string | null } | null;
  const age = member?.date_of_birth
    ? Math.floor((Date.now() - new Date(member.date_of_birth).getTime()) / (365.25 * 86_400_000))
    : null;

  const explanation = await generateStructured({
    feature: "lab_explain",
    userId: user.id,
    system: LAB_EXPLAIN_SYSTEM,
    contents: [{
      role: "user",
      parts: [{ text: JSON.stringify({ sex: member?.sex ?? "unspecified", age_years: age, results }) }],
    }],
    schema: labExplanationSchema,
    temperature: 0.2,
  });

  const { error } = await sb.from("lab_reports").update({
    explanation, explanation_model: geminiModel(), explained_at: new Date().toISOString(),
  }).eq("id", lab_report_id);
  if (error) throw new HttpError(500, "save_failed");

  return json(req, { explanation, ai_generated: true });
}));
