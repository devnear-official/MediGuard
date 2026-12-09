"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, Input, Notice } from "@/components/ui";
import { ApiError, authPost, errorText } from "@/lib/api";

export default function RegisterPage() {
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) return setFields({ confirm: ["Passwords do not match"] });
    if (!f.get("terms")) return setError("Please accept the Terms and Privacy Policy to continue.");
    setBusy(true);
    setError("");
    setFields({});
    try {
      await authPost("register", { fullName: f.get("fullName"), email: f.get("email"), password: f.get("password"), preferredLanguage: "en" });
      window.location.assign("/app?welcome=1");
    } catch (err) {
      if (err instanceof ApiError && err.details) setFields(err.details);
      setError(errorText(err));
      setBusy(false);
    }
  }
  const fe = (k: string) => fields[k]?.[0];

  return (
    <AuthShell title="Create your account" subtitle="It takes a minute. You can add your family afterwards." footer={<>Already have an account? <Link href="/login" className="font-medium text-teal-700 hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Notice tone="danger">{error}</Notice>}
        <Input label="Your name" name="fullName" autoComplete="name" required error={fe("fullName")} />
        <Input label="Email" name="email" type="email" autoComplete="email" required error={fe("email")} />
        <Input label="Password" name="password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters, with letters and numbers." error={fe("password")} />
        <Input label="Confirm password" name="confirm" type="password" autoComplete="new-password" required error={fe("confirm")} />
        <label className="flex items-start gap-2.5 text-sm text-ink-soft">
          <input type="checkbox" name="terms" className="mt-0.5 size-4 accent-teal-600" />
          <span>I agree to the <Link href="/terms" className="text-teal-700 underline">Terms</Link> and <Link href="/privacy" className="text-teal-700 underline">Privacy Policy</Link>.</span>
        </label>
        <Button type="submit" loading={busy} className="w-full">Create account</Button>
      </form>
    </AuthShell>
  );
}
