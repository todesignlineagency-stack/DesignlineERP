import { db } from "@/db";
import {
  cashMovements,
  expenseCategories,
  expenses,
  invoiceItems,
  invoices,
  itemCategories,
  items,
  parties,
  payments,
  settings,
  syncDevices,
  syncEvents,
  users,
} from "@/db/schema";
import { eq, sql } from "drizzle-orm";

/**
 * Seeding is strictly guarded: it only runs when the ERP holds *zero* business
 * records. Existing customers, vendors, orders and payments are never touched,
 * replaced or re-keyed.
 */

function mulberry32(seed: number) {
  let a = seed;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function isDatabaseEmpty(): Promise<boolean> {
  const counts = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(parties),
    db.select({ c: sql<number>`count(*)::int` }).from(invoices),
    db.select({ c: sql<number>`count(*)::int` }).from(payments),
    db.select({ c: sql<number>`count(*)::int` }).from(expenses),
  ]);
  return counts.every((row) => (row[0]?.c ?? 0) === 0);
}

export async function ensureSeed(): Promise<{ seeded: boolean }> {
  // settings row must always exist (idempotent upsert, never overwrites edits)
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing();

  const empty = await isDatabaseEmpty();
  if (!empty) return { seeded: false };

  // Opening floats calibrated so the reconciled cash & bank position stays healthy.
  await db.update(settings).set({ openingCash: "1600000", openingBank: "4200000" }).where(eq(settings.id, 1));

  const rand = mulberry32(20260214);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (a: number, b: number) => a + rand() * (b - a);

  /* ---------------------------- users ---------------------------- */
  await db.insert(users).values([
    { name: "Ayesha Siddiqui", email: "ayesha@designlineagency.com", role: "owner", permissions: ["*"], isActive: true },
    { name: "Bilal Ahmed", email: "bilal@designlineagency.com", role: "manager", permissions: ["dashboard", "parties", "items", "sales", "payments", "expenses", "reports"], isActive: true },
    { name: "Hina Raza", email: "hina@designlineagency.com", role: "accountant", permissions: ["dashboard", "payments", "cash-bank", "expenses", "reports"], isActive: true },
    { name: "Usman Tariq", email: "usman@designlineagency.com", role: "sales", permissions: ["dashboard", "parties", "sales", "items"], isActive: true },
    { name: "Sana Khalid", email: "sana@designlineagency.com", role: "viewer", permissions: ["dashboard", "reports"], isActive: false },
  ]);

  /* ------------------------- item catalogue ----------------------- */
  const catRows = await db
    .insert(itemCategories)
    .values([
      { name: "Branding", kind: "service" },
      { name: "Digital", kind: "service" },
      { name: "Large Format Print", kind: "product" },
      { name: "Offset Printing", kind: "product" },
      { name: "Signage", kind: "product" },
      { name: "Merchandise", kind: "product" },
    ])
    .returning();
  const cat = (n: string) => catRows.find((c) => c.name === n)!.id;

  const catalogue: Array<Record<string, unknown>> = [];
  const itemDefs = [
    ["SRV-001", "Logo & Identity Design", "service", "Branding", "project", 85000, 22000, 0, 0],
    ["SRV-002", "Complete Brand Guidelines", "service", "Branding", "project", 165000, 48000, 0, 0],
    ["SRV-003", "Packaging Design (per SKU)", "service", "Branding", "sku", 32000, 9000, 0, 0],
    ["SRV-004", "Social Media Campaign — Monthly", "service", "Digital", "month", 75000, 26000, 0, 0],
    ["SRV-005", "Website Design & Build", "service", "Digital", "project", 240000, 92000, 0, 0],
    ["SRV-006", "Product Photography Day Rate", "service", "Digital", "day", 55000, 18000, 0, 0],
    ["PRN-101", "Business Cards — 350gsm Matte", "product", "Offset Printing", "box", 3200, 1450, 240, 40],
    ["PRN-102", "A4 Tri-fold Brochure", "product", "Offset Printing", "1000 pcs", 18500, 9800, 96, 20],
    ["PRN-103", "Letterhead — 100gsm", "product", "Offset Printing", "1000 pcs", 12400, 6100, 62, 15],
    ["PRN-104", "Company Profile — 24pp", "product", "Offset Printing", "pcs", 940, 430, 380, 60],
    ["LRG-201", "Vinyl Banner 4x8 ft", "product", "Large Format Print", "pcs", 6800, 3100, 45, 12],
    ["LRG-202", "Roll-up Stand 2x6 ft", "product", "Large Format Print", "pcs", 14500, 7600, 18, 8],
    ["LRG-203", "Vehicle Wrap — Full", "product", "Large Format Print", "unit", 96000, 51000, 6, 3],
    ["SGN-301", "3D Acrylic Signage (per sq ft)", "product", "Signage", "sq ft", 1450, 690, 520, 100],
    ["SGN-302", "Frosted Glass Vinyl (per sq ft)", "product", "Signage", "sq ft", 320, 140, 880, 150],
    ["MRC-401", "Branded T-Shirt — Screen Print", "product", "Merchandise", "pcs", 1250, 610, 420, 80],
    ["MRC-402", "Ceramic Mug — Sublimation", "product", "Merchandise", "pcs", 780, 340, 260, 60],
    ["MRC-403", "Executive Gift Box", "product", "Merchandise", "pcs", 4200, 2100, 74, 25],
  ] as const;

  for (const d of itemDefs) {
    catalogue.push({
      code: d[0],
      name: d[1],
      type: d[2],
      categoryId: cat(d[3]),
      unit: d[4],
      salePrice: String(d[5]),
      purchasePrice: String(d[6]),
      stockQty: String(d[7]),
      lowStockLevel: String(d[8]),
      description:
        d[2] === "service"
          ? `Delivered by the Design Line studio team. Includes two revision rounds.`
          : `Produced in-house at the Design Line production floor.`,
    } as never);
  }
  const itemRows = await db.insert(items).values(catalogue as never).returning();

  /* ---------------------------- parties --------------------------- */
  const customerDefs = [
    ["CUST-001", "Nishat Lifestyle Pvt Ltd", "Faisal Mehmood", "+92 300 8451220", "accounts@nishatlifestyle.pk", "Lahore", 145000],
    ["CUST-002", "Karachi Coffee Roasters", "Zara Iqbal", "+92 321 2298741", "zara@kcroasters.pk", "Karachi", 0],
    ["CUST-003", "Alfalah Developers", "Imran Sheikh", "+92 333 4410982", "imran@alfalahdev.com", "Lahore", 68000],
    ["CUST-004", "Blossom Montessori", "Sadia Noor", "+92 345 7761230", "admin@blossom.edu.pk", "Islamabad", 0],
    ["CUST-005", "Haji Sweets & Bakers", "Naveed Anwar", "+92 301 5589034", "naveed@hajisweets.pk", "Faisalabad", 32000],
    ["CUST-006", "Velocity Fitness Club", "Hamza Yousaf", "+92 322 9987410", "hamza@velocityfit.pk", "Lahore", 0],
    ["CUST-007", "Meridian Textiles Ltd", "Rabia Aslam", "+92 300 1120456", "rabia@meridiantex.com", "Faisalabad", 210000],
    ["CUST-008", "Cedar & Co Interiors", "Taha Malik", "+92 335 4478120", "taha@cedarco.pk", "Karachi", 0],
    ["CUST-009", "Punjab Seed Corporation", "Adnan Butt", "+92 302 6634780", "procurement@punjabseed.gov.pk", "Multan", 0],
    ["CUST-010", "Lumen Diagnostics", "Dr. Farah Naz", "+92 344 2210987", "farah@lumendiag.pk", "Lahore", 54000],
    ["CUST-011", "Riverstone Realty", "Kamran Javed", "+92 313 8890231", "kamran@riverstone.pk", "Islamabad", 0],
    ["CUST-012", "Zaika Foods International", "Mahnoor Ali", "+92 300 7745129", "exports@zaikafoods.com", "Sialkot", 96000],
    ["CUST-013", "Beacon Polytechnic Institute", "Shahid Rafiq", "+92 341 3320987", "shahid@beaconpoly.edu.pk", "Gujranwala", 0],
    ["CUST-014", "Orbit Mobile Accessories", "Waqas Rana", "+92 306 5512378", "waqas@orbitmobile.pk", "Lahore", 0],
  ] as const;

  const vendorDefs = [
    ["VEND-001", "Sunrise Paper Mart", "Asghar Ali", "+92 300 4412290", "orders@sunrisepaper.pk", "Lahore", 78000],
    ["VEND-002", "Prime Offset Printers", "Nadeem Khan", "+92 321 7789012", "prime.offset@gmail.com", "Lahore", 0],
    ["VEND-003", "Aluminium & Acrylic Works", "Shakeel Ahmed", "+92 333 9912340", "shakeel@aluacrylic.pk", "Gujranwala", 42000],
    ["VEND-004", "Swift Cargo Services", "Operations Desk", "+92 42 35887712", "dispatch@swiftcargo.pk", "Lahore", 0],
    ["VEND-005", "Inkline Consumables", "Fahad Zia", "+92 308 1123487", "fahad@inkline.pk", "Karachi", 26500],
    ["VEND-006", "Metro Fabrics & Apparel", "Nasreen Bibi", "+92 345 6678120", "metro.fabrics@gmail.com", "Faisalabad", 0],
    ["VEND-007", "PowerGen Electricals", "Rehan Sadiq", "+92 300 2298714", "rehan@powergen.pk", "Lahore", 15400],
  ] as const;

  const customerRows = await db
    .insert(parties)
    .values(
      customerDefs.map((c) => ({
        code: c[0], type: "customer", name: c[1], contactPerson: c[2], phone: c[3], email: c[4],
        city: c[5], address: `${c[5]}, Pakistan`, openingBalance: String(c[6]), openingBalanceType: "debit",
        notes: "Onboarded through the Design Line sales desk.",
      })),
    )
    .returning();

  const vendorRows = await db
    .insert(parties)
    .values(
      vendorDefs.map((v) => ({
        code: v[0], type: "vendor", name: v[1], contactPerson: v[2], phone: v[3], email: v[4],
        city: v[5], address: `${v[5]}, Pakistan`, openingBalance: String(v[6]), openingBalanceType: "credit",
        notes: "Approved supplier — 30 day credit terms.",
      })),
    )
    .returning();

  /* -------------------------- expense heads ------------------------ */
  const expCatRows = await db
    .insert(expenseCategories)
    .values([
      { name: "Raw Material", color: "#0FA8A0" },
      { name: "Salaries & Wages", color: "#2F80ED" },
      { name: "Studio Rent", color: "#F2A93B" },
      { name: "Utilities", color: "#F0563E" },
      { name: "Transport & Delivery", color: "#17B87A" },
      { name: "Marketing", color: "#7A4F9E" },
      { name: "Machine Maintenance", color: "#C9A227" },
      { name: "Office Supplies", color: "#4A6572" },
    ])
    .returning();
  const expCat = (n: string) => expCatRows.find((c) => c.name === n)!;

  /* ------------------------- transactions -------------------------- */
  const today = new Date();
  const start = new Date(today.getFullYear() - 1, today.getMonth(), 1);
  const days = Math.floor((today.getTime() - start.getTime()) / 86400000);

  const invoiceRows: Array<typeof invoices.$inferInsert> = [];
  const lineRows: Array<typeof invoiceItems.$inferInsert> = [];
  const paymentRows: Array<typeof payments.$inferInsert> = [];
  const expenseRows: Array<typeof expenses.$inferInsert> = [];
  const cashRows: Array<typeof cashMovements.$inferInsert> = [];

  let invSeq = 0;
  let rctSeq = 0;
  let paySeq = 0;
  let expSeq = 0;
  let cshSeq = 0;

  const invoiceCount = 64;
  const dates: Date[] = [];
  for (let i = 0; i < invoiceCount; i++) {
    const offset = Math.floor((i / invoiceCount) * days + between(-6, 6));
    dates.push(new Date(start.getTime() + Math.max(0, Math.min(days, offset)) * 86400000));
  }
  dates.sort((a, b) => a.getTime() - b.getTime());

  for (const d of dates) {
    const customer = pick(customerRows);
    invSeq += 1;
    const invoiceId = crypto.randomUUID();
    const lineCount = 1 + Math.floor(rand() * 3);
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    const chosen = new Set<string>();

    for (let l = 0; l < lineCount; l++) {
      let it = pick(itemRows);
      let guard = 0;
      while (chosen.has(it.id) && guard++ < 6) it = pick(itemRows);
      chosen.add(it.id);
      const qty = it.type === "service" ? 1 + Math.floor(rand() * 2) : 1 + Math.floor(rand() * 12);
      const rate = Number(it.salePrice);
      const gross = qty * rate;
      const discountPct = rand() > 0.72 ? Math.round(between(2, 9)) : 0;
      const taxPct = rand() > 0.6 ? 17 : 0;
      const discount = (gross * discountPct) / 100;
      const net = gross - discount;
      const tax = (net * taxPct) / 100;
      const lineTotal = r2(net + tax);
      subtotal += gross;
      discountTotal += discount;
      taxTotal += tax;
      lineRows.push({
        invoiceId,
        itemId: it.id,
        description: it.name,
        qty: String(qty),
        unit: it.unit,
        rate: String(rate),
        discountPct: String(discountPct),
        taxPct: String(taxPct),
        lineTotal: String(lineTotal),
        sortOrder: l,
      });
    }

    const grandTotal = r2(subtotal - discountTotal + taxTotal);
    const ageDays = Math.floor((today.getTime() - d.getTime()) / 86400000);
    const status = ageDays > 21 ? "delivered" : ageDays > 4 ? pick(["delivered", "confirmed"]) : pick(["confirmed", "draft"]);
    const due = new Date(d.getTime() + 15 * 86400000);

    invoiceRows.push({
      id: invoiceId,
      docNo: `DLA-INV-${String(invSeq).padStart(4, "0")}`,
      date: iso(d),
      dueDate: iso(due),
      customerId: customer.id,
      status,
      subtotal: String(r2(subtotal)),
      discountTotal: String(r2(discountTotal)),
      taxTotal: String(r2(taxTotal)),
      grandTotal: String(grandTotal),
      reference: `PO-${1000 + invSeq}`,
      notes: "",
      terms: "50% advance with purchase order. Balance due within 15 days of delivery.",
      createdAt: d,
      updatedAt: d,
    });

    // receipts against this invoice
    const settleRoll = rand();
    const methodPool = ["cash", "bank", "bank", "cheque", "online"] as const;
    if (status !== "draft" && status !== "cancelled") {
      if (settleRoll > 0.22) {
        const full = settleRoll > 0.55;
        const amount = full ? grandTotal : r2(grandTotal * between(0.3, 0.7));
        const pd = new Date(d.getTime() + Math.floor(between(0, 12)) * 86400000);
        if (pd <= today) {
          rctSeq += 1;
          paymentRows.push({
            docNo: `DLA-RCT-${String(rctSeq).padStart(4, "0")}`,
            date: iso(pd),
            partyId: customer.id,
            partyType: "customer",
            direction: "in",
            method: pick(methodPool as unknown as string[]),
            amount: String(amount),
            invoiceId,
            reference: full ? "Full settlement" : "Part payment",
            notes: "",
            createdAt: pd,
            updatedAt: pd,
          });
        }
      }
    }
  }

  await db.insert(invoices).values(invoiceRows);
  await db.insert(invoiceItems).values(lineRows);

  /* --------------------------- expenses ---------------------------- */
  for (let m = 0; m < 14; m++) {
    const monthStart = new Date(start.getFullYear(), start.getMonth() + m, 1);
    if (monthStart > today) break;
    const fixed: Array<[string, number, string]> = [
      ["Salaries & Wages", between(285000, 330000), "Monthly payroll — studio & production team"],
      ["Studio Rent", 120000, "Design Line studio rent — Gulberg Trade Centre"],
      ["Utilities", between(32000, 58000), "Electricity, internet and water"],
    ];
    for (const [catName, amount, desc] of fixed) {
      const dt = new Date(monthStart.getFullYear(), monthStart.getMonth(), 3 + Math.floor(rand() * 4));
      if (dt > today) continue;
      expSeq += 1;
      expenseRows.push({
        docNo: `DLA-EXP-${String(expSeq).padStart(4, "0")}`,
        date: iso(dt),
        categoryId: expCat(catName).id,
        description: desc,
        amount: String(r2(amount)),
        method: catName === "Studio Rent" ? "bank" : pick(["bank", "cash"]),
        vendorId: null,
        reference: "",
        createdAt: dt,
        updatedAt: dt,
      });
    }
    const variable = 3 + Math.floor(rand() * 4);
    for (let v = 0; v < variable; v++) {
      const catRow = pick([expCat("Raw Material"), expCat("Transport & Delivery"), expCat("Marketing"), expCat("Machine Maintenance"), expCat("Office Supplies")]);
      const dt = new Date(monthStart.getFullYear(), monthStart.getMonth(), 5 + Math.floor(rand() * 22));
      if (dt > today) continue;
      const onCredit = catRow.name === "Raw Material" && rand() > 0.5;
      const vendor = pick(vendorRows);
      expSeq += 1;
      expenseRows.push({
        docNo: `DLA-EXP-${String(expSeq).padStart(4, "0")}`,
        date: iso(dt),
        categoryId: catRow.id,
        description:
          catRow.name === "Raw Material"
            ? `Paper, vinyl and ink stock — ${vendor.name}`
            : catRow.name === "Transport & Delivery"
              ? `Client deliveries via ${pick(vendorRows).name}`
              : catRow.name === "Marketing"
                ? "Portfolio shoot and paid social boost"
                : catRow.name === "Machine Maintenance"
                  ? "Printer head service and calibration"
                  : "Studio consumables and stationery",
        amount: String(r2(between(12000, 92000))),
        method: onCredit ? "credit" : pick(["cash", "bank"]),
        vendorId: onCredit || catRow.name === "Raw Material" ? vendor.id : null,
        reference: "",
        createdAt: dt,
        updatedAt: dt,
      });
    }
  }
  await db.insert(expenses).values(expenseRows);

  /* ------------------------ vendor payments ------------------------ */
  for (const v of vendorRows) {
    const n = 1 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const dt = new Date(start.getTime() + Math.floor(rand() * days) * 86400000);
      if (dt > today) continue;
      paySeq += 1;
      paymentRows.push({
        docNo: `DLA-PAY-${String(paySeq).padStart(4, "0")}`,
        date: iso(dt),
        partyId: v.id,
        partyType: "vendor",
        direction: "out",
        method: pick(["bank", "cash", "cheque"]),
        amount: String(r2(between(25000, 240000))),
        invoiceId: null,
        reference: `Bill ref ${2200 + paySeq}`,
        notes: "Supplier settlement",
        createdAt: dt,
        updatedAt: dt,
      });
    }
  }
  await db.insert(payments).values(paymentRows);

  /* --------------------- cash & bank movements --------------------- */
  for (let i = 0; i < 26; i++) {
    const dt = new Date(start.getTime() + Math.floor(rand() * days) * 86400000);
    if (dt > today) continue;
    const type = pick(["bank_deposit", "bank_deposit", "bank_withdraw", "cash_in", "cash_out"]);
    cshSeq += 1;
    cashRows.push({
      docNo: `DLA-CSH-${String(cshSeq).padStart(4, "0")}`,
      date: iso(dt),
      type,
      amount: String(r2(between(40000, 420000))),
      description:
        type === "bank_deposit"
          ? "Counter cash deposited to Meezan Bank current account"
          : type === "bank_withdraw"
            ? "Cash withdrawn for production floor float"
            : type === "cash_in"
              ? "Owner capital injection"
              : "Petty cash disbursed to floor supervisor",
      reference: "",
      createdAt: dt,
      updatedAt: dt,
    });
  }
  await db.insert(cashMovements).values(cashRows);

  /* --------------------------- sync log ---------------------------- */
  await db.insert(syncDevices).values([
    { deviceId: "dev-studio-imac", deviceName: "Studio iMac — Accounts", platform: "macOS", recordCount: 0, lastSeenAt: new Date(Date.now() - 3600_000) },
    { deviceId: "dev-floor-tab", deviceName: "Production Floor Tablet", platform: "Android", recordCount: 0, lastSeenAt: new Date(Date.now() - 26 * 3600_000) },
    { deviceId: "dev-sales-laptop", deviceName: "Sales Laptop — Usman", platform: "Windows", recordCount: 0, lastSeenAt: new Date(Date.now() - 5 * 3600_000) },
  ]);
  await db.insert(syncEvents).values([
    { deviceId: "dev-studio-imac", deviceName: "Studio iMac — Accounts", direction: "push", entityType: "all", status: "success", message: "Initial ledger snapshot published to cloud.", recordCount: invoiceRows.length },
    { deviceId: "dev-sales-laptop", deviceName: "Sales Laptop — Usman", direction: "pull", entityType: "all", status: "success", message: "Pulled latest customers and price list.", recordCount: customerRows.length },
  ]);

  return { seeded: true };
}