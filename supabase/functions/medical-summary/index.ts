// POST { family_member_id } → structured data + AI-written summary for doctor-visit preparation.
// The structured data is returned alongside so the app can render/print it even if AI is down.
import { z } from "zod";
import { medicalSummarySchema } from "../_shared/ai-schemas.ts";
import { generateStructured } from "../_shared/gemini.ts";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { SUMMARY_SYSTEM } from "../_shared/prompts.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";

const Body = z.object({ family_member_id: z.string().uuid(), use_ai: z.boolean().default(true) });

Deno.serve(handler("medical-summary", ["POST"], async (req) => {
  const { family_member_id, use_ai } = await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const user = await requireUser(sb);

  const { data: summaryData, error } = await sb.rpc("get_member_summary", { p_member: family_member_id });
  if (error || !summaryData) throw new HttpError(403, "forbidden");

  let ai = null;
  let aiError: string | null = null;
  if (use_ai) {
    try {
      // Name removed before sending to the model (data minimisation).
      const { member, ...rest } = summaryData as { member: Record<string, unknown> };
      const { name: _name, id: _id, ...memberNoName } = member;
      ai = await generateStructured({
        feature: "medical_summary",
        userId: user.id,
        system: SUMMARY_SYSTEM,
        contents: [{ role: "user", parts: [{ text: JSON.stringify({ member: memberNoName, ...rest }) }] }],
        schema: medicalSummarySchema,
        temperature: 0.2,
      });
    } catch (e) {
      aiError = e instanceof HttpError ? e.code : "ai_unavailable";
    }
  }

  return json(req, { data: summaryData, ai, ai_error: aiError, generated_at: new Date().toISOString() });
}));
