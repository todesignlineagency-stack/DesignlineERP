"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, CalendarRange, Download, FileText, Layers, Pencil, Plus, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { expenseByCategory, profitAndLoss, type ExpenseRow } from "@/lib/calc";
import { cn, fmtDate, money, todayISO } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import { Donut } from "@/components/charts";
import {
  Badge, Button, ConfirmDialog, EmptyState, Field, FormGrid, IconButton, Input, Modal, Pagination,
  Panel, PanelHead, SearchBox, Select, STATUS_TONE, TableShell, TD, TH, TR, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 12;
const METHODS = ["cash", "bank", "cheque", "online", "credit"];
const BLANK = { date: todayISO(), categoryId: "", description: "", amount: 0, method: "cash", vendorId: "", reference: "" };

function ExpensesInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [form, setForm] = useState({ ...BLANK });
  const [confirm, setConfirm] = useState<ExpenseRow | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState({ name: "", color: "#0FA8A0" });
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (params.get("new")) { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); } }, [params]);
  useEffect(() => { setPage(1); }, [q, catFilter, methodFilter, from, to]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.expenses
      .map((e) => ({
        ...e,
        category: data.expenseCategories.find((c) => c.id === e.categoryId),
        vendor: data.parties.find((p) => p.id === e.vendorId),
      }))
      .filter((e) => (catFilter === "all" ? true : e.categoryId === catFilter))
      .filter((e) => (methodFilter === "all" ? true : e.method === methodFilter))
      .filter((e) => (from ? e.date >= from : true))
      .filter((e) => (to ? e.date <= to : true))
      .filter((e) => (term ? [e.docNo, e.description, e.reference, e.vendor?.name ?? ""].some((v) => v.toLowerCase().includes(term)) : true))
      .sort((a, b) => (a.date === b.date ? b.docNo.localeCompare(a.docNo) : b.date.localeCompare(a.date)));
  }, [data, q, catFilter, methodFilter, from, to]);

  const cats = useMemo(() => (data ? expenseByCategory(data, { from: from || undefined, to: to || undefined }) : []), [data, from, to]);
  const pnl = useMemo(() => (data ? profitAndLoss(data, from || undefined, to || undefined) : null), [data, from, to]);

  if (!data || !pnl) return null;

  const total = rows.reduce((s, r) => s + r.amount, 0);
  const creditTotal = rows.filter((r) => r.method === "credit").reduce((s, r) => s + r.amount, 0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const save = async () => {
    if (Number(form.amount) <= 0) { toast({ tone: "danger", title: "Enter an amount", body: "The expense amount must be greater than zero." }); return; }
    if (!form.description.trim()) { toast({ tone: "danger", title: "Add a description", body: "Describe what this expense was for." }); return; }
    setBusy(true);
    const payload = { ...form, amount: Number(form.amount), categoryId: form.categoryId || null, vendorId: form.vendorId || null };
    if (editing) await update("expenses", { id: editing.id, ...payload }, `${editing.docNo} updated`);
    else await create("expenses", payload, form.method === "credit" ? "Expense recorded on vendor credit" : "Expense recorded");
    setBusy(false);
    setFormOpen(false);
  };

  const openEdit = (e: ExpenseRow) => {
    setEditing(e);
    setForm({ date: e.date, categoryId: e.categoryId ?? "", description: e.description, amount: e.amount, method: e.method, vendorId: e.vendorId ?? "", reference: e.reference });
    setFormOpen(true);
  };

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Cost control"
        title="Expenses"
        description="Record costs by head, choose how they were paid, and optionally bill them to a vendor account. Cash and bank expenses move the balances immediately; credit expenses raise vendor payables instead."
        actions={
          <>
            <Button variant="secondary" icon={<Layers size={15} />} onClick={() => setCatOpen(true)}>Heads</Button>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([
              { name: "expenses", rows: rows.map((r) => ({ "Doc #": r.docNo, Date: r.date, Head: r.category?.name ?? "", Description: r.description, Method: r.method, Vendor: r.vendor?.name ?? "", Amount: r.amount, Reference: r.reference })) },
              { name: "by-head", rows: cats.map((c) => ({ Head: c.name, Total: c.total })) },
            ], "dla-expenses.xlsx")}>Excel</Button>
            <Button variant="secondary" icon={<FileText size={15} />} onClick={() => exportPdf({
              filename: "dla-expense-report", title: "Expense report", company: data.settings, landscape: true,
              subtitle: from || to ? `${from ? fmtDate(from) : "start"} → ${to ? fmtDate(to) : "today"}` : undefined,
              head: ["Doc #", "Date", "Head", "Description", "Method", "Amount"],
              body: rows.map((r) => [r.docNo, fmtDate(r.date), r.category?.name ?? "—", r.description, r.method, r.amount]),
              summary: [["Entries", String(rows.length)], ["Total expenses", money(total)], ["On vendor credit", money(creditTotal)], ["Net profit", money(pnl.netProfit)]],
            })}>PDF</Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }}>Add expense</Button>
          </>
        }
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Expenses in view" value={total} tone="coral" />
        <MiniStat label="On vendor credit" value={creditTotal} tone="amber" />
        <MiniStat label="Revenue for period" value={pnl.revenue} tone="brand" />
        <MiniStat label="Net profit for period" value={pnl.netProfit} tone={pnl.netProfit >= 0 ? "emerald" : "coral"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Panel className="anim-rise">
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
            <SearchBox value={q} onChange={setQ} placeholder="Doc #, description, vendor…" className="w-full sm:w-56" />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-auto">
                <option value="all">All heads</option>
                {data.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="w-auto">
                <option value="all">All methods</option>
                {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
                <CalendarRange size={14} className="text-text-faint" />
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] outline-none" aria-label="From date" />
                <span className="text-text-faint">→</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] outline-none" aria-label="To date" />
                {from || to ? <button type="button" onClick={() => { setFrom(""); setTo(""); }} aria-label="Clear dates" className="text-text-faint hover:text-coral"><X size={13} /></button> : null}
              </span>
            </div>
          </div>

          {view.length ? (
            <>
              <TableShell>
                <thead>
                  <tr><TH>Doc #</TH><TH>Date</TH><TH>Head</TH><TH>Description</TH><TH>Method</TH><TH>Vendor</TH><TH align="right">Amount</TH><TH align="right">Actions</TH></tr>
                </thead>
                <tbody>
                  {view.map((e) => (
                    <TR key={e.id}>
                      <TD className="tnum font-semibold text-brand-700">{e.docNo}</TD>
                      <TD className="tnum whitespace-nowrap">{fmtDate(e.date)}</TD>
                      <TD>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: e.category?.color ?? "#4A6572" }} />
                          {e.category?.name ?? "Uncategorised"}
                        </span>
                      </TD>
                      <TD className="max-w-[240px] truncate">{e.description}</TD>
                      <TD><Badge tone={STATUS_TONE[e.method] ?? "neutral"}>{e.method}</Badge></TD>
                      <TD className="max-w-[150px] truncate text-text-soft">{e.vendor?.name ?? "—"}</TD>
                      <TD align="right" className="tnum font-bold text-[#9b2d1b]">{money(e.amount, { symbol: false })}</TD>
                      <TD align="right">
                        <span className="inline-flex gap-1.5">
                          <IconButton label="Edit expense" onClick={() => openEdit(e)}><Pencil size={14} /></IconButton>
                          <IconButton label="Delete expense" onClick={() => setConfirm(e)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
                        </span>
                      </TD>
                    </TR>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-paper-2/70">
                    <TD colSpan={6} className="font-bold">Total in view</TD>
                    <TD align="right" className="tnum font-bold text-[#9b2d1b]">{money(total, { symbol: false })}</TD>
                    <TD />
                  </tr>
                </tfoot>
              </TableShell>
              <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="No expenses in this view" body="Record rent, salaries, materials or delivery costs — they flow straight into the profit & loss report." icon={<Building2 size={22} />} action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }}>Add expense</Button>} />
          )}
        </Panel>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
            <PanelHead title="Spend by head" subtitle={from || to ? "Filtered range" : "All time"} icon={<Layers size={15} />} />
            <div className="px-4 py-4">
              {cats.length ? <Donut centerLabel="Expenses" slices={cats.map((c) => ({ name: c.name, value: c.total, color: c.color }))} /> : <p className="py-6 text-center text-[13px] text-text-faint">No expenses in range.</p>}
            </div>
          </Panel>
          <Panel className="anim-rise" style={{ animationDelay: "140ms" }}>
            <PanelHead title="Profit snapshot" subtitle="Revenue less expenses for the filter" icon={<Building2 size={15} />} />
            <div className="space-y-2 px-4 py-4">
              <p className="flex items-baseline justify-between"><span className="text-[12.5px] text-text-soft">Revenue</span><b className="tnum text-[15px] text-brand-700">{money(pnl.revenue)}</b></p>
              <p className="flex items-baseline justify-between"><span className="text-[12.5px] text-text-soft">Discounts given</span><b className="tnum text-[13px] text-text-soft">{money(pnl.discounts)}</b></p>
              <p className="flex items-baseline justify-between"><span className="text-[12.5px] text-text-soft">Expenses</span><b className="tnum text-[15px] text-coral">− {money(pnl.expenseTotal)}</b></p>
              <p className="mt-1 flex items-baseline justify-between border-t border-line pt-2"><span className="text-[13px] font-bold">Net profit</span><b className={cn("tnum font-display text-[19px]", pnl.netProfit >= 0 ? "text-[#0a6c47]" : "text-coral")}>{money(pnl.netProfit)}</b></p>
              <p className="text-right text-[11.5px] text-text-faint">Margin {pnl.margin.toFixed(1)}%</p>
            </div>
          </Panel>
        </div>
      </section>

      <Modal
        open={formOpen} onClose={() => setFormOpen(false)} size="md"
        title={editing ? `Edit ${editing.docNo}` : "Record an expense"}
        subtitle="Choose 'On credit' to raise a vendor payable instead of moving cash or bank."
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Record expense"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Expense head">
              <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">Uncategorised</option>
                {data.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Amount"><Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></Field>
            <Field label="Paid via">
              <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                <option value="cash">Cash in hand</option>
                <option value="bank">Bank transfer</option>
                <option value="cheque">Cheque</option>
                <option value="online">Online / card</option>
                <option value="credit">On credit (vendor payable)</option>
              </Select>
            </Field>
            <Field label="Vendor" hint="optional">
              <Select value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })}>
                <option value="">Not linked</option>
                {data.parties.filter((p) => p.type === "vendor").map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Reference" hint="optional"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Invoice / slip no" /></Field>
          </FormGrid>
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Paper, vinyl and ink stock — Sunrise Paper Mart" /></Field>
          <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5 text-[12.5px] text-text-soft">
            {form.method === "credit"
              ? <>Posts to <b className="text-text">vendor payables</b>{form.vendorId ? "" : " — select a vendor so it appears on their ledger"}.</>
              : <>Reduces <b className="text-text">{form.method === "cash" ? "cash in hand" : "bank balance"}</b> by {money(form.amount || 0)}.</>}
          </div>
        </div>
      </Modal>

      <Modal
        open={catOpen} onClose={() => setCatOpen(false)} title="Expense heads" size="sm"
        subtitle="Heads drive the expense breakdown and the profit & loss report."
        footer={<Button variant="ghost" onClick={() => setCatOpen(false)}>Done</Button>}
      >
        <div className="space-y-3">
          <ul className="divide-y divide-line-soft rounded-lg border border-line">
            {data.expenseCategories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                <span className="flex items-center gap-2 font-semibold text-text">
                  <span className="h-3 w-3 rounded-sm" style={{ background: c.color }} />{c.name}
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone="neutral">{money(data.expenses.filter((e) => e.categoryId === c.id).reduce((s, e) => s + e.amount, 0), { decimals: 0 })}</Badge>
                  <IconButton label={`Delete ${c.name}`} className="hover:border-coral hover:text-coral" onClick={() => remove("expense-categories", c.id, `${c.name} moved to Recycle Bin`)}><Trash2 size={13} /></IconButton>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} placeholder="New head name" />
            <input type="color" value={newCat.color} onChange={(e) => setNewCat({ ...newCat, color: e.target.value })} className="h-[38px] w-12 cursor-pointer rounded-lg border border-line bg-surface p-1" aria-label="Head colour" />
            <Button
              variant="primary"
              onClick={async () => {
                if (!newCat.name.trim()) return;
                await create("expense-categories", { name: newCat.name.trim(), color: newCat.color }, `Head "${newCat.name.trim()}" created`);
                setNewCat({ name: "", color: "#0FA8A0" });
              }}
            >Add</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && remove("expenses", confirm.id, `${confirm.docNo} moved to Recycle Bin`)}
        title="Move expense to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirm?.docNo}</b> — {confirm?.description} ({confirm ? money(confirm.amount) : ""}) will leave the expense report and the {confirm?.method === "credit" ? "vendor payable" : confirm?.method === "cash" ? "cash balance" : "bank balance"} will be restored. Restore it any time.</p>}
      />
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading expenses…</div>}>
      <ExpensesInner />
    </Suspense>
  );
}