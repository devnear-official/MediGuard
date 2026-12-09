"use client";

import { Upload } from "lucide-react";
import { useId, useState } from "react";

export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** Returns an error message if the file is not acceptable. (The server re-checks the real file type.) */
export function validateFile(f: File | null | undefined): string | null {
  if (!f) return null;
  if (!ACCEPT.split(",").includes(f.type)) return "Please choose a JPEG, PNG, WebP or PDF file.";
  if (f.size > MAX_BYTES) return "That file is larger than 10 MB.";
  return null;
}

export function FileInput({ onChange, error }: { onChange: (f: File | null) => void; error?: string | null }) {
  const id = useId();
  const [name, setName] = useState("");
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">Photo or PDF <span className="font-normal text-muted">(optional, up to 10 MB)</span></label>
      <label htmlFor={id} className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line bg-paper/60 px-4 text-center text-sm text-ink-soft transition hover:border-teal-300 hover:bg-teal-50">
        <Upload className="size-5 text-teal-600" aria-hidden />
        {name ? <span className="font-medium text-ink">{name}</span> : <span>Tap to choose a file or take a photo</span>}
      </label>
      <input id={id} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { const f = e.target.files?.[0] ?? null; setName(f?.name ?? ""); onChange(f); }} />
      {error && <p role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
