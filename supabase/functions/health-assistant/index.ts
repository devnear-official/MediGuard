// POST { conversation_id?, family_member_id?, message, language, share_records }
// Health information assistant. Records are only included when the user explicitly authorises it
// for this conversation AND has access to the member (checked through RLS).
import { z } from "zod";
import { assistantReplySchema } from "../_shared/ai-schemas.ts";
import { generateStructured, type GeminiTurn } from "../_shared/gemini.ts";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { assistantSystem } from "../_shared/prompts.ts";
import { adminClient, memberAccess, requireUser, userClient } from "../_shared/supabase.ts";

const Body = z.object({
  conversation_id: z.string().uuid().optional(),
  family_member_id: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  language: z.enum(["bn", "en"]).default("bn"),
  share_records: z.boolean().default(false),
});

// Deterministic pre-check for emergencies, independent of the model.
const EMERGENCY = /(chest pain|can'?t breathe|difficulty breathing|unconscious|seizure|stroke|suicid|kill myself|severe bleeding|বুকে ব্যথা|শ্বাস নিতে কষ্ট|অজ্ঞান|খিঁচুনি|আত্মহত্যা|প্রচুর রক্তপাত)/i;

Deno.serve(handler("health-assistant", ["POST"], async (req) => {
  const body = await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const user = await requireUser(sb);
  const admin = adminClient();

  // Conversation (owned by the caller — RLS enforces it)
  let conversationId = body.conversation_id;
  let authorized = false;
  let memberId = body.family_member_id ?? null;
  if (conversationId) {
    const { data: conv } = await sb.from("ai_conversations")
      .select("id, family_member_id, context_authorized").eq("id", conversationId).maybeSingle();
    if (!conv) throw new HttpError(404, "conversation_not_found");
    memberId = conv.family_member_id;
    authorized = conv.context_authorized;
    if (body.share_records && !authorized && memberId) {
      await sb.from("ai_conversations").update({ context_authorized: true }).eq("id", conversationId);
      authorized = true;
    }
  } else {
    if (memberId && (await memberAccess(sb, memberId)) < 1) throw new HttpError(403, "forbidden");
    const { data: conv, error } = await sb.from("ai_conversations").insert({
      user_id: user.id,
      family_member_id: memberId,
      context_authorized: body.share_records && !!memberId,
      title: body.message.slice(0, 60),
    }).select("id").single();
    if (error || !conv) throw new HttpError(500, "save_failed");
    conversationId = conv.id;
    authorized = body.share_records && !!memberId;
  }

  // Context (read through RLS: if access was revoked, this returns an error and we continue without it)
  let context: string | null = null;
  if (authorized && memberId) {
    const { data } = await sb.rpc("get_member_summary", { p_member: memberId });
    if (data) context = JSON.stringify(data);
  }

  const { data: history } = await sb.from("ai_messages")
    .select("role, content").eq("conversation_id", conversationId)
    .order("created_at", { ascending: false }).limit(10);
  const turns: GeminiTurn[] = (history ?? []).reverse().map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  turns.push({ role: "user", parts: [{ text: body.message }] });

  await admin.from("ai_messages").insert({ conversation_id: conversationId, role: "user", content: body.message });

  const reply = await generateStructured({
    feature: "assistant",
    userId: user.id,
    system: assistantSystem(body.language, context),
    contents: turns,
    schema: assistantReplySchema,
    temperature: 0.3,
  });

  const urgent = reply.urgent || EMERGENCY.test(body.message);
  const disclaimer = body.language === "bn"
    ? "এই তথ্য শুধুমাত্র সাধারণ জ্ঞানের জন্য, চিকিৎসকের পরামর্শের বিকল্প নয়।"
    : "This information is general and is not a substitute for advice from your doctor.";

  const { data: saved } = await admin.from("ai_messages").insert({
    conversation_id: conversationId,
    role: "assistant",
    content: reply.answer.slice(0, 8000),
    metadata: { urgent, out_of_scope: reply.out_of_scope, sources: reply.sources, used_records: reply.used_records, ai_generated: true },
  }).select("id, created_at").single();
  await sb.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  return json(req, {
    conversation_id: conversationId,
    message: { id: saved?.id, created_at: saved?.created_at, ...reply, urgent },
    disclaimer,
    context_used: !!context,
  });
}));
