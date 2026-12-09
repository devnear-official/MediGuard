import { randomBytes } from "node:crypto";
import type { Storage, StoredFile } from "./storage";

/** RAM-only storage for tests and `dev:memory` (like the in-memory DB, everything vanishes on exit). Never used in production. */
export function memoryStorage(): Storage & { size: () => number } {
  const files = new Map<string, Buffer>();
  const k = (f: { publicId: string; resourceType: string }) => `${f.resourceType}:${f.publicId}`;
  return {
    async put(bytes, mime, folder): Promise<StoredFile> {
      const publicId = `${folder}/${randomBytes(12).toString("hex")}`;
      const resourceType = mime === "application/pdf" ? "raw" : "image";
      files.set(k({ publicId, resourceType }), Buffer.from(bytes));
      return { publicId, resourceType, url: `memory://${publicId}`, mimeType: mime, size: bytes.length };
    },
    async get(f) { return files.get(k(f)) ?? null; },
    async remove(f) { files.delete(k(f)); },
    size: () => files.size,
  };
}
