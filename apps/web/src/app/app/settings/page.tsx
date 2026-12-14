"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Card, ConfirmDialog, ErrorState, Input, ListSkeleton, Modal, Notice, PageHeader, Select, useToast } from "@/components/ui";
import { ApiError, api, authPost, errorText } from "@/lib/api";

interface User { fullName: string; email: string; phone: string | null; preferredLanguage: "bn" | "en"; timezone: string }

export default function Settings() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ user: User }>("auth/me") });
  const profile = useMutation({
    mutationFn: (b: Record<string, unknown>) => api("auth/me", { method: "PATCH", body: b }),
    onSuccess: () => { toast("Profile saved"); void qc.invalidateQueries({ queryKey: ["me"] }); },
  });
  const pw = useMutation({
    mutationFn: (b: Record<string, unknown>) => api("auth/change-password", { method: "POST", body: b }),
    // Changing the password ends every session, including this one.
    onSuccess: async () => { await authPost("logout").catch(() => undefined); window.location.assign("/login?reset=1"); },
  });
  const del = useMutation({
    mutationFn: (password: string) => api("account/delete", { method: "POST", body: { password } }),
    onSuccess: async () => { await authPost("logout").catch(() => undefined); window.location.assign("/"); },
  });
  const consent = useQuery({ queryKey: ["ai-consent"], queryFn: () => api<{ granted: boolean; version: string }>("auth/consents/ai-processing") });
  const setConsent = useMutation({
    mutationFn: (granted: boolean) => api("auth/consents/ai-processing", { method: "PUT", body: { granted, version: consent.data!.version } }),
    onSuccess: (_d, granted) => { toast(granted ? "AI assistance allowed" : "AI assistance turned off"); void qc.invalidateQueries({ queryKey: ["ai-consent"] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  const [exporting, setExporting] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [pwMismatch, setPwMismatch] = useState("");

  async function exportData() {
    setExporting(true);
    try {
      const data = await api("account/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: "medibox-export.json" });
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast(errorText(e), "danger"); }
    setExporting(false);
  }

  if (me.isLoading) return <><PageHeader title="Settings" /><ListSkeleton rows={3} /></>;
  if (me.error || !me.data) return <ErrorState message={errorText(me.error)} onRetry={() => void me.refetch()} />;
  const u = me.data.user;
  const pe = (m: typeof profile) => (m.error instanceof ApiError ? m.error.details : undefined);

  return (
    <>
      <PageHeader title="Settings" subtitle="Your account, security and data." />
      <div className="max-w-2xl space-y-6">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Profile</h2>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const phone = String(f.get("phone") ?? "").trim(); profile.mutate({ fullName: f.get("fullName"), phone: phone || null, preferredLanguage: f.get("preferredLanguage") }); }}>
            {profile.error && <Notice tone="danger">{errorText(profile.error)}</Notice>}
            <Input label="Your name" name="fullName" defaultValue={u.fullName} error={pe(profile)?.fullName?.[0]} />
            <Input label="Email" value={u.email} disabled readOnly hint="Email can’t be changed yet." />
            <Input label="Phone" name="phone" type="tel" defaultValue={u.phone ?? ""} placeholder="+8801XXXXXXXXX" hint="International format, starting with +" error={pe(profile)?.phone?.[0]} />
            <Select label="Preferred language" name="preferredLanguage" defaultValue={u.preferredLanguage} hint="The website is currently English only; this is saved for the mobile app." options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }]} />
            <Button type="submit" loading={profile.isPending}>Save profile</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Change password</h2>
          <p className="mb-4 text-sm text-ink-soft">You’ll be signed out on all devices afterwards.</p>
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (f.get("next") !== f.get("confirm")) return setPwMismatch("Passwords do not match"); setPwMismatch(""); pw.mutate({ currentPassword: f.get("current"), newPassword: f.get("next") }); }}>
            {pw.error && <Notice tone="danger">{errorText(pw.error)}</Notice>}
            <Input label="Current password" name="current" type="password" autoComplete="current-password" required />
            <Input label="New password" name="next" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters, with letters and numbers." error={pe(pw as any)?.newPassword?.[0]} />
            <Input label="Confirm new password" name="confirm" type="password" autoComplete="new-password" error={pwMismatch} />
            <Button type="submit" loading={pw.isPending}>Update password</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-teal-600" aria-hidden />AI assistance for prescription reading</h2>
          <p className="mb-3 text-sm text-ink-soft">MediBox reads prescriptions with its own reader on our servers. If you allow it, and the administrator has switched it on, an <strong>AI second reader (Anthropic Claude or Google Gemini)</strong> can also read your prescription, including handwriting, and fill in the form for you to check. You always check and confirm every medicine yourself.</p>
          <ul className="mb-4 list-inside list-disc space-y-1 text-sm text-ink-soft">
            <li>If you allow it, the <strong>prescription image</strong> (and the text MediBox read from it) is sent to Anthropic or Google (whichever the administrator has set up) to be read. It may contain names, doctors, diagnoses and medicines.</li>
            <li>It is sent only for scans you upload while this is on, and only when the reading looks uncertain (or always, if the administrator chose full checking).</li>
            <li>Turn it off any time. Scans already processed are not recalled. Without it, scanning works the same, with MediBox’s own reader only.</li>
            <li>That company’s handling of the data is governed by its terms for the API plan in use; check them before you agree.</li>
          </ul>
          {consent.isLoading ? <ListSkeleton rows={1} /> : consent.data && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-4 text-sm font-medium">
              <input type="checkbox" className="size-5 accent-teal-600" checked={consent.data.granted} disabled={setConsent.isPending} onChange={(e) => setConsent.mutate(e.target.checked)} />
              I allow my prescription images to be sent to the AI reader (Claude or Gemini) for reading assistance
            </label>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Your data</h2>
          <p className="mb-4 text-sm text-ink-soft">Download a copy of your profile, family members and all health information you own, as a JSON file. Uploaded files are not included in the export.</p>
          <Button variant="secondary" loading={exporting} onClick={exportData}><Download className="size-4" />Export my data</Button>
        </Card>

        <Card className="border-danger/30 p-5">
          <h2 className="mb-1 font-semibold text-danger">Delete account</h2>
          <p className="mb-4 text-sm text-ink-soft">Permanently deletes your account, every family profile you own, and all their records and files. This cannot be undone.</p>
          <Button variant="danger" onClick={() => { setConfirmDel(true); del.reset(); }}><Trash2 className="size-4" />Delete my account</Button>
        </Card>
      </div>

      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title="Delete your account?">
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); del.mutate(String(new FormData(e.currentTarget).get("password") ?? "")); }}>
          <Notice tone="danger">Everything will be permanently erased. Consider exporting your data first.</Notice>
          {del.error && <Notice tone="danger">{errorText(del.error)}</Notice>}
          <Input label="Enter your password to confirm" name="password" type="password" autoComplete="current-password" required />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setConfirmDel(false)}>Cancel</Button><Button type="submit" variant="danger" loading={del.isPending}>Delete everything</Button></div>
        </form>
      </Modal>
    </>
  );
}
