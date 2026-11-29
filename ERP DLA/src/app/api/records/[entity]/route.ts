import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  cashMovements, expenseCategories, expenses, invoiceItems, invoices, itemCategories, items,
  parties, payments, users,
} from "@/db/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getSettings } from "@/server/data";
import { round2 } from "@/lib/format";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown> & { id?: string; lines?: LineInput[] };
type LineInput = {
  itemId?: string | null; description?: string; qty?: number; unit?: string; rate?: number;
  discountPct?: number; taxPct?: number;
};

const ok = (data: unknown) => NextResponse.json({ ok: true, data });
const fail = (message: string, status = 400) => NextResponse.json({ ok: false, error: message }, { status });

const TABLES = {
  parties, items, invoices, payments, expenses, cash: cashMovements, users,
  "item-categories": itemCategories, "expense-categories": expenseCategories,
} as const;
type EntityKey = keyof typeof TABLES;

async function nextSequence(prefix: string, column: "doc_no" | "code", table: string) {
  // The prefix is interpolated into SQL below, so only plain letters, digits and dashes are allowed.
  if (!/^[A-Za-z0-9-]{1,12}$/.test(prefix)) {
    throw new Error("Document prefixes may only contain letters, numbers and dashes.");
  }
  const res = await db.execute<{ last: string | null }>(
    sql.raw(
      `select ${column} as last from ${table} where ${column} like '${prefix}-%' order by length(${column}) desc, ${column} desc limit 1`,
    ),
  );
  const last = (res as unknown as { rows?: Array<{ last: string | null }> }).rows?.[0]?.last ?? null;
  const n = last ? Number.parseInt(last.split("-").pop() ?? "0", 10) : 0;
  return `${prefix}-${String((Number.isFinite(n) ? n : 0) + 1).padStart(4, "0")}`;
}

function computeLines(lines: LineInput[]) {
  let subtotal = 0, discountTotal = 0, taxTotal = 0;
  const computed = lines.map((l, idx) => {
    const qty = Number(l.qty ?? 0);
    const rate = Number(l.rate ?? 0);
    const gross = qty * rate;
    const discount = (gross * Number(l.discountPct ?? 0)) / 100;
    const net = gross - discount;
    const tax = (net * Number(l.taxPct ?? 0)) / 100;
    subtotal += gross;
    discountTotal += discount;
    taxTotal += tax;
    return {
      itemId: l.itemId || null,
      description: String(l.description ?? "").trim() || "Line item",
      qty: String(qty),
      unit: String(l.unit ?? "pcs"),
      rate: String(rate),
      discountPct: String(Number(l.discountPct ?? 0)),
      taxPct: String(Number(l.taxPct ?? 0)),
      lineTotal: String(round2(net + tax)),
      sortOrder: idx,
    };
  });
  return {
    computed,
    subtotal: round2(subtotal),
    discountTotal: round2(discountTotal),
    taxTotal: round2(taxTotal),
    grandTotal: round2(subtotal - discountTotal + taxTotal),
  };
}

async function adjustStock(lines: Array<{ itemId: string | null; qty: number }>, sign: number) {
  for (const l of lines) {
    if (!l.itemId || !l.qty) continue;
    await db.execute(
      sql`update ${items} set stock_qty = stock_qty + ${sign * l.qty}, updated_at = now()
          where ${items.id} = ${l.itemId} and ${items.type} = 'product'`,
    );
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ entity: string }> }) {
  const { entity } = await ctx.params;
  if (!(entity in TABLES)) return fail(`Unknown entity "${entity}"`, 404);
  const body = (await req.json()) as Body;
  const st = await getSettings();

  try {
    switch (entity as EntityKey) {
      case "parties": {
        const name = String(body.name ?? "").trim();
        if (!name) return fail("Party name is required.");
        const type = body.type === "vendor" ? "vendor" : "customer";
        const prefix = type === "vendor" ? "VEND" : "CUST";
        const sameName = await db.select({ code: parties.code }).from(parties).where(and(
          eq(parties.type, type), isNull(parties.deletedAt), sql`lower(${parties.name}) = lower(${name})`,
        )).limit(1);
        if (sameName.length) {
          return fail(`A ${type} named "${name}" already exists (${sameName[0].code}). Edit that record instead of creating a duplicate.`);
        }
        const code = String(body.code ?? "").trim() || (await nextSequence(prefix, "code", "erp_parties"));
        const dup = await db.select({ id: parties.id }).from(parties)
          .where(and(eq(parties.code, code), isNull(parties.deletedAt))).limit(1);
        if (dup.length) return fail(`Code ${code} already exists — duplicate blocked.`);
        const [row] = await db.insert(parties).values({
          code, type, name,
          contactPerson: String(body.contactPerson ?? ""),
          phone: String(body.phone ?? ""), email: String(body.email ?? ""),
          address: String(body.address ?? ""), city: String(body.city ?? ""),
          taxNumber: String(body.taxNumber ?? ""),
          openingBalance: String(Number(body.openingBalance ?? 0)),
          openingBalanceType: body.openingBalanceType === "credit" ? "credit" : "debit",
          notes: String(body.notes ?? ""),
          isActive: body.isActive !== false,
        }).returning();
        return ok(row);
      }
      case "items": {
        const name = String(body.name ?? "").trim();
        if (!name) return fail("Item name is required.");
        const type = body.type === "service" ? "service" : "product";
        const sameName = await db.select({ code: items.code }).from(items).where(and(
          isNull(items.deletedAt), sql`lower(${items.name}) = lower(${name})`,
        )).limit(1);
        if (sameName.length) {
          return fail(`An item named "${name}" already exists (${sameName[0].code}). Edit that item instead of creating a duplicate.`);
        }
        const code = String(body.code ?? "").trim() || (await nextSequence(type === "service" ? "SRV" : "ITM", "code", "erp_items"));
        const dup = await db.select({ id: items.id }).from(items)
          .where(and(eq(items.code, code), isNull(items.deletedAt))).limit(1);
        if (dup.length) return fail(`Item code ${code} already exists — duplicate blocked.`);
        const [row] = await db.insert(items).values({
          code, name, type,
          categoryId: (body.categoryId as string) || null,
          unit: String(body.unit ?? "pcs"),
          salePrice: String(Number(body.salePrice ?? 0)),
          purchasePrice: String(Number(body.purchasePrice ?? 0)),
          stockQty: String(Number(body.stockQty ?? 0)),
          lowStockLevel: String(Number(body.lowStockLevel ?? 0)),
          taxRate: String(Number(body.taxRate ?? st.defaultTaxRate)),
          description: String(body.description ?? ""),
          isActive: body.isActive !== false,
        }).returning();
        return ok(row);
      }
      case "invoices": {
        const customerId = String(body.customerId ?? "");
        if (!customerId) return fail("Select a customer for this order.");
        const lines = (body.lines ?? []) as LineInput[];
        if (!lines.length) return fail("Add at least one item line.");
        const totals = computeLines(lines);
        const docNo = String(body.docNo ?? "").trim() || (await nextSequence(st.invoicePrefix, "doc_no", "erp_invoices"));
        const dup = await db.select({ id: invoices.id }).from(invoices)
          .where(and(eq(invoices.docNo, docNo), isNull(invoices.deletedAt))).limit(1);
        if (dup.length) return fail(`Invoice ${docNo} already exists — duplicate blocked.`);
        const status = String(body.status ?? "confirmed");
        const [row] = await db.insert(invoices).values({
          docNo, date: String(body.date ?? new Date().toISOString().slice(0, 10)),
          dueDate: body.dueDate ? String(body.dueDate) : null,
          customerId, status,
          subtotal: String(totals.subtotal), discountTotal: String(totals.discountTotal),
          taxTotal: String(totals.taxTotal), grandTotal: String(totals.grandTotal),
          reference: String(body.reference ?? ""), notes: String(body.notes ?? ""),
          terms: String(body.terms ?? st.invoiceTerms),
        }).returning();
        await db.insert(invoiceItems).values(totals.computed.map((l) => ({ ...l, invoiceId: row.id })));
        if (status !== "draft" && status !== "cancelled") {
          await adjustStock(totals.computed.map((l) => ({ itemId: l.itemId, qty: -Number(l.qty) })), 1);
        }
        return ok(row);
      }
      case "payments": {
        const amount = round2(Number(body.amount ?? 0));
        if (amount <= 0) return fail("Payment amount must be greater than zero.");
        const partyId = String(body.partyId ?? "");
        if (!partyId) return fail("Select a party for this payment.");
        const direction = body.direction === "out" ? "out" : "in";
        const prefix = direction === "in" ? st.receiptPrefix : st.paymentPrefix;
        const docNo = String(body.docNo ?? "").trim() || (await nextSequence(prefix, "doc_no", "erp_payments"));
        const dup = await db.select({ id: payments.id }).from(payments)
          .where(and(eq(payments.docNo, docNo), isNull(payments.deletedAt))).limit(1);
        if (dup.length) return fail(`Document ${docNo} already exists — duplicate blocked.`);
        if (direction === "in" && body.invoiceId) {
          const invoiceId = String(body.invoiceId);
          const [inv] = await db.select().from(invoices)
            .where(and(eq(invoices.id, invoiceId), isNull(invoices.deletedAt))).limit(1);
          if (!inv) return fail("The selected invoice no longer exists.");
          if (inv.customerId !== partyId) return fail(`${inv.docNo} belongs to a different customer.`);
          if (inv.status === "draft" || inv.status === "cancelled") {
            return fail(`${inv.docNo} is ${inv.status}. Receipts can only be recorded against confirmed or delivered orders.`);
          }
          const [settled] = await db.select({ total: sql<string>`coalesce(sum(${payments.amount}), 0)` }).from(payments)
            .where(and(eq(payments.invoiceId, invoiceId), eq(payments.direction, "in"), isNull(payments.deletedAt)));
          const due = round2(Number(inv.grandTotal) - Number(settled?.total ?? 0));
          if (amount > due + 0.5) {
            return fail(`Amount exceeds the balance due on ${inv.docNo} (${due.toFixed(2)}). Record the extra as an on-account receipt instead.`);
          }
        }
        const partyRow = await db.select().from(parties).where(eq(parties.id, partyId)).limit(1);
        const [row] = await db.insert(payments).values({
          docNo, date: String(body.date ?? new Date().toISOString().slice(0, 10)),
          partyId, partyType: partyRow[0]?.type ?? (direction === "in" ? "customer" : "vendor"),
          direction, method: String(body.method ?? "cash"),
          amount: String(amount),
          invoiceId: (body.invoiceId as string) || null,
          reference: String(body.reference ?? ""), notes: String(body.notes ?? ""),
        }).returning();
        return ok(row);
      }
      case "expenses": {
        const amount = round2(Number(body.amount ?? 0));
        if (amount <= 0) return fail("Expense amount must be greater than zero.");
        const docNo = String(body.docNo ?? "").trim() || (await nextSequence(st.expensePrefix, "doc_no", "erp_expenses"));
        const [row] = await db.insert(expenses).values({
          docNo, date: String(body.date ?? new Date().toISOString().slice(0, 10)),
          categoryId: (body.categoryId as string) || null,
          description: String(body.description ?? ""),
          amount: String(amount), method: String(body.method ?? "cash"),
          vendorId: (body.vendorId as string) || null,
          reference: String(body.reference ?? ""),
        }).returning();
        return ok(row);
      }
      case "cash": {
        const amount = round2(Number(body.amount ?? 0));
        if (amount <= 0) return fail("Amount must be greater than zero.");
        const docNo = String(body.docNo ?? "").trim() || (await nextSequence("DLA-CSH", "doc_no", "erp_cash_movements"));
        const [row] = await db.insert(cashMovements).values({
          docNo, date: String(body.date ?? new Date().toISOString().slice(0, 10)),
          type: String(body.type ?? "cash_in"), amount: String(amount),
          description: String(body.description ?? ""), reference: String(body.reference ?? ""),
        }).returning();
        return ok(row);
      }
      case "users": {
        const name = String(body.name ?? "").trim();
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!name || !email) return fail("Name and email are required.");
        const dup = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        if (dup.length) return fail(`A user with ${email} already exists.`);
        const [row] = await db.insert(users).values({
          name, email, role: String(body.role ?? "manager"),
          permissions: Array.isArray(body.permissions) ? (body.permissions as string[]) : [],
          isActive: body.isActive !== false,
        }).returning();
        return ok(row);
      }
      case "item-categories": {
        const [row] = await db.insert(itemCategories).values({
          name: String(body.name ?? "New category"), kind: String(body.kind ?? "product"),
        }).returning();
        return ok(row);
      }
      case "expense-categories": {
        const [row] = await db.insert(expenseCategories).values({
          name: String(body.name ?? "New category"), color: String(body.color ?? "#0FA8A0"),
        }).returning();
        return ok(row);
      }
      default:
        return fail("Unsupported entity", 400);
    }
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Create failed", 500);
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ entity: string }> }) {
  const { entity } = await ctx.params;
  if (!(entity in TABLES)) return fail(`Unknown entity "${entity}"`, 404);
  const body = (await req.json()) as Body;
  const id = String(body.id ?? "");
  if (!id) return fail("Record id is required.");

  try {
    if (entity === "invoices") {
      const lines = (body.lines ?? []) as LineInput[];
      if (!lines.length) return fail("An order needs at least one item line.");
      const existing = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (!existing.length) return fail("Invoice not found.", 404);
      const oldLines = await db.select().from(invoiceItems).where(and(eq(invoiceItems.invoiceId, id), isNull(invoiceItems.deletedAt)));
      if (existing[0].status !== "draft" && existing[0].status !== "cancelled") {
        await adjustStock(oldLines.map((l) => ({ itemId: l.itemId, qty: Number(l.qty) })), 1);
      }
      const totals = computeLines(lines);
      const status = String(body.status ?? existing[0].status);
      const [row] = await db.update(invoices).set({
        date: String(body.date ?? existing[0].date),
        dueDate: body.dueDate ? String(body.dueDate) : null,
        customerId: String(body.customerId ?? existing[0].customerId),
        status,
        subtotal: String(totals.subtotal), discountTotal: String(totals.discountTotal),
        taxTotal: String(totals.taxTotal), grandTotal: String(totals.grandTotal),
        reference: String(body.reference ?? existing[0].reference),
        notes: String(body.notes ?? existing[0].notes),
        terms: String(body.terms ?? existing[0].terms),
        updatedAt: new Date(),
      }).where(eq(invoices.id, id)).returning();
      await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
      await db.insert(invoiceItems).values(totals.computed.map((l) => ({ ...l, invoiceId: id })));
      if (status !== "draft" && status !== "cancelled") {
        await adjustStock(totals.computed.map((l) => ({ itemId: l.itemId, qty: -Number(l.qty) })), 1);
      }
      return ok(row);
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    const copy = (k: string, cast: (v: unknown) => unknown = (v) => v) => {
      if (body[k] !== undefined) patch[k] = cast(body[k]);
    };
    const numCast = (v: unknown) => String(Number(v ?? 0));
    const strCast = (v: unknown) => String(v ?? "");

    switch (entity as EntityKey) {
      case "parties":
        ["name", "contactPerson", "phone", "email", "address", "city", "taxNumber", "notes", "code"].forEach((k) => copy(k, strCast));
        copy("type", strCast); copy("openingBalanceType", strCast);
        copy("openingBalance", numCast);
        if (body.isActive !== undefined) patch.isActive = Boolean(body.isActive);
        break;
      case "items":
        ["name", "code", "unit", "description", "type"].forEach((k) => copy(k, strCast));
        ["salePrice", "purchasePrice", "stockQty", "lowStockLevel", "taxRate"].forEach((k) => copy(k, numCast));
        if (body.categoryId !== undefined) patch.categoryId = body.categoryId || null;
        if (body.isActive !== undefined) patch.isActive = Boolean(body.isActive);
        break;
      case "payments":
        ["date", "method", "reference", "notes", "direction"].forEach((k) => copy(k, strCast));
        copy("amount", numCast);
        if (body.partyId !== undefined) patch.partyId = body.partyId;
        if (body.invoiceId !== undefined) patch.invoiceId = body.invoiceId || null;
        break;
      case "expenses":
        ["date", "description", "method", "reference"].forEach((k) => copy(k, strCast));
        copy("amount", numCast);
        if (body.categoryId !== undefined) patch.categoryId = body.categoryId || null;
        if (body.vendorId !== undefined) patch.vendorId = body.vendorId || null;
        break;
      case "cash":
        ["date", "type", "description", "reference"].forEach((k) => copy(k, strCast));
        copy("amount", numCast);
        break;
      case "users":
        ["name", "email", "role"].forEach((k) => copy(k, strCast));
        if (Array.isArray(body.permissions)) patch.permissions = body.permissions;
        if (body.isActive !== undefined) patch.isActive = Boolean(body.isActive);
        break;
      case "item-categories":
        copy("name", strCast); copy("kind", strCast); break;
      case "expense-categories":
        copy("name", strCast); copy("color", strCast); break;
      default:
        return fail("Unsupported entity", 400);
    }

    const table = TABLES[entity as EntityKey];
    if (patch.code !== undefined && (entity === "parties" || entity === "items")) {
      const code = String(patch.code).trim();
      if (!code) return fail("Code cannot be empty.");
      const clash = entity === "parties"
        ? await db.select({ id: parties.id }).from(parties).where(and(eq(parties.code, code), isNull(parties.deletedAt))).limit(1)
        : await db.select({ id: items.id }).from(items).where(and(eq(items.code, code), isNull(items.deletedAt))).limit(1);
      if (clash.length && clash[0].id !== id) return fail(`Code ${code} is already used by another record.`);
      patch.code = code;
    }
    const [row] = await db.update(table).set(patch).where(eq(table.id as never, id)).returning();
    if (!row) return fail("Record not found.", 404);
    return ok(row);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Update failed", 500);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ entity: string }> }) {
  const { entity } = await ctx.params;
  if (!(entity in TABLES)) return fail(`Unknown entity "${entity}"`, 404);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return fail("Record id is required.");
  const table = TABLES[entity as EntityKey];
  const now = new Date();
  try {
    const [row] = await db.update(table).set({ deletedAt: now, updatedAt: now }).where(eq(table.id as never, id)).returning();
    if (!row) return fail("Record not found.", 404);
    if (entity === "invoices") {
      const existing = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (existing.length && existing[0].status !== "draft" && existing[0].status !== "cancelled") {
        const lines = await db.select().from(invoiceItems).where(and(eq(invoiceItems.invoiceId, id), isNull(invoiceItems.deletedAt)));
        await adjustStock(lines.map((l) => ({ itemId: l.itemId, qty: Number(l.qty) })), 1);
      }
    }
    return ok({ id, deletedAt: now.toISOString() });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Delete failed", 500);
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ entity: string }> }) {
  const { entity } = await ctx.params;
  if (!(entity in TABLES)) return fail(`Unknown entity "${entity}"`, 404);
  const table = TABLES[entity as EntityKey];
  const rows = await db.select().from(table).orderBy(desc(table.createdAt as never)).limit(200);
  return ok(rows);
}