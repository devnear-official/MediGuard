/**
 * Storage path conventions. The first two path segments are checked by
 * storage RLS policies (see 0011_storage.sql) — do not change the layout
 * without updating those policies.
 *
 *   medical-records/{family_member_id}/{uuid}.{ext}
 *   avatars/{user_id}/{uuid}.{ext}
 */
export const STORAGE_BUCKETS = {
  medicalRecords: "medical-records",
  avatars: "avatars",
  articleCovers: "article-covers",
} as const;

export const ALLOWED_RECORD_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const MAX_RECORD_BYTES = 10 * 1024 * 1024; // 10 MB, matches bucket limit

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function recordObjectPath(familyMemberId: string, fileId: string, mime: string): string {
  const ext = EXT[mime];
  if (!ext) throw new Error(`Unsupported file type: ${mime}`);
  return `${familyMemberId}/${fileId}.${ext}`;
}

export function isAllowedRecordMime(mime: string): mime is (typeof ALLOWED_RECORD_MIME)[number] {
  return (ALLOWED_RECORD_MIME as readonly string[]).includes(mime);
}
