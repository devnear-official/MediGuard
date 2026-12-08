import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import type { ActionResult } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";

async function signIn(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  "use server";
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { ok: false, message: "Enter your email and password." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { ok: false, message: "Incorrect email or password." };
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
  if (!roles?.length) {
    await supabase.auth.signOut();
    return { ok: false, message: "This account does not have staff access." };
  }
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-700 p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <p className="text-sm font-semibold text-teal-700">MediBox</p>
        <h1 className="mb-6 text-2xl font-bold">Staff sign in</h1>
        {error === "not_staff" ? <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">This account does not have staff access.</p> : null}
        <ActionForm action={signIn} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <SubmitButton>Sign in</SubmitButton>
        </ActionForm>
        <p className="mt-6 text-xs text-ink-500">Access is logged. Staff roles never grant access to patients&apos; medical records.</p>
      </div>
    </main>
  );
}
