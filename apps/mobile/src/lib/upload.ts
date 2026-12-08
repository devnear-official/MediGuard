import { isAllowedRecordMime, MAX_RECORD_BYTES, recordObjectPath, STORAGE_BUCKETS } from "@medibox/shared";
import * as Crypto from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "./supabase";

export interface PickedFile {
  uri: string;
  mimeType: string;
  name: string;
  size: number;
}

/**
 * Images are resized to max 1800 px and re-encoded as JPEG (≈70–85% smaller) — still sharp enough
 * for OCR, and much cheaper on mobile data.
 */
async function compressImage(uri: string): Promise<PickedFile> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: 1800 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.72, format: SaveFormat.JPEG });
  const f = new File(out.uri);
  return { uri: out.uri, mimeType: "image/jpeg", name: `${Crypto.randomUUID()}.jpg`, size: f.size ?? 0 };
}

export class PickError extends Error {
  constructor(public code: "permission" | "type" | "size") {
    super(code);
  }
}

export async function pickImage(source: "camera" | "library"): Promise<PickedFile | null> {
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new PickError("permission");
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.9, allowsEditing: false, exif: false };
  const res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets[0]) return null;
  const file = await compressImage(res.assets[0].uri);
  if (file.size > MAX_RECORD_BYTES) throw new PickError("size");
  return file;
}

export async function pickPdf(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["application/pdf"], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  const mime = a.mimeType ?? "application/pdf";
  if (!isAllowedRecordMime(mime)) throw new PickError("type");
  if ((a.size ?? 0) > MAX_RECORD_BYTES) throw new PickError("size");
  return { uri: a.uri, mimeType: mime, name: a.name, size: a.size ?? 0 };
}

/** Uploads to the private bucket under {member}/{uuid}.{ext}. Storage RLS checks the member folder. */
export async function uploadRecordFile(familyMemberId: string, file: PickedFile): Promise<string> {
  const path = recordObjectPath(familyMemberId, Crypto.randomUUID(), file.mimeType);
  const bytes = await new File(file.uri).arrayBuffer();
  const { error } = await supabase.storage
    .from(STORAGE_BUCKETS.medicalRecords)
    .upload(path, bytes, { contentType: file.mimeType, upsert: false, cacheControl: "3600" });
  if (error) throw error;
  return path;
}

export async function signedUrl(path: string, seconds = 300): Promise<string> {
  const { data, error } = await supabase.storage.from(STORAGE_BUCKETS.medicalRecords).createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error("sign_failed");
  return data.signedUrl;
}
