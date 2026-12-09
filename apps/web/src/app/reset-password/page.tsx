"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, Input, Notice } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [error, setError] = useState("");
  const [fieldErr, setFieldErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) return setFieldErr("Passwords do not match");
    setBusy(true);
    setError("");
    setFieldErr("");
    try {
      await api("auth/reset-password", { method: "POST", body: { token, password: f.get("password") } });
      window.location.assign("/login?reset=1");
    } catch (err) {
      if (err instanceof ApiError && err.details?.password) setFieldErr(err.details.password[0] ?? "");
      else setError(errorText(err));
      setBusy(false);
    }
  }

  if (!token) return <Notice tone="danger">This reset link is incomplete. Please request a new one.</Notice>;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Notice tone="danger">{error}</Notice>}
      <Input label="New password" name="password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters, with letters and numbers." error={fieldErr} />
      <Input label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required />
      <Button type="submit" loading={busy} className="w-full">Update password</Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password" subtitle="You’ll be signed out everywhere else." footer={<Link href="/forgot-password" className="font-medium text-teal-700 hover:underline">Request a new link</Link>}>
      <Suspense><ResetForm /></Suspense>
    </AuthShell>
  );
}
