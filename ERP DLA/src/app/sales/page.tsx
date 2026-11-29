"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarRange, Download, Eye, FileText, HandCoins, Pencil, Plus, Printer, ReceiptText, Trash2, X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { invoicePaid, invoiceStatusOf, type InvoiceRow } from "@/lib/calc";
import { cn, fmtDate, money, qtyFmt, round2, todayISO } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import {
  Badge, Button, ConfirmDialog, EmptyState, Field, FormGrid, IconButton, Input, Modal, Pagination,
  Panel, SearchBox, Select, STATUS_TONE, TableShell, TD, TH, TR, Tabs, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 12;
type Line = { key: string; itemId: string; description: string; qty: number; unit: string; rate: number; discountPct: number; taxPct: number };

const newLine = (): Line => ({ key: crypto.randomUUID(), itemId: "", description: "", qty: 1, unit: "pcs", rate: 0, discountPct: 0, taxPct: 0 });

function SalesInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "Draft" | "Unpaid" | "Partial" | "Paid">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceRow | null>(null);
  const [preview, setPreview] = useState<InvoiceRow | null>(null);
  const [confirm, setConfirm] = useState<InvoiceRow | null>(null);
  const [busy, setBusy] = useState(false);

  const [head, setHead] = useState({ customerId: "", date: todayISO(), dueDate: "", reference: "", status: "confirmed", notes: "", terms: "" });
  const [lines, setLines] = useState<Line[]>([newLine()]);

  useEffect(() => {
    const nq = params.get("q");
    if (nq) setQ(nq);
    if (params.get("new")) openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  useEffect(() => { setPage(1); }, [q, status, from, to, customerFilter]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.invoices
      .map((i) => ({
        ...i,
        customer: data.parties.find((p) => p.id === i.customerId),
        paid: invoicePaid(data, i.id),
        payState: invoiceStatusOf(data, i),
      }))
      .filter((i) => (status === "all" ? true : i.payState === status))
      .filter((i) => (customerFilter === "all" ? true : i.customerId === customerFilter))
      .filter((i) => (from ? i.date >= from : true))
      .filter((i) => (to ? i.date <= to : true))
      .filter((i) => (term ? [i.docNo, i.reference, i.customer?.name ?? ""].some((v) => v.toLowerCase().includes(term)) : true))
      .sort((a, b) => (a.date === b.date ? b.docNo.localeCompare(a.docNo) : b.date.localeCompare(a.date)));
  }, [data, q, status, from, to, customerFilter]);

  if (!data) return null;

  const totals = {
    value: rows.reduce((s, r) => s + r.grandTotal, 0),
    paid: rows.reduce((s, r) => s + r.paid, 0),
    due: rows.reduce((s, r) => s + Math.max(0, r.grandTotal - r.paid), 0),
  };
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function openCreate() {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    setEditing(null);
    setHead({ customerId: "", date: todayISO(), dueDate: "", reference: "", status: "confirmed", notes: "", terms: data?.settings.invoiceTerms ?? "" });
    setLines([newLine()]);
    setFormOpen(true);
  }

  function openEdit(inv: InvoiceRow) {
    const its = data!.invoiceItems.filter((l) => l.invoiceId === inv.id).sort((a, b) => a.sortOrder - b.sortOrder);
    setEditing(inv);
    setHead({
      customerId: inv.customerId, date: inv.date, dueDate: inv.dueDate ?? "", reference: inv.reference,
      status: inv.status, notes: inv.notes, terms: inv.terms,
    });
    setLines(its.length ? its.map((l) => ({
      key: l.id, itemId: l.itemId ?? "", description: l.description, qty: l.qty, unit: l.unit,
      rate: l.rate, discountPct: l.discountPct, taxPct: l.taxPct,
    })) : [newLine()]);
    setFormOpen(true);
  }

  const calc = (l: Line) => {
    const gross = l.qty * l.rate;
    const net = gross - (gross * l.discountPct) / 100;
    return { gross, net, tax: (net * l.taxPct) / 100, total: round2(net + (net * l.taxPct) / 100) };
  };
  const draftSubtotal = round2(lines.reduce((s, l) => s + calc(l).gross, 0));
  const draftDiscount = round2(lines.reduce((s, l) => s + (calc(l).gross - calc(l).net), 0));
  const draftTax = round2(lines.reduce((s, l) => s + calc(l).tax, 0));
  const draftTotal = round2(draftSubtotal - draftDiscount + draftTax);

  const pickItem = (key: string, itemId: string) => {
    const item = data!.items.find((i) => i.id === itemId);
    setLines((prev) => prev.map((l) => (l.key === key ? {
      ...l, itemId,
      description: item?.name ?? l.description,
      unit: item?.unit ?? l.unit,
      rate: item ? item.salePrice : l.rate,
      taxPct: item ? item.taxRate : l.taxPct,
    } : l)));
  };

  const save = async () => {
    if (!head.customerId) { toast({ tone: "danger", title: "Customer required", body: "Choose which customer this order belongs to." }); return; }
    const valid = lines.filter((l) => l.qty > 0 && l.rate >= 0 && (l.itemId || l.description.trim()));
    if (!valid.length) { toast({ tone: "danger", title: "Add an item line", body: "Each order needs at least one item with a quantity and rate." }); return; }
    setBusy(true);
    const payload = { ...head, dueDate: head.dueDate || null, lines: valid };
    if (editing) await update("invoices", { id: editing.id, ...payload }, `Order ${editing.docNo} updated`);
    else await create("invoices", payload, "Sales order created");
    setBusy(false);
    setFormOpen(false);
  };

  const invoiceLines = (inv: InvoiceRow) => data!.invoiceItems.filter((l) => l.invoiceId === inv.id).sort((a, b) => a.sortOrder - b.sortOrder);

  const pdfInvoice = (inv: InvoiceRow) => {
    const cust = data!.parties.find((p) => p.id === inv.customerId);
    const its = invoiceLines(inv);
    const paid = invoicePaid(data!, inv.id);
    exportPdf({
      filename: inv.docNo, title: `Invoice ${inv.docNo}`,
      subtitle: `${fmtDate(inv.date)} · ${cust?.name ?? ""}`, company: data!.settings, landscape: false,
      head: ["#", "Description", "Qty", "Rate", "Disc %", "Tax %", "Amount"],
      body: its.map((l, i) => [i + 1, l.description, qtyFmt(l.qty), l.rate, l.discountPct, l.taxPct, l.lineTotal]),
      summary: [
        ["Subtotal", money(inv.subtotal)], ["Discount", `− ${money(inv.discountTotal)}`],
        ["Tax", money(inv.taxTotal)], ["Grand total", money(inv.grandTotal)],
        ["Received", money(paid)], ["Balance due", money(inv.grandTotal - paid)],
      ],
      note: data!.settings.invoiceFooter,
    });
  };

  const previewLines = preview ? invoiceLines(preview) : [];
  const previewCust = preview ? data.parties.find((p) => p.id === preview.customerId) : null;
  const previewPaid = preview ? invoicePaid(data, preview.id) : 0;

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Revenue"
        title="Sales, orders & invoices"
        description="Build orders line by line with quantity, rate, discount and tax. Saving a confirmed order raises the customer balance and reduces product stock — receipts bring the balance back down."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([{
              name: "sales",
              rows: rows.map((r) => ({
                "Doc #": r.docNo, Date: r.date, Customer: r.customer?.name ?? "", Status: r.status,
                "Pay state": r.payState, Subtotal: r.subtotal, Discount: r.discountTotal, Tax: r.taxTotal,
                Total: r.grandTotal, Received: r.paid, Balance: round2(r.grandTotal - r.paid), Reference: r.reference,
              })),
            }], "dla-sales.xlsx")}>Excel</Button>
            <Button
              variant="secondary" icon={<FileText size={15} />}
              onClick={() => exportPdf({
                filename: "dla-sales-register", title: "Sales register", company: data.settings, landscape: true,
                subtitle: from || to ? `${from ? fmtDate(from) : "start"} → ${to ? fmtDate(to) : "today"}` : undefined,
                head: ["Doc #", "Date", "Customer", "Status", "Total", "Received", "Balance"],
                body: rows.map((r) => [r.docNo, fmtDate(r.date), r.customer?.name ?? "", r.payState, r.grandTotal, r.paid, round2(r.grandTotal - r.paid)]),
                summary: [["Orders", String(rows.length)], ["Billed", money(totals.value)], ["Received", money(totals.paid)], ["Outstanding", money(totals.due)]],
              })}
            >PDF</Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={openCreate}>New order</Button>
          </>
        }
      />

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Orders in view" value={`${rows.length}`} tone="brand" />
        <MiniStat label="Billed value" value={totals.value} tone="brand" />
        <MiniStat label="Received" value={totals.paid} tone="emerald" />
        <MiniStat label="Outstanding" value={totals.due} tone="coral" />
      </div>

      <Panel className="anim-rise">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
          <Tabs
            value={status} onChange={setStatus}
            tabs={[
              { id: "all", label: "All", count: data.invoices.length },
              { id: "Unpaid", label: "Unpaid" }, { id: "Partial", label: "Partial" },
              { id: "Paid", label: "Paid" }, { id: "Draft", label: "Drafts" },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Doc #, customer, PO…" className="w-full sm:w-56" />
            <Select value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)} className="w-auto">
              <option value="all">All customers</option>
              {data.parties.filter((p) => p.type === "customer").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
              <CalendarRange size={14} className="text-text-faint" />
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] text-text outline-none" aria-label="From date" />
              <span className="text-text-faint">→</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[7.5rem] bg-transparent text-[12px] text-text outline-none" aria-label="To date" />
              {from || to ? <button type="button" onClick={() => { setFrom(""); setTo(""); }} aria-label="Clear dates" className="text-text-faint hover:text-coral"><X size={13} /></button> : null}
            </span>
          </div>
        </div>

        {view.length ? (
          <>
            <TableShell>
              <thead>
                <tr>
                  <TH>Doc #</TH><TH>Date</TH><TH>Customer</TH><TH>Status</TH>
                  <TH align="right">Total</TH><TH align="right">Received</TH><TH align="right">Balance</TH><TH align="right">Actions</TH>
                </tr>
              </thead>
              <tbody>
                {view.map((i) => {
                  const bal = round2(i.grandTotal - i.paid);
                  return (
                    <TR key={i.id} className="cursor-pointer" onClick={() => setPreview(i)}>
                      <TD className="tnum font-semibold text-brand-700">{i.docNo}</TD>
                      <TD className="tnum whitespace-nowrap">{fmtDate(i.date)}</TD>
                      <TD className="max-w-[200px] truncate">{i.customer?.name ?? "—"}</TD>
                      <TD>
                        <span className="inline-flex flex-wrap gap-1">
                          <Badge tone={STATUS_TONE[i.payState] ?? "neutral"}>{i.payState}</Badge>
                          {i.status === "delivered" ? <Badge tone="brand">delivered</Badge> : null}
                        </span>
                      </TD>
                      <TD align="right" className="tnum font-semibold">{money(i.grandTotal, { symbol: false })}</TD>
                      <TD align="right" className="tnum text-[#0a6c47]">{money(i.paid, { symbol: false })}</TD>
                      <TD align="right" className={cn("tnum font-semibold", bal > 0.5 ? "text-[#9b2d1b]" : "text-text-faint")}>{money(bal, { symbol: false })}</TD>
                      <TD align="right" onClick={(e) => e.stopPropagation()}>
                        <span className="inline-flex gap-1.5">
                          <IconButton label="Preview & print" onClick={() => setPreview(i)}><Eye size={14} /></IconButton>
                          <IconButton label="Edit order" onClick={() => openEdit(i)}><Pencil size={14} /></IconButton>
                          <IconButton label="Receive payment" onClick={() => router.push(`/payments?new=in&invoice=${i.id}`)} className="hover:border-emerald-brand hover:text-emerald-brand"><HandCoins size={14} /></IconButton>
                          <IconButton label="Delete order" onClick={() => setConfirm(i)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
                        </span>
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </TableShell>
            <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} />
          </>
        ) : (
          <EmptyState title="No orders in this view" body="Change the filters or create a new sales order — the customer balance updates the moment you save it." icon={<ReceiptText size={22} />} action={<Button variant="primary" icon={<Plus size={15} />} onClick={openCreate}>New order</Button>} />
        )}
      </Panel>

      {/* ------------------------------ order editor ------------------------------ */}
      <Modal
        open={formOpen} onClose={() => setFormOpen(false)} size="xl"
        title={editing ? `Edit order ${editing.docNo}` : "Create sales order"}
        subtitle="Quantities, rates, discounts and tax are totalled live. Stock and customer balance update on save."
        footer={
          <>
            <span className="mr-auto text-[12.5px] text-text-soft">
              Grand total <b className="tnum font-display text-[16px] text-brand-700">{money(draftTotal)}</b>
            </span>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save order" : "Create order"}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormGrid cols={3}>
            <Field label="Customer">
              <Select value={head.customerId} onChange={(e) => setHead({ ...head, customerId: e.target.value })}>
                <option value="">Select customer…</option>
                {data.parties.filter((p) => p.type === "customer").map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Order date"><Input type="date" value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} /></Field>
            <Field label="Due date" hint="optional"><Input type="date" value={head.dueDate} onChange={(e) => setHead({ ...head, dueDate: e.target.value })} /></Field>
            <Field label="Customer PO / reference"><Input value={head.reference} onChange={(e) => setHead({ ...head, reference: e.target.value })} placeholder="PO-1042" /></Field>
            <Field label="Order status">
              <Select value={head.status} onChange={(e) => setHead({ ...head, status: e.target.value })}>
                <option value="draft">Draft — not posted</option>
                <option value="confirmed">Confirmed — posts to ledger</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </Field>
            <Field label="Currency"><Input value={`${data.settings.currency} (${data.settings.currencySymbol})`} disabled /></Field>
          </FormGrid>

          <div className="overflow-hidden rounded-xl border border-line">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-paper-2/60 px-3 py-2">
              <p className="text-[11.5px] font-bold tracking-wide text-text-soft uppercase">Order lines</p>
              <Button size="sm" variant="secondary" icon={<Plus size={13} />} onClick={() => setLines((p) => [...p, newLine()])}>Add line</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left">
                <thead>
                  <tr className="bg-paper/70">
                    <TH className="w-[220px]">Item</TH><TH>Description</TH><TH className="w-20" align="right">Qty</TH>
                    <TH className="w-28" align="right">Rate</TH><TH className="w-20" align="right">Disc %</TH>
                    <TH className="w-20" align="right">Tax %</TH><TH className="w-28" align="right">Total</TH><TH className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.key} className="border-b border-line-soft last:border-0">
                      <TD>
                        <Select value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)} className="py-1.5 text-[12.5px]">
                          <option value="">Custom line…</option>
                          {data.items.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}
                        </Select>
                      </TD>
                      <TD><Input value={l.description} onChange={(e) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, description: e.target.value } : x)))} className="py-1.5 text-[12.5px]" placeholder="Line description" /></TD>
                      <TD align="right"><Input type="number" step="0.01" value={l.qty} onChange={(e) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, qty: Number(e.target.value) } : x)))} className="py-1.5 text-right text-[12.5px]" /></TD>
                      <TD align="right"><Input type="number" step="0.01" value={l.rate} onChange={(e) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, rate: Number(e.target.value) } : x)))} className="py-1.5 text-right text-[12.5px]" /></TD>
                      <TD align="right"><Input type="number" step="0.01" value={l.discountPct} onChange={(e) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, discountPct: Number(e.target.value) } : x)))} className="py-1.5 text-right text-[12.5px]" /></TD>
                      <TD align="right"><Input type="number" step="0.01" value={l.taxPct} onChange={(e) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, taxPct: Number(e.target.value) } : x)))} className="py-1.5 text-right text-[12.5px]" /></TD>
                      <TD align="right" className="tnum font-semibold">{money(calc(l).total, { symbol: false })}</TD>
                      <TD align="right">
                        <IconButton label="Remove line" onClick={() => setLines((p) => (p.length > 1 ? p.filter((x) => x.key !== l.key) : p))} className="hover:border-coral hover:text-coral"><Trash2 size={13} /></IconButton>
                      </TD>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 border-t border-line bg-paper/50 px-3 py-2.5 lg:grid-cols-[1fr_1fr_280px]">
              <Field label="Notes"><Textarea value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} placeholder="Delivery instructions, artwork reference…" className="min-h-[54px]" /></Field>
              <Field label="Terms & conditions"><Textarea value={head.terms} onChange={(e) => setHead({ ...head, terms: e.target.value })} className="min-h-[54px]" /></Field>
              <div className="space-y-1 self-end rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px]">
                <p className="flex justify-between"><span className="text-text-soft">Subtotal</span><span className="tnum font-semibold">{money(draftSubtotal)}</span></p>
                <p className="flex justify-between"><span className="text-text-soft">Discount</span><span className="tnum font-semibold text-coral">− {money(draftDiscount)}</span></p>
                <p className="flex justify-between"><span className="text-text-soft">Tax</span><span className="tnum font-semibold">{money(draftTax)}</span></p>
                <p className="mt-1 flex justify-between border-t border-line-soft pt-1 text-[14.5px]"><span className="font-bold">Grand total</span><span className="tnum font-display font-bold text-brand-700">{money(draftTotal)}</span></p>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* ------------------------------ invoice sheet ----------------------------- */}
      <Modal
        open={!!preview} onClose={() => setPreview(null)} size="lg"
        title={`Invoice ${preview?.docNo ?? ""}`} subtitle="Print or export a customer-ready document"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreview(null)}>Close</Button>
            <Button variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>Print</Button>
            <Button variant="secondary" icon={<FileText size={14} />} onClick={() => preview && pdfInvoice(preview)}>Download PDF</Button>
            {preview ? <Button variant="primary" icon={<HandCoins size={14} />} onClick={() => router.push(`/payments?new=in&invoice=${preview.id}`)}>Receive payment</Button> : null}
          </>
        }
      >
        {preview ? (
          <div className="print-sheet rounded-xl border border-line bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink-900 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-ink-900">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="#1fc0b2" strokeWidth="2.4" strokeLinecap="round"><path d="M4 19 L10 5 L14 13 L17 8 L20 19" /></svg>
                  </span>
                  <div>
                    <p className="font-display text-[19px] leading-tight font-bold text-ink-900">{data.settings.companyName}</p>
                    <p className="text-[11px] tracking-[0.16em] text-brand-600 uppercase">{data.settings.tagline}</p>
                  </div>
                </div>
                <p className="mt-3 max-w-[16rem] text-[11.5px] leading-relaxed text-text-soft">
                  {data.settings.address}<br />{data.settings.phone} · {data.settings.email}<br />{data.settings.taxNumber}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-[24px] leading-none font-bold tracking-tight text-brand-600">INVOICE</p>
                <p className="tnum mt-1 text-[13px] font-bold text-text">{preview.docNo}</p>
                <p className="mt-2 text-[11.5px] text-text-soft">Date <b className="tnum text-text">{fmtDate(preview.date)}</b></p>
                {preview.dueDate ? <p className="text-[11.5px] text-text-soft">Due <b className="tnum text-text">{fmtDate(preview.dueDate)}</b></p> : null}
                {preview.reference ? <p className="text-[11.5px] text-text-soft">PO <b className="text-text">{preview.reference}</b></p> : null}
                <span className="mt-2 inline-block"><Badge tone={STATUS_TONE[invoiceStatusOf(data, preview)] ?? "neutral"}>{invoiceStatusOf(data, preview)}</Badge></span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-paper/70 px-3.5 py-3">
                <p className="text-[10.5px] font-bold tracking-[0.14em] text-text-faint uppercase">Bill to</p>
                <p className="mt-1 font-display text-[15px] font-bold text-text">{previewCust?.name}</p>
                <p className="text-[12px] leading-relaxed text-text-soft">
                  {previewCust?.address || previewCust?.city}<br />{previewCust?.phone} · {previewCust?.email}<br />{previewCust?.taxNumber}
                </p>
              </div>
              <div className="rounded-lg bg-paper/70 px-3.5 py-3">
                <p className="text-[10.5px] font-bold tracking-[0.14em] text-text-faint uppercase">Payment summary</p>
                <p className="mt-1 flex justify-between text-[12.5px]"><span className="text-text-soft">Invoice total</span><b className="tnum">{money(preview.grandTotal)}</b></p>
                <p className="flex justify-between text-[12.5px]"><span className="text-text-soft">Received</span><b className="tnum text-[#0a6c47]">{money(previewPaid)}</b></p>
                <p className="mt-1 flex justify-between border-t border-line pt-1 text-[13px]"><span className="font-bold">Balance due</span><b className="tnum text-coral">{money(preview.grandTotal - previewPaid)}</b></p>
              </div>
            </div>

            <table className="mt-5 w-full border-collapse text-left">
              <thead>
                <tr className="bg-ink-900 text-white">
                  <th className="px-2.5 py-2 text-[10.5px] font-bold tracking-wide uppercase">#</th>
                  <th className="px-2.5 py-2 text-[10.5px] font-bold tracking-wide uppercase">Description</th>
                  <th className="px-2.5 py-2 text-right text-[10.5px] font-bold tracking-wide uppercase">Qty</th>
                  <th className="px-2.5 py-2 text-right text-[10.5px] font-bold tracking-wide uppercase">Rate</th>
                  <th className="px-2.5 py-2 text-right text-[10.5px] font-bold tracking-wide uppercase">Disc</th>
                  <th className="px-2.5 py-2 text-right text-[10.5px] font-bold tracking-wide uppercase">Tax</th>
                  <th className="px-2.5 py-2 text-right text-[10.5px] font-bold tracking-wide uppercase">Amount</th>
                </tr>
              </thead>
              <tbody>
                {previewLines.map((l, idx) => (
                  <tr key={l.id} className={idx % 2 ? "bg-paper/50" : ""}>
                    <td className="border-b border-line-soft px-2.5 py-2 text-[12px]">{idx + 1}</td>
                    <td className="border-b border-line-soft px-2.5 py-2 text-[12.5px] font-medium">{l.description}</td>
                    <td className="tnum border-b border-line-soft px-2.5 py-2 text-right text-[12px]">{qtyFmt(l.qty)} {l.unit}</td>
                    <td className="tnum border-b border-line-soft px-2.5 py-2 text-right text-[12px]">{money(l.rate, { symbol: false })}</td>
                    <td className="tnum border-b border-line-soft px-2.5 py-2 text-right text-[12px]">{l.discountPct}%</td>
                    <td className="tnum border-b border-line-soft px-2.5 py-2 text-right text-[12px]">{l.taxPct}%</td>
                    <td className="tnum border-b border-line-soft px-2.5 py-2 text-right text-[12.5px] font-semibold">{money(l.lineTotal, { symbol: false })}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-4 flex flex-wrap justify-between gap-4">
              <div className="max-w-sm text-[11.5px] leading-relaxed text-text-soft">
                <p className="font-bold text-text">Terms</p>
                <p>{preview.terms || data.settings.invoiceTerms}</p>
                {preview.notes ? <p className="mt-2"><b className="text-text">Notes:</b> {preview.notes}</p> : null}
                
              </div>
              <div className="w-full max-w-[16rem] space-y-1 rounded-lg border border-line px-3.5 py-3 text-[12.5px]">
                <p className="flex justify-between"><span className="text-text-soft">Subtotal</span><span className="tnum">{money(preview.subtotal)}</span></p>
                <p className="flex justify-between"><span className="text-text-soft">Discount</span><span className="tnum text-coral">− {money(preview.discountTotal)}</span></p>
                <p className="flex justify-between"><span className="text-text-soft">Tax</span><span className="tnum">{money(preview.taxTotal)}</span></p>
                <p className="mt-1 flex justify-between border-t border-line pt-1.5 text-[15px]"><span className="font-bold">Total</span><span className="tnum font-display font-bold text-brand-700">{money(preview.grandTotal)}</span></p>
                <p className="mt-3 border-t border-dashed border-line pt-2 text-[11px] text-text-faint">
                  {data.settings.bankName} · {data.settings.bankAccount}
                </p>
                <p className="pt-6 text-center text-[11px] text-text-faint">Authorised signature</p>
              </div>
            </div>
            <p className="mt-5 border-t border-line pt-3 text-center text-[11px] text-text-faint">{data.settings.invoiceFooter}</p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && remove("invoices", confirm.id, `Order ${confirm.docNo} moved to Recycle Bin`)}
        title="Move order to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirm?.docNo}</b> will leave the sales register and the customer balance will be recalculated. Stock issued against it is returned. You can restore it from the Recycle Bin.</p>}
      />
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading orders…</div>}>
      <SalesInner />
    </Suspense>
  );
}