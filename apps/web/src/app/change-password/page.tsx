"use client";

import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, Input, Notice } from "@/components/ui";
import { api, authPost, errorText } from "@/lib/api";

/** Shown to accounts created with a temporary password (e.g. new admins). The API blocks everything else until this is done. */
export default function ChangePassword() {
  const [error, setError] = useState("");
  const [mismatch, setMismatch] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("next") !== f.get("confirm")) return setMismatch("Passwords do not match");
    setMismatch(""); setError(""); setBusy(true);
    try {
      await api("auth/change-password", { method: "POST", body: { currentPassword: f.get("current"), newPassword: f.get("next") } });
      await authPost("logout").catch(() => undefined); // all sessions end on password change
      window.location.assign("/login?reset=1");
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  return (
    <AuthShell title="Set a new password" subtitle="Your account was created with a temporary password. Choose your own to continue." footer={null}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Notice tone="danger">{error}</Notice>}
        <Input label="Temporary password" name="current" type="password" autoComplete="current-password" required />
        <Input label="New password" name="next" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters, with letters and numbers." required />
        <Input label="Confirm new password" name="confirm" type="password" autoComplete="new-password" error={mismatch} required />
        <Button type="submit" loading={busy} className="w-full">Update password</Button>
      </form>
    </AuthShell>
  );
}
