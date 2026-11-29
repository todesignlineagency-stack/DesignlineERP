"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, ShieldCheck, Upload, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { downloadTemplate, parseSpreadsheet } from "@/lib/exporters";
import { cn, money } from "@/lib/format";
import { PageHeader, MiniStat } from "@/components/stat";
import {
  Badge, Button, ConfirmDialog, EmptyState, Panel, PanelHead, SearchBox, Select, TableShell, TD, TH, TR, Toggle,
} from "@/components/ui";

type Entity = "customers" | "vendors" | "products" | "orders";
const ENTITIES: Array<{ id: Entity; label: string; required: string[]; hint: string }> = [
  { id: "customers", label: "Customers", required: ["name"], hint: "name, contact, phone, email, city, address, tax, opening" },
  { id: "vendors", label: "Vendors", required: ["name"], hint: "name, contact, phone, email, city, address, tax, opening" },
  { id: "products", label: "Products & services", required: ["name"], hint: "code, name, type, category, unit, sale, purchase, stock, lowstock" },
  { id: "orders", label: "Sales orders", required: ["customer"], hint: "docno, date, customer, item, qty, rate, discount, reference, status" },
];

type Parsed = Record<string, string>;
type Check = { row: Parsed; issues: string[]; duplicate: boolean; ok: boolean };

export default function ImportPage() {
  const { data, post, refresh, toast } = useStore();
  const [entity, setEntity] = useState<Entity>("customers");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Parsed[]>([]);
  const [allowUpdate, setAllowUpdate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number; rows: Array<{ index: number; label: string; status: string; message: string }> } | null>(null);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  if (!data) return null;
  const spec = ENTITIES.find((e) => e.id === entity)!;

  const existingNames = new Set(
    entity === "products"
      ? data.items.map((i) => i.name.toLowerCase())
      : entity === "orders"
        ? data.invoices.map((i) => i.reference.toLowerCase()).filter(Boolean)
        : data.parties.filter((p) => p.type === (entity === "vendors" ? "vendor" : "customer")).map((p) => p.name.toLowerCase()),
  );

  const checks: Check[] = rows.map((row) => {
    const issues: string[] = [];
    for (const req of spec.required) if (!row[req]) issues.push(`Missing required "${req}"`);
    if (entity === "products") {
      if (row.sale && Number.isNaN(Number(row.sale))) issues.push("Sale price is not numeric");
      if (row.stock && Number.isNaN(Number(row.stock))) issues.push("Stock is not numeric");
    }
    if (entity === "orders") {
      if (row.qty && Number.isNaN(Number(row.qty))) issues.push("Quantity is not numeric");
      if (row.customer && !data.parties.some((p) => p.type === "customer" && p.name.toLowerCase() === row.customer.toLowerCase())) issues.push(`Unknown customer "${row.customer}"`);
      if (row.item && !data.items.some((i) => i.name.toLowerCase() === row.item.toLowerCase())) issues.push(`Unknown item "${row.item}"`);
    }
    const key = entity === "orders" ? (row.reference ?? "").toLowerCase() : (row.name ?? "").toLowerCase();
    const duplicate = key ? existingNames.has(key) : false;
    if (duplicate) issues.push(allowUpdate ? "Duplicate — will update the existing record" : "Duplicate — will be skipped (existing record protected)");
    return { row, issues, duplicate, ok: issues.filter((i) => !i.startsWith("Duplicate")).length === 0 };
  });

  // Lines that share an order number form one order: if any line is invalid, the whole order is held back.
  const groupOf = (row: Parsed, index: number) => (entity === "orders" && row.docno ? `doc:${row.docno}` : `row:${index}`);
  const heldGroups = new Set(checks.flatMap((c, i) => (c.ok ? [] : [groupOf(c.row, i)])));
  const importable = checks.filter((c, i) => c.ok && !heldGroups.has(groupOf(c.row, i)) && (!c.duplicate || allowUpdate));
  const duplicates = checks.filter((c) => c.duplicate).length;
  const errors = checks.filter((c) => !c.ok).length;
  const filtered = q ? checks.filter((c) => Object.values(c.row).some((v) => v.toLowerCase().includes(q.toLowerCase()))) : checks;

  async function handleFile(file: File) {
    try {
      const parsed = await parseSpreadsheet(file);
      if (!parsed.length) { toast({ tone: "danger", title: "Empty sheet", body: "No data rows were found in the first worksheet." }); return; }
      setRows(parsed);
      setFileName(file.name);
      setResult(null);
      toast({ tone: "success", title: `${parsed.length} rows read`, body: "Review the validation table, then import." });
    } catch {
      toast({ tone: "danger", title: "Could not read the file", body: "Use .xlsx, .xls or .csv exported from Excel." });
    }
  }

  async function runImport() {
    setBusy(true);
    const payloadRows = importable.map((c) => c.row);
    const res = await post("/api/import", { entity, rows: payloadRows, allowUpdate });
    setBusy(false);
    if (!res.ok) { toast({ tone: "danger", title: "Import failed", body: res.error ?? "Unknown error" }); return; }
    const r = res.data as { inserted: number; updated: number; skipped: number; rows: Array<{ index: number; label: string; status: string; message: string }> };
    setResult(r);
    await refresh(true);
    toast({
      tone: "success", title: "Import complete",
      body: `${r.inserted} created, ${r.updated} updated, ${r.skipped} skipped as duplicates.`,
    });
  }

  const columns = rows.length ? Object.keys(rows[0]) : [];

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Data onboarding"
        title="Import from Excel"
        description="Upload a spreadsheet, review every row against your live data, then import. Duplicates are never overwritten unless you explicitly allow updates."
        actions={<Button variant="secondary" icon={<Download size={15} />} onClick={() => downloadTemplate(entity)}>Download {entity} template</Button>}
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Rows loaded" value={`${rows.length}`} tone="brand" />
        <MiniStat label="Ready to import" value={`${importable.length}`} tone="emerald" />
        <MiniStat label="Duplicates found" value={`${duplicates}`} tone="amber" />
        <MiniStat label="Rows with errors" value={`${errors}`} tone={errors ? "coral" : "emerald"} />
      </section>

      <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
        <div className="grid gap-4">
          <Panel className="anim-rise">
            <PanelHead title="1 · Choose what to import" icon={<FileSpreadsheet size={15} />} />
            <div className="space-y-2 px-4 py-4">
              {ENTITIES.map((e) => (
                <button
                  key={e.id} type="button" onClick={() => { setEntity(e.id); setRows([]); setFileName(""); setResult(null); }}
                  className={cn("w-full rounded-xl border px-3.5 py-2.5 text-left transition", entity === e.id ? "border-brand-500 bg-brand-50" : "border-line bg-surface hover:border-brand-300")}
                >
                  <span className="block text-[13.5px] font-bold text-text">{e.label}</span>
                  <span className="block truncate text-[11.5px] text-text-faint">Columns: {e.hint}</span>
                </button>
              ))}
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "60ms" }}>
            <PanelHead title="2 · Upload the sheet" subtitle=".xlsx, .xls or .csv" icon={<Upload size={15} />} />
            <div className="px-4 py-4">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) void handleFile(f); }}
                onClick={() => inputRef.current?.click()}
                className={cn(
                  "cursor-pointer rounded-xl border-2 border-dashed px-4 py-8 text-center transition",
                  dragging ? "border-brand-500 bg-brand-50" : "border-line bg-paper/60 hover:border-brand-300",
                )}
              >
                <Upload size={22} className="mx-auto text-brand-500" />
                <p className="mt-2 text-[13px] font-semibold text-text">{fileName || "Drop your spreadsheet here"}</p>
                <p className="text-[11.5px] text-text-faint">{fileName ? `${rows.length} rows parsed — click to replace` : "or click to browse"}</p>
                <input
                  ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ""; }}
                />
              </div>
              {rows.length ? (
                <button type="button" onClick={() => { setRows([]); setFileName(""); setResult(null); }} className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-coral hover:underline">
                  <X size={12} /> Clear loaded sheet
                </button>
              ) : null}
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "120ms" }}>
            <PanelHead title="3 · Safety rules" icon={<ShieldCheck size={15} />} />
            <div className="space-y-3 px-4 py-4 text-[12.5px] leading-relaxed text-text-soft">
              <p className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-brand" /> Existing customers, vendors, products and orders are never replaced by default.</p>
              <p className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-brand" /> Duplicates are detected by name (or order reference) before anything is written.</p>
              <p className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-brand" /> Record IDs are preserved — links to invoices, ledgers and payments stay intact.</p>
              <p className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-brand" /> Lines with the same order number become one order. An order with any invalid line is never imported partially.</p>
              <p className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-brand" /> Imported orders are historical records: they do not change product stock, because stock levels come from your sheet.</p>
              <div className="rounded-lg border border-amber-brand/40 bg-amber-soft px-3 py-2.5">
                <Toggle checked={allowUpdate} onChange={(v) => (v ? setConfirmOpen(true) : setAllowUpdate(false))} label="Allow updating duplicate records" />
                <p className="mt-1.5 text-[11.5px] text-[#8a5b0c]">
                  {allowUpdate ? "Duplicates will be updated with the spreadsheet values. Only non-empty cells overwrite." : "Off — duplicates will be skipped and reported."}
                </p>
              </div>
              <Button variant="primary" className="w-full" disabled={!importable.length || busy} onClick={runImport} icon={<Upload size={15} />}>
                {busy ? "Importing…" : `Import ${importable.length} row(s)`}
              </Button>
            </div>
          </Panel>
        </div>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
            <PanelHead
              title="Validation preview" subtitle={rows.length ? `${columns.length} columns detected · ${rows.length} rows` : "Load a spreadsheet to validate"}
              right={rows.length ? <SearchBox value={q} onChange={setQ} placeholder="Filter rows…" className="w-44" /> : undefined}
            />
            {rows.length ? (
              <TableShell className="max-h-[26rem] overflow-y-auto">
                <thead>
                  <tr>
                    <TH>#</TH><TH>Status</TH>
                    {columns.slice(0, 7).map((c) => <TH key={c}>{c}</TH>)}
                    <TH>Notes</TH>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 150).map((c, i) => (
                    <TR key={i}>
                      <TD className="tnum text-text-faint">{i + 2}</TD>
                      <TD>
                        {!c.ok ? <Badge tone="coral">error</Badge> : c.duplicate ? <Badge tone="amber">{allowUpdate ? "update" : "skip"}</Badge> : <Badge tone="emerald">ready</Badge>}
                      </TD>
                      {columns.slice(0, 7).map((col) => <TD key={col} className="max-w-[150px] truncate">{c.row[col] || "—"}</TD>)}
                      <TD className="max-w-[240px] text-[12px] text-text-soft">{c.issues.length ? c.issues.join(" · ") : "All checks passed"}</TD>
                    </TR>
                  ))}
                </tbody>
              </TableShell>
            ) : (
              <EmptyState title="No sheet loaded" body="Pick a data type, download the template if you need it, then upload your file. Nothing is written until you press import." icon={<FileSpreadsheet size={22} />} />
            )}
          </Panel>

          {result ? (
            <Panel className="anim-rise">
              <PanelHead
                title="Import result" icon={<CheckCircle2 size={15} />}
                subtitle={`${result.inserted} created · ${result.updated} updated · ${result.skipped} skipped`}
                right={<Button size="sm" variant="secondary" onClick={() => setResult(null)}>Dismiss</Button>}
              />
              <TableShell className="max-h-72 overflow-y-auto">
                <thead><tr><TH>Row</TH><TH>Record</TH><TH>Outcome</TH><TH>Detail</TH></tr></thead>
                <tbody>
                  {result.rows.map((r) => (
                    <TR key={`${r.index}-${r.label}`}>
                      <TD className="tnum text-text-faint">{r.index + 2}</TD>
                      <TD className="font-semibold">{r.label}</TD>
                      <TD><Badge tone={r.status === "inserted" ? "emerald" : r.status === "updated" ? "electric" : r.status === "skipped" ? "amber" : "coral"}>{r.status}</Badge></TD>
                      <TD className="text-[12px] text-text-soft">{r.message}</TD>
                    </TR>
                  ))}
                </tbody>
              </TableShell>
            </Panel>
          ) : null}

          <Panel className="anim-rise" style={{ animationDelay: "140ms" }}>
            <PanelHead title="What is already in the system" subtitle="Duplicates are matched against these records" />
            <div className="grid gap-3 px-4 py-4 sm:grid-cols-4">
              <MiniStat label="Customers" value={`${data.parties.filter((p) => p.type === "customer").length}`} tone="brand" />
              <MiniStat label="Vendors" value={`${data.parties.filter((p) => p.type === "vendor").length}`} tone="amber" />
              <MiniStat label="Items" value={`${data.items.length}`} tone="brand" />
              <MiniStat label="Orders" value={`${data.invoices.length}`} tone="emerald" />
            </div>
            <div className="border-t border-line-soft px-4 py-3 text-[12px] text-text-faint">
              Payroll value protected: <b className="tnum text-text-soft">{money(data.invoices.reduce((s, i) => s + i.grandTotal, 0), { decimals: 0 })}</b> of billed work stays untouched by imports.
            </div>
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={() => setAllowUpdate(true)}
        title="Allow overwriting duplicates?" confirmLabel="Yes, allow updates" tone="danger"
        body={
          <>
            <p className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-brand" /> Turning this on lets the import update records that already exist.</p>
            <p>Only non-empty spreadsheet cells are written, IDs never change, and every affected row is reported. Leave it off to skip duplicates safely.</p>
          </>
        }
      />
    </div>
  );
}