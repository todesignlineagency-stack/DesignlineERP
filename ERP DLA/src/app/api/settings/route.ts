import { NextResponse } from "next/server";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSettings } from "@/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, data: await getSettings() });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as Record<string, unknown>;
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing();

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  const strings = [
    "companyName", "tagline", "logoUrl", "currency", "currencySymbol", "address", "phone", "email",
    "website", "taxNumber", "invoicePrefix", "receiptPrefix", "paymentPrefix", "expensePrefix",
    "invoiceTerms", "invoiceFooter", "receiptFooter", "bankName", "bankAccount", "fiscalYearStart",
  ];
  for (const k of strings) if (body[k] !== undefined) patch[k] = body[k] === null ? null : String(body[k]);
  for (const k of ["openingCash", "openingBank", "defaultTaxRate"]) {
    if (body[k] !== undefined) patch[k] = String(Number(body[k] ?? 0));
  }
  if (body.syncEnabled !== undefined) patch.syncEnabled = Boolean(body.syncEnabled);

  const [row] = await db.update(settings).set(patch).where(eq(settings.id, 1)).returning();
  return NextResponse.json({ ok: true, data: row });
}