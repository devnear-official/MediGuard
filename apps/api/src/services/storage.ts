import { v2 as cloudinary } from "cloudinary";
import type { Config } from "../config";
import { HttpError } from "../lib/errors";

/**
 * All uploads (prescriptions, reports, PDFs, images) live in Cloudinary. MongoDB stores only the
 * reference + metadata (StoredFile). Assets are uploaded with delivery type "authenticated", so a
 * Cloudinary URL on its own is NOT publicly readable; the API checks access, then reads the asset
 * with a short-lived signed URL and streams it to the caller.
 */
export interface StoredFile {
  publicId: string;
  resourceType: "image" | "raw";
  url: string; // Cloudinary reference URL (not publicly readable — authenticated type)
  mimeType: AllowedMime;
  size: number;
  format?: string;
}

export interface Storage {
  put(bytes: Buffer, mime: AllowedMime, folder: string): Promise<StoredFile>;
  get(file: Pick<StoredFile, "publicId" | "resourceType">): Promise<Buffer | null>;
  remove(file: Pick<StoredFile, "publicId" | "resourceType">): Promise<void>;
}

export type AllowedMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Detects the real type from magic bytes — the client-declared Content-Type is never trusted. */
export function sniffMime(b: Buffer): AllowedMime | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (b.length > 5 && b.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

export const storageConfigured = (c: Config) => !!(c.CLOUDINARY_CLOUD_NAME && c.CLOUDINARY_API_KEY && c.CLOUDINARY_API_SECRET);

/** Returned when Cloudinary credentials are missing: every call fails with a clear 503 (never silently local). */
export function unconfiguredStorage(): Storage {
  const fail = () => {
    throw new HttpError(503, "storage_not_configured", "File storage is not configured. Set the CLOUDINARY_* variables.");
  };
  return { put: async () => fail(), get: async () => fail(), remove: async () => fail() };
}

export function cloudinaryStorage(c: Config): Storage {
  cloudinary.config({ cloud_name: c.CLOUDINARY_CLOUD_NAME, api_key: c.CLOUDINARY_API_KEY, api_secret: c.CLOUDINARY_API_SECRET, secure: true });
  return {
    async put(bytes, mime, folder) {
      const resourceType = mime === "application/pdf" ? "raw" : "image";
      const res = await new Promise<any>((resolve, reject) => {
        cloudinary.uploader
          .upload_stream({ folder: `${c.CLOUDINARY_FOLDER}/${folder}`, resource_type: resourceType, type: "authenticated", overwrite: false, use_filename: false }, (err, r) => (err || !r ? reject(err ?? new Error("upload failed")) : resolve(r)))
          .end(bytes);
      });
      return { publicId: res.public_id, resourceType, url: res.secure_url, mimeType: mime, size: bytes.length, format: res.format };
    },
    async get(file) {
      const url = cloudinary.url(file.publicId, { resource_type: file.resourceType, type: "authenticated", sign_url: true, secure: true, expires_at: Math.floor(Date.now() / 1000) + 120 } as any);
      const r = await fetch(url);
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    },
    async remove(file) {
      await cloudinary.uploader.destroy(file.publicId, { resource_type: file.resourceType, type: "authenticated", invalidate: true });
    },
  };
}

export function createStorage(c: Config): Storage {
  return storageConfigured(c) ? cloudinaryStorage(c) : unconfiguredStorage();
}
