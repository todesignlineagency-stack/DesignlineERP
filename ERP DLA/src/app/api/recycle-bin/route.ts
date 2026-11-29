import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  cashMovements, expenseCategories, expenses, invoiceItems, invoices, itemCategories, items, parties, payments, users,
} from "@/db/schema";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const TABLES = {
  parties, items, invoices, payments, expenses, cash: cashMovements, users,
  "item-categories": itemCategories, "expense-categories": expenseCategories,
} as const;
type EntityKey = keyof typeof TABLES;

const ok = (data: unknown) => NextResponse.json({ ok: true, data });
const fail = (message: string, status = 400) => NextResponse.json({ ok: false, error: message }, { status });

export async function POST(req: Request) {
  const body = (await req.json()) as { action?: string; entity?: string; id?: string; confirm?: string };
  const action = body.action ?? "";

  try {
    if (action === "empty") {
      if (body.confirm !== "PERMANENTLY DELETE") return fail('Type the confirmation phrase to empty the Recycle Bin.');
      const deletedInvoices = await db.select({ id: invoices.id }).from(invoices).where(isNotNull(invoices.deletedAt));
      for (const inv of deletedInvoices) await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
      for (const t of Object.values(TABLES)) await db.delete(t).where(isNotNull(t.deletedAt as never));
      return ok({ purged: true });
    }

    const entity = body.entity as EntityKey;
    const id = String(body.id ?? "");
    if (!entity || !(entity in TABLES)) return fail("Unknown record type.");
    if (!id) return fail("Record id is required.");
    const table = TABLES[entity];

    if (action === "restore") {
      const [row] = await db.update(table).set({ deletedAt: null, updatedAt: new Date() }).where(eq(table.id as never, id)).returning();
      if (!row) return fail("Record not found.", 404);
      if (entity === "invoices") {
        const inv = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
        if (inv.length && inv[0].status !== "draft" && inv[0].status !== "cancelled") {
          const lines = await db.select().from(invoiceItems)
            .where(and(eq(invoiceItems.invoiceId, id), isNull(invoiceItems.deletedAt)));
          for (const l of lines) {
            if (!l.itemId) continue;
            await db.execute(sql`update ${items} set stock_qty = stock_qty - ${Number(l.qty)} where ${items.id} = ${l.itemId} and ${items.type} = 'product'`);
          }
        }
      }
      return ok({ restored: id });
    }

    if (action === "purge") {
      if (body.confirm !== "PERMANENTLY DELETE") return fail("Permanent deletion requires explicit confirmation.");
      if (entity === "invoices") await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
      await db.delete(table).where(eq(table.id as never, id));
      return ok({ purged: id });
    }

    return fail(`Unknown action "${action}".`);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Recycle Bin operation failed", 500);
  }
}