import { NextResponse } from "next/server";
import { db } from "@/db";
import { invoiceItems, invoices, itemCategories, items, parties } from "@/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getSettings } from "@/server/data";
import { round2 } from "@/lib/format";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
export type ImportResult = {
  entity: string;
  inserted: number;
  updated: number;
  skipped: number;
  rows: Array<{ index: number; label: string; status: "inserted" | "updated" | "skipped" | "error"; message: string }>;
};
type Settings = Awaited<ReturnType<typeof getSettings>>;

const fail = (m: string, status = 400) => NextResponse.json({ ok: false, error: m }, { status });
const s = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => {
  const parsed = Number.parseFloat(String(v ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const isBlank = (v: unknown) => s(v) === "";
const SAFE_PREFIX = /^[A-Za-z0-9-]{1,12}$/;

/** Accepts ISO dates and the day-first formats used locally (dd/mm/yyyy). */
function parseDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(value);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString().slice(0, 10);
}

/** Next free number for a prefix, e.g. CUST-0016. Table and column names are fixed in code; the prefix is validated. */
async function nextNumber(prefix: string, table: "erp_parties" | "erp_items" | "erp_invoices", column: "code" | "doc_no") {
  if (!SAFE_PREFIX.test(prefix)) throw new Error("Document prefixes may only contain letters, numbers and dashes.");
  const res = await db.execute<{ last: string | null }>(
    sql.raw(
      `select ${column} as last from ${table} where ${column} like '${prefix}-%' order by length(${column}) desc, ${column} desc limit 1`,
    ),
  );
  const rows = (res as unknown as { rows?: Array<{ last: string | null }> }).rows ?? [];
  const last = rows[0]?.last ?? null;
  const current = last ? Number.parseInt(last.split("-").pop() ?? "0", 10) : 0;
  return `${prefix}-${String((Number.isFinite(current) ? current : 0) + 1).padStart(4, "0")}`;
}

/** Returns a description of an existing live order that clashes with this import, or null. */
async function findExistingOrder(docNo: string, reference: string): Promise<string | null> {
  if (reference) {
    const [byRef] = await db.select({ docNo: invoices.docNo }).from(invoices)
      .where(and(eq(invoices.reference, reference), isNull(invoices.deletedAt))).limit(1);
    if (byRef) return `Order with reference ${reference} (${byRef.docNo})`;
  }
  if (docNo) {
    const [byDoc] = await db.select({ docNo: invoices.docNo }).from(invoices)
      .where(and(eq(invoices.docNo, docNo), isNull(invoices.deletedAt))).limit(1);
    if (byDoc) return `Order ${byDoc.docNo}`;
  }
  return null;
}

async function importPartiesOrProducts(entity: string, rows: Row[], allowUpdate: boolean, result: ImportResult) {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const label = s(r.name) || `Row ${i + 2}`;
    try {
      if (entity === "customers" || entity === "vendors") {
        const type = entity === "vendors" ? "vendor" : "customer";
        const name = s(r.name);
        if (!name) {
          result.rows.push({ index: i, label, status: "error", message: "Name is required." });
          continue;
        }
        const existing = await db.select().from(parties).where(and(
          eq(parties.type, type), sql`lower(${parties.name}) = lower(${name})`, isNull(parties.deletedAt),
        )).limit(1);
        if (existing.length) {
          if (!allowUpdate) {
            result.skipped++;
            result.rows.push({ index: i, label, status: "skipped", message: `Duplicate — ${existing[0].code} already exists. Not overwritten.` });
            continue;
          }
          await db.update(parties).set({
            phone: s(r.phone) || existing[0].phone,
            email: s(r.email) || existing[0].email,
            city: s(r.city) || existing[0].city,
            address: s(r.address) || existing[0].address,
            contactPerson: s(r.contact) || existing[0].contactPerson,
            openingBalance: String(isBlank(r.opening) ? Number(existing[0].openingBalance) : n(r.opening)),
            updatedAt: new Date(),
          }).where(eq(parties.id, existing[0].id));
          result.updated++;
          result.rows.push({ index: i, label, status: "updated", message: `Updated existing ${existing[0].code}.` });
          continue;
        }
        if (!isBlank(r.code)) {
          const clash = await db.select({ id: parties.id }).from(parties)
            .where(and(eq(parties.code, s(r.code)), isNull(parties.deletedAt))).limit(1);
          if (clash.length) {
            result.rows.push({ index: i, label, status: "error", message: `Code ${s(r.code)} is already used by another party.` });
            continue;
          }
        }
        const code = s(r.code) || (await nextNumber(type === "vendor" ? "VEND" : "CUST", "erp_parties", "code"));
        await db.insert(parties).values({
          code, type, name,
          contactPerson: s(r.contact), phone: s(r.phone), email: s(r.email),
          city: s(r.city), address: s(r.address), taxNumber: s(r.tax),
          openingBalance: String(n(r.opening)),
          openingBalanceType: type === "vendor" ? "credit" : "debit",
          notes: "Imported from spreadsheet",
        });
        result.inserted++;
        result.rows.push({ index: i, label, status: "inserted", message: `Created ${code}.` });
        continue;
      }

      if (entity === "products") {
        const name = s(r.name);
        if (!name) {
          result.rows.push({ index: i, label, status: "error", message: "Item name is required." });
          continue;
        }
        const existing = await db.select().from(items).where(and(
          sql`lower(${items.name}) = lower(${name})`, isNull(items.deletedAt),
        )).limit(1);
        if (existing.length) {
          if (!allowUpdate) {
            result.skipped++;
            result.rows.push({ index: i, label, status: "skipped", message: `Duplicate — ${existing[0].code} already exists. Not overwritten.` });
            continue;
          }
          await db.update(items).set({
            salePrice: String(isBlank(r.sale) ? Number(existing[0].salePrice) : n(r.sale)),
            purchasePrice: String(isBlank(r.purchase) ? Number(existing[0].purchasePrice) : n(r.purchase)),
            stockQty: String(isBlank(r.stock) ? Number(existing[0].stockQty) : n(r.stock)),
            unit: s(r.unit) || existing[0].unit,
            updatedAt: new Date(),
          }).where(eq(items.id, existing[0].id));
          result.updated++;
          result.rows.push({ index: i, label, status: "updated", message: `Updated existing ${existing[0].code}.` });
          continue;
        }
        if (!isBlank(r.code)) {
          const clash = await db.select({ id: items.id }).from(items)
            .where(and(eq(items.code, s(r.code)), isNull(items.deletedAt))).limit(1);
          if (clash.length) {
            result.rows.push({ index: i, label, status: "error", message: `Code ${s(r.code)} is already used by another item.` });
            continue;
          }
        }
        const type = s(r.type).toLowerCase() === "service" ? "service" : "product";
        const catName = s(r.category);
        let categoryId: string | null = null;
        if (catName) {
          const [found] = await db.select().from(itemCategories).where(and(
            sql`lower(${itemCategories.name}) = lower(${catName})`, isNull(itemCategories.deletedAt),
          )).limit(1);
          categoryId = found?.id ?? (await db.insert(itemCategories).values({ name: catName, kind: type }).returning())[0].id;
        }
        const code = s(r.code) || (await nextNumber(type === "service" ? "SRV" : "ITM", "erp_items", "code"));
        await db.insert(items).values({
          code, name, type, categoryId, unit: s(r.unit) || "pcs",
          salePrice: String(n(r.sale)), purchasePrice: String(n(r.purchase)),
          stockQty: String(n(r.stock)), lowStockLevel: String(n(r.lowstock)),
          taxRate: String(n(r.tax)),
          description: s(r.description) || "Imported from spreadsheet",
        });
        result.inserted++;
        result.rows.push({ index: i, label, status: "inserted", message: `Created ${code}.` });
        continue;
      }
    } catch (err) {
      result.rows.push({ index: i, label, status: "error", message: err instanceof Error ? err.message : "Row failed." });
    }
  }
}

type OrderLine = {
  itemId: string | null; description: string; unit: string; qty: number; rate: number;
  discountPct: number; taxPct: number; gross: number; discount: number; tax: number; total: number;
};

async function importOrders(rows: Row[], st: Settings, result: ImportResult) {
  // Rows that share an order number become ONE order with several lines.
  const groups = new Map<string, Array<{ index: number; row: Row }>>();
  rows.forEach((row, index) => {
    const docKey = s(row.docno).toLowerCase();
    const key = docKey ? `doc:${docKey}` : `row:${index}`;
    groups.set(key, [...(groups.get(key) ?? []), { index, row }]);
  });

  for (const members of groups.values()) {
    const first = members[0];
    const head = first.row;
    const customerName = s(head.customer);
    const label = customerName || `Row ${first.index + 2}`;
    const reject = (message: string) => result.rows.push({ index: first.index, label, status: "error", message });

    try {
      if (!customerName) {
        reject("Customer is required.");
        continue;
      }
      if (members.some(({ row }) => s(row.customer).toLowerCase() !== customerName.toLowerCase())) {
        reject("Lines with the same order number name different customers.");
        continue;
      }
      const [customer] = await db.select().from(parties).where(and(
        eq(parties.type, "customer"), sql`lower(${parties.name}) = lower(${customerName})`, isNull(parties.deletedAt),
      )).limit(1);
      if (!customer) {
        reject(`Customer "${customerName}" not found — import customers first.`);
        continue;
      }

      const docNo = s(head.docno);
      const reference = members.map(({ row }) => s(row.reference)).find((v) => v !== "") ?? "";
      const duplicate = await findExistingOrder(docNo, reference);
      if (duplicate) {
        result.skipped++;
        result.rows.push({ index: first.index, label, status: "skipped", message: `${duplicate} already exists. Not imported again.` });
        continue;
      }

      const statusValue = s(head.status).toLowerCase() || "confirmed";
      if (!["draft", "confirmed", "delivered", "cancelled"].includes(statusValue)) {
        reject(`Unknown status "${statusValue}" — use draft, confirmed, delivered or cancelled.`);
        continue;
      }
      const date = isBlank(head.date) ? new Date().toISOString().slice(0, 10) : parseDate(s(head.date));
      if (!date) {
        reject(`Date "${s(head.date)}" is not recognised — use YYYY-MM-DD or DD/MM/YYYY.`);
        continue;
      }

      // Build every line first: one bad line rejects the whole order, so a partial order is never saved.
      const lines: OrderLine[] = [];
      let lineError: string | null = null;
      for (const { row } of members) {
        const itemName = s(row.item);
        const [item] = itemName
          ? await db.select().from(items).where(and(
              sql`lower(${items.name}) = lower(${itemName})`, isNull(items.deletedAt),
            )).limit(1)
          : [undefined];
        if (itemName && !item) {
          lineError = `Item "${itemName}" not found — import products first.`;
          break;
        }
        const description = s(row.description) || item?.name || "";
        if (!description) {
          lineError = "Each line needs an item name or a description.";
          break;
        }
        const qty = isBlank(row.qty) ? 1 : n(row.qty);
        if (qty <= 0) {
          lineError = "Quantity must be greater than zero.";
          break;
        }
        const rate = isBlank(row.rate) ? Number(item?.salePrice ?? 0) : n(row.rate);
        const discountPct = n(row.discount);
        const taxPct = isBlank(row.tax) ? Number(item?.taxRate ?? 0) : n(row.tax);
        const gross = qty * rate;
        const discount = (gross * discountPct) / 100;
        const net = gross - discount;
        const tax = (net * taxPct) / 100;
        lines.push({
          itemId: item?.id ?? null, description, unit: item?.unit ?? "pcs", qty, rate,
          discountPct, taxPct, gross, discount, tax, total: round2(net + tax),
        });
      }
      if (lineError) {
        reject(lineError);
        continue;
      }

      const subtotal = round2(lines.reduce((sum, l) => sum + l.gross, 0));
      const discountTotal = round2(lines.reduce((sum, l) => sum + l.discount, 0));
      const taxTotal = round2(lines.reduce((sum, l) => sum + l.tax, 0));
      const grandTotal = round2(subtotal - discountTotal + taxTotal);
      const finalDocNo = docNo || (await nextNumber(st.invoicePrefix, "erp_invoices", "doc_no"));

      const [invoice] = await db.insert(invoices).values({
        docNo: finalDocNo, date, dueDate: null, customerId: customer.id, status: statusValue,
        subtotal: String(subtotal), discountTotal: String(discountTotal), taxTotal: String(taxTotal),
        grandTotal: String(grandTotal), reference, notes: "", terms: st.invoiceTerms,
      }).returning();
      await db.insert(invoiceItems).values(lines.map((l, idx) => ({
        invoiceId: invoice.id, itemId: l.itemId, description: l.description, qty: String(l.qty), unit: l.unit,
        rate: String(l.rate), discountPct: String(l.discountPct), taxPct: String(l.taxPct),
        lineTotal: String(l.total), sortOrder: idx,
      })));

      result.inserted++;
      result.rows.push({
        index: first.index, label: `${customerName} · ${finalDocNo}`, status: "inserted",
        message: `${lines.length} line(s) imported — total ${grandTotal.toFixed(2)}. Stock was not changed (historical order).`,
      });
    } catch (err) {
      reject(err instanceof Error ? err.message : "Order failed to import.");
    }
  }
}

export async function POST(req: Request) {
  const body = (await req.json()) as { entity?: string; rows?: Row[]; allowUpdate?: boolean };
  const entity = body.entity ?? "";
  const rows = Array.isArray(body.rows) ? body.rows : [];
  const allowUpdate = body.allowUpdate === true;
  if (!["customers", "vendors", "products", "orders"].includes(entity)) {
    return fail(`Importing "${entity}" is not supported.`);
  }
  if (!rows.length) return fail("No rows supplied.");

  const result: ImportResult = { entity, inserted: 0, updated: 0, skipped: 0, rows: [] };
  try {
    const settings = await getSettings();
    if (entity === "orders") await importOrders(rows, settings, result);
    else await importPartiesOrProducts(entity, rows, allowUpdate, result);
    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Import failed.", 500);
  }
}
