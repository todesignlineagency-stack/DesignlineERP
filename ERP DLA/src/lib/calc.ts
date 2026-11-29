import { monthKey, num, round2 } from "@/lib/format";

export type PartyRow = {
  id: string; code: string; type: string; name: string; contactPerson: string; phone: string;
  email: string; address: string; city: string; taxNumber: string; openingBalance: number;
  openingBalanceType: string; notes: string; isActive: boolean; createdAt: string; updatedAt: string;
  deletedAt: string | null;
};
export type ItemRow = {
  id: string; code: string; name: string; type: string; categoryId: string | null; unit: string;
  salePrice: number; purchasePrice: number; stockQty: number; lowStockLevel: number; taxRate: number;
  description: string; isActive: boolean; createdAt: string; updatedAt: string; deletedAt: string | null;
};
export type InvoiceRow = {
  id: string; docNo: string; date: string; dueDate: string | null; customerId: string; status: string;
  subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; reference: string;
  notes: string; terms: string; createdAt: string; updatedAt: string; deletedAt: string | null;
};
export type InvoiceItemRow = {
  id: string; invoiceId: string; itemId: string | null; description: string; qty: number; unit: string;
  rate: number; discountPct: number; taxPct: number; lineTotal: number; sortOrder: number;
  deletedAt: string | null;
};
export type PaymentRow = {
  id: string; docNo: string; date: string; partyId: string; partyType: string; direction: string;
  method: string; amount: number; invoiceId: string | null; reference: string; notes: string;
  createdAt: string; updatedAt: string; deletedAt: string | null;
};
export type ExpenseRow = {
  id: string; docNo: string; date: string; categoryId: string | null; description: string; amount: number;
  method: string; vendorId: string | null; reference: string; createdAt: string; updatedAt: string;
  deletedAt: string | null;
};
export type CashRow = {
  id: string; docNo: string; date: string; type: string; amount: number; description: string;
  reference: string; createdAt: string; updatedAt: string; deletedAt: string | null;
};
export type CategoryRow = { id: string; name: string; kind?: string; color?: string; deletedAt: string | null };
export type UserRow = {
  id: string; name: string; email: string; role: string; permissions: string[]; isActive: boolean;
  lastActiveAt: string | null; deletedAt: string | null;
};
export type SettingsRow = {
  id: number; companyName: string; tagline: string; logoUrl: string | null; currency: string;
  currencySymbol: string; address: string; phone: string; email: string; website: string; taxNumber: string;
  invoicePrefix: string; receiptPrefix: string; paymentPrefix: string; expensePrefix: string;
  invoiceTerms: string; invoiceFooter: string; receiptFooter: string; bankName: string; bankAccount: string;
  openingCash: number; openingBank: number; defaultTaxRate: number; fiscalYearStart: string; syncEnabled: boolean;
  updatedAt: string;
};
export type SyncDeviceRow = { id: string; deviceId: string; deviceName: string; platform: string; lastSeenAt: string; lastChecksum: string; recordCount: number };
export type SyncEventRow = { id: string; deviceId: string; deviceName: string; direction: string; entityType: string; recordCount: number; status: string; message: string; checksum: string; createdAt: string };

export type Dataset = {
  settings: SettingsRow;
  users: UserRow[];
  parties: PartyRow[];
  items: ItemRow[];
  itemCategories: CategoryRow[];
  expenseCategories: CategoryRow[];
  invoices: InvoiceRow[];
  invoiceItems: InvoiceItemRow[];
  payments: PaymentRow[];
  expenses: ExpenseRow[];
  cashMovements: CashRow[];
  syncDevices: SyncDeviceRow[];
  syncEvents: SyncEventRow[];
  recycled: RecycledEntry[];
  meta: { checksum: string; generatedAt: string; counts: Record<string, number>; totalRecords: number; seeded: boolean };
};

export type RecycledEntry = {
  id: string;
  entity: string;
  entityLabel: string;
  recordNo: string;
  partyName: string;
  description: string;
  amount: number;
  deletedAt: string;
  record: Record<string, unknown>;
};

export const ACTIVE_STATUSES = ["confirmed", "delivered"];
export const isRevenueInvoice = (i: InvoiceRow) => ACTIVE_STATUSES.includes(i.status);

/* ------------------------------- parties ------------------------------- */

export function partyBalance(d: Dataset, partyId: string): number {
  const p = d.parties.find((x) => x.id === partyId);
  if (!p) return 0;
  const invoicesTotal = d.invoices
    .filter((i) => i.customerId === partyId && isRevenueInvoice(i))
    .reduce((s, i) => s + i.grandTotal, 0);
  const receipts = d.payments
    .filter((x) => x.partyId === partyId && x.direction === "in")
    .reduce((s, x) => s + x.amount, 0);
  const creditExpenses = d.expenses
    .filter((e) => e.vendorId === partyId && e.method === "credit")
    .reduce((s, e) => s + e.amount, 0);
  const payouts = d.payments
    .filter((x) => x.partyId === partyId && x.direction === "out")
    .reduce((s, x) => s + x.amount, 0);
  const opening = p.openingBalanceType === "credit" ? -p.openingBalance : p.openingBalance;
  if (p.type === "vendor") {
    // positive => we owe the vendor
    return round2(-(opening + creditExpenses - payouts));
  }
  return round2(opening + invoicesTotal - receipts);
}

export type LedgerEntry = {
  id: string; date: string; type: string; docNo: string; description: string;
  debit: number; credit: number; balance: number; method?: string; refId?: string;
};

export function partyLedger(d: Dataset, partyId: string): LedgerEntry[] {
  const p = d.parties.find((x) => x.id === partyId);
  if (!p) return [];
  const isVendor = p.type === "vendor";
  const raw: Array<Omit<LedgerEntry, "balance">> = [];
  const opening = p.openingBalanceType === "credit" ? -p.openingBalance : p.openingBalance;
  if (opening !== 0) {
    raw.push({
      id: `open-${p.id}`, date: p.createdAt.slice(0, 10), type: "Opening Balance",
      docNo: p.code, description: "Balance carried forward",
      debit: opening > 0 ? opening : 0, credit: opening < 0 ? -opening : 0,
    });
  }
  if (!isVendor) {
    for (const inv of d.invoices.filter((i) => i.customerId === partyId && isRevenueInvoice(i))) {
      raw.push({ id: inv.id, date: inv.date, type: "Invoice", docNo: inv.docNo, description: `Sales invoice · ${inv.reference || inv.status}`, debit: inv.grandTotal, credit: 0, refId: inv.id });
    }
    for (const pay of d.payments.filter((x) => x.partyId === partyId && x.direction === "in")) {
      raw.push({ id: pay.id, date: pay.date, type: "Receipt", docNo: pay.docNo, description: `Payment received · ${pay.method}`, debit: 0, credit: pay.amount, method: pay.method, refId: pay.id });
    }
  } else {
    for (const e of d.expenses.filter((x) => x.vendorId === partyId && x.method === "credit")) {
      raw.push({ id: e.id, date: e.date, type: "Purchase / Bill", docNo: e.docNo, description: e.description, debit: 0, credit: e.amount, refId: e.id });
    }
    for (const pay of d.payments.filter((x) => x.partyId === partyId && x.direction === "out")) {
      raw.push({ id: pay.id, date: pay.date, type: "Payment", docNo: pay.docNo, description: `Paid to vendor · ${pay.method}`, debit: pay.amount, credit: 0, method: pay.method, refId: pay.id });
    }
  }
  raw.sort((a, b) => (a.date === b.date ? a.docNo.localeCompare(b.docNo) : a.date.localeCompare(b.date)));
  let running = 0;
  return raw.map((e) => {
    running += e.debit - e.credit;
    return { ...e, balance: round2(running) };
  });
}

/* --------------------------- cash & bank ------------------------------- */

export function cashBankBalances(d: Dataset) {
  let cash = d.settings.openingCash;
  let bank = d.settings.openingBank;
  for (const p of d.payments) {
    const inBank = p.method !== "cash";
    if (p.direction === "in") {
      if (inBank) bank += p.amount; else cash += p.amount;
    } else if (inBank) bank -= p.amount; else cash -= p.amount;
  }
  for (const e of d.expenses) {
    if (e.method === "credit") continue;
    if (e.method === "cash") cash -= e.amount; else bank -= e.amount;
  }
  for (const m of d.cashMovements) {
    if (m.type === "cash_in") cash += m.amount;
    else if (m.type === "cash_out") cash -= m.amount;
    else if (m.type === "bank_deposit") { cash -= m.amount; bank += m.amount; }
    else if (m.type === "bank_withdraw") { cash += m.amount; bank -= m.amount; }
  }
  return { cash: round2(cash), bank: round2(bank), total: round2(cash + bank) };
}

export type CashFlowRow = {
  id: string; date: string; docNo: string; description: string; category: string;
  cashIn: number; cashOut: number; bankIn: number; bankOut: number;
};

export function cashFlowRows(d: Dataset): CashFlowRow[] {
  const rows: CashFlowRow[] = [];
  for (const p of d.payments) {
    const party = d.parties.find((x) => x.id === p.partyId);
    const inBank = p.method !== "cash";
    rows.push({
      id: p.id, date: p.date, docNo: p.docNo,
      description: `${p.direction === "in" ? "Received from" : "Paid to"} ${party?.name ?? "—"}`,
      category: p.direction === "in" ? "Customer Receipt" : "Vendor Payment",
      cashIn: !inBank && p.direction === "in" ? p.amount : 0,
      cashOut: !inBank && p.direction === "out" ? p.amount : 0,
      bankIn: inBank && p.direction === "in" ? p.amount : 0,
      bankOut: inBank && p.direction === "out" ? p.amount : 0,
    });
  }
  for (const e of d.expenses) {
    if (e.method === "credit") continue;
    const isCash = e.method === "cash";
    rows.push({
      id: e.id, date: e.date, docNo: e.docNo, description: e.description, category: "Expense",
      cashIn: 0, cashOut: isCash ? e.amount : 0, bankIn: 0, bankOut: isCash ? 0 : e.amount,
    });
  }
  for (const m of d.cashMovements) {
    rows.push({
      id: m.id, date: m.date, docNo: m.docNo, description: m.description,
      category:
        m.type === "bank_deposit" ? "Cash → Bank" : m.type === "bank_withdraw" ? "Bank → Cash" : m.type === "cash_in" ? "Cash In" : "Cash Out",
      cashIn: m.type === "cash_in" || m.type === "bank_withdraw" ? m.amount : 0,
      cashOut: m.type === "cash_out" || m.type === "bank_deposit" ? m.amount : 0,
      bankIn: m.type === "bank_deposit" ? m.amount : 0,
      bankOut: m.type === "bank_withdraw" ? m.amount : 0,
    });
  }
  return rows.sort((a, b) => (a.date === b.date ? a.docNo.localeCompare(b.docNo) : b.date.localeCompare(a.date)));
}

/* ------------------------------ dashboard ------------------------------ */

export function dashboardMetrics(d: Dataset) {
  const revenueInvoices = d.invoices.filter(isRevenueInvoice);
  const totalSales = round2(revenueInvoices.reduce((s, i) => s + i.grandTotal, 0));
  const totalReceived = round2(d.payments.filter((p) => p.direction === "in").reduce((s, p) => s + p.amount, 0));
  const vendorPaymentsList = d.payments.filter((p) => p.direction === "out");
  const vendorPaid = round2(vendorPaymentsList.reduce((s, p) => s + p.amount, 0));
  const outstanding = round2(
    d.parties.filter((p) => p.type === "customer").reduce((s, p) => s + Math.max(0, partyBalance(d, p.id)), 0),
  );
  const totalExpenses = round2(d.expenses.reduce((s, e) => s + e.amount, 0));
  const vendorPayable = round2(
    d.parties.filter((p) => p.type === "vendor").reduce((s, p) => s + Math.max(0, partyBalance(d, p.id)), 0),
  );
  const { cash, bank } = cashBankBalances(d);
  const now = new Date();
  const thisMonth = now.toISOString().slice(0, 7);
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);
  const monthSales = round2(revenueInvoices.filter((i) => monthKey(i.date) === thisMonth).reduce((s, i) => s + i.grandTotal, 0));
  const prevSales = round2(revenueInvoices.filter((i) => monthKey(i.date) === prevMonth).reduce((s, i) => s + i.grandTotal, 0));
  const monthExpenses = round2(d.expenses.filter((e) => monthKey(e.date) === thisMonth).reduce((s, e) => s + e.amount, 0));
  const yearSales = round2(revenueInvoices.filter((i) => i.date.slice(0, 4) === String(now.getFullYear())).reduce((s, i) => s + i.grandTotal, 0));
  return {
    totalSales, totalReceived, vendorPaid, vendorPaymentCount: vendorPaymentsList.length,
    outstanding, totalExpenses, cash, bank, vendorPayable,
    monthSales, prevSales, monthExpenses, yearSales,
    netProfit: round2(totalSales - totalExpenses),
    invoiceCount: revenueInvoices.length,
    customerCount: d.parties.filter((p) => p.type === "customer").length,
    vendorCount: d.parties.filter((p) => p.type === "vendor").length,
    growth: prevSales > 0 ? round2(((monthSales - prevSales) / prevSales) * 100) : monthSales > 0 ? 100 : 0,
  };
}

export type SeriesPoint = { key: string; label: string; sales: number; received: number; paidOut: number; expenses: number; profit: number };

export function monthlySeries(d: Dataset, months = 12): SeriesPoint[] {
  const map = new Map<string, SeriesPoint>();
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = dt.toISOString().slice(0, 7);
    map.set(key, { key, label: `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][dt.getMonth()]} ${String(dt.getFullYear()).slice(2)}`, sales: 0, received: 0, paidOut: 0, expenses: 0, profit: 0 });
  }
  for (const i of d.invoices.filter(isRevenueInvoice)) {
    const p = map.get(monthKey(i.date));
    if (p) p.sales += i.grandTotal;
  }
  for (const pay of d.payments) {
    const p = map.get(monthKey(pay.date));
    if (p) {
      if (pay.direction === "in") p.received += pay.amount;
      else p.paidOut += pay.amount;
    }
  }
  for (const e of d.expenses) {
    const p = map.get(monthKey(e.date));
    if (p) p.expenses += e.amount;
  }
  return [...map.values()].map((p) => ({
    ...p, sales: round2(p.sales), received: round2(p.received), paidOut: round2(p.paidOut), expenses: round2(p.expenses), profit: round2(p.sales - p.expenses),
  }));
}

export function yearlySeries(d: Dataset) {
  const map = new Map<string, SeriesPoint>();
  const ensure = (y: string) => {
    if (!map.has(y)) map.set(y, { key: y, label: y, sales: 0, received: 0, paidOut: 0, expenses: 0, profit: 0 });
    return map.get(y)!;
  };
  for (const i of d.invoices.filter(isRevenueInvoice)) ensure(i.date.slice(0, 4)).sales += i.grandTotal;
  for (const p of d.payments) {
    const entry = ensure(p.date.slice(0, 4));
    if (p.direction === "in") entry.received += p.amount;
    else entry.paidOut += p.amount;
  }
  for (const e of d.expenses) ensure(e.date.slice(0, 4)).expenses += e.amount;
  return [...map.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((p) => ({ ...p, sales: round2(p.sales), received: round2(p.received), paidOut: round2(p.paidOut), expenses: round2(p.expenses), profit: round2(p.sales - p.expenses) }));
}

export function invoicePaid(d: Dataset, invoiceId: string) {
  return round2(d.payments.filter((p) => p.invoiceId === invoiceId && p.direction === "in").reduce((s, p) => s + p.amount, 0));
}

export function invoiceStatusOf(d: Dataset, inv: InvoiceRow) {
  if (inv.status === "draft") return "Draft";
  if (inv.status === "cancelled") return "Cancelled";
  const paid = invoicePaid(d, inv.id);
  if (paid <= 0) return "Unpaid";
  if (paid + 0.5 >= inv.grandTotal) return "Paid";
  return "Partial";
}

export function lowStockItems(d: Dataset) {
  return d.items.filter((i) => i.type === "product" && i.stockQty <= i.lowStockLevel);
}

export function topCustomers(d: Dataset, limit = 6) {
  const map = new Map<string, number>();
  for (const i of d.invoices.filter(isRevenueInvoice)) map.set(i.customerId, (map.get(i.customerId) ?? 0) + i.grandTotal);
  return [...map.entries()]
    .map(([id, total]) => ({ party: d.parties.find((p) => p.id === id), total: round2(total) }))
    .filter((x) => x.party)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

export function expenseByCategory(d: Dataset, range?: { from?: string; to?: string }) {
  const map = new Map<string, number>();
  for (const e of d.expenses) {
    if (range?.from && e.date < range.from) continue;
    if (range?.to && e.date > range.to) continue;
    const key = e.categoryId ?? "uncategorised";
    map.set(key, (map.get(key) ?? 0) + e.amount);
  }
  return [...map.entries()]
    .map(([id, total]) => {
      const c = d.expenseCategories.find((x) => x.id === id);
      return { id, name: c?.name ?? "Uncategorised", color: c?.color ?? "#4A6572", total: round2(total) };
    })
    .sort((a, b) => b.total - a.total);
}

export function itemPerformance(d: Dataset) {
  const map = new Map<string, { qty: number; revenue: number }>();
  const byInvoice = new Map<string, InvoiceRow>();
  for (const i of d.invoices.filter(isRevenueInvoice)) byInvoice.set(i.id, i);
  for (const li of d.invoiceItems) {
    if (!li.itemId || !byInvoice.has(li.invoiceId)) continue;
    const cur = map.get(li.itemId) ?? { qty: 0, revenue: 0 };
    cur.qty += li.qty;
    cur.revenue += li.lineTotal;
    map.set(li.itemId, cur);
  }
  return [...map.entries()]
    .map(([id, v]) => ({ item: d.items.find((x) => x.id === id), qty: round2(v.qty), revenue: round2(v.revenue) }))
    .filter((x) => x.item)
    .sort((a, b) => b.revenue - a.revenue);
}

export function inRange(date: string, from?: string, to?: string) {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function profitAndLoss(d: Dataset, from?: string, to?: string) {
  const sales = d.invoices.filter((i) => isRevenueInvoice(i) && inRange(i.date, from, to)).reduce((s, i) => s + i.grandTotal, 0);
  const discounts = d.invoices.filter((i) => isRevenueInvoice(i) && inRange(i.date, from, to)).reduce((s, i) => s + i.discountTotal, 0);
  const cats = expenseByCategory(d, { from, to });
  const expenseTotal = cats.reduce((s, c) => s + c.total, 0);
  return {
    revenue: round2(sales),
    discounts: round2(discounts),
    expenses: cats,
    expenseTotal: round2(expenseTotal),
    netProfit: round2(sales - expenseTotal),
    margin: sales > 0 ? round2(((sales - expenseTotal) / sales) * 100) : 0,
  };
}

export function sumField<T extends Record<string, unknown>>(rows: T[], field: keyof T) {
  return round2(rows.reduce((s, r) => s + num(r[field]), 0));
}