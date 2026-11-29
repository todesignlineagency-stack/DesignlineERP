"use client";

import { useMemo, useState } from "react";
import { BarChart3, Download, FileText, Printer } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  cashBankBalances, cashFlowRows, expenseByCategory, inRange, isRevenueInvoice, itemPerformance,
  monthlySeries, partyBalance, partyLedger, profitAndLoss, yearlySeries,
} from "@/lib/calc";
import { cn, fmtDate, money, round2, todayISO } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import { AreaLineChart, BarChart, Donut, HBars } from "@/components/charts";
import { Badge, Button, EmptyState, Input, Panel, PanelHead, TableShell, TD, TH, TR } from "@/components/ui";

type ReportId = "daily" | "monthly" | "yearly" | "customers" | "vendors" | "payments" | "expenses" | "pnl" | "cashflow";

const REPORTS: Array<{ id: ReportId; label: string; hint: string }> = [
  { id: "daily", label: "Daily sales", hint: "Day-by-day billing and collections" },
  { id: "monthly", label: "Monthly sales", hint: "Month-by-month performance" },
  { id: "yearly", label: "Yearly sales", hint: "Calendar-year comparison" },
  { id: "customers", label: "Customer report", hint: "Billed, received and outstanding" },
  { id: "vendors", label: "Vendor report", hint: "Bills, payouts and payables" },
  { id: "payments", label: "Payment report", hint: "Receipts and payouts by method" },
  { id: "expenses", label: "Expense report", hint: "Spend by head and method" },
  { id: "pnl", label: "Profit & loss", hint: "Revenue less expenses" },
  { id: "cashflow", label: "Cash flow", hint: "Cash and bank movement" },
];

function localISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function monthStart() { const d = new Date(); return localISO(new Date(d.getFullYear(), d.getMonth(), 1)); }
function yearStart() { return `${new Date().getFullYear()}-01-01`; }

export default function ReportsPage() {
  const { data } = useStore();
  const [report, setReport] = useState<ReportId>("monthly");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(todayISO);
  const [presets] = useState(() => [
    { label: "Today", from: todayISO(), to: todayISO() },
    { label: "This month", from: monthStart(), to: todayISO() },
    { label: "This year", from: yearStart(), to: todayISO() },
    { label: "Last 12 months", from: new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10), to: todayISO() },
  ]);

  const built = useMemo(() => {
    if (!data) return null;
    const invoices = data.invoices.filter((i) => isRevenueInvoice(i) && inRange(i.date, from, to));
    const payments = data.payments.filter((p) => inRange(p.date, from, to));
    const expenses = data.expenses.filter((e) => inRange(e.date, from, to));
    const flows = cashFlowRows(data).filter((f) => inRange(f.date, from, to));
    const pnl = profitAndLoss(data, from, to);
    const balances = cashBankBalances(data);

    const revenue = round2(invoices.reduce((s, i) => s + i.grandTotal, 0));
    const received = round2(payments.filter((p) => p.direction === "in").reduce((s, p) => s + p.amount, 0));
    const paidOut = round2(payments.filter((p) => p.direction === "out").reduce((s, p) => s + p.amount, 0));
    const expenseTotal = round2(expenses.reduce((s, e) => s + e.amount, 0));

    const byDay = new Map<string, { sales: number; received: number; expenses: number; count: number }>();
    for (const i of invoices) {
      const k = i.date;
      const cur = byDay.get(k) ?? { sales: 0, received: 0, expenses: 0, count: 0 };
      cur.sales += i.grandTotal; cur.count += 1; byDay.set(k, cur);
    }
    for (const p of payments.filter((x) => x.direction === "in")) {
      const cur = byDay.get(p.date) ?? { sales: 0, received: 0, expenses: 0, count: 0 };
      cur.received += p.amount; byDay.set(p.date, cur);
    }
    for (const e of expenses) {
      const cur = byDay.get(e.date) ?? { sales: 0, received: 0, expenses: 0, count: 0 };
      cur.expenses += e.amount; byDay.set(e.date, cur);
    }
    const days = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));

    const months = monthlySeries(data, 14).filter((m) => inRange(`${m.key}-01`, from.slice(0, 7) + "-01", to.slice(0, 7) + "-31"));
    const years = yearlySeries(data);

    const customers = data.parties.filter((p) => p.type === "customer").map((p) => {
      const inv = invoices.filter((i) => i.customerId === p.id);
      const rec = payments.filter((x) => x.partyId === p.id && x.direction === "in");
      return {
        party: p, orders: inv.length,
        billed: round2(inv.reduce((s, i) => s + i.grandTotal, 0)),
        received: round2(rec.reduce((s, x) => s + x.amount, 0)),
        balance: partyBalance(data, p.id),
        entries: partyLedger(data, p.id).length,
      };
    }).sort((a, b) => b.billed - a.billed);

    const vendors = data.parties.filter((p) => p.type === "vendor").map((p) => {
      const bills = expenses.filter((e) => e.vendorId === p.id && e.method === "credit");
      const outs = payments.filter((x) => x.partyId === p.id && x.direction === "out");
      return {
        party: p, bills: bills.length,
        billed: round2(bills.reduce((s, e) => s + e.amount, 0)),
        paid: round2(outs.reduce((s, x) => s + x.amount, 0)),
        balance: partyBalance(data, p.id),
      };
    }).sort((a, b) => b.paid - a.paid);

    const byMethod = ["cash", "bank", "cheque", "online"].map((mth) => ({
      method: mth,
      in: round2(payments.filter((p) => p.method === mth && p.direction === "in").reduce((s, p) => s + p.amount, 0)),
      out: round2(payments.filter((p) => p.method === mth && p.direction === "out").reduce((s, p) => s + p.amount, 0)),
      count: payments.filter((p) => p.method === mth).length,
    }));

    const cats = expenseByCategory(data, { from, to });
    const items = itemPerformance(data);

    return { invoices, payments, expenses, flows, pnl, balances, revenue, received, paidOut, expenseTotal, days, months, years, customers, vendors, byMethod, cats, items };
  }, [data, from, to]);

  if (!data || !built) return null;

  const meta = REPORTS.find((r) => r.id === report)!;

  const table = (() => {
    switch (report) {
      case "daily":
        return {
          head: ["Date", "Orders", "Sales", "Received", "Expenses", "Net"],
          rows: built.days.map(([d, v]) => [fmtDate(d), String(v.count), v.sales, v.received, v.expenses, round2(v.sales - v.expenses)]),
        };
      case "monthly":
        return {
          head: ["Month", "Sales", "Received", "Expenses", "Profit"],
          rows: built.months.map((m) => [m.label, m.sales, m.received, m.expenses, m.profit]),
        };
      case "yearly":
        return {
          head: ["Year", "Sales", "Received", "Expenses", "Profit"],
          rows: built.years.map((y) => [y.label, y.sales, y.received, y.expenses, y.profit]),
        };
      case "customers":
        return {
          head: ["Code", "Customer", "City", "Orders", "Billed (range)", "Received (range)", "Closing balance"],
          rows: built.customers.map((c) => [c.party.code, c.party.name, c.party.city, String(c.orders), c.billed, c.received, c.balance]),
        };
      case "vendors":
        return {
          head: ["Code", "Vendor", "City", "Credit bills", "Billed (range)", "Paid (range)", "Payable"],
          rows: built.vendors.map((v) => [v.party.code, v.party.name, v.party.city, String(v.bills), v.billed, v.paid, v.balance]),
        };
      case "payments":
        return {
          head: ["Doc #", "Date", "Party", "Type", "Method", "Amount"],
          rows: built.payments.map((p) => [
            p.docNo, fmtDate(p.date), data.parties.find((x) => x.id === p.partyId)?.name ?? "",
            p.direction === "in" ? "Receipt" : "Payment", p.method, p.amount,
          ]),
        };
      case "expenses":
        return {
          head: ["Doc #", "Date", "Head", "Description", "Method", "Amount"],
          rows: built.expenses.map((e) => [
            e.docNo, fmtDate(e.date), data.expenseCategories.find((c) => c.id === e.categoryId)?.name ?? "—",
            e.description, e.method, e.amount,
          ]),
        };
      case "pnl":
        return {
          head: ["Line", "Detail", "Amount"],
          rows: [
            ["Revenue", `${built.invoices.length} confirmed invoices`, built.revenue],
            ["Discounts given", "Included in revenue above", -built.pnl.discounts],
            ...built.cats.map((c) => [`Expense — ${c.name}`, `${data.expenses.filter((e) => e.categoryId === c.id && inRange(e.date, from, to)).length} entries`, -c.total] as [string, string, number]),
            ["Net profit", `Margin ${built.pnl.margin.toFixed(1)}%`, built.pnl.netProfit],
          ] as Array<[string, string, number]>,
        };
      case "cashflow":
        return {
          head: ["Date", "Doc #", "Description", "Cash in", "Cash out", "Bank in", "Bank out"],
          rows: built.flows.map((f) => [fmtDate(f.date), f.docNo, f.description, f.cashIn, f.cashOut, f.bankIn, f.bankOut]),
        };
      default:
        return { head: [], rows: [] as Array<Array<string | number>> };
    }
  })();

  const numericTotals = table.rows.reduce<Record<number, number>>((acc, row) => {
    row.forEach((cell, idx) => { if (typeof cell === "number") acc[idx] = (acc[idx] ?? 0) + cell; });
    return acc;
  }, {});

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Analytics"
        title="Reports & statements"
        description="Nine live reports built from your saved documents. Pick a range, switch report, then export to Excel or a formatted PDF for clients and auditors."
        actions={
          <>
            <Button variant="secondary" icon={<Printer size={15} />} onClick={() => window.print()}>Print</Button>
            <Button
              variant="secondary" icon={<Download size={15} />}
              onClick={() => exportExcel([{
                name: meta.label.slice(0, 28),
                rows: table.rows.map((r) => Object.fromEntries(r.map((cell, i) => [table.head[i] ?? `Col ${i + 1}`, cell]))),
              }], `dla-${report}-report.xlsx`)}
            >Excel</Button>
            <Button
              variant="primary" icon={<FileText size={15} />}
              onClick={() => exportPdf({
                filename: `dla-${report}-report`, title: meta.label, company: data.settings, landscape: true,
                subtitle: `${fmtDate(from)} → ${fmtDate(to)}`,
                head: table.head,
                body: table.rows.map((r) => r.map((c) => (typeof c === "number" ? c : String(c)))),
                summary: [
                  ["Revenue", money(built.revenue)], ["Received", money(built.received)],
                  ["Expenses", money(built.expenseTotal)], ["Net profit", money(built.pnl.netProfit)],
                  ["Cash in hand", money(built.balances.cash)], ["Bank balance", money(built.balances.bank)],
                ],
              })}
            >Download PDF</Button>
          </>
        }
      />

      <Panel className="anim-rise mb-4">
        <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-4">
          <div className="flex flex-wrap gap-1.5">
            {REPORTS.map((r) => (
              <button
                key={r.id} type="button" onClick={() => setReport(r.id)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold transition",
                  report === r.id ? "border-brand-600 bg-brand-600 text-white shadow-[0_8px_18px_-12px_rgba(11,136,128,0.9)]" : "border-line bg-surface text-text-soft hover:border-brand-300 hover:text-text",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {presets.map((p) => (
              <button
                key={p.label} type="button" onClick={() => { setFrom(p.from); setTo(p.to); }}
                className={cn("rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition", from === p.from && to === p.to ? "border-amber-brand bg-amber-soft text-[#8a5b0c]" : "border-line bg-surface text-text-soft hover:border-amber-brand")}
              >
                {p.label}
              </button>
            ))}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[8.5rem] border-0 px-1 py-0.5 text-[12px]" aria-label="From date" />
              <span className="text-text-faint">→</span>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[8.5rem] border-0 px-1 py-0.5 text-[12px]" aria-label="To date" />
            </span>
          </div>
        </div>
      </Panel>

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MiniStat label="Revenue in range" value={built.revenue} tone="brand" />
        <MiniStat label="Received in range" value={built.received} tone="emerald" />
        <MiniStat label="Paid out in range" value={built.paidOut} tone="coral" />
        <MiniStat label="Expenses in range" value={built.expenseTotal} tone="coral" />
        <MiniStat label="Net profit in range" value={built.pnl.netProfit} tone={built.pnl.netProfit >= 0 ? "emerald" : "coral"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel className="anim-rise print-sheet">
          <PanelHead title={meta.label} subtitle={`${meta.hint} · ${fmtDate(from)} → ${fmtDate(to)}`} icon={<BarChart3 size={15} />} right={<Badge tone="brand">{table.rows.length} rows</Badge>} />

          {report === "monthly" || report === "daily" ? (
            <div className="border-b border-line-soft px-2 py-3 sm:px-4">
              {report === "monthly" ? (
                <AreaLineChart
                  points={built.months.map((m) => ({ label: m.label, values: [m.sales, m.received, m.expenses] }))}
                  series={[{ name: "Sales", color: "#0FA8A0" }, { name: "Received", color: "#17B87A", type: "line" }, { name: "Expenses", color: "#F0563E", type: "line" }]}
                />
              ) : (
                <BarChart
                  points={[...built.days].reverse().slice(-16).map(([d, v]) => ({ label: fmtDate(d).slice(0, 6), values: [v.sales, v.received, v.expenses] }))}
                  series={[{ name: "Sales", color: "#0FA8A0" }, { name: "Received", color: "#17B87A" }, { name: "Expenses", color: "#F0563E" }]}
                />
              )}
            </div>
          ) : null}
          {report === "yearly" ? (
            <div className="border-b border-line-soft px-2 py-3 sm:px-4">
              <BarChart
                points={built.years.map((y) => ({ label: y.label, values: [y.sales, y.received, y.expenses, y.profit] }))}
                series={[{ name: "Sales", color: "#0FA8A0" }, { name: "Received", color: "#17B87A" }, { name: "Expenses", color: "#F0563E" }, { name: "Profit", color: "#F2A93B" }]}
              />
            </div>
          ) : null}
          {report === "payments" ? (
            <div className="border-b border-line-soft px-2 py-3 sm:px-4">
              <BarChart
                points={built.byMethod.map((m) => ({ label: m.method, values: [m.in, m.out] }))}
                series={[{ name: "Money in", color: "#17B87A" }, { name: "Money out", color: "#F0563E" }]}
              />
            </div>
          ) : null}
          {report === "cashflow" ? (
            <div className="border-b border-line-soft px-2 py-3 sm:px-4">
              <AreaLineChart
                points={built.months.map((m) => ({ label: m.label, values: [m.received, m.expenses, m.profit] }))}
                series={[{ name: "Inflow", color: "#2F80ED" }, { name: "Outflow", color: "#F0563E", type: "line" }, { name: "Net", color: "#0FA8A0", type: "line" }]}
              />
            </div>
          ) : null}

          {table.rows.length ? (
            <TableShell className="print-body max-h-[30rem] overflow-y-auto">
              <thead>
                <tr>{table.head.map((h, i) => <TH key={h} align={i >= (report === "cashflow" ? 3 : report === "pnl" ? 2 : report === "payments" || report === "expenses" ? 5 : 2) ? "right" : "left"}>{h}</TH>)}</tr>
              </thead>
              <tbody>
                {table.rows.slice(0, 200).map((row, ri) => (
                  <TR key={ri}>
                    {row.map((cell, ci) => (
                      <TD
                        key={ci} align={typeof cell === "number" ? "right" : "left"}
                        className={cn(typeof cell === "number" && "tnum font-semibold", typeof cell === "number" && cell < 0 && "text-coral")}
                      >
                        {typeof cell === "number" ? money(cell, { symbol: false }) : cell}
                      </TD>
                    ))}
                  </TR>
                ))}
              </tbody>
              {Object.keys(numericTotals).length ? (
                <tfoot>
                  <tr className="bg-paper-2/70">
                    {table.head.map((h, i) => (
                      <TD key={h} align={numericTotals[i] !== undefined ? "right" : "left"} className={cn("font-bold", numericTotals[i] !== undefined && "tnum")}>
                        {i === 0 ? "Totals" : numericTotals[i] !== undefined ? money(numericTotals[i], { symbol: false }) : ""}
                      </TD>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </TableShell>
          ) : (
            <EmptyState title="Nothing in this range" body="Widen the date range or pick another preset — reports are always built from saved records, never estimates." />
          )}
        </Panel>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
            <PanelHead title="Profit & loss summary" subtitle="For the selected range" />
            <div className="space-y-1.5 px-4 py-4 text-[13px]">
              <p className="flex justify-between"><span className="text-text-soft">Revenue</span><b className="tnum">{money(built.revenue)}</b></p>
              <p className="flex justify-between"><span className="text-text-soft">Less discounts</span><b className="tnum text-coral">− {money(built.pnl.discounts)}</b></p>
              {built.cats.slice(0, 6).map((c) => (
                <p key={c.id} className="flex justify-between">
                  <span className="flex items-center gap-1.5 text-text-soft"><span className="h-2 w-2 rounded-sm" style={{ background: c.color }} />{c.name}</span>
                  <b className="tnum text-coral">− {money(c.total)}</b>
                </p>
              ))}
              <p className="mt-1 flex justify-between border-t border-line pt-2 text-[15px]"><span className="font-bold">Net profit</span><b className={cn("tnum font-display", built.pnl.netProfit >= 0 ? "text-[#0a6c47]" : "text-coral")}>{money(built.pnl.netProfit)}</b></p>
              <p className="text-right text-[11.5px] text-text-faint">Margin {built.pnl.margin.toFixed(1)}%</p>
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "140ms" }}>
            <PanelHead title="Top customers in range" subtitle="By billed value" />
            <div className="px-4 py-4">
              {built.customers.filter((c) => c.billed > 0).length ? (
                <HBars rows={built.customers.filter((c) => c.billed > 0).slice(0, 6).map((c) => ({ name: c.party.name, value: c.billed }))} />
              ) : <p className="py-5 text-center text-[13px] text-text-faint">No sales in this range.</p>}
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "200ms" }}>
            <PanelHead title="Expense mix in range" subtitle="By head" />
            <div className="px-4 py-4">
              {built.cats.length ? <Donut size={170} thickness={22} centerLabel="Spend" slices={built.cats.slice(0, 7).map((c) => ({ name: c.name, value: c.total, color: c.color }))} /> : <p className="py-5 text-center text-[13px] text-text-faint">No expenses in this range.</p>}
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "260ms" }}>
            <PanelHead title="Best selling items" subtitle="All time, by revenue" />
            <ul className="divide-y divide-line-soft">
              {built.items.slice(0, 6).map((p) => (
                <li key={p.item!.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <span className="min-w-0"><span className="block truncate font-semibold text-text">{p.item!.name}</span><span className="tnum block text-[11px] text-text-faint">{p.qty} sold</span></span>
                  <b className="tnum shrink-0">{money(p.revenue, { decimals: 0 })}</b>
                </li>
              ))}
              {!built.items.length ? <li className="px-4 py-5 text-center text-[13px] text-text-faint">No item sales yet.</li> : null}
            </ul>
          </Panel>
        </div>
      </section>
    </div>
  );
}