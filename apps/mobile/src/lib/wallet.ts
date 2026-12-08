import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_BUCKETS } from "@medibox/shared";
import { Directory, File, Paths } from "expo-file-system";
import { supabase } from "./supabase";

/**
 * Offline health wallet: selected records are downloaded into the app's private document
 * directory (sandboxed; encrypted at rest by the OS on modern Android/iOS). Metadata is kept in
 * AsyncStorage. Cleared on sign-out.
 */
const INDEX_KEY = "medibox-wallet-index";
const dir = () => new Directory(Paths.document, "wallet");

export interface WalletItem {
  recordId: string;
  title: string;
  recordType: string;
  recordDate: string;
  memberName: string;
  mimeType: string;
  uri: string;
  savedAt: string;
}

export async function listWallet(): Promise<WalletItem[]> {
  const raw = await AsyncStorage.getItem(INDEX_KEY);
  const items: WalletItem[] = raw ? JSON.parse(raw) : [];
  return items.filter((i) => new File(i.uri).exists);
}

async function writeIndex(items: WalletItem[]) {
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(items));
}

export async function saveToWallet(record: {
  id: string; title: string; record_type: string; record_date: string; storage_path: string; mime_type: string; memberName: string;
}): Promise<WalletItem> {
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const { data, error } = await supabase.storage.from(STORAGE_BUCKETS.medicalRecords).createSignedUrl(record.storage_path, 120);
  if (error || !data) throw error ?? new Error("sign_failed");
  const ext = record.mime_type === "application/pdf" ? "pdf" : record.mime_type.split("/")[1] ?? "jpg";
  const target = new File(d, `${record.id}.${ext}`);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(data.signedUrl, target);
  const item: WalletItem = {
    recordId: record.id, title: record.title, recordType: record.record_type, recordDate: record.record_date,
    memberName: record.memberName, mimeType: record.mime_type, uri: file.uri, savedAt: new Date().toISOString(),
  };
  const items = (await listWallet()).filter((i) => i.recordId !== record.id);
  await writeIndex([item, ...items]);
  return item;
}

export async function removeFromWallet(recordId: string): Promise<void> {
  const items = await listWallet();
  const item = items.find((i) => i.recordId === recordId);
  if (item) {
    const f = new File(item.uri);
    if (f.exists) f.delete();
  }
  await writeIndex(items.filter((i) => i.recordId !== recordId));
}

export async function clearWallet(): Promise<void> {
  const d = dir();
  if (d.exists) d.delete();
  await AsyncStorage.removeItem(INDEX_KEY);
}
