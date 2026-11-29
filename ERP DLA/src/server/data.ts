import { createHash } from "node:crypto";
import { db } from "@/db";
import {
  cashMovements, expenseCategories, expenses, invoiceItems, invoices, itemCategories, items,
  parties, payments, settings, syncDevices, syncEvents, users,
} from "@/db/schema";
import { asc, desc, isNotNull, isNull } from "drizzle-orm";
import { ensureSeed } from "@/db/seed";
import { round2 } from "@/lib/format";

const N = (v: unknown) => round2(Number(v ?? 0));
const S = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const D = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : "");
const DN = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);

export async function getSettings() {
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing();
  const rows = await db.select().from(settings).limit(1);
  return rows[0];
}

export async function buildDataset() {
  const seedResult = await ensureSeed();
  const st = await getSettings();

  const [
    userRows, partyRows, itemRows, itemCatRows, expCatRows, invoiceRows, lineRows,
    paymentRows, expenseRows, cashRows, deviceRows, eventRows,
    delParties, delItems, delInvoices, delPayments, delExpenses, delCash, delItemCats, delExpCats,
  ] = await Promise.all([
    db.select().from(users).where(isNull(users.deletedAt)).orderBy(asc(users.name)),
    db.select().from(parties).where(isNull(parties.deletedAt)).orderBy(asc(parties.code)),
    db.select().from(items).where(isNull(items.deletedAt)).orderBy(asc(items.code)),
    db.select().from(itemCategories).where(isNull(itemCategories.deletedAt)).orderBy(asc(itemCategories.name)),
    db.select().from(expenseCategories).where(isNull(expenseCategories.deletedAt)).orderBy(asc(expenseCategories.name)),
    db.select().from(invoices).where(isNull(invoices.deletedAt)).orderBy(desc(invoices.date)),
    db.select().from(invoiceItems).where(isNull(invoiceItems.deletedAt)),
    db.select().from(payments).where(isNull(payments.deletedAt)).orderBy(desc(payments.date)),
    db.select().from(expenses).where(isNull(expenses.deletedAt)).orderBy(desc(expenses.date)),
    db.select().from(cashMovements).where(isNull(cashMovements.deletedAt)).orderBy(desc(cashMovements.date)),
    db.select().from(syncDevices).orderBy(desc(syncDevices.lastSeenAt)),
    db.select().from(syncEvents).orderBy(desc(syncEvents.createdAt)).limit(40),
    db.select().from(parties).where(isNotNull(parties.deletedAt)),
    db.select().from(items).where(isNotNull(items.deletedAt)),
    db.select().from(invoices).where(isNotNull(invoices.deletedAt)),
    db.select().from(payments).where(isNotNull(payments.deletedAt)),
    db.select().from(expenses).where(isNotNull(expenses.deletedAt)),
    db.select().from(cashMovements).where(isNotNull(cashMovements.deletedAt)),
    db.select().from(itemCategories).where(isNotNull(itemCategories.deletedAt)),
    db.select().from(expenseCategories).where(isNotNull(expenseCategories.deletedAt)),
  ]);

  const mappedParties = partyRows.map((p) => ({
    ...p,
    openingBalance: N(p.openingBalance),
    createdAt: D(p.createdAt), updatedAt: D(p.updatedAt), deletedAt: DN(p.deletedAt),
  }));
  const partyName = (id: string | null) => partyRows.find((p) => p.id === id)?.name ?? "—";

  const mappedInvoices = invoiceRows.map((i) => ({
    ...i,
    dueDate: i.dueDate ? String(i.dueDate) : null,
    date: String(i.date),
    subtotal: N(i.subtotal), discountTotal: N(i.discountTotal), taxTotal: N(i.taxTotal), grandTotal: N(i.grandTotal),
    createdAt: D(i.createdAt), updatedAt: D(i.updatedAt), deletedAt: DN(i.deletedAt),
  }));

  const mappedPayments = paymentRows.map((p) => ({
    ...p, date: String(p.date), amount: N(p.amount),
    createdAt: D(p.createdAt), updatedAt: D(p.updatedAt), deletedAt: DN(p.deletedAt),
  }));

  const mappedExpenses = expenseRows.map((e) => ({
    ...e, date: String(e.date), amount: N(e.amount),
    createdAt: D(e.createdAt), updatedAt: D(e.updatedAt), deletedAt: DN(e.deletedAt),
  }));

  const mappedCash = cashRows.map((c) => ({
    ...c, date: String(c.date), amount: N(c.amount),
    createdAt: D(c.createdAt), updatedAt: D(c.updatedAt), deletedAt: DN(c.deletedAt),
  }));

  const recycled = [
    ...delParties.map((p) => ({
      id: p.id, entity: "parties", entityLabel: p.type === "vendor" ? "Vendor" : "Customer",
      recordNo: p.code, partyName: p.name, description: `${p.city || "—"} · ${p.phone || "no phone"}`,
      amount: N(p.openingBalance), deletedAt: D(p.deletedAt), record: p as unknown as Record<string, unknown>,
    })),
    ...delItems.map((i) => ({
      id: i.id, entity: "items", entityLabel: i.type === "service" ? "Service" : "Product",
      recordNo: i.code, partyName: "—", description: i.name, amount: N(i.salePrice),
      deletedAt: D(i.deletedAt), record: i as unknown as Record<string, unknown>,
    })),
    ...delInvoices.map((i) => ({
      id: i.id, entity: "invoices", entityLabel: "Sales Invoice", recordNo: i.docNo,
      partyName: partyName(i.customerId), description: `Status ${i.status} · ref ${i.reference || "—"}`,
      amount: N(i.grandTotal), deletedAt: D(i.deletedAt), record: i as unknown as Record<string, unknown>,
    })),
    ...delPayments.map((p) => ({
      id: p.id, entity: "payments", entityLabel: p.direction === "in" ? "Receipt" : "Payment",
      recordNo: p.docNo, partyName: partyName(p.partyId),
      description: `${p.method} · ${p.reference || "—"}`, amount: N(p.amount),
      deletedAt: D(p.deletedAt), record: p as unknown as Record<string, unknown>,
    })),
    ...delExpenses.map((e) => ({
      id: e.id, entity: "expenses", entityLabel: "Expense", recordNo: e.docNo,
      partyName: e.vendorId ? partyName(e.vendorId) : "—",
      description: e.description, amount: N(e.amount), deletedAt: D(e.deletedAt),
      record: e as unknown as Record<string, unknown>,
    })),
    ...delCash.map((c) => ({
      id: c.id, entity: "cash", entityLabel: "Cash / Bank Entry", recordNo: c.docNo, partyName: "—",
      description: c.description, amount: N(c.amount), deletedAt: D(c.deletedAt),
      record: c as unknown as Record<string, unknown>,
    })),
    ...delItemCats.map((c) => ({
      id: c.id, entity: "item-categories", entityLabel: "Item category", recordNo: "—", partyName: "—",
      description: c.name, amount: 0, deletedAt: D(c.deletedAt), record: c as unknown as Record<string, unknown>,
    })),
    ...delExpCats.map((c) => ({
      id: c.id, entity: "expense-categories", entityLabel: "Expense head", recordNo: "—", partyName: "—",
      description: c.name, amount: 0, deletedAt: D(c.deletedAt), record: c as unknown as Record<string, unknown>,
    })),
  ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  const counts = {
    parties: mappedParties.length, items: itemRows.length, invoices: mappedInvoices.length,
    payments: mappedPayments.length, expenses: mappedExpenses.length, cash: mappedCash.length,
    recycled: recycled.length,
  };
  const totalRecords = Object.values(counts).reduce((s, n) => s + n, 0);
  const checksum = createHash("sha256")
    .update(
      JSON.stringify({
        p: mappedParties.map((x) => `${x.id}:${x.updatedAt}`).sort(),
        i: mappedInvoices.map((x) => `${x.id}:${x.updatedAt}`).sort(),
        pay: mappedPayments.map((x) => `${x.id}:${x.updatedAt}`).sort(),
        e: mappedExpenses.map((x) => `${x.id}:${x.updatedAt}`).sort(),
        c: mappedCash.map((x) => `${x.id}:${x.updatedAt}`).sort(),
      }),
    )
    .digest("hex")
    .slice(0, 16);

  return {
    settings: {
      ...st,
      openingCash: N(st.openingCash), openingBank: N(st.openingBank),
      defaultTaxRate: N(st.defaultTaxRate), updatedAt: D(st.updatedAt),
      logoUrl: st.logoUrl ?? null,
    },
    users: userRows.map((u) => ({ ...u, lastActiveAt: DN(u.lastActiveAt), deletedAt: DN(u.deletedAt) })),
    parties: mappedParties,
    items: itemRows.map((i) => ({
      ...i, salePrice: N(i.salePrice), purchasePrice: N(i.purchasePrice), stockQty: N(i.stockQty),
      lowStockLevel: N(i.lowStockLevel), taxRate: N(i.taxRate),
      createdAt: D(i.createdAt), updatedAt: D(i.updatedAt), deletedAt: DN(i.deletedAt),
    })),
    itemCategories: itemCatRows.map((c) => ({ id: c.id, name: c.name, kind: c.kind, deletedAt: DN(c.deletedAt) })),
    expenseCategories: expCatRows.map((c) => ({ id: c.id, name: c.name, color: c.color, deletedAt: DN(c.deletedAt) })),
    invoices: mappedInvoices,
    invoiceItems: lineRows.map((l) => ({
      ...l, qty: N(l.qty), rate: N(l.rate), discountPct: N(l.discountPct), taxPct: N(l.taxPct),
      lineTotal: N(l.lineTotal), deletedAt: DN(l.deletedAt),
    })),
    payments: mappedPayments,
    expenses: mappedExpenses,
    cashMovements: mappedCash,
    syncDevices: deviceRows.map((d) => ({ ...d, lastSeenAt: D(d.lastSeenAt) })),
    syncEvents: eventRows.map((e) => ({ ...e, createdAt: D(e.createdAt) })),
    recycled,
    meta: { checksum, generatedAt: new Date().toISOString(), counts, totalRecords, seeded: seedResult.seeded },
  };
}

export type ServerDataset = Awaited<ReturnType<typeof buildDataset>>;

export function datasetCounts(d: ServerDataset) {
  return d.meta.counts;
}

export { S as str };