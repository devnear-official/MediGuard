import { Types } from "mongoose";
import { FamilyMember, CaregiverPermission } from "../models/family";
import { AuditLog } from "../models/health";
import { forbidden, notFound } from "../lib/errors";

/**
 * Port of public.member_access_level(). From the caller's point of view:
 *   0 none · 1 viewer · 2 editor · 3 manager (may delete) · 4 owner (may share/grant)
 * Every member-scoped route MUST go through requireMemberAccess — this is the server-side
 * replacement for the Postgres RLS policies. Admin roles never grant access to medical data.
 */
export const LEVEL = { none: 0, viewer: 1, editor: 2, manager: 3, owner: 4 } as const;
const CAREGIVER_LEVEL = { viewer: 1, editor: 2, manager: 3 } as const;

export function isObjectId(v: unknown): v is string {
  return typeof v === "string" && Types.ObjectId.isValid(v) && String(new Types.ObjectId(v)) === v;
}

export async function memberAccessLevel(userId: string, memberId: string): Promise<number> {
  if (!isObjectId(memberId)) return 0;
  const fm = await FamilyMember.findById(memberId).select("ownerId linkedUserId").lean();
  if (!fm) return 0;
  if (String(fm.ownerId) === userId || (fm.linkedUserId && String(fm.linkedUserId) === userId)) return LEVEL.owner;

  const cp = await CaregiverPermission.findOne({
    familyMemberId: memberId,
    caregiverUserId: userId,
    status: "accepted",
    revokedAt: { $exists: false },
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  })
    .select("accessLevel")
    .lean();
  return cp ? (CAREGIVER_LEVEL[cp.accessLevel as keyof typeof CAREGIVER_LEVEL] ?? 0) : 0;
}

/**
 * Throws 404 (not 403) when the caller has no access at all, so existence of other people's
 * members is not revealed; 403 when they can see but lack the needed level.
 */
export async function requireMemberAccess(userId: string, memberId: string, min: number): Promise<number> {
  const level = await memberAccessLevel(userId, memberId);
  if (level === LEVEL.none) throw notFound();
  if (level < min) throw forbidden();
  return level;
}

/** Ids of every family member the user can at least view (own + accepted caregiver grants). */
export async function accessibleMemberIds(userId: string, min = LEVEL.viewer): Promise<string[]> {
  const owned = await FamilyMember.find({ $or: [{ ownerId: userId }, { linkedUserId: userId }] }).select("_id").lean();
  const ids = new Set(owned.map((m) => String(m._id)));
  const grants = await CaregiverPermission.find({
    caregiverUserId: userId,
    status: "accepted",
    revokedAt: { $exists: false },
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  })
    .select("familyMemberId accessLevel")
    .lean();
  for (const g of grants) {
    if ((CAREGIVER_LEVEL[g.accessLevel as keyof typeof CAREGIVER_LEVEL] ?? 0) >= min) ids.add(String(g.familyMemberId));
  }
  return [...ids];
}

/** Privacy-conscious audit entry: action + ids only, never medical content. */
export async function audit(actorId: string | undefined, action: string, entity?: string, entityId?: string, memberId?: string) {
  await AuditLog.create({ actorId, action, entity, entityId, memberId });
}
