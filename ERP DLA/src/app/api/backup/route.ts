import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  cashMovements, expenseCategories, expenses, invoiceItems, invoices, itemCategories, items,
  parties, payments, settings, syncDevices, syncEvents, users,
} from "@/db/schema";

export const dynamic = "force-dynamic";

const ok = (data: unknown) => NextResponse.json({ ok: true, data });
const fail = (message: string, status = 400) => NextResponse.json({ ok: false, error: message }, { status });

export async function GET() {
  const dump = {
    app: "Design Line Agency ERP",
    version: 2,
    exportedAt: new Date().toISOString(),
    tables: {
      settings: await db.select().from(settings),
      users: await db.select().from(users),
      parties: await db.select().from(parties),
      itemCategories: await db.select().from(itemCategories),
      items: await db.select().from(items),
      invoices: await db.select().from(invoices),
      invoiceItems: await db.select().from(invoiceItems),
      expenseCategories: await db.select().from(expenseCategories),
      expenses: await db.select().from(expenses),
      payments: await db.select().from(payments),
      cashMovements: await db.select().from(cashMovements),
      syncDevices: await db.select().from(syncDevices),
      syncEvents: await db.select().from(syncEvents),
    },
  };
  return new NextResponse(JSON.stringify(dump, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="dla-erp-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}

type Dump = { tables?: Record<string, Array<Record<string, unknown>>> };

const ORDER = [
  ["settings", settings], ["users", users], ["parties", parties], ["itemCategories", itemCategories],
  ["items", items], ["invoices", invoices], ["invoiceItems", invoiceItems],
  ["expenseCategories", expenseCategories], ["expenses", expenses], ["payments", payments],
  ["cashMovements", cashMovements], ["syncDevices", syncDevices], ["syncEvents", syncEvents],
] as const;

export async function POST(req: Request) {
  const body = (await req.json()) as { mode?: string; confirm?: string; dump?: Dump };
  const mode = body.mode === "replace" ? "replace" : "merge";
  const dump = body.dump;
  if (!dump?.tables) return fail("Backup file is not in a recognised format.");
  if (mode === "replace" && body.confirm !== "REPLACE ALL DATA") {
    return fail("Full restore overwrites live data — type the confirmation phrase to continue.");
  }

  let inserted = 0;
  try {
    if (mode === "replace") {
      for (const [, table] of [...ORDER].reverse()) await db.delete(table);
    }
    for (const [key, table] of ORDER) {
      const rows = dump.tables[key];
      if (!Array.isArray(rows) || !rows.length) continue;
      for (const raw of rows) {
        const row: Record<string, unknown> = { ...raw };
        for (const k of ["createdAt", "updatedAt", "deletedAt", "lastSeenAt", "lastActiveAt"]) {
          if (typeof row[k] === "string" && row[k]) row[k] = new Date(row[k] as string);
          else if (row[k] === "") row[k] = null;
        }
        try {
          const res = await db.insert(table).values(row as never).onConflictDoNothing().returning({ id: table.id as never });
          if (res.length) inserted += 1;
        } catch {
          /* row conflicts with an existing record — skipped, never overwritten in merge mode */
        }
      }
    }
    return ok({ mode, inserted });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Restore failed", 500);
  }
}