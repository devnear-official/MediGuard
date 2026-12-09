"use client";

import { CalendarDays, HelpCircle } from "lucide-react";
import { useState } from "react";
import { CrudList, type FieldDef } from "@/components/crud";
import { Badge, fmtDate, PageHeader, Tabs, type Tone } from "@/components/ui";

const FIELDS: FieldDef[] = [
  { name: "doctorName", label: "Doctor", required: true, half: true },
  { name: "specialty", label: "Specialty", half: true },
  { name: "scheduledAt", label: "Date & time", type: "datetime", required: true, half: true },
  { name: "facilityName", label: "Hospital / clinic", half: true },
  { name: "reason", label: "Reason for visit" },
  { name: "questions", label: "Questions to ask the doctor", type: "lines", hint: "One per line — you’ll have them ready at the visit." },
  { name: "notes", label: "Notes", type: "textarea" },
  { name: "status", label: "Status", type: "select", half: true, options: [{ value: "scheduled", label: "Scheduled" }, { value: "completed", label: "Completed" }, { value: "cancelled", label: "Cancelled" }, { value: "missed", label: "Missed" }] },
  { name: "reminderMinutesBefore", label: "Remind me (minutes before)", type: "number", half: true, min: 0, max: 10080, hint: "Saved for upcoming reminder support." },
];
const TONE: Record<string, Tone> = { scheduled: "info", completed: "ok", cancelled: "neutral", missed: "danger" };

export default function Appointments() {
  const [status, setStatus] = useState<"scheduled" | "completed" | "all">("scheduled");
  return (
    <>
      <PageHeader title="Appointments" subtitle="Plan visits, prepare questions, and keep a record of every consultation." />
      <Tabs value={status} onChange={setStatus} tabs={[{ id: "scheduled", label: "Upcoming" }, { id: "completed", label: "Completed" }, { id: "all", label: "All" }]} />
      <CrudList
        key={status} resource="appointments" noun="appointment" icon={<CalendarDays className="size-6" />} fields={FIELDS}
        query={{ status: status === "all" ? undefined : status }}
        emptyBody="Add an appointment to get ready for the visit and keep your history together."
        render={(a) => (
          <>
            <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{a.doctorName}</p>{a.specialty && <span className="text-xs text-muted">{a.specialty}</span>}<Badge tone={TONE[a.status]}>{a.status}</Badge></div>
            <p className="mt-0.5 text-sm text-ink-soft">{fmtDate(a.scheduledAt, true)}{a.facilityName ? ` · ${a.facilityName}` : ""}</p>
            {a.reason && <p className="mt-1 text-sm">{a.reason}</p>}
            {a.questions?.length > 0 && (
              <div className="mt-2 rounded-xl bg-teal-50 p-3 text-sm"><p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-teal-800"><HelpCircle className="size-3.5" />Questions for the doctor</p><ul className="list-inside list-disc space-y-0.5 text-ink-soft">{a.questions.map((q: string, i: number) => <li key={i}>{q}</li>)}</ul></div>
            )}
          </>
        )}
      />
    </>
  );
}
