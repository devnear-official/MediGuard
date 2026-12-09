"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, Input, Notice } from "@/components/ui";
import { api, errorText } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("auth/forgot-password", { method: "POST", body: { email: new FormData(e.currentTarget).get("email") } });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we’ll send a reset link if an account exists." footer={<Link href="/login" className="font-medium text-teal-700 hover:underline">Back to sign in</Link>}>
      {sent ? (
        <Notice tone="ok" title="Check your inbox">If an account exists for that email, a reset link is on its way. The link expires in 1 hour.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <Notice tone="danger">{error}</Notice>}
          <Input label="Email" name="email" type="email" autoComplete="email" required autoFocus />
          <Button type="submit" loading={busy} className="w-full">Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
