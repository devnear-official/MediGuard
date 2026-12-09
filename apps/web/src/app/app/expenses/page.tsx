"use client";

import { Wallet } from "lucide-react";
import { useState } from "react";
import { BarChart } from "@/components/charts";
import { CrudList, type FieldDef } from "@/components/crud";
import { Badge, Card, ErrorState, fmtDate, ListSkeleton, money, PageHeader, Select } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useMemberQuery } from "@/lib/hooks";

const CATS = [["medicine", "Medicine"], ["doctor_fee", "Doctor fee"], ["diagnostic", "Lab / diagnostic"], ["hospital", "Hospital"], ["other", "Other"]];
const FIELDS: FieldDef[] = [
  { name: "category", label: "Category", type: "select", half: true, options: CATS.map(([value, label]) => ({ value: value!, label: label! })) },
  { name: "amount", label: "Amount (BDT)", type: "number", required: true, min: 0, half: true },
  { name: "spentOn", label: "Date", type: "date", required: true, half: true },
  { name: "description", label: "What was it for?", half: true },
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Expenses() {
  const [year, setYear] = useState(new Date().getFullYear());
  const s = useMemberQuery<{ total: number; byMonth: { month: number; total: number }[]; byCategory: { category: string; total: number }[] }>("expenses-summary", { year });
  const years = Array.from({ length: 5 }, (_, i) => String(new Date().getFullYear() - i));
  return (
    <>
      <PageHeader title="Health expenses" subtitle="See what care costs your family, by month and category." actions={<div className="w-28"><Select label="Year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))} options={years.map((y) => ({ value: y, label: y }))} /></div>} />
      {s.isLoading ? <ListSkeleton rows={2} /> : s.error ? <ErrorState message={errorText(s.error)} /> : (
        <div className="mb-8 grid gap-4 md:grid-cols-[0.8fr_1.2fr]">
          <Card className="p-5"><p className="text-sm text-muted">Total in {year}</p><p className="mt-1 font-display text-4xl font-semibold text-teal-900">{money(s.data?.total ?? 0)}</p>
            {s.data?.byCategory.length ? <div className="mt-5"><BarChart data={s.data.byCategory.map((c) => ({ label: c.category.replace("_", " "), value: c.total }))} format={money} /></div> : <p className="mt-3 text-sm text-ink-soft">No expenses recorded for {year}.</p>}</Card>
          <Card className="p-5"><p className="mb-3 text-sm font-medium">By month</p>{s.data?.byMonth.length ? <BarChart data={s.data.byMonth.map((m) => ({ label: MONTHS[m.month - 1]!, value: m.total }))} format={money} /> : <p className="text-sm text-ink-soft">Monthly totals will appear here.</p>}</Card>
        </div>
      )}
      <h2 className="mb-3 font-display text-xl font-semibold text-teal-900">All expenses</h2>
      <CrudList resource="expenses" noun="expense" icon={<Wallet className="size-6" />} fields={FIELDS} defaults={{ category: "medicine" }} emptyBody="Log medicine, doctor, lab and hospital costs to see where the money goes."
        render={(e) => (<div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{money(e.amount, e.currency)}</p><p className="text-xs text-muted">{fmtDate(e.spentOn)}{e.description ? ` · ${e.description}` : ""}</p></div><Badge tone="teal">{e.category.replace("_", " ")}</Badge></div>)} />
    </>
  );
}
