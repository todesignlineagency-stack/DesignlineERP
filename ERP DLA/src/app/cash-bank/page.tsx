"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeftRight, Banknote, CalendarRange, Download, FileText, Landmark, Pencil, Plus, Trash2, Wallet, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { cashBankBalances, cashFlowRows, type CashRow } from "@/lib/calc";
import { cn, fmtDate, money, round2, todayISO } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import { HBars } from "@/components/charts";
import {
  Badge, Button, ConfirmDialog, EmptyState, Field, FormGrid, IconButton, Input, Modal, Pagination,
  Panel, PanelHead, SearchBox, Select, TableShell, TD, TH, TR, Tabs, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 14;
const TYPES = [
  { id: "cash_in", label: "Cash received", help: "Money added to the counter float", tone: "emerald" },
  { id: "cash_out", label: "Cash paid", help: "Cash disbursed from the float", tone: "coral" },
  { id: "bank_deposit", label: "Bank deposit", help: "Cash moved into the bank account", tone: "electric" },
  { id: "bank_withdraw", label: "Bank withdrawal", help: "Cash drawn from the bank account", tone: "amber" },
] as const;
const BLANK = { type: "bank_deposit", date: todayISO(), amount: 0, description: "", reference: "" };

function CashBankInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const [tab, setTab] = useState<"flow" | "movements">("flow");
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CashRow | null>(null);
  const [form, setForm] = useState({ ...BLANK });
  const [confirm, setConfirm] = useState<CashRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (params.get("new")) { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); } }, [params]);
  useEffect(() => { setPage(1); }, [q, typeFilter, from, to, tab]);

  const balances = useMemo(() => (data ? cashBankBalances(data) : { cash: 0, bank: 0, total: 0 }), [data]);
  const flow = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return cashFlowRows(data)
      .filter((r) => (from ? r.date >= from : true))
      .filter((r) => (to ? r.date <= to : true))
      .filter((r) => (term ? [r.docNo, r.description, r.category].some((v) => v.toLowerCase().includes(term)) : true));
  }, [data, q, from, to]);

  const movements = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.cashMovements
      .filter((m) => (typeFilter === "all" ? true : m.type === typeFilter))
      .filter((m) => (from ? m.date >= from : true))
      .filter((m) => (to ? m.date <= to : true))
      .filter((m) => (term ? [m.docNo, m.description, m.reference].some((v) => v.toLowerCase().includes(term)) : true))
      .sort((a, b) => (a.date === b.date ? b.docNo.localeCompare(a.docNo) : b.date.localeCompare(a.date)));
  }, [data, q, typeFilter, from, to]);

  if (!data) return null;

  const flowTotals = flow.reduce(
    (acc, r) => ({ cashIn: acc.cashIn + r.cashIn, cashOut: acc.cashOut + r.cashOut, bankIn: acc.bankIn + r.bankIn, bankOut: acc.bankOut + r.bankOut }),
    { cashIn: 0, cashOut: 0, bankIn: 0, bankOut: 0 },
  );
  const list = tab === "flow" ? flow : movements;
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const viewFlow = flow.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewMovements = movements.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const typeLabel = (t: string) => TYPES.find((x) => x.id === t)?.label ?? t;
  const movementSummary = TYPES.map((t) => ({
    name: t.label,
    value: data.cashMovements.filter((m) => m.type === t.id).reduce((s, m) => s + m.amount, 0),
    color: t.tone === "emerald" ? "#17B87A" : t.tone === "coral" ? "#F0563E" : t.tone === "electric" ? "#2F80ED" : "#F2A93B",
  })).filter((x) => x.value > 0);

  const save = async () => {
    if (Number(form.amount) <= 0) { toast({ tone: "danger", title: "Enter an amount", body: "The movement amount must be greater than zero." }); return; }
    setBusy(true);
    const payload = { ...form, amount: Number(form.amount) };
    if (editing) await update("cash", { id: editing.id, ...payload }, `${editing.docNo} updated`);
    else await create("cash", payload, `${typeLabel(form.type)} recorded`);
    setBusy(false);
    setFormOpen(false);
  };

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Treasury"
        title="Cash in hand & bank"
        description="Opening floats plus every receipt, payment, expense and transfer, reconciled into a live cash flow statement. Deposits and withdrawals move value between the two accounts."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([
              { name: "cash-flow", rows: flow.map((r) => ({ Date: r.date, "Doc #": r.docNo, Description: r.description, Category: r.category, "Cash In": r.cashIn, "Cash Out": r.cashOut, "Bank In": r.bankIn, "Bank Out": r.bankOut })) },
              { name: "movements", rows: data.cashMovements.map((m) => ({ "Doc #": m.docNo, Date: m.date, Type: typeLabel(m.type), Amount: m.amount, Description: m.description })) },
            ], "dla-cash-bank.xlsx")}>Excel</Button>
            <Button variant="secondary" icon={<FileText size={15} />} onClick={() => exportPdf({
              filename: "dla-cash-flow", title: "Cash flow statement", company: data.settings, landscape: true,
              subtitle: from || to ? `${from ? fmtDate(from) : "start"} → ${to ? fmtDate(to) : "today"}` : undefined,
              head: ["Date", "Doc #", "Description", "Cash In", "Cash Out", "Bank In", "Bank Out"],
              body: flow.map((r) => [fmtDate(r.date), r.docNo, r.description, r.cashIn || "", r.cashOut || "", r.bankIn || "", r.bankOut || ""]),
              summary: [
                ["Cash in hand", money(balances.cash)], ["Bank balance", money(balances.bank)],
                ["Total liquidity", money(balances.total)],
              ],
            })}>PDF</Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }}>New movement</Button>
          </>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="anim-rise relative overflow-hidden rounded-xl border border-line bg-gradient-to-br from-ink-900 to-ink-950 p-4 text-paper">
          <span className="absolute -top-8 -right-8 h-24 w-24 rounded-full bg-brand-500/25 blur-xl" />
          <p className="flex items-center gap-2 text-[10.5px] font-bold tracking-[0.14em] text-brand-300 uppercase"><Wallet size={13} /> Cash in hand</p>
          <p className="tnum mt-2 font-display text-[24px] leading-none font-bold">{money(balances.cash, { decimals: 0 })}</p>
          <p className="mt-1.5 text-[11.5px] text-[#9fc0c7]">Opening {money(data.settings.openingCash, { decimals: 0 })} · counter & petty float</p>
        </div>
        <div className="anim-rise relative overflow-hidden rounded-xl border border-line bg-gradient-to-br from-[#12303c] to-[#0a1e26] p-4 text-paper" style={{ animationDelay: "60ms" }}>
          <span className="absolute -top-8 -right-8 h-24 w-24 rounded-full bg-electric/30 blur-xl" />
          <p className="flex items-center gap-2 text-[10.5px] font-bold tracking-[0.14em] text-[#8fbdf5] uppercase"><Landmark size={13} /> Bank balance</p>
          <p className="tnum mt-2 font-display text-[24px] leading-none font-bold">{money(balances.bank, { decimals: 0 })}</p>
          <p className="mt-1.5 text-[11.5px] text-[#9fc0c7]">{data.settings.bankName} · {data.settings.bankAccount}</p>
        </div>
        <MiniStat label="Total liquidity" value={balances.total} tone="brand" />
        <MiniStat label="Net movement in view" value={round2(flowTotals.cashIn + flowTotals.bankIn - flowTotals.cashOut - flowTotals.bankOut)} tone="emerald" />
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1fr_1.7fr]">
        <Panel className="anim-rise">
          <PanelHead title="Movement mix" subtitle="Deposits, withdrawals and float changes" icon={<ArrowLeftRight size={15} />} />
          <div className="px-4 py-4">
            {movementSummary.length ? <HBars rows={movementSummary} /> : <p className="py-6 text-center text-[13px] text-text-faint">No manual movements recorded yet.</p>}
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-line-soft px-4 py-3">
            <MiniStat label="Cash in / out" value={round2(flowTotals.cashIn - flowTotals.cashOut)} tone="amber" />
            <MiniStat label="Bank in / out" value={round2(flowTotals.bankIn - flowTotals.bankOut)} tone="brand" />
          </div>
        </Panel>

        <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
            <Tabs value={tab} onChange={setTab} tabs={[{ id: "flow", label: "Cash flow statement", count: flow.length }, { id: "movements", label: "Manual movements", count: data.cashMovements.length }]} />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <SearchBox value={q} onChange={setQ} placeholder="Search description…" className="w-full sm:w-52" />
              {tab === "movements" ? (
                <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-auto">
                  <option value="all">All types</option>
                  {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </Select>
              ) : null}
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
                <CalendarRange size={14} className="text-text-faint" />
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] outline-none" aria-label="From date" />
                <span className="text-text-faint">→</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] outline-none" aria-label="To date" />
                {from || to ? <button type="button" onClick={() => { setFrom(""); setTo(""); }} aria-label="Clear dates" className="text-text-faint hover:text-coral"><X size={13} /></button> : null}
              </span>
            </div>
          </div>

          {tab === "flow" ? (
            viewFlow.length ? (
              <>
                <TableShell>
                  <thead>
                    <tr>
                      <TH>Date</TH><TH>Doc #</TH><TH>Description</TH><TH>Category</TH>
                      <TH align="right">Cash in</TH><TH align="right">Cash out</TH><TH align="right">Bank in</TH><TH align="right">Bank out</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {viewFlow.map((r) => (
                      <TR key={`${r.docNo}-${r.id}`}>
                        <TD className="tnum whitespace-nowrap">{fmtDate(r.date)}</TD>
                        <TD className="tnum font-semibold text-brand-700">{r.docNo}</TD>
                        <TD className="max-w-[220px] truncate">{r.description}</TD>
                        <TD><Badge tone="neutral">{r.category}</Badge></TD>
                        <TD align="right" className="tnum text-[#0a6c47]">{r.cashIn ? money(r.cashIn, { symbol: false }) : "—"}</TD>
                        <TD align="right" className="tnum text-[#9b2d1b]">{r.cashOut ? money(r.cashOut, { symbol: false }) : "—"}</TD>
                        <TD align="right" className="tnum text-[#0a6c47]">{r.bankIn ? money(r.bankIn, { symbol: false }) : "—"}</TD>
                        <TD align="right" className="tnum text-[#9b2d1b]">{r.bankOut ? money(r.bankOut, { symbol: false }) : "—"}</TD>
                      </TR>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-paper-2/70">
                      <TD colSpan={4} className="font-bold">Totals in view</TD>
                      <TD align="right" className="tnum font-bold text-[#0a6c47]">{money(flowTotals.cashIn, { symbol: false })}</TD>
                      <TD align="right" className="tnum font-bold text-[#9b2d1b]">{money(flowTotals.cashOut, { symbol: false })}</TD>
                      <TD align="right" className="tnum font-bold text-[#0a6c47]">{money(flowTotals.bankIn, { symbol: false })}</TD>
                      <TD align="right" className="tnum font-bold text-[#9b2d1b]">{money(flowTotals.bankOut, { symbol: false })}</TD>
                    </tr>
                  </tfoot>
                </TableShell>
                <Pagination page={page} pageCount={pageCount} total={flow.length} onPage={setPage} />
              </>
            ) : (
              <EmptyState title="No movements in range" body="Adjust the dates or record a receipt, payment or expense to populate the cash flow statement." icon={<Banknote size={22} />} />
            )
          ) : viewMovements.length ? (
            <>
              <TableShell>
                <thead>
                  <tr><TH>Doc #</TH><TH>Date</TH><TH>Type</TH><TH>Description</TH><TH align="right">Amount</TH><TH align="right">Actions</TH></tr>
                </thead>
                <tbody>
                  {viewMovements.map((m) => (
                    <TR key={m.id}>
                      <TD className="tnum font-semibold text-brand-700">{m.docNo}</TD>
                      <TD className="tnum whitespace-nowrap">{fmtDate(m.date)}</TD>
                      <TD><Badge tone={m.type === "cash_in" ? "emerald" : m.type === "cash_out" ? "coral" : m.type === "bank_deposit" ? "electric" : "amber"}>{typeLabel(m.type)}</Badge></TD>
                      <TD className="max-w-[260px] truncate">{m.description || "—"}</TD>
                      <TD align="right" className={cn("tnum font-bold", m.type === "cash_in" || m.type === "bank_withdraw" ? "text-[#0a6c47]" : "text-[#9b2d1b]")}>{money(m.amount, { symbol: false })}</TD>
                      <TD align="right">
                        <span className="inline-flex gap-1.5">
                          <IconButton label="Edit movement" onClick={() => { setEditing(m); setForm({ type: m.type, date: m.date, amount: m.amount, description: m.description, reference: m.reference }); setFormOpen(true); }}><Pencil size={14} /></IconButton>
                          <IconButton label="Delete movement" onClick={() => setConfirm(m)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
                        </span>
                      </TD>
                    </TR>
                  ))}
                </tbody>
              </TableShell>
              <Pagination page={page} pageCount={pageCount} total={movements.length} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="No manual movements" body="Record a bank deposit, withdrawal or float adjustment to see it here." icon={<ArrowLeftRight size={22} />} action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }}>New movement</Button>} />
          )}
        </Panel>
      </section>

      <Modal
        open={formOpen} onClose={() => setFormOpen(false)} size="md"
        title={editing ? `Edit ${editing.docNo}` : "Record cash / bank movement"}
        subtitle="Transfers move value between cash in hand and the bank account without changing total liquidity."
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Record movement"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {TYPES.map((t) => (
              <button
                key={t.id} type="button" onClick={() => setForm({ ...form, type: t.id })}
                className={cn("rounded-xl border px-3.5 py-2.5 text-left transition", form.type === t.id ? "border-brand-500 bg-brand-50" : "border-line bg-surface hover:border-brand-300")}
              >
                <span className="block text-[13px] font-bold text-text">{t.label}</span>
                <span className="block text-[11.5px] text-text-soft">{t.help}</span>
              </button>
            ))}
          </div>
          <FormGrid>
            <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Amount"><Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></Field>
          </FormGrid>
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Counter cash deposited to Meezan Bank" className="min-h-[60px]" /></Field>
          <Field label="Reference" hint="optional"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Slip number" /></Field>
          <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5 text-[12.5px] text-text-soft">
            After posting: cash in hand <b className="tnum text-text">{money(balances.cash + (form.type === "cash_in" || form.type === "bank_withdraw" ? Number(form.amount || 0) : form.type === "cash_out" || form.type === "bank_deposit" ? -Number(form.amount || 0) : 0))}</b>
            {" · "}bank <b className="tnum text-text">{money(balances.bank + (form.type === "bank_deposit" ? Number(form.amount || 0) : form.type === "bank_withdraw" ? -Number(form.amount || 0) : 0))}</b>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && remove("cash", confirm.id, `${confirm.docNo} moved to Recycle Bin`)}
        title="Move movement to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirm?.docNo}</b> will be removed from the cash flow statement and both balances recalculated. It stays restorable from the Recycle Bin.</p>}
      />
    </div>
  );
}

export default function CashBankPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading cash & bank…</div>}>
      <CashBankInner />
    </Suspense>
  );
}