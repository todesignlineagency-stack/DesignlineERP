"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, CalendarRange, Download, FileText, HandCoins, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { invoicePaid, partyBalance, type PaymentRow } from "@/lib/calc";
import { cn, fmtDate, money, round2, todayISO } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import {
  Badge, Button, ConfirmDialog, EmptyState, Field, FormGrid, IconButton, Input, Modal, Pagination,
  Panel, SearchBox, Select, STATUS_TONE, TableShell, TD, TH, TR, Tabs, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 12;
const METHODS = ["cash", "bank", "cheque", "online"];
const BLANK = { direction: "in", partyId: "", invoiceId: "", date: todayISO(), method: "cash", amount: 0, reference: "", notes: "" };

function PaymentsInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const [tab, setTab] = useState<"all" | "in" | "out">("all");
  const [q, setQ] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentRow | null>(null);
  const [form, setForm] = useState({ ...BLANK });
  const [receipt, setReceipt] = useState<PaymentRow | null>(null);
  const [confirm, setConfirm] = useState<PaymentRow | null>(null);
  const [busy, setBusy] = useState(false);

  const appliedParams = useRef("");
  useEffect(() => {
    const dir = params.get("new");
    const party = params.get("party");
    const invoice = params.get("invoice");
    const t = params.get("tab");
    const key = params.toString();
    if (appliedParams.current === key) return;
    if (t === "all" || t === "in" || t === "out") {
      setTab(t);
      if (!dir) { appliedParams.current = key; return; }
    }
    if (dir === "in" || dir === "out") {
      if (!data) return;
      appliedParams.current = key;
      const inv = invoice ? data.invoices.find((i) => i.id === invoice) : undefined;
      setEditing(null);
      setForm({
        ...BLANK, direction: dir,
        partyId: inv?.customerId ?? party ?? "",
        invoiceId: invoice ?? "",
        amount: inv ? round2(inv.grandTotal - invoicePaid(data, inv.id)) : 0,
      });
      setFormOpen(true);
    }
  }, [params, data]);
  useEffect(() => { setPage(1); }, [q, tab, methodFilter, from, to]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.payments
      .map((p) => ({ ...p, party: data.parties.find((x) => x.id === p.partyId), invoice: data.invoices.find((i) => i.id === p.invoiceId) }))
      .filter((p) => (tab === "all" ? true : p.direction === tab))
      .filter((p) => (methodFilter === "all" ? true : p.method === methodFilter))
      .filter((p) => (from ? p.date >= from : true))
      .filter((p) => (to ? p.date <= to : true))
      .filter((p) => (term ? [p.docNo, p.reference, p.notes, p.party?.name ?? ""].some((v) => v.toLowerCase().includes(term)) : true))
      .sort((a, b) => (a.date === b.date ? b.docNo.localeCompare(a.docNo) : b.date.localeCompare(a.date)));
  }, [data, tab, q, methodFilter, from, to]);

  if (!data) return null;

  const moneyIn = rows.filter((r) => r.direction === "in").reduce((s, r) => s + r.amount, 0);
  const moneyOut = rows.filter((r) => r.direction === "out").reduce((s, r) => s + r.amount, 0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const partiesForDirection = data.parties.filter((p) => (form.direction === "in" ? p.type === "customer" : p.type === "vendor"));
  const openInvoices = data.invoices
    .filter((i) => i.customerId === form.partyId && i.status !== "draft" && i.status !== "cancelled")
    .map((i) => ({ ...i, due: round2(i.grandTotal - invoicePaid(data, i.id)) }))
    .filter((i) => i.due > 0.5 || i.id === form.invoiceId);
  const selectedParty = data.parties.find((p) => p.id === form.partyId);
  const partyOutstanding = selectedParty ? partyBalance(data, selectedParty.id) : 0;

  const save = async () => {
    if (!form.partyId) { toast({ tone: "danger", title: "Party required", body: `Choose which ${form.direction === "in" ? "customer" : "vendor"} this document belongs to.` }); return; }
    if (Number(form.amount) <= 0) { toast({ tone: "danger", title: "Enter an amount", body: "The amount must be greater than zero." }); return; }
    setBusy(true);
    const payload = { ...form, amount: Number(form.amount), invoiceId: form.invoiceId || null };
    if (editing) await update("payments", { id: editing.id, ...payload }, `${editing.docNo} updated`);
    else await create("payments", payload, form.direction === "in" ? "Receipt recorded — balance updated" : "Vendor payment recorded");
    setBusy(false);
    setFormOpen(false);
  };

  const openEdit = (p: PaymentRow) => {
    setEditing(p);
    setForm({ direction: p.direction, partyId: p.partyId, invoiceId: p.invoiceId ?? "", date: p.date, method: p.method, amount: p.amount, reference: p.reference, notes: p.notes });
    setFormOpen(true);
  };

  const receiptParty = receipt ? data.parties.find((p) => p.id === receipt.partyId) : null;
  const receiptInvoice = receipt?.invoiceId ? data.invoices.find((i) => i.id === receipt.invoiceId) : null;

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Treasury"
        title="Payments & receipts"
        description="Receive customer payments and settle vendors by cash, bank, cheque or online transfer. Every document instantly recalculates the party balance and the cash or bank position."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([{
              name: "payments",
              rows: rows.map((r) => ({
                "Doc #": r.docNo, Date: r.date, Type: r.direction === "in" ? "Receipt" : "Payment",
                Party: r.party?.name ?? "", Method: r.method, Amount: r.amount,
                "Against invoice": r.invoice?.docNo ?? "", Reference: r.reference, Notes: r.notes,
              })),
            }], "dla-payments.xlsx")}>Excel</Button>
            <Button variant="secondary" icon={<FileText size={15} />} onClick={() => exportPdf({
              filename: "dla-payment-register", title: "Payment & receipt register", company: data.settings, landscape: true,
              head: ["Doc #", "Date", "Party", "Type", "Method", "Amount"],
              body: rows.map((r) => [r.docNo, fmtDate(r.date), r.party?.name ?? "", r.direction === "in" ? "Receipt" : "Payment", r.method, r.amount]),
              summary: [["Documents", String(rows.length)], ["Received", money(moneyIn)], ["Paid out", money(moneyOut)], ["Net", money(moneyIn - moneyOut)]],
            })}>PDF</Button>
            <Button variant="amber" icon={<ArrowUpRight size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK, direction: "out" }); setFormOpen(true); }}>Pay vendor</Button>
            <Button variant="primary" icon={<ArrowDownLeft size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK, direction: "in" }); setFormOpen(true); }}>Receive payment</Button>
          </>
        }
      />

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Documents in view" value={`${rows.length}`} tone="brand" />
        <MiniStat label="Received" value={moneyIn} tone="emerald" />
        <MiniStat label="Paid out" value={moneyOut} tone="coral" />
        <MiniStat label="Net movement" value={moneyIn - moneyOut} tone={moneyIn - moneyOut >= 0 ? "emerald" : "coral"} />
      </div>

      <Panel className="anim-rise">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
          <Tabs
            value={tab} onChange={setTab}
            tabs={[
              { id: "all", label: "All", count: data.payments.length },
              { id: "in", label: "Receipts", count: data.payments.filter((p) => p.direction === "in").length, icon: <ArrowDownLeft size={14} /> },
              { id: "out", label: "Payments", count: data.payments.filter((p) => p.direction === "out").length, icon: <ArrowUpRight size={14} /> },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Doc #, party, reference…" className="w-full sm:w-56" />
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
                <tr>
                  <TH>Doc #</TH><TH>Date</TH><TH>Party</TH><TH>Type</TH><TH>Method</TH>
                  <TH>Against</TH><TH align="right">Amount</TH><TH align="right">Actions</TH>
                </tr>
              </thead>
              <tbody>
                {view.map((p) => (
                  <TR key={p.id} className="cursor-pointer" onClick={() => setReceipt(p)}>
                    <TD className="tnum font-semibold text-brand-700">{p.docNo}</TD>
                    <TD className="tnum whitespace-nowrap">{fmtDate(p.date)}</TD>
                    <TD className="max-w-[190px] truncate">{p.party?.name ?? "—"}</TD>
                    <TD>
                      <span className={cn("inline-flex items-center gap-1.5 text-[12.5px] font-semibold", p.direction === "in" ? "text-[#0a6c47]" : "text-[#9b2d1b]")}>
                        {p.direction === "in" ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                        {p.direction === "in" ? "Receipt" : "Payment"}
                      </span>
                    </TD>
                    <TD><Badge tone={STATUS_TONE[p.method] ?? "neutral"}>{p.method}</Badge></TD>
                    <TD className="tnum text-text-soft">{p.invoice?.docNo ?? "—"}</TD>
                    <TD align="right" className={cn("tnum font-bold", p.direction === "in" ? "text-[#0a6c47]" : "text-[#9b2d1b]")}>
                      {p.direction === "in" ? "+" : "−"}{money(p.amount, { symbol: false })}
                    </TD>
                    <TD align="right" onClick={(e) => e.stopPropagation()}>
                      <span className="inline-flex gap-1.5">
                        <IconButton label="View receipt" onClick={() => setReceipt(p)}><Printer size={14} /></IconButton>
                        <IconButton label="Edit document" onClick={() => openEdit(p)}><Pencil size={14} /></IconButton>
                        <IconButton label="Delete document" onClick={() => setConfirm(p)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
                      </span>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </TableShell>
            <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} />
          </>
        ) : (
          <EmptyState
            title="No documents in this view" body="Record a receipt against an invoice or settle a vendor bill — balances update the moment you save."
            icon={<HandCoins size={22} />}
            action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }}>Receive payment</Button>}
          />
        )}
      </Panel>

      {/* --------------------------------- form ---------------------------------- */}
      <Modal
        open={formOpen} onClose={() => setFormOpen(false)} size="md"
        title={editing ? `Edit ${editing.docNo}` : form.direction === "in" ? "Receive customer payment" : "Pay a vendor"}
        subtitle={editing ? "Changing the amount or method re-derives balances and cash position." : "Cash affects cash-in-hand; bank, cheque and online affect the bank balance."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Record document"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(["in", "out"] as const).map((d) => (
              <button
                key={d} type="button" onClick={() => setForm({ ...form, direction: d, partyId: "", invoiceId: "" })}
                className={cn(
                  "rounded-xl border px-3.5 py-3 text-left transition",
                  form.direction === d ? (d === "in" ? "border-emerald-brand bg-emerald-soft" : "border-coral bg-coral-soft") : "border-line bg-surface hover:border-brand-300",
                )}
              >
                <span className="flex items-center gap-2 text-[13.5px] font-bold text-text">
                  {d === "in" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                  {d === "in" ? "Money in — receipt" : "Money out — payment"}
                </span>
                <span className="mt-0.5 block text-[11.5px] text-text-soft">{d === "in" ? "From a customer against an invoice" : "To a vendor or supplier"}</span>
              </button>
            ))}
          </div>

          <FormGrid>
            <Field label={form.direction === "in" ? "Customer" : "Vendor"}>
              <Select value={form.partyId} onChange={(e) => setForm({ ...form, partyId: e.target.value, invoiceId: "" })}>
                <option value="">Select {form.direction === "in" ? "customer" : "vendor"}…</option>
                {partiesForDirection.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            {form.direction === "in" ? (
              <Field label="Against invoice" hint="optional">
                <Select value={form.invoiceId} onChange={(e) => {
                  const inv = openInvoices.find((i) => i.id === e.target.value);
                  setForm({ ...form, invoiceId: e.target.value, amount: inv ? inv.due : form.amount });
                }}>
                  <option value="">On account (no invoice)</option>
                  {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.docNo} — due {money(i.due, { symbol: false })}</option>)}
                </Select>
              </Field>
            ) : (
              <Field label="Bill reference"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Bill 2291" /></Field>
            )}
            <Field label="Payment method">
              <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {METHODS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
              </Select>
            </Field>
            <Field label="Amount">
              <Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            {form.direction === "in" ? (
              <Field label="Reference"><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Cheque #, txn id" /></Field>
            ) : null}
          </FormGrid>
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Anything worth remembering about this document" className="min-h-[60px]" /></Field>

          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-wide text-text-faint uppercase">Party balance now</p>
              <p className="tnum mt-0.5 font-display text-[15px] font-bold text-text">{selectedParty ? money(Math.abs(partyOutstanding)) : "—"}</p>
              <p className="text-[11px] text-text-faint">{partyOutstanding > 0.5 ? (form.direction === "in" ? "Outstanding" : "Payable") : "Settled"}</p>
            </div>
            <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-wide text-text-faint uppercase">Balance after posting</p>
              <p className="tnum mt-0.5 font-display text-[15px] font-bold text-brand-700">
                {selectedParty ? money(Math.abs(form.direction === "in" ? partyOutstanding - Number(form.amount || 0) : partyOutstanding - Number(form.amount || 0))) : "—"}
              </p>
              <p className="text-[11px] text-text-faint">Live preview</p>
            </div>
            <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5">
              <p className="text-[10.5px] font-bold tracking-wide text-text-faint uppercase">Hits account</p>
              <p className="mt-0.5 font-display text-[15px] font-bold text-text">{form.method === "cash" ? "Cash in hand" : "Bank balance"}</p>
              <p className="text-[11px] text-text-faint">{form.method === "cash" ? "Counter float" : data.settings.bankName}</p>
            </div>
          </div>
        </div>
      </Modal>

      {/* -------------------------------- receipt -------------------------------- */}
      <Modal
        open={!!receipt} onClose={() => setReceipt(null)} size="md"
        title={`${receipt?.direction === "in" ? "Receipt" : "Payment voucher"} ${receipt?.docNo ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReceipt(null)}>Close</Button>
            <Button variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>Print</Button>
            <Button
              variant="primary" icon={<FileText size={14} />}
              onClick={() => receipt && exportPdf({
                filename: receipt.docNo, title: `${receipt.direction === "in" ? "Receipt" : "Payment voucher"} ${receipt.docNo}`,
                subtitle: fmtDate(receipt.date), company: data.settings,
                head: ["Description", "Detail"],
                body: [
                  [receipt.direction === "in" ? "Received from" : "Paid to", receiptParty?.name ?? ""],
                  ["Payment method", receipt.method],
                  ["Against invoice", receiptInvoice?.docNo ?? "On account"],
                  ["Reference", receipt.reference || "—"],
                  ["Amount", money(receipt.amount)],
                  ["Notes", receipt.notes || "—"],
                ],
                summary: [
                  ["Amount", money(receipt.amount)],
                  ["Party closing balance", money(Math.abs(receiptParty ? partyBalance(data, receiptParty.id) : 0))],
                ],
                note: data.settings.receiptFooter,
              })}
            >Download PDF</Button>
          </>
        }
      >
        {receipt ? (
          <div className="print-sheet rounded-xl border border-line bg-white p-6">
            <div className="flex items-start justify-between gap-4 border-b-2 border-ink-900 pb-3">
              <div>
                <p className="font-display text-[17px] font-bold text-ink-900">{data.settings.companyName}</p>
                <p className="text-[11px] text-text-soft">{data.settings.address}</p>
                <p className="text-[11px] text-text-soft">{data.settings.phone} · {data.settings.email}</p>
              </div>
              <div className="text-right">
                <p className={cn("font-display text-[18px] font-bold", receipt.direction === "in" ? "text-brand-600" : "text-coral")}>
                  {receipt.direction === "in" ? "PAYMENT RECEIPT" : "PAYMENT VOUCHER"}
                </p>
                <p className="tnum text-[13px] font-bold">{receipt.docNo}</p>
                <p className="tnum text-[11.5px] text-text-soft">{fmtDate(receipt.date)}</p>
              </div>
            </div>
            <div className="mt-5 space-y-2.5 text-[13px]">
              <p className="flex justify-between border-b border-dashed border-line pb-2">
                <span className="text-text-soft">{receipt.direction === "in" ? "Received from" : "Paid to"}</span>
                <b>{receiptParty?.name}</b>
              </p>
              <p className="flex justify-between border-b border-dashed border-line pb-2"><span className="text-text-soft">Party code</span><b className="tnum">{receiptParty?.code}</b></p>
              <p className="flex justify-between border-b border-dashed border-line pb-2"><span className="text-text-soft">Payment method</span><b className="capitalize">{receipt.method}</b></p>
              <p className="flex justify-between border-b border-dashed border-line pb-2"><span className="text-text-soft">Against invoice</span><b className="tnum">{receiptInvoice?.docNo ?? "On account"}</b></p>
              <p className="flex justify-between border-b border-dashed border-line pb-2"><span className="text-text-soft">Reference</span><b>{receipt.reference || "—"}</b></p>
            </div>
            <div className="mt-5 flex items-center justify-between rounded-lg bg-ink-900 px-4 py-3.5 text-white">
              <span className="text-[11.5px] font-bold tracking-[0.14em] uppercase">Amount {receipt.direction === "in" ? "received" : "paid"}</span>
              <span className="tnum font-display text-[22px] font-bold text-brand-300">{money(receipt.amount)}</span>
            </div>
            {receipt.notes ? <p className="mt-3 text-[12px] text-text-soft"><b className="text-text">Notes:</b> {receipt.notes}</p> : null}
            <div className="mt-8 flex justify-between text-[11px] text-text-faint">
              <span>{data.settings.receiptFooter}</span>
              <span className="border-t border-line pt-1">Authorised signature</span>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && remove("payments", confirm.id, `${confirm.docNo} moved to Recycle Bin`)}
        title="Move document to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirm?.docNo}</b> ({confirm ? money(confirm.amount) : ""}) will be reversed out of the party balance and the {confirm?.method === "cash" ? "cash" : "bank"} position. Restore it any time from the Recycle Bin.</p>}
      />
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading payments…</div>}>
      <PaymentsInner />
    </Suspense>
  );
}