"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, Input, Notice } from "@/components/ui";
import { authPost, errorText } from "@/lib/api";
import { safeNext } from "@/lib/nav";


function LoginForm() {
  const params = useSearchParams();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { user } = await authPost<{ user: { roles: string[]; mustChangePassword: boolean } }>("login", { email: f.get("email"), password: f.get("password") });
      const staff = user.roles.some((r) => r === "super_admin" || r === "admin");
      window.location.assign(user.mustChangePassword ? "/change-password" : staff ? "/admin" : safeNext(params.get("next")));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {params.get("reset") && <Notice tone="ok">Your password was updated. Please sign in.</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      <Input label="Email" name="email" type="email" autoComplete="email" required autoFocus />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required />
      <div className="text-right text-sm"><Link href="/forgot-password" className="font-medium text-teal-700 hover:underline">Forgot password?</Link></div>
      <Button type="submit" loading={busy} className="w-full">Sign in</Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your family’s health space." footer={<>New to MediBox? <Link href="/register" className="font-medium text-teal-700 hover:underline">Create an account</Link></>}>
      <Suspense><LoginForm /></Suspense>
    </AuthShell>
  );
}
