"use client";

import { Activity, ShieldAlert, Stethoscope } from "lucide-react";
import { useState } from "react";
import { CrudList, type FieldDef } from "@/components/crud";
import { Badge, fmtDate, money, PageHeader, Tabs, type Tone } from "@/components/ui";

const opt = (xs: string[]) => xs.map((x) => ({ value: x, label: x.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) }));
const SEV: Record<string, Tone> = { mild: "neutral", moderate: "warn", severe: "danger", life_threatening: "danger" };

const ALLERGY: FieldDef[] = [
  { name: "allergen", label: "Allergen", required: true, half: true, placeholder: "e.g. Penicillin, peanuts" },
  { name: "allergenType", label: "Type", type: "select", half: true, options: opt(["drug", "food", "environmental", "other"]) },
  { name: "severity", label: "Severity", type: "select", half: true, options: opt(["mild", "moderate", "severe", "life_threatening"]) },
  { name: "notedDate", label: "Noted on", type: "date", half: true },
  { name: "reaction", label: "Reaction", hint: "e.g. rash, swelling, difficulty breathing" },
];
const CONDITION: FieldDef[] = [
  { name: "name", label: "Condition", required: true },
  { name: "kind", label: "Type", type: "select", half: true, options: opt(["chronic", "past_illness", "surgery", "injury", "other"]) },
  { name: "isActive", label: "Currently active", type: "checkbox", half: true },
  { name: "diagnosedDate", label: "Diagnosed on", type: "date", half: true },
  { name: "resolvedDate", label: "Resolved on", type: "date", half: true },
  { name: "notes", label: "Notes", type: "textarea" },
];
const VISIT: FieldDef[] = [
  { name: "doctorName", label: "Doctor", required: true, half: true },
  { name: "specialty", label: "Specialty", half: true },
  { name: "visitDate", label: "Visit date", type: "date", required: true, half: true },
  { name: "facilityName", label: "Hospital / clinic", half: true },
  { name: "reason", label: "Reason" },
  { name: "notes", label: "What the doctor said / notes", type: "textarea" },
  { name: "followUpDate", label: "Follow-up date", type: "date", half: true },
  { name: "fee", label: "Fee paid (BDT)", type: "number", half: true, min: 0 },
];

export default function Medical() {
  const [tab, setTab] = useState<"allergies" | "conditions" | "visits">("allergies");
  return (
    <>
      <PageHeader title="Medical profile" subtitle="Allergies, conditions and doctor visits — the essentials any clinician will ask about." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "allergies", label: "Allergies" }, { id: "conditions", label: "Conditions" }, { id: "visits", label: "Doctor visits" }]} />
      {tab === "allergies" && (
        <CrudList key="a" resource="allergies" noun="allergy" icon={<ShieldAlert className="size-6" />} fields={ALLERGY} emptyBody="Record known allergies so they’re never forgotten — especially drug allergies."
          render={(a) => (<><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{a.allergen}</p><Badge tone={SEV[a.severity]}>{a.severity.replace("_", " ")}</Badge><Badge>{a.allergenType}</Badge></div>{a.reaction && <p className="mt-1 text-sm text-ink-soft">Reaction: {a.reaction}</p>}</>)} />
      )}
      {tab === "conditions" && (
        <CrudList key="c" resource="conditions" noun="condition" icon={<Activity className="size-6" />} fields={CONDITION} defaults={{ isActive: true }} emptyBody="Add chronic conditions, past illnesses, surgeries or injuries."
          render={(c) => (<><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{c.name}</p><Badge tone={c.isActive ? "info" : "neutral"}>{c.isActive ? "Active" : "Resolved"}</Badge><Badge>{c.kind.replace("_", " ")}</Badge></div><p className="mt-0.5 text-xs text-muted">{c.diagnosedDate ? `Diagnosed ${fmtDate(c.diagnosedDate)}` : ""}{c.resolvedDate ? ` · Resolved ${fmtDate(c.resolvedDate)}` : ""}</p>{c.notes && <p className="mt-1 text-sm text-ink-soft">{c.notes}</p>}</>)} />
      )}
      {tab === "visits" && (
        <CrudList key="v" resource="visits" noun="visit" icon={<Stethoscope className="size-6" />} fields={VISIT} emptyBody="Keep a history of doctor visits, what was said and when to follow up."
          render={(v) => (<><p className="font-medium">{v.doctorName}{v.specialty ? <span className="font-normal text-muted"> · {v.specialty}</span> : null}</p><p className="text-sm text-ink-soft">{fmtDate(v.visitDate)}{v.facilityName ? ` · ${v.facilityName}` : ""}{v.fee != null ? ` · ${money(v.fee)}` : ""}</p>{v.reason && <p className="mt-1 text-sm">{v.reason}</p>}{v.notes && <p className="mt-1 text-sm text-ink-soft">{v.notes}</p>}{v.followUpDate && <p className="mt-1 text-xs font-medium text-teal-700">Follow-up: {fmtDate(v.followUpDate)}</p>}</>)} />
      )}
    </>
  );
}
