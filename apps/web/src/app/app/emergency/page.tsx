"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { AlertTriangle, Copy, Link2Off, Plus, Printer, QrCode, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, ListSkeleton, Notice, PageHeader, Textarea, useToast } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useMemberMutation, useMemberQuery, useMembers } from "@/lib/hooks";

type Show = { bloodGroup: boolean; allergies: boolean; conditions: boolean; medications: boolean; contacts: boolean };
interface Emergency { enabled: boolean; hasLink: boolean; show: Show; contacts: { name: string; relationship?: string; phone: string }[]; note: string | null }
const SHOW_LABELS: [keyof Show, string, string][] = [
  ["bloodGroup", "Blood group", ""], ["allergies", "Allergies", ""], ["conditions", "Active medical conditions", ""],
  ["medications", "Current medicines", "Off by default — turn on only if you want responders to see it."], ["contacts", "Emergency contacts", ""],
];

export default function EmergencyPage() {
  const { current, canEdit, isOwner } = useMembers();
  const toast = useToast();
  const q = useMemberQuery<{ emergency: Emergency }>("emergency");
  const save = useMemberMutation("emergency", { method: "PUT", success: "Emergency details saved" });
  const link = useMemberMutation<unknown, { url: string }>("emergency/link", { success: "New link created" });
  const off = useMemberMutation("emergency/link", { method: "DELETE", success: "Link turned off" });
  const [show, setShow] = useState<Show | null>(null);
  const [contacts, setContacts] = useState<Emergency["contacts"]>([]);
  const [note, setNote] = useState("");
  const [newLink, setNewLink] = useState<{ url: string; qr: string } | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  const e = q.data?.emergency;
  useEffect(() => { if (e) { setShow(e.show); setContacts(e.contacts); setNote(e.note ?? ""); } }, [e]);
  useEffect(() => { setNewLink(null); }, [current?.id]);

  async function createLink() {
    setConfirmRotate(false);
    link.mutate({}, { onSuccess: async (r) => setNewLink({ url: r.url, qr: await QRCode.toDataURL(r.url, { width: 320, margin: 2, errorCorrectionLevel: "M" }) }) });
  }

  if (q.isLoading || !show) return <><PageHeader title="Emergency ID" /><ListSkeleton rows={3} /></>;
  if (q.error) return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;

  return (
    <>
      <PageHeader title="Emergency ID" subtitle={current ? `A private page with the details responders need most for ${current.fullName}.` : undefined} />
      <div className="mb-6"><Notice tone="warn" title="You are in control">Nothing is visible to anyone until you create a link. Only the details you tick below appear, and you can turn the link off or replace it at any time. Anyone with the link or QR code can see those details without signing in.</Notice></div>
      {!current?.bloodGroup && <div className="mb-6"><Notice tone="info">No blood group is saved for this person. <Link href="/app/family" className="font-medium underline">Add it in Family</Link> so it can appear here.</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="font-semibold">What to show</h2>
            <ul className="mt-3 space-y-3">{SHOW_LABELS.map(([k, label, hint]) => (
              <li key={k}><label className="flex items-start gap-3"><input type="checkbox" disabled={!canEdit} checked={show[k]} onChange={(ev) => setShow({ ...show, [k]: ev.target.checked })} className="mt-1 size-4 accent-teal-600" /><span className="text-sm"><span className="font-medium">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span></label></li>
            ))}</ul>
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold">Emergency contacts <span className="font-normal text-muted">(up to 5)</span></h2>
            <ul className="mt-3 space-y-3">{contacts.map((c, i) => (
              <li key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <input aria-label="Contact name" placeholder="Name" value={c.name} disabled={!canEdit} onChange={(ev) => setContacts(contacts.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)))} className="rounded-lg border border-line px-3 py-2 text-sm" />
                <input aria-label="Relationship" placeholder="Relationship" value={c.relationship ?? ""} disabled={!canEdit} onChange={(ev) => setContacts(contacts.map((x, j) => (j === i ? { ...x, relationship: ev.target.value } : x)))} className="rounded-lg border border-line px-3 py-2 text-sm" />
                <input aria-label="Phone" placeholder="+8801…" inputMode="tel" value={c.phone} disabled={!canEdit} onChange={(ev) => setContacts(contacts.map((x, j) => (j === i ? { ...x, phone: ev.target.value } : x)))} className="col-span-2 rounded-lg border border-line px-3 py-2 text-sm sm:col-span-1" />
                {canEdit && <button type="button" aria-label="Remove contact" onClick={() => setContacts(contacts.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
              </li>
            ))}</ul>
            {canEdit && contacts.length < 5 && <Button variant="secondary" size="sm" className="mt-3" onClick={() => setContacts([...contacts, { name: "", phone: "" }])}><Plus className="size-4" />Add contact</Button>}
            <div className="mt-5"><Textarea label="Note for responders" value={note} disabled={!canEdit} maxLength={500} onChange={(ev) => setNote(ev.target.value)} hint="e.g. uses an inhaler, has a pacemaker" /></div>
            {save.error && <div className="mt-3"><Notice tone="danger">{errorText(save.error)}</Notice></div>}
            {canEdit && <Button className="mt-4" loading={save.isPending} onClick={() => save.mutate({ body: { show, contacts: contacts.filter((c) => c.name.trim() || c.phone.trim()), note } })}>Save details</Button>}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Shareable link</h2><Badge tone={e?.hasLink ? "ok" : "neutral"}>{e?.hasLink ? "On" : "Off"}</Badge></div>
            {!isOwner ? <p className="mt-3 text-sm text-ink-soft">Only the owner of this profile can create or change the link.</p> : (
              <>
                {newLink ? (
                  <div className="mt-4 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={newLink.qr} alt="QR code for the emergency page" className="mx-auto size-56 rounded-xl border border-line" />
                    <p className="mt-3 break-all rounded-lg bg-paper p-2 text-xs">{newLink.url}</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2 no-print">
                      <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(newLink.url).then(() => toast("Link copied"), () => toast("Couldn’t copy — select the link manually", "danger")); }}><Copy className="size-4" />Copy</Button>
                      <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="size-4" />Print</Button>
                    </div>
                    <div className="mt-4 text-left"><Notice tone="warn">Save or print this now. For your safety the link is shown only once; if you lose it, create a new one (the old one stops working).</Notice></div>
                  </div>
                ) : e?.hasLink ? (
                  <div className="mt-3"><Notice tone="ok">A link is active. For security it can’t be shown again — create a new one to get a fresh QR code.</Notice></div>
                ) : <div className="mt-3 flex items-center gap-3 text-sm text-ink-soft"><QrCode className="size-8 text-teal-600" aria-hidden />No link yet. Create one to get a QR code.</div>}
                <div className="mt-4 flex flex-wrap gap-2 no-print">
                  <Button loading={link.isPending} onClick={() => (e?.hasLink ? setConfirmRotate(true) : void createLink())}>{e?.hasLink ? "Replace link" : "Create link & QR"}</Button>
                  {e?.hasLink && <Button variant="secondary" onClick={() => setConfirmOff(true)}><Link2Off className="size-4" />Turn off</Button>}
                </div>
              </>
            )}
          </Card>
          <Card className="flex gap-3 p-4 text-sm text-ink-soft"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden /><p>This information is entered by you and is not verified by MediBox or any doctor. Keep it up to date.</p></Card>
        </div>
      </div>

      <ConfirmDialog open={confirmRotate} title="Replace the link?" body="The current link and any printed QR codes will stop working immediately." confirmLabel="Replace link" onClose={() => setConfirmRotate(false)} onConfirm={() => void createLink()} />
      <ConfirmDialog open={confirmOff} title="Turn off the link?" body="Nobody will be able to open the emergency page until you create a new link." confirmLabel="Turn off" busy={off.isPending} onClose={() => setConfirmOff(false)} onConfirm={() => off.mutate({}, { onSuccess: () => { setConfirmOff(false); setNewLink(null); } })} />
    </>
  );
}
