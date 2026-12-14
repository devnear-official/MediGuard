import { User } from "../models/user";

/** Bump when the disclosure text changes: a consent given for an older text is not valid for the new one. */
export const AI_CONSENT_VERSION = "ai-reader-2026-12";

type Consent = { type: string; version: string; revokedAt?: Date | null };
export const hasActiveAiConsent = (consents: Consent[] | undefined) =>
  !!consents?.some((c) => c.type === "ai_processing" && c.version === AI_CONSENT_VERSION && !c.revokedAt);

export async function userHasAiConsent(userId: string): Promise<boolean> {
  const u = await User.findById(userId).select("consents").lean();
  return hasActiveAiConsent(u?.consents as Consent[] | undefined);
}

/** Grant or revoke consent to send prescription images to the third-party AI service (Anthropic Claude or Google Gemini). Revocation keeps the history. */
export async function setAiConsent(userId: string, granted: boolean): Promise<void> {
  if (granted) {
    if (await userHasAiConsent(userId)) return;
    await User.updateOne({ _id: userId }, { $push: { consents: { type: "ai_processing", version: AI_CONSENT_VERSION, grantedAt: new Date() } } });
  } else {
    await User.updateOne({ _id: userId }, { $set: { "consents.$[c].revokedAt": new Date() } }, { arrayFilters: [{ "c.type": "ai_processing", "c.revokedAt": { $exists: false } }] });
  }
}
