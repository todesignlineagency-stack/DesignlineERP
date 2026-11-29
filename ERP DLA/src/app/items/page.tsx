"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Boxes, Download, FileText, Layers, PackageX, Pencil, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { itemPerformance, lowStockItems, type ItemRow } from "@/lib/calc";
import { cn, money, qtyFmt } from "@/lib/format";
import { exportExcel, exportPdf } from "@/lib/exporters";
import { MiniStat, PageHeader } from "@/components/stat";
import {
  Badge, Button, ConfirmDialog, EmptyState, Field, FormGrid, IconButton, Input, Modal, Pagination,
  Panel, SearchBox, Select, STATUS_TONE, TableShell, Tabs, TD, TH, TR, Textarea,
} from "@/components/ui";

const PAGE_SIZE = 12;
const BLANK = {
  name: "", code: "", type: "product", categoryId: "", unit: "pcs", salePrice: 0, purchasePrice: 0,
  stockQty: 0, lowStockLevel: 0, taxRate: 0, description: "",
};

function ItemsInner() {
  const { data, create, update, remove, toast } = useStore();
  const params = useSearchParams();
  const [tab, setTab] = useState<"all" | "product" | "service" | "low">("all");
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ItemRow | null>(null);
  const [form, setForm] = useState({ ...BLANK });
  const [confirm, setConfirm] = useState<ItemRow | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const nq = params.get("q");
    if (nq) setQ(nq);
    if (params.get("new")) { setEditing(null); setForm({ ...BLANK }); setFormOpen(true); }
  }, [params]);
  useEffect(() => { setPage(1); }, [q, tab, catFilter]);

  const perf = useMemo(() => (data ? itemPerformance(data) : []), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    const lowIds = new Set(lowStockItems(data).map((i) => i.id));
    let list = data.items.slice();
    if (tab === "product" || tab === "service") list = list.filter((i) => i.type === tab);
    if (tab === "low") list = list.filter((i) => lowIds.has(i.id));
    if (catFilter !== "all") list = list.filter((i) => i.categoryId === catFilter);
    if (term) list = list.filter((i) => [i.name, i.code, i.description, i.unit].some((v) => v.toLowerCase().includes(term)));
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [data, tab, q, catFilter]);

  if (!data) return null;

  const low = lowStockItems(data);
  const stockValue = data.items.filter((i) => i.type === "product").reduce((s, i) => s + i.stockQty * i.purchasePrice, 0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const catName = (id: string | null) => data.itemCategories.find((c) => c.id === id)?.name ?? "—";
  const soldOf = (id: string) => perf.find((p) => p.item?.id === id);

  const openCreate = () => { setEditing(null); setForm({ ...BLANK, taxRate: data.settings.defaultTaxRate }); setFormOpen(true); };
  const openEdit = (i: ItemRow) => {
    setEditing(i);
    setForm({
      name: i.name, code: i.code, type: i.type, categoryId: i.categoryId ?? "", unit: i.unit,
      salePrice: i.salePrice, purchasePrice: i.purchasePrice, stockQty: i.stockQty,
      lowStockLevel: i.lowStockLevel, taxRate: i.taxRate, description: i.description,
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) { toast({ tone: "danger", title: "Item name required" }); return; }
    setBusy(true);
    const payload = { ...form, categoryId: form.categoryId || null };
    if (editing) await update("items", { id: editing.id, ...payload }, `${form.name} updated`);
    else await create("items", payload, `${form.name} added to catalogue`);
    setBusy(false);
    setFormOpen(false);
  };

  const exportRows = () =>
    rows.map((r) => ({
      Code: r.code, Name: r.name, Type: r.type, Category: catName(r.categoryId), Unit: r.unit,
      "Sale Price": r.salePrice, "Purchase Price": r.purchasePrice, Stock: r.stockQty, "Reorder Level": r.lowStockLevel,
      Sold: soldOf(r.id)?.qty ?? 0, Revenue: soldOf(r.id)?.revenue ?? 0,
    }));

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Catalogue"
        title="Items, products & services"
        description="Sale and purchase pricing, stock on hand and reorder alerts. Confirmed orders reduce product stock automatically; restoring a deleted order puts it back."
        actions={
          <>
            <Button variant="secondary" icon={<Layers size={15} />} onClick={() => setCatOpen(true)}>Categories</Button>
            <Button variant="secondary" icon={<Download size={15} />} onClick={() => exportExcel([{ name: "items", rows: exportRows() }], "dla-items.xlsx")}>Excel</Button>
            <Button
              variant="secondary" icon={<FileText size={15} />}
              onClick={() =>
                exportPdf({
                  filename: "dla-item-catalogue", title: "Item catalogue", company: data.settings, landscape: true,
                  head: ["Code", "Item", "Type", "Unit", "Sale", "Purchase", "Stock"],
                  body: rows.map((r) => [r.code, r.name, r.type, r.unit, r.salePrice, r.purchasePrice, r.type === "product" ? qtyFmt(r.stockQty) : "—"]),
                  summary: [["Items", String(rows.length)], ["Stock value at cost", money(stockValue)]],
                })
              }
            >
              PDF
            </Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={openCreate}>Add item</Button>
          </>
        }
      />

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Products" value={`${data.items.filter((i) => i.type === "product").length}`} tone="brand" />
        <MiniStat label="Services" value={`${data.items.filter((i) => i.type === "service").length}`} tone="amber" />
        <MiniStat label="Stock value (cost)" value={stockValue} tone="emerald" />
        <MiniStat label="Low stock alerts" value={`${low.length}`} tone={low.length ? "coral" : "emerald"} />
      </div>

      <Panel className="anim-rise">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
          <Tabs
            value={tab} onChange={setTab}
            tabs={[
              { id: "all", label: "All", count: data.items.length },
              { id: "product", label: "Products", count: data.items.filter((i) => i.type === "product").length },
              { id: "service", label: "Services", count: data.items.filter((i) => i.type === "service").length },
              { id: "low", label: "Low stock", count: low.length, icon: <PackageX size={14} /> },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Search item or code…" className="w-full sm:w-60" />
            <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-auto">
              <option value="all">All categories</option>
              {data.itemCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
        </div>

        {view.length ? (
          <>
            <TableShell>
              <thead>
                <tr>
                  <TH>Code</TH><TH>Item</TH><TH>Category</TH><TH>Type</TH>
                  <TH align="right">Sale</TH><TH align="right">Purchase</TH><TH align="right">Stock</TH><TH align="right">Sold</TH><TH align="right">Actions</TH>
                </tr>
              </thead>
              <tbody>
                {view.map((i) => {
                  const isLow = i.type === "product" && i.stockQty <= i.lowStockLevel;
                  const sold = soldOf(i.id);
                  return (
                    <TR key={i.id}>
                      <TD className="tnum font-semibold text-brand-700">{i.code}</TD>
                      <TD>
                        <span className="block max-w-[240px] truncate font-semibold text-text">{i.name}</span>
                        <span className="block max-w-[240px] truncate text-[11.5px] text-text-faint">{i.description || "—"}</span>
                      </TD>
                      <TD>{catName(i.categoryId)}</TD>
                      <TD><Badge tone={STATUS_TONE[i.type] ?? "neutral"}>{i.type}</Badge></TD>
                      <TD align="right" className="tnum font-semibold">{money(i.salePrice, { symbol: false })}</TD>
                      <TD align="right" className="tnum text-text-soft">{money(i.purchasePrice, { symbol: false })}</TD>
                      <TD align="right">
                        {i.type === "product" ? (
                          <span className={cn("tnum font-semibold", isLow ? "text-coral" : "text-text")}>
                            {qtyFmt(i.stockQty)} <span className="text-[10.5px] text-text-faint">{i.unit}</span>
                            {isLow ? <span className="ml-1 rounded bg-coral-soft px-1 py-px text-[10px] font-bold text-[#9b2d1b] uppercase">low</span> : null}
                          </span>
                        ) : <span className="text-text-faint">—</span>}
                      </TD>
                      <TD align="right" className="tnum text-text-soft">{sold ? `${qtyFmt(sold.qty)} · ${money(sold.revenue, { symbol: false, decimals: 0 })}` : "—"}</TD>
                      <TD align="right">
                        <span className="inline-flex gap-1.5">
                          <IconButton label="Edit item" onClick={() => openEdit(i)}><Pencil size={14} /></IconButton>
                          <IconButton label="Delete item" onClick={() => setConfirm(i)} className="hover:border-coral hover:text-coral"><Trash2 size={14} /></IconButton>
                        </span>
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </TableShell>
            <Pagination page={page} pageCount={pageCount} total={rows.length} onPage={setPage} />
          </>
        ) : (
          <EmptyState title="No items match" body="Try a different filter, or add a product or service to your catalogue." icon={<Boxes size={22} />} action={<Button variant="primary" icon={<Plus size={15} />} onClick={openCreate}>Add item</Button>} />
        )}
      </Panel>

      <Modal
        open={formOpen} onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add item"}
        subtitle={editing ? `Record ${editing.code} keeps its ID — existing invoice lines stay linked.` : "Leave the code blank to generate the next one automatically."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create item"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Field label="Item name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Business Cards — 350gsm Matte" autoFocus /></Field>
            <Field label="Item code" hint="optional"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="auto" /></Field>
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="product">Product (stock tracked)</option>
                <option value="service">Service</option>
              </Select>
            </Field>
            <Field label="Category">
              <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">Uncategorised</option>
                {data.itemCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Unit"><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs / box / sq ft" /></Field>
            <Field label="Tax rate %"><Input type="number" step="0.01" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })} /></Field>
            <Field label="Sale price"><Input type="number" step="0.01" value={form.salePrice} onChange={(e) => setForm({ ...form, salePrice: Number(e.target.value) })} /></Field>
            <Field label="Purchase price"><Input type="number" step="0.01" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })} /></Field>
          </FormGrid>
          {form.type === "product" ? (
            <FormGrid>
              <Field label="Stock on hand"><Input type="number" step="0.01" value={form.stockQty} onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })} /></Field>
              <Field label="Reorder level" hint="low-stock alert"><Input type="number" step="0.01" value={form.lowStockLevel} onChange={(e) => setForm({ ...form, lowStockLevel: Number(e.target.value) })} /></Field>
            </FormGrid>
          ) : null}
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Specification, finish, turnaround…" /></Field>
          <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5 text-[12px] text-text-soft">
            Margin per unit: <b className="tnum text-brand-700">{money(form.salePrice - form.purchasePrice)}</b>
            {form.purchasePrice > 0 ? <> · {(100 * ((form.salePrice - form.purchasePrice) / form.purchasePrice)).toFixed(1)}% markup</> : null}
          </div>
        </div>
      </Modal>

      <Modal
        open={catOpen} onClose={() => setCatOpen(false)} title="Item categories" size="sm"
        subtitle="Categories group your catalogue for filtering and reporting."
        footer={<Button variant="ghost" onClick={() => setCatOpen(false)}>Done</Button>}
      >
        <div className="space-y-3">
          <ul className="divide-y divide-line-soft rounded-lg border border-line">
            {data.itemCategories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                <span className="font-semibold text-text">{c.name}</span>
                <span className="flex items-center gap-2">
                  <Badge tone="neutral">{data.items.filter((i) => i.categoryId === c.id).length} items</Badge>
                  <IconButton label={`Delete ${c.name}`} className="hover:border-coral hover:text-coral" onClick={() => remove("item-categories", c.id, `${c.name} moved to Recycle Bin`)}><Trash2 size={13} /></IconButton>
                </span>
              </li>
            ))}
            {!data.itemCategories.length ? <li className="px-3 py-4 text-center text-[13px] text-text-faint">No categories yet.</li> : null}
          </ul>
          <div className="flex gap-2">
            <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" />
            <Button
              variant="primary"
              onClick={async () => {
                if (!newCat.trim()) return;
                await create("item-categories", { name: newCat.trim(), kind: "product" }, `Category "${newCat.trim()}" created`);
                setNewCat("");
              }}
            >
              Add
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => confirm && remove("items", confirm.id, `${confirm.name} moved to Recycle Bin`)}
        title="Move item to Recycle Bin?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirm?.name}</b> will be hidden from the catalogue and order pickers. Past invoices keep their historical lines, and the item can be restored from the Recycle Bin.</p>}
      />
    </div>
  );
}

export default function ItemsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-text-faint">Loading catalogue…</div>}>
      <ItemsInner />
    </Suspense>
  );
}