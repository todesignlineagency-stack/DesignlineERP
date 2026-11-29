"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, Building2, CircleDollarSign, Clock3, FileSpreadsheet,
  HandCoins, Landmark, PackageX, ReceiptText, TrendingUp, Users, Wallet,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  dashboardMetrics, expenseByCategory, invoiceStatusOf, lowStockItems, monthlySeries,
  partyBalance, topCustomers, yearlySeries, type Dataset,
} from "@/lib/calc";
import { cn, compact, fmtDate, money, round2 } from "@/lib/format";
import { AreaLineChart, BarChart, Donut, Gauge, HBars } from "@/components/charts";
import { StatCard, MiniStat, PageHeader } from "@/components/stat";
import { Badge, Button, EmptyState, Panel, PanelHead, STATUS_TONE, TableShell, TD, TH, TR, Tabs } from "@/components/ui";

type FeedRow = { id: string; date: string; docNo: string; label: string; kind: string; amount: number; tone: "in" | "out" | "sale"; method?: string; href: string };

function buildFeed(d: Dataset, limit = 14): FeedRow[] {
  const rows: FeedRow[] = [];
  for (const i of d.invoices) {
    const c = d.parties.find((p) => p.id === i.customerId);
    rows.push({ id: i.id, date: i.date, docNo: i.docNo, label: c?.name ?? "—", kind: "Sales Invoice", amount: i.grandTotal, tone: "sale", href: "/sales" });
  }
  for (const p of d.payments) {
    const party = d.parties.find((x) => x.id === p.partyId);
    rows.push({
      id: p.id, date: p.date, docNo: p.docNo, label: party?.name ?? "—",
      kind: p.direction === "in" ? "Receipt" : "Vendor Payment",
      amount: p.amount, tone: p.direction === "in" ? "in" : "out", method: p.method, href: "/payments",
    });
  }
  for (const e of d.expenses) {
    const cat = d.expenseCategories.find((c) => c.id === e.categoryId);
    rows.push({ id: e.id, date: e.date, docNo: e.docNo, label: e.description || cat?.name || "Expense", kind: "Expense", amount: e.amount, tone: "out", method: e.method, href: "/expenses" });
  }
  for (const m of d.cashMovements) {
    rows.push({
      id: m.id, date: m.date, docNo: m.docNo, label: m.description,
      kind: m.type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      amount: m.amount, tone: m.type === "cash_in" || m.type === "bank_withdraw" ? "in" : "out", href: "/cash-bank",
    });
  }
  return rows.sort((a, b) => (a.date === b.date ? b.docNo.localeCompare(a.docNo) : b.date.localeCompare(a.date))).slice(0, limit);
}

export default function DashboardPage() {
  const { data } = useStore();
  const router = useRouter();
  const [range, setRange] = useState<"6" | "12" | "24">("12");
  const [feedFilter, setFeedFilter] = useState<"all" | "sale" | "in" | "out">("all");

  const m = useMemo(() => (data ? dashboardMetrics(data) : null), [data]);
  const series = useMemo(() => (data ? monthlySeries(data, Number(range)) : []), [data, range]);
  const years = useMemo(() => (data ? yearlySeries(data) : []), [data]);
  const feed = useMemo(() => (data ? buildFeed(data) : []), [data]);
  const top = useMemo(() => (data ? topCustomers(data) : []), [data]);
  const expCats = useMemo(() => (data ? expenseByCategory(data).slice(0, 7) : []), [data]);
  const low = useMemo(() => (data ? lowStockItems(data) : []), [data]);

  if (!data || !m) return null;

  const receivables = data.parties
    .filter((p) => p.type === "customer")
    .map((p) => ({ p, bal: partyBalance(data, p.id) }))
    .filter((x) => x.bal > 0)
    .sort((a, b) => b.bal - a.bal);
  const payables = data.parties
    .filter((p) => p.type === "vendor")
    .map((p) => ({ p, bal: partyBalance(data, p.id) }))
    .filter((x) => x.bal > 0)
    .sort((a, b) => b.bal - a.bal);

  const filteredFeed = feedFilter === "all" ? feed : feed.filter((f) => f.tone === feedFilter);
  const spark = series.map((s) => s.sales);
  const collectionRate = m.totalSales > 0 ? (m.totalReceived / m.totalSales) * 100 : 0;

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker={`${data.settings.companyName} · ${fmtDate(new Date())}`}
        title="Business dashboard"
        description="Every figure below is calculated from live saved records — invoices raise balances, receipts settle them, and cash and bank positions follow each movement."
        actions={
          <>
            <Link href="/payments?new=out"><Button variant="amber" icon={<ArrowUpRight size={15} />}>Pay vendor</Button></Link>
            <Link href="/sales?new=1"><Button variant="primary" icon={<ReceiptText size={15} />}>New order</Button></Link>
            <Link href="/reports"><Button variant="secondary" icon={<TrendingUp size={15} />}>Open reports</Button></Link>
          </>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Sales" value={money(m.totalSales, { decimals: 0 })} sub={`${m.invoiceCount} confirmed invoices`} icon={<ReceiptText size={17} />} accent="#0FA8A0" trend={m.growth} spark={spark} delay={0} onClick={() => router.push("/sales")} />
        <StatCard label="Total Received" value={money(m.totalReceived, { decimals: 0 })} sub={`${collectionRate.toFixed(0)}% of billed value collected`} icon={<HandCoins size={17} />} accent="#17B87A" spark={series.map((s) => s.received)} delay={40} onClick={() => router.push("/payments?tab=in")} />
        <StatCard label="Outstanding" value={money(m.outstanding, { decimals: 0 })} sub={`${receivables.length} customers with dues`} icon={<Clock3 size={17} />} accent="#F2A93B" delay={80} onClick={() => router.push("/parties")} />
        <StatCard label="Vendor Payments" value={money(m.vendorPaid, { decimals: 0 })} sub={`${m.vendorPaymentCount} supplier payout(s)`} icon={<ArrowUpRight size={17} />} accent="#C9A227" spark={series.map((s) => s.paidOut)} delay={120} onClick={() => router.push("/payments?tab=out")} />
        <StatCard label="Total Expenses" value={money(m.totalExpenses, { decimals: 0 })} sub={`${data.expenses.length} recorded entries`} icon={<Building2 size={17} />} accent="#F0563E" spark={series.map((s) => s.expenses)} delay={160} onClick={() => router.push("/expenses")} />
        <StatCard label="Vendor Payable" value={money(m.vendorPayable, { decimals: 0 })} sub={`${payables.length} vendor(s) with dues`} icon={<Users size={17} />} accent="#D97706" delay={200} onClick={() => router.push("/parties?tab=vendor")} />
        <StatCard label="Cash in Hand" value={money(m.cash, { decimals: 0 })} sub="Counter & petty cash float" icon={<Wallet size={17} />} accent="#7A4F9E" delay={240} onClick={() => router.push("/cash-bank")} />
        <StatCard label="Bank Balance" value={money(m.bank, { decimals: 0 })} sub={`${data.settings.bankName} · ${data.settings.bankAccount}`} icon={<Landmark size={17} />} accent="#2F80ED" delay={280} onClick={() => router.push("/cash-bank")} />
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel className="anim-rise overflow-hidden">
          <PanelHead
            title="Sales, receipts & expenses"
            subtitle="Rolling monthly performance from saved documents"
            icon={<TrendingUp size={15} />}
            right={
              <Tabs
                size="sm"
                value={range}
                onChange={setRange}
                tabs={[{ id: "6", label: "6M" }, { id: "12", label: "12M" }, { id: "24", label: "24M" }]}
              />
            }
          />
          <div className="px-2 py-3 sm:px-4">
            <AreaLineChart
              points={series.map((s) => ({ label: s.label, values: [s.sales, s.received, s.expenses] }))}
              series={[
                { name: "Sales", color: "#0FA8A0" },
                { name: "Received", color: "#17B87A", type: "line" },
                { name: "Expenses", color: "#F0563E", type: "line" },
              ]}
              height={272}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-line-soft px-4 py-3 sm:grid-cols-4">
            <MiniStat label="This month sales" value={m.monthSales} tone="brand" />
            <MiniStat label="This month expenses" value={m.monthExpenses} tone="coral" />
            <MiniStat label="Year to date sales" value={m.yearSales} tone="emerald" />
            <MiniStat label="Net profit (all time)" value={m.netProfit} tone={m.netProfit >= 0 ? "emerald" : "coral"} />
          </div>
        </Panel>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
            <PanelHead title="Money position" subtitle="Receivable vs payable" icon={<CircleDollarSign size={15} />} />
            <div className="px-4 py-4">
              <Donut
                centerLabel="Net position"
                centerValue={compact(m.outstanding - m.vendorPayable)}
                slices={[
                  { name: "Customer receivable", value: m.outstanding, color: "#F2A93B" },
                  { name: "Vendor payable", value: m.vendorPayable, color: "#F0563E" },
                  { name: "Cash in hand", value: Math.max(0, m.cash), color: "#7A4F9E" },
                  { name: "Bank balance", value: Math.max(0, m.bank), color: "#2F80ED" },
                ]}
              />
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line-soft pt-3">
                <Gauge value={m.totalReceived} max={Math.max(m.totalSales, 1)} label="Collection rate" color="#17B87A" />
                <Gauge value={Math.max(0, m.netProfit)} max={Math.max(m.totalSales, 1)} label="Profit margin" color="#0FA8A0" />
              </div>
            </div>
          </Panel>
        </div>
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Panel className="anim-rise" style={{ animationDelay: "120ms" }}>
          <PanelHead
            title="Recent transactions"
            subtitle="Invoices, receipts, payments, expenses and cash movements"
            icon={<Clock3 size={15} />}
            right={
              <Tabs
                size="sm" value={feedFilter} onChange={setFeedFilter}
                tabs={[{ id: "all", label: "All" }, { id: "sale", label: "Sales" }, { id: "in", label: "Money in" }, { id: "out", label: "Money out" }]}
              />
            }
          />
          {filteredFeed.length ? (
            <TableShell>
              <thead>
                <tr>
                  <TH>Document</TH><TH>Party / detail</TH><TH>Type</TH><TH align="right">Amount</TH><TH align="right">Date</TH>
                </tr>
              </thead>
              <tbody>
                {filteredFeed.map((f) => (
                  <TR key={`${f.kind}-${f.id}`}>
                    <TD>
                      <Link href={f.href} className="tnum font-semibold text-brand-700 hover:underline">{f.docNo}</Link>
                    </TD>
                    <TD className="max-w-[220px] truncate">{f.label}</TD>
                    <TD>
                      <span className="inline-flex items-center gap-1.5">
                        <span className={cn("grid h-6 w-6 place-items-center rounded-md", f.tone === "in" ? "bg-emerald-soft text-[#0a6c47]" : f.tone === "out" ? "bg-coral-soft text-[#9b2d1b]" : "bg-brand-50 text-brand-700")}>
                          {f.tone === "in" ? <ArrowDownLeft size={13} /> : f.tone === "out" ? <ArrowUpRight size={13} /> : <ReceiptText size={13} />}
                        </span>
                        <span className="text-[12.5px] text-text-soft">{f.kind}</span>
                        {f.method ? <Badge tone={STATUS_TONE[f.method] ?? "neutral"}>{f.method}</Badge> : null}
                      </span>
                    </TD>
                    <TD align="right" className={cn("tnum font-semibold", f.tone === "in" ? "text-[#0a6c47]" : f.tone === "out" ? "text-[#9b2d1b]" : "text-text")}>
                      {f.tone === "out" ? "−" : "+"}{money(f.amount, { symbol: false })}
                    </TD>
                    <TD align="right" className="tnum text-text-soft">{fmtDate(f.date)}</TD>
                  </TR>
                ))}
              </tbody>
            </TableShell>
          ) : (
            <EmptyState title="Nothing here yet" body="Create your first order or record a payment and it will appear in this feed immediately." icon={<ReceiptText size={22} />} />
          )}
        </Panel>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "160ms" }}>
            <PanelHead title="Top customers" subtitle="By confirmed sales value" icon={<Users size={15} />} right={<Link href="/parties" className="text-[12px] font-semibold text-brand-700 hover:underline">All parties</Link>} />
            <div className="px-4 py-4">
              {top.length ? (
                <HBars rows={top.map((t) => ({ name: t.party!.name, value: t.total }))} />
              ) : (
                <p className="py-6 text-center text-[13px] text-text-faint">No sales recorded yet.</p>
              )}
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "200ms" }}>
            <PanelHead title="Expense split" subtitle="All recorded expense heads" icon={<Building2 size={15} />} right={<Link href="/expenses" className="text-[12px] font-semibold text-brand-700 hover:underline">Manage</Link>} />
            <div className="px-4 py-4">
              {expCats.length ? (
                <Donut size={168} thickness={22} centerLabel="Expenses" slices={expCats.map((c) => ({ name: c.name, value: c.total, color: c.color }))} />
              ) : (
                <p className="py-6 text-center text-[13px] text-text-faint">No expenses recorded yet.</p>
              )}
            </div>
          </Panel>
        </div>
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Panel className="anim-rise" style={{ animationDelay: "240ms" }}>
          <PanelHead title="Monthly summary" subtitle="Sales vs expenses vs net" icon={<TrendingUp size={15} />} />
          <TableShell>
            <thead><tr><TH>Month</TH><TH align="right">Sales</TH><TH align="right">Received</TH><TH align="right">Expenses</TH><TH align="right">Net</TH></tr></thead>
            <tbody>
              {[...series].reverse().slice(0, 8).map((s) => (
                <TR key={s.key}>
                  <TD className="font-semibold">{s.label}</TD>
                  <TD align="right" className="tnum">{money(s.sales, { symbol: false, decimals: 0 })}</TD>
                  <TD align="right" className="tnum text-[#0a6c47]">{money(s.received, { symbol: false, decimals: 0 })}</TD>
                  <TD align="right" className="tnum text-[#9b2d1b]">{money(s.expenses, { symbol: false, decimals: 0 })}</TD>
                  <TD align="right" className={cn("tnum font-bold", s.profit >= 0 ? "text-brand-700" : "text-coral")}>{money(s.profit, { symbol: false, decimals: 0 })}</TD>
                </TR>
              ))}
            </tbody>
          </TableShell>
        </Panel>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "280ms" }}>
            <PanelHead title="Yearly summary" subtitle="Grouped by calendar year" icon={<Banknote size={15} />} />
            <div className="px-3 py-3">
              <BarChart
                height={190}
                points={years.map((y) => ({ label: y.label, values: [y.sales, y.expenses, y.profit] }))}
                series={[{ name: "Sales", color: "#0FA8A0" }, { name: "Expenses", color: "#F0563E" }, { name: "Profit", color: "#F2A93B" }]}
              />
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "320ms" }}>
            <PanelHead
              title="Low stock alerts" subtitle={`${low.length} product(s) at or below reorder level`} icon={<PackageX size={15} />}
              right={<Link href="/items" className="text-[12px] font-semibold text-brand-700 hover:underline">Items</Link>}
            />
            {low.length ? (
              <ul className="divide-y divide-line-soft">
                {low.slice(0, 5).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-text">{i.name}</span>
                      <span className="tnum block text-[11.5px] text-text-faint">{i.code} · reorder at {i.lowStockLevel}</span>
                    </span>
                    <Badge tone={i.stockQty <= 0 ? "coral" : "amber"}>{i.stockQty} {i.unit}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-4 py-6 text-center text-[13px] text-text-soft">Every product is above its reorder level. <span className="text-text-faint">Stock updates automatically when orders are saved.</span></div>
            )}
          </Panel>
        </div>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { href: "/payments?new=in", label: "Receive a payment", desc: "Settle a customer invoice", icon: <HandCoins size={16} />, accent: "#17B87A" },
          { href: "/payments?new=out", label: "Pay a vendor", desc: "Record supplier payout", icon: <ArrowUpRight size={16} />, accent: "#C9A227" },
          { href: "/expenses?new=1", label: "Record an expense", desc: "Cash, bank or on credit", icon: <Building2 size={16} />, accent: "#F0563E" },
          { href: "/cash-bank?new=1", label: "Cash / bank transfer", desc: "Deposit or withdraw funds", icon: <Banknote size={16} />, accent: "#2F80ED" },
          { href: "/import", label: "Import from Excel", desc: "Customers, vendors, products", icon: <FileSpreadsheet size={16} />, accent: "#F2A93B" },
        ].map((q, i) => (
          <Link
            key={q.href} href={q.href}
            className="anim-rise group flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[0_18px_34px_-26px_rgba(15,168,160,0.6)]"
            style={{ animationDelay: `${340 + i * 40}ms` }}
          >
            <span className="grid h-9 w-9 place-items-center rounded-lg" style={{ background: `${q.accent}18`, color: q.accent }}>{q.icon}</span>
            <span className="min-w-0">
              <span className="block text-[13.5px] font-bold text-text">{q.label}</span>
              <span className="block truncate text-[11.5px] text-text-faint">{q.desc}</span>
            </span>
            <ArrowUpRight size={15} className="ml-auto text-text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
          </Link>
        ))}
      </section>

      <p className="mt-5 text-center text-[11.5px] text-text-faint">
        Receivables {money(m.outstanding, { decimals: 0 })} across {receivables.length} accounts · Payables {money(m.vendorPayable, { decimals: 0 })} across {payables.length} vendors ·
        Ledger checksum <span className="tnum">{data.meta.checksum}</span> · Last refresh {fmtDate(data.meta.generatedAt)} {round2(collectionRate).toFixed(2)}% collected
      </p>
    </div>
  );
}

