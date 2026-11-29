"use client";

import { useMemo, useState } from "react";
import { RotateCcw, ShieldAlert, Trash2, Undo2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { fmtDate, fmtDateTime, money, relativeTime } from "@/lib/format";
import { PageHeader, MiniStat } from "@/components/stat";
import {
  Badge, Button, ConfirmDialog, EmptyState, Panel, PanelHead, SearchBox, Select, TableShell, TD, TH, TR, Tabs,
} from "@/components/ui";

const PHRASE = "PERMANENTLY DELETE";
const TONES: Record<string, "brand" | "amber" | "coral" | "electric" | "emerald" | "plum" | "neutral"> = {
  parties: "brand", items: "electric", invoices: "emerald", payments: "amber", expenses: "coral", cash: "plum", users: "neutral",
};

export default function RecycleBinPage() {
  const { data, post, refresh, toast } = useStore();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [purge, setPurge] = useState<{ entity: string; id: string; label: string } | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.recycled
      .filter((r) => (filter === "all" ? true : r.entity === filter))
      .filter((r) => (term ? [r.recordNo, r.partyName, r.description, r.entityLabel].some((v) => String(v).toLowerCase().includes(term)) : true));
  }, [data, filter, q]);

  if (!data) return null;

  const counts = data.recycled.reduce<Record<string, number>>((acc, r) => { acc[r.entity] = (acc[r.entity] ?? 0) + 1; return acc; }, {});
  const totalValue = data.recycled.reduce((s, r) => s + Math.abs(r.amount), 0);

  async function restore(entity: string, id: string, label: string) {
    setBusy(true);
    const res = await post("/api/recycle-bin", { action: "restore", entity, id });
    setBusy(false);
    if (!res.ok) { toast({ tone: "danger", title: "Restore failed", body: res.error ?? "" }); return; }
    await refresh(true);
    setRestoreId(id);
    setTimeout(() => setRestoreId(null), 1600);
    toast({ tone: "success", title: "Record restored", body: `${label} is back in the live ledger with its original ID and history.` });
  }

  async function purgeOne(entity: string, id: string, label: string, phrase: string) {
    if (phrase.trim() !== PHRASE) return;
    const res = await post("/api/recycle-bin", { action: "purge", entity, id, confirm: PHRASE });
    if (!res.ok) { toast({ tone: "danger", title: "Delete failed", body: res.error ?? "" }); return; }
    await refresh(true);
    toast({ tone: "warning", title: "Permanently deleted", body: `${label} has been removed for good.` });
  }

  async function emptyBin(phrase: string) {
    if (phrase.trim() !== PHRASE) return;
    const res = await post("/api/recycle-bin", { action: "empty", confirm: PHRASE });
    if (!res.ok) { toast({ tone: "danger", title: "Could not empty", body: res.error ?? "" }); return; }
    await refresh(true);
    toast({ tone: "warning", title: "Recycle Bin emptied", body: "All held records were permanently deleted." });
  }

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Data safety"
        title="Recycle Bin"
        description="Deleted records are held here, not destroyed. They are excluded from every report, ledger and balance, and they stay out after refresh and cloud sync until you restore or permanently delete them."
        actions={
          <>
            <Button variant="secondary" icon={<RotateCcw size={15} />} onClick={() => refresh()} disabled={busy}>Refresh</Button>
            <Button variant="danger" icon={<Trash2 size={15} />} disabled={!data.recycled.length} onClick={() => setEmptyOpen(true)}>Empty Recycle Bin</Button>
          </>
        }
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat label="Records held" value={`${data.recycled.length}`} tone="amber" />
        <MiniStat label="Document value held" value={totalValue} tone="coral" />
        <MiniStat label="Record types" value={`${Object.keys(counts).length}`} tone="brand" />
        <MiniStat label="Live records protected" value={`${data.meta.totalRecords}`} tone="emerald" />
      </section>

      <Panel className="anim-rise">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-3 sm:px-4">
          <Tabs
            value={filter} onChange={setFilter}
            tabs={[
              { id: "all", label: "All", count: data.recycled.length },
              { id: "parties", label: "Parties", count: counts.parties ?? 0 },
              { id: "items", label: "Items", count: counts.items ?? 0 },
              { id: "invoices", label: "Orders", count: counts.invoices ?? 0 },
              { id: "payments", label: "Payments", count: counts.payments ?? 0 },
              { id: "expenses", label: "Expenses", count: counts.expenses ?? 0 },
              { id: "cash", label: "Cash / bank", count: counts.cash ?? 0 },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder="Search record # or name…" className="w-full sm:w-60" />
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto sm:hidden">
              <option value="all">All types</option>
              {Object.keys(counts).map((k) => <option key={k} value={k}>{k}</option>)}
            </Select>
          </div>
        </div>

        {rows.length ? (
          <TableShell>
            <thead>
              <tr>
                <TH>Record type</TH><TH>Record #</TH><TH>Customer / party</TH><TH>Description</TH>
                <TH align="right">Amount</TH><TH>Deleted</TH><TH align="right">Actions</TH>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <TR key={`${r.entity}-${r.id}`} className={restoreId === r.id ? "bg-emerald-soft" : undefined}>
                  <TD><Badge tone={TONES[r.entity] ?? "neutral"}>{r.entityLabel}</Badge></TD>
                  <TD className="tnum font-semibold text-brand-700">{r.recordNo || "—"}</TD>
                  <TD className="max-w-[180px] truncate">{r.partyName || "—"}</TD>
                  <TD className="max-w-[260px] truncate text-text-soft">{r.description || "—"}</TD>
                  <TD align="right" className="tnum font-semibold">{r.amount ? money(r.amount, { symbol: false }) : "—"}</TD>
                  <TD>
                    <span className="block text-[12.5px]">{fmtDate(r.deletedAt)}</span>
                    <span className="block text-[11px] text-text-faint">{relativeTime(r.deletedAt)} · {fmtDateTime(r.deletedAt).split("·")[1]}</span>
                  </TD>
                  <TD align="right">
                    <span className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" icon={<Undo2 size={13} />} disabled={busy} onClick={() => restore(r.entity, r.id, r.recordNo || r.entityLabel)}>Restore</Button>
                      <Button size="sm" variant="danger" icon={<Trash2 size={13} />} onClick={() => setPurge({ entity: r.entity, id: r.id, label: r.recordNo || r.entityLabel })}>Delete</Button>
                    </span>
                  </TD>
                </TR>
              ))}
            </tbody>
          </TableShell>
        ) : (
          <EmptyState
            title="Recycle Bin is empty" icon={<Trash2 size={22} />}
            body="Nothing has been deleted. When you remove a customer, order, payment or expense it lands here first so you always have a way back."
          />
        )}
      </Panel>

      <Panel className="anim-rise mt-4" style={{ animationDelay: "80ms" }}>
        <PanelHead title="How deletion works here" icon={<ShieldAlert size={15} />} />
        <ul className="grid gap-3 px-4 py-4 text-[12.5px] leading-relaxed text-text-soft sm:grid-cols-2">
          <li className="rounded-lg border border-line bg-paper/60 px-3 py-2.5"><b className="text-text">Soft delete first.</b> Every delete sets a deletion timestamp. The row stays in the database with its original ID and relationships.</li>
          <li className="rounded-lg border border-line bg-paper/60 px-3 py-2.5"><b className="text-text">Excluded everywhere.</b> Deleted rows never appear in reports, ledgers, balances, search results or the sync checksum.</li>
          <li className="rounded-lg border border-line bg-paper/60 px-3 py-2.5"><b className="text-text">Restorable in full.</b> Restoring an order returns its issued stock and re-posts it to the customer balance.</li>
          <li className="rounded-lg border border-line bg-paper/60 px-3 py-2.5"><b className="text-text">Permanent means permanent.</b> Purging requires typing the confirmation phrase and cannot be undone, even from a backup made afterwards.</li>
        </ul>
      </Panel>

      <ConfirmDialog
        open={!!purge} onClose={() => setPurge(null)} phrase={PHRASE} confirmLabel="Delete forever"
        onConfirm={(typed) => purge && purgeOne(purge.entity, purge.id, purge.label, typed ?? "")}
        title="Permanently delete this record?"
        body={
          <>
            <p><b className="text-text">{purge?.label}</b> will be erased from the database. Linked history cannot be reconstructed.</p>
            <p className="text-coral">This cannot be undone. Restore it instead if there is any doubt.</p>
          </>
        }
      />

      <ConfirmDialog
        open={emptyOpen} onClose={() => setEmptyOpen(false)} phrase={PHRASE} confirmLabel="Empty Recycle Bin"
        onConfirm={(typed) => emptyBin(typed ?? "")}
        title="Permanently delete every held record?"
        body={
          <>
            <p>All <b className="text-text">{data.recycled.length}</b> records in the Recycle Bin, worth <b className="text-text">{money(totalValue)}</b>, will be erased.</p>
            <p className="text-coral">This cannot be undone.</p>
          </>
        }
      />
    </div>
  );
}