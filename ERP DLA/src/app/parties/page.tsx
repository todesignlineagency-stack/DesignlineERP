"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownLeft, ArrowUpRight, Download, FileText, Pencil, Plus, ReceiptText, Trash2, UserPlus, Users,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { partyBalance, partyLedger, type PartyRow } from "@/lib/calc";
import { cn, fmtDate, hueFor, money } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { PageHeader, MiniStat } from "@/components/stat";
import {
  Avatar, Badge, Button, ConfirmDialog, Drawer, EmptyState, Field, FormGrid, IconButton, Input,
  KeyVal, Modal, Pagination, Panel, PanelHead, SearchBox, Select, STATUS_TONE, TableShell, Tabs, TD, TH, TR, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 12;

const BLANK = {
  name: "", code: "", type: "customer", contactPerson: "", phone: "", email: "", city: "", address: "",
  taxNumber: "", openingBalance: 0, openingBalanceType: "debit", notes: "",
};

function PartiesInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<"customer" | "vendor" | "all">("customer");
  const [q, setQ] = useState("");
  const [cityFilter, setCityFilter] = useState("all");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [sort, setSort] = useState<{ key: "name" | "balance" | "code"; dir: "asc" | "desc" }>({ key: "code", dir: "asc" });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PartyRow | null>(null);
  const [form, setForm] = useState({ ...BLANK });
  const [formOpen, setFormOpen] = useState(false);
  const [detail, setDetail] = useState<PartyRow | null>(null);
  const [confirm, setConfirm] = useState<PartyRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const nq = params.get("q");
    if (nq) setQ(nq);
    const t = params.get("tab");
    if (t === "customer" || t === "vendor" || t === "all") setTab(t);
    const nw = params.get("new");
    if (nw === "customer" || nw === "vendor") {
      setTab(nw);
      setForm({ ...BLANK, type: nw, openingBalanceType: nw === "vendor" ? "credit" : "debit" });
      setEditing(null);
      setFormOpen(true);
    }
  }, [params]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    let list = data.parties
      .filter((p) => (tab === "all" ? true : p.type === tab))
      .map((p) => ({ ...p, balance: partyBalance(data, p.id) }))
      .filter((p) => (cityFilter === "all" ? true : p.city === cityFilter))
      .filter((p) =>
        balanceFilter === "all" ? true : balanceFilter === "dues" ? p.balance > 0.5 : Math.abs(p.balance) <= 0.5,
      );
    if (term) {
      list = list.filter((p) =>
        [p.name, p.code, p.phone, p.email, p.city, p.contactPerson].some((v) => v.toLowerCase().includes(term)),
      );
    }
    list.sort((a, b) => {
      const dir = sort.dir === "asc" ? 1 : -1;
      if (sort.key === "balance") return (a.balance - b.balance) * dir;
      return String(a[sort.key]).localeCompare(String(b[sort.key])) * dir;
    });
    return list;
  }, [data, tab, q, cityFilter, balanceFilter, sort]);

  useEffect(() => { setPage(1); }, [q, tab, cityFilter, balanceFilter]);

  if (!data) return null;

  const cities = [...new Set(data.parties.map((p) => p.city).filter(Boolean))].sort();
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalDues = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
  const totalAdvance = rows.reduce((s, r) => s + Math.min(0, r.balance), 0);

  const openCreate = (type: "customer" | "vendor") => {
    setEditing(null);
    setForm({ ...BLANK, type, openingBalanceType: type === "vendor" ? "credit" : "debit" });
    setFormOpen(true);
  };
  const openEdit = (p: PartyRow) => {
    setEditing(p);
    setForm({
      name: p.name, code: p.code, type: p.type, contactPerson: p.contactPerson, phone: p.phone, email: p.email,
      city: p.city, address: p.address, taxNumber: p.taxNumber, openingBalance: p.openingBalance,
      openingBalanceType: p.openingBalanceType, notes: p.notes,
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) { toast({ tone: "danger", title: "Name required", body: "Enter the party name before saving." }); return; }
    setBusy(true);
    const payload = { ...form, openingBalance: Number(form.openingBalance) || 0 };
    if (editing) await update("parties", { id: editing.id, ...payload }, `${form.name} updated`);
    else await create("parties", payload, `${form.name} added as ${form.type}`);
    setBusy(false);
    setFormOpen(false);
  };

  const doDelete = async (p: PartyRow) => {
    const ok = await remove("parties", p.id, `${p.name} moved to Recycle Bin`);
    if (ok) {
      toast({
        tone: "info", title: "Record recoverable",
        body: "Open the Recycle Bin to restore or permanently delete it.",
      });
      if (detail?.id === p.id) setDetail(null);
    }
  };

  const exportRows = () =>
    rows.map((r) => ({
      Code: r.code, Type: r.type, Name: r.name, Contact: r.contactPerson, Phone: r.phone, Email: r.email,
      City: r.city, "Opening Balance": r.openingBalance, "Current Balance": r.balance,
    }));

  const ledger = detail ? partyLedger(data, detail.id) : [];
  const detailBalance = detail ? partyBalance(data, detail.id) : 0;
  const detailInvoices = detail ? data.invoices.filter((i) => i.customerId === detail.id) : [];
  const detailPayments = detail ? data.payments.filter((p) => p.partyId === detail.id) : [];

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Relationships"
        title="Customers & vendors"
        description="Opening balances, complete transaction history and running ledgers. Every sale, receipt, bill and payout posted elsewhere in the ERP appears here instantly."
        actions={
          <>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([{ name: tab, rows: exportRows() }], `dla-${tab}s.xlsx`)}>Excel</Button>
            <Button
              variant="secondary" icon={<FileText size={15} />}
              onClick={() =>
                exportPdf({
                  filename: `dla-${tab}-list`, title: `${tab === "vendor" ? "Vendor" : tab === "customer" ? "Customer" : "Party"} balances`,
                  company: data.settings, head: ["Code", "Name", "Phone", "City", "Opening", "Balance"],
                  body: rows.map((r) => [r.code, r.name, r.phone, r.city, r.openingBalance, r.balance]),
                  summary: [["Accounts", String(rows.length)], ["Total outstanding", money(totalDues)]],
                  landscape: true,
                })
              }
            >
              PDF
            </Button>
            <Button variant="primary" icon={<UserPlus size={15} />} onClick={() => openCreate(tab === "vendor" ? "vendor" : "customer")}>
              Add {tab === "vendor" ? "vendor" : "customer"}
            </Button>
          </>
        }
      />

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Customers" value={`${data.parties.filter((p) => p.type === "customer").length}`} tone="brand" />
        <MiniStat label="Vendors" value={`${data.parties.filter((p) => p.type === "vendor").length}`} tone="amber" />
        <MiniStat label="Outstanding in view" value={totalDues} tone="coral" />
        <MiniStat label="Advance / credit" value={Math.abs(totalAdvance)} tone="emerald" />
      </div>

      <Panel className="anim-rise">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
          <Tabs
            value={tab} onChange={setTab}
            tabs={[
              { id: "customer", label: "Customers", count: data.parties.filter((p) => p.type === "customer").length, icon: <Users size={14} /> },
              { id: "vendor", label: "Vendors", count: data.parties.filter((p) => p.type === "vendor").length, icon: <ArrowUpRight size={14} /> },
              { id: "all", label: "All parties", count: data.parties.length },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Search name, code, phone…" className="w-full sm:w-64" />
            <Select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="w-auto">
              <option value="all">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select value={balanceFilter} onChange={(e) => setBalanceFilter(e.target.value)} className="w-auto">
              <option value="all">Any balance</option>
              <option value="dues">With dues</option>
              <option value="clear">Settled</option>
            </Select>
          </div>
        </div>

        {view.length ? (
          <>
            <TableShell>
              <thead>
                <tr>
                  <TH onClick={() => setSort({ key: "code", dir: sort.dir === "asc" ? "desc" : "asc" })} sorted={sort.key === "code" ? sort.dir : null}>Code</TH>
                  <TH onClick={() => setSort({ key: "name", dir: sort.dir === "asc" ? "desc" : "asc" })} sorted={sort.key === "name" ? sort.dir : null}>Party</TH>
                  <TH>Contact</TH><TH>City</TH>
                  <TH align="right">Opening</TH>
                  <TH align="right" onClick={() => setSort({ key: "balance", dir: sort.dir === "asc" ? "desc" : "asc" })} sorted={sort.key === "balance" ? sort.dir : null}>Balance</TH>
                  <TH align="right">Actions</TH>
                </tr>
              </thead>
              <tbody>
                {view.map((p) => (
                  <TR key={p.id} className="cursor-pointer" onClick={() => setDetail(p)}>
                    <TD className="tnum font-semibold text-brand-700">{p.code}</TD>
                    <TD>
                      <span className="flex items-center gap-2.5">
                        <Avatar name={p.name} hue={hueFor(p.name)} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-text">{p.name}</span>
                          <span className="block truncate text-[11.5px] text-text-faint">{p.contactPerson || p.email || "—"}</span>
                        </span>
                      </span>
                    </TD>
                    <TD className="tnum text-text-soft">{p.phone || "—"}</TD>
                    <TD>{p.city || "—"}</TD>
                    <TD align="right" className="tnum text-text-soft">
                      {money(p.openingBalance, { symbol: false })} <span className="text-[10.5px] text-text-faint uppercase">{p.openingBalanceType === "credit" ? "Cr" : "Dr"}</span>
                    </TD>
                    <TD align="right">
                      <span className={cn("tnum font-bold", p.balance > 0.5 ? "text-[#9b2d1b]" : p.balance < -0.5 ? "text-[#0a6c47]" : "text-text-faint")}>
                        {money(Math.abs(p.balance), { symbol: false })}
                        <span className="ml-1 text-[10px] font-semibold uppercase">{p.balance > 0.5 ? (p.type === "vendor" ? "payable" : "due") : p.balance < -0.5 ? "advance" : "clear"}</span>
                      </span>
                    </TD>
                    <TD align="right" onClick={(e) => e.stopPropagation()}>
                      <span className="inline-flex gap-1.5">
                        <IconButton label="Open ledger" onClick={() => setDetail(p)}><ReceiptText size={14} /></IconButton>
                        <IconButton label="Edit party" onClick={() => openEdit(p)}><Pencil size={14} /></IconButton>
                        <IconButton label="Delete party" onClick={() => setConfirm(p)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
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
            title="No matching parties" body="Adjust the filters, or add a new customer or vendor to start recording transactions against them."
            icon={<Users size={22} />} action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => openCreate(tab === "vendor" ? "vendor" : "customer")}>Add party</Button>}
          />
        )}
      </Panel>

      {/* ------------------------------ ledger drawer ------------------------------ */}
      <Drawer
        open={!!detail} onClose={() => setDetail(null)}
        title={detail?.name ?? ""} accent={detail ? hueFor(detail.name) : "#0FA8A0"}
        subtitle={detail ? `${detail.code} · ${detail.type === "vendor" ? "Vendor" : "Customer"} · ${detail.city || "no city"}` : ""}
        footer={
          detail ? (
            <>
              <Button variant="ghost" onClick={() => setDetail(null)}>Close</Button>
              <Button variant="secondary" icon={<Pencil size={14} />} onClick={() => { openEdit(detail); setDetail(null); }}>Edit</Button>
              <Button
                variant="secondary" icon={<FileText size={14} />}
                onClick={() =>
                  exportPdf({
                    filename: `ledger-${detail.code}`, title: `Ledger — ${detail.name}`,
                    subtitle: `${detail.code} · generated ${fmtDate(new Date())}`, company: data.settings,
                    head: ["Date", "Type", "Doc #", "Description", "Debit", "Credit", "Balance"],
                    body: ledger.map((l) => [fmtDate(l.date), l.type, l.docNo, l.description, l.debit || "", l.credit || "", l.balance]),
                    summary: [["Closing balance", money(Math.abs(detailBalance))], ["Entries", String(ledger.length)]],
                    landscape: true,
                  })
                }
              >
                Export ledger
              </Button>
              <Button
                variant="primary" icon={detail.type === "vendor" ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
                onClick={() => router.push(`/payments?new=${detail.type === "vendor" ? "out" : "in"}&party=${detail.id}`)}
              >
                {detail.type === "vendor" ? "Pay vendor" : "Receive payment"}
              </Button>
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <MiniStat label="Closing balance" value={Math.abs(detailBalance)} tone={detailBalance > 0.5 ? "coral" : "emerald"} />
              <MiniStat label="Documents" value={`${ledger.length}`} tone="brand" />
              <MiniStat label="Opening" value={detail.openingBalance} tone="amber" />
            </div>

            <Panel>
              <PanelHead title="Party profile" subtitle="Contact and account details" />
              <div className="px-4 py-2">
                <KeyVal label="Contact person" value={detail.contactPerson || "—"} />
                <KeyVal label="Phone" value={detail.phone || "—"} mono />
                <KeyVal label="Email" value={detail.email || "—"} />
                <KeyVal label="Address" value={detail.address || "—"} />
                <KeyVal label="Tax number" value={detail.taxNumber || "—"} mono />
                <KeyVal label="Status" value={<Badge tone={detail.isActive ? "emerald" : "neutral"}>{detail.isActive ? "Active" : "Inactive"}</Badge>} />
                {detail.notes ? <KeyVal label="Notes" value={detail.notes} /> : null}
              </div>
            </Panel>

            <Panel>
              <PanelHead title="Account ledger" subtitle="Chronological running balance" />
              {ledger.length ? (
                <TableShell className="max-h-96 overflow-y-auto">
                  <thead><tr><TH>Date</TH><TH>Type</TH><TH>Doc #</TH><TH align="right">Debit</TH><TH align="right">Credit</TH><TH align="right">Balance</TH></tr></thead>
                  <tbody>
                    {ledger.map((l) => (
                      <TR key={`${l.type}-${l.id}`}>
                        <TD className="tnum whitespace-nowrap">{fmtDate(l.date)}</TD>
                        <TD>
                          <Badge tone={l.type === "Invoice" ? "brand" : l.type === "Receipt" ? "emerald" : l.type === "Payment" ? "coral" : l.type === "Purchase / Bill" ? "amber" : "neutral"}>{l.type}</Badge>
                        </TD>
                        <TD className="tnum">{l.docNo}</TD>
                        <TD align="right" className="tnum">{l.debit ? money(l.debit, { symbol: false }) : "—"}</TD>
                        <TD align="right" className="tnum">{l.credit ? money(l.credit, { symbol: false }) : "—"}</TD>
                        <TD align="right" className="tnum font-bold">{money(l.balance, { symbol: false })}</TD>
                      </TR>
                    ))}
                  </tbody>
                </TableShell>
              ) : (
                <EmptyState title="No transactions yet" body="Create an order or record a payment for this party and the ledger will build itself." />
              )}
            </Panel>

            {detailInvoices.length ? (
              <Panel>
                <PanelHead title="Related invoices" subtitle={`${detailInvoices.length} document(s)`} />
                <ul className="divide-y divide-line-soft">
                  {detailInvoices.slice(0, 6).map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                      <span className="tnum font-semibold text-brand-700">{i.docNo}</span>
                      <span className="text-text-faint">{fmtDate(i.date)}</span>
                      <Badge tone={STATUS_TONE[i.status] ?? "neutral"}>{i.status}</Badge>
                      <span className="tnum font-semibold">{money(i.grandTotal, { symbol: false })}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}

            {detailPayments.length ? (
              <Panel>
                <PanelHead title="Payment history" subtitle={`${detailPayments.length} receipt(s) / payout(s)`} />
                <ul className="divide-y divide-line-soft">
                  {detailPayments.slice(0, 6).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                      <span className="tnum font-semibold text-brand-700">{p.docNo}</span>
                      <Badge tone={STATUS_TONE[p.method] ?? "neutral"}>{p.method}</Badge>
                      <span className="text-text-faint">{fmtDate(p.date)}</span>
                      <span className={cn("tnum font-semibold", p.direction === "in" ? "text-[#0a6c47]" : "text-[#9b2d1b]")}>
                        {p.direction === "in" ? "+" : "−"}{money(p.amount, { symbol: false })}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      {/* --------------------------------- form ---------------------------------- */}
      <Modal
        open={formOpen} onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : `Add ${form.type === "vendor" ? "vendor" : "customer"}`}
        subtitle={editing ? `Record ${editing.code} — the ID never changes, so linked invoices stay attached.` : "A party code is generated automatically if you leave it blank."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create party"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Field label="Party name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Nishat Lifestyle Pvt Ltd" autoFocus /></Field>
            <Field label="Party code" hint="optional"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="auto" /></Field>
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, openingBalanceType: e.target.value === "vendor" ? "credit" : "debit" })}>
                <option value="customer">Customer</option><option value="vendor">Vendor</option>
              </Select>
            </Field>
            <Field label="Contact person"><Input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+92 3xx xxxxxxx" /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="City"><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
            <Field label="Tax / NTN"><Input value={form.taxNumber} onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} /></Field>
          </FormGrid>
          <Field label="Address"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <FormGrid>
            <Field label="Opening balance" hint="carried forward">
              <Input type="number" step="0.01" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} />
            </Field>
            <Field label="Balance side">
              <Select value={form.openingBalanceType} onChange={(e) => setForm({ ...form, openingBalanceType: e.target.value })}>
                <option value="debit">Debit — they owe us</option>
                <option value="credit">Credit — we owe them</option>
              </Select>
            </Field>
          </FormGrid>
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Payment terms, preferences, internal notes…" /></Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && doDelete(confirm)}
        title="Move to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={
          <>
            <p><b className="text-text">{confirm?.name}</b> ({confirm?.code}) will be removed from active lists and reports.</p>
            <p>Nothing is destroyed — the record moves to the Recycle Bin with its full history and can be restored at any time.</p>
          </>
        }
      />
    </div>
  );
}

export default function PartiesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading parties…</div>}>
      <PartiesInner />
    </Suspense>
  );
}