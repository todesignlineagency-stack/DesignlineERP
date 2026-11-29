"use client";

import { useEffect, useState } from "react";
import {
  CloudUpload, Cloud, Copy, Database, Laptop, RefreshCw, ShieldCheck, Smartphone, Tablet, Trash2, Wifi, WifiOff,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { fmtDateTime, money, relativeTime } from "@/lib/format";
import { PageHeader, MiniStat } from "@/components/stat";
import { Badge, Button, EmptyState, IconButton, Panel, PanelHead, TableShell, TD, TH, TR } from "@/components/ui";
import { dashboardMetrics } from "@/lib/calc";

const platformIcon = (p: string) => {
  const s = p.toLowerCase();
  if (s.includes("android") || s.includes("ios")) return <Smartphone size={15} />;
  if (s.includes("tablet")) return <Tablet size={15} />;
  return <Laptop size={15} />;
};

export default function SyncPage() {
  const { data, online, queue, lastSyncAt, deviceId, deviceName, post, refresh, flushQueue, discardQueued, toast } = useStore();
  const [busy, setBusy] = useState<"push" | "pull" | null>(null);
  const [copied, setCopied] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [mountedAt] = useState(() => Date.now());

  useEffect(() => {
    if (!autoSync || !deviceId) return;
    const t = setInterval(() => { void refresh(true); }, 60000);
    return () => clearInterval(t);
  }, [autoSync, deviceId, refresh]);

  if (!data) return null;
  const m = dashboardMetrics(data);

  async function sync(direction: "push" | "pull") {
    setBusy(direction);
    if (queue.length) await flushQueue();
    const res = await post("/api/sync", {
      action: "sync", deviceId, deviceName, direction,
      platform: typeof navigator !== "undefined" ? navigator.platform || "web" : "web",
      applied: queue.length,
    });
    await refresh(true);
    setBusy(null);
    if (!res.ok) { toast({ tone: "danger", title: "Sync failed", body: res.error ?? "Check your connection and try again." }); return; }
    const d = res.data as { checksum: string; totalRecords: number };
    toast({
      tone: "success",
      title: direction === "push" ? "Pushed to cloud" : "Pulled from cloud",
      body: `Snapshot ${d.checksum} · ${d.totalRecords} records verified, no duplicate keys.`,
    });
  }

  const copyChecksum = async () => {
    try {
      await navigator.clipboard.writeText(data.meta.checksum);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ tone: "danger", title: "Clipboard blocked", body: "Copy the checksum manually." });
    }
  };

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Continuity"
        title="Sync & share"
        description="Your ledger lives in the cloud database, so every signed-in device reads the same records. Changes made offline are queued locally and replayed the moment you reconnect — with duplicate keys rejected server-side."
        actions={
          <>
            <Button variant="secondary" icon={<RefreshCw size={15} className={busy === "pull" ? "animate-spin" : ""} />} disabled={!!busy} onClick={() => sync("pull")}>Pull latest</Button>
            <Button variant="primary" icon={<CloudUpload size={15} className={busy === "push" ? "animate-pulse" : ""} />} disabled={!!busy} onClick={() => sync("push")}>Sync now</Button>
          </>
        }
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`anim-rise relative overflow-hidden rounded-xl border p-4 text-paper ${online ? "border-line bg-gradient-to-br from-ink-900 to-ink-950" : "border-amber-brand/50 bg-gradient-to-br from-[#3a2a08] to-[#1c1405]"}`}>
          <span className={`absolute -top-8 -right-8 h-24 w-24 rounded-full blur-xl ${online ? "bg-brand-500/25" : "bg-amber-brand/25"}`} />
          <p className="flex items-center gap-2 text-[10.5px] font-bold tracking-[0.14em] uppercase">
            {online ? <Wifi size={13} className="text-emerald-brand" /> : <WifiOff size={13} className="text-amber-brand" />}
            {online ? "Cloud connected" : "Offline mode"}
          </p>
          <p className="mt-2 font-display text-[19px] leading-tight font-bold">{online ? "All changes saved" : `${queue.length} change(s) held locally`}</p>
          <p className="mt-1 text-[11.5px] text-[#9fc0c7]">Last sync {relativeTime(lastSyncAt)} · this device {deviceName}</p>
        </div>
        <MiniStat label="Live records" value={`${data.meta.totalRecords}`} tone="brand" />
        <MiniStat label="Records in Recycle Bin" value={`${data.meta.counts.recycled}`} tone="amber" />
        <MiniStat label="Ledger value synced" value={m.totalSales} tone="emerald" />
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid gap-4">
          <Panel className="anim-rise">
            <PanelHead title="Cloud snapshot" subtitle="Server-side fingerprint of your dataset" icon={<Cloud size={15} />} />
            <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-paper/60 px-3.5 py-3">
                <p className="text-[10.5px] font-bold tracking-[0.12em] text-text-faint uppercase">Checksum</p>
                <p className="tnum mt-1 flex items-center gap-2 font-display text-[17px] font-bold text-brand-700">
                  {data.meta.checksum}
                  <button type="button" onClick={copyChecksum} aria-label="Copy checksum" className="rounded p-1 text-text-faint hover:bg-paper-2 hover:text-brand-600">
                    <Copy size={13} />
                  </button>
                </p>
                <p className="text-[11.5px] text-text-faint">{copied ? "Copied to clipboard" : "Compare across devices to confirm they match"}</p>
              </div>
              <div className="rounded-lg border border-line bg-paper/60 px-3.5 py-3">
                <p className="text-[10.5px] font-bold tracking-[0.12em] text-text-faint uppercase">Snapshot built</p>
                <p className="mt-1 font-display text-[15px] font-bold text-text">{fmtDateTime(data.meta.generatedAt)}</p>
                <p className="text-[11.5px] text-text-faint">Rebuilt on every read and write</p>
              </div>
            </div>
            <div className="grid gap-2 border-t border-line-soft px-4 py-3 sm:grid-cols-4">
              {Object.entries(data.meta.counts).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-line-soft bg-surface px-2.5 py-2">
                  <p className="text-[10.5px] font-bold tracking-wide text-text-faint uppercase">{k}</p>
                  <p className="tnum text-[15px] font-bold text-text">{v}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft px-4 py-3">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-text-soft">
                <input type="checkbox" checked={autoSync} onChange={(e) => setAutoSync(e.target.checked)} className="h-4 w-4 accent-[#0FA8A0]" />
                Auto-refresh every 60 seconds
              </label>
              <span className="text-[11.5px] text-text-faint">Multi-device safe: writes are keyed by record ID, so two devices editing the same record never duplicate it.</span>
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "80ms" }}>
            <PanelHead title="Sync activity" subtitle="Push and pull history across devices" icon={<Database size={15} />} />
            {data.syncEvents.length ? (
              <TableShell className="max-h-80 overflow-y-auto">
                <thead><tr><TH>When</TH><TH>Device</TH><TH>Direction</TH><TH>Status</TH><TH>Detail</TH></tr></thead>
                <tbody>
                  {data.syncEvents.map((e) => (
                    <TR key={e.id}>
                      <TD className="whitespace-nowrap text-[12px] text-text-soft">{relativeTime(e.createdAt)}</TD>
                      <TD className="max-w-[160px] truncate font-semibold">{e.deviceName}</TD>
                      <TD><Badge tone={e.direction === "push" ? "brand" : "electric"}>{e.direction}</Badge></TD>
                      <TD><Badge tone={e.status === "success" ? "emerald" : e.status === "conflict" ? "amber" : "coral"}>{e.status}</Badge></TD>
                      <TD className="max-w-[280px] truncate text-[12px] text-text-soft">{e.message}</TD>
                    </TR>
                  ))}
                </tbody>
              </TableShell>
            ) : (
              <EmptyState title="No sync activity yet" body="Press Sync now to publish your first snapshot to the cloud." icon={<CloudUpload size={22} />} />
            )}
          </Panel>
        </div>

        <div className="grid gap-4">
          <Panel className="anim-rise" style={{ animationDelay: "120ms" }}>
            <PanelHead title="Connected devices" subtitle="Everything reading this ledger" icon={<Laptop size={15} />} />
            <ul className="divide-y divide-line-soft">
              <li className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600"><Laptop size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-text">{deviceName}</span>
                  <span className="tnum block text-[11px] text-text-faint">{deviceId} · this session</span>
                </span>
                <Badge tone="emerald" dot>active</Badge>
              </li>
              {data.syncDevices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-paper-2 text-text-soft">{platformIcon(d.platform)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-text">{d.deviceName}</span>
                    <span className="block text-[11px] text-text-faint">{d.platform} · last seen {relativeTime(d.lastSeenAt)} · {d.recordCount} records</span>
                  </span>
                  <Badge tone={mountedAt - new Date(d.lastSeenAt).getTime() < 6 * 3600_000 ? "brand" : "neutral"}>
                    {mountedAt - new Date(d.lastSeenAt).getTime() < 6 * 3600_000 ? "recent" : "idle"}
                  </Badge>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "180ms" }}>
            <PanelHead title="Offline queue" subtitle="Changes waiting for a connection" icon={<ShieldCheck size={15} />} />
            {queue.length ? (
              <>
                <ul className="divide-y divide-line-soft">
                  {queue.map((op) => (
                    <li key={op.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[12.5px]">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-text">{op.label}</span>
                        <span className="block text-[11px] text-text-faint">{op.method} /{op.entity} · queued {relativeTime(op.queuedAt)}</span>
                        {op.lastError ? <span className="mt-0.5 block text-[11.5px] font-medium text-[#9b2d1b]">{op.lastError}</span> : null}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Badge tone={op.lastError ? "coral" : "amber"}>{op.lastError ? "rejected" : "pending"}</Badge>
                        <IconButton label="Discard this queued change" onClick={() => discardQueued(op.id)} className="hover:border-coral hover:text-coral">
                          <Trash2 size={13} />
                        </IconButton>
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-line-soft px-4 py-3">
                  <Button variant="primary" className="w-full" icon={<CloudUpload size={14} />} onClick={() => flushQueue()}>Retry queued changes</Button>
                </div>
              </>
            ) : (
              <div className="px-4 py-6 text-center text-[13px] text-text-soft">
                Nothing queued. If you lose connection, edits are stored on this device and replayed automatically.
              </div>
            )}
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "240ms" }}>
            <PanelHead title="Share a read-only summary" subtitle="For your accountant or partner" />
            <div className="space-y-2 px-4 py-4 text-[12.5px] text-text-soft">
              <p className="flex justify-between"><span>Company</span><b className="text-text">{data.settings.companyName}</b></p>
              <p className="flex justify-between"><span>Total sales</span><b className="tnum text-text">{money(m.totalSales, { decimals: 0 })}</b></p>
              <p className="flex justify-between"><span>Received</span><b className="tnum text-[#0a6c47]">{money(m.totalReceived, { decimals: 0 })}</b></p>
              <p className="flex justify-between"><span>Outstanding</span><b className="tnum text-amber-brand">{money(m.outstanding, { decimals: 0 })}</b></p>
              <p className="flex justify-between"><span>Cash + bank</span><b className="tnum text-text">{money(m.cash + m.bank, { decimals: 0 })}</b></p>
              <Button
                variant="secondary" className="mt-2 w-full" icon={<Copy size={14} />}
                onClick={async () => {
                  const text = `${data.settings.companyName} — position as at ${new Date().toLocaleDateString("en-GB")}\nSales ${money(m.totalSales)}\nReceived ${money(m.totalReceived)}\nOutstanding ${money(m.outstanding)}\nExpenses ${money(m.totalExpenses)}\nCash ${money(m.cash)} · Bank ${money(m.bank)}\nChecksum ${data.meta.checksum}`;
                  try { await navigator.clipboard.writeText(text); toast({ tone: "success", title: "Summary copied", body: "Paste it into WhatsApp or email." }); }
                  catch { toast({ tone: "danger", title: "Clipboard blocked" }); }
                }}
              >
                Copy business summary
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}