"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3, Banknote, Bell, Boxes, Building2, CloudUpload, FileSpreadsheet, HandCoins, LayoutDashboard,
  Menu, Plus, ReceiptText, Search, Settings as SettingsIcon, Trash2, Users, Wifi, WifiOff, X,
} from "lucide-react";
import { cn, fmtDate, hueFor, money, relativeTime } from "@/lib/format";
import { useStore } from "@/lib/store";
import { dashboardMetrics } from "@/lib/calc";
import { Avatar, Badge, Toaster } from "@/components/ui";

const NAV = [
  {
    group: "Overview",
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, hint: "Live business summary" }],
  },
  {
    group: "Business",
    items: [
      { href: "/parties", label: "Parties", icon: Users, hint: "Customers & vendors" },
      { href: "/items", label: "Items & Services", icon: Boxes, hint: "Catalogue & stock" },
      { href: "/sales", label: "Sales & Orders", icon: ReceiptText, hint: "Invoices & orders" },
    ],
  },
  {
    group: "Finance",
    items: [
      { href: "/payments", label: "Payments & Receipts", icon: HandCoins, hint: "Money in / out" },
      { href: "/cash-bank", label: "Cash & Bank", icon: Banknote, hint: "Balances & flow" },
      { href: "/expenses", label: "Expenses", icon: Building2, hint: "Costs by category" },
      { href: "/reports", label: "Reports", icon: BarChart3, hint: "P&L, cash flow, exports" },
    ],
  },
  {
    group: "Data & System",
    items: [
      { href: "/import", label: "Import from Excel", icon: FileSpreadsheet, hint: "Bulk upload & validate" },
      { href: "/sync", label: "Sync & Share", icon: CloudUpload, hint: "Cloud & devices" },
      { href: "/settings", label: "Settings", icon: SettingsIcon, hint: "Company & users" },
      { href: "/recycle-bin", label: "Recycle Bin", icon: Trash2, hint: "Restore deleted records" },
    ],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);

const QUICK = [
  { label: "New sales order", href: "/sales?new=1", module: "sales" },
  { label: "Receive payment", href: "/payments?new=in", module: "payments" },
  { label: "Pay vendor", href: "/payments?new=out", module: "payments" },
  { label: "Record expense", href: "/expenses?new=1", module: "expenses" },
  { label: "Add customer", href: "/parties?new=customer", module: "parties" },
  { label: "Add item", href: "/items?new=1", module: "items" },
];

/** "/" renders the dashboard, so both paths map to the same navigation entry. */
const normalisePath = (pathname: string) => (pathname === "/" ? "/dashboard" : pathname);
const fmtMoney = (v: number | undefined) => (v === undefined ? "—" : money(v, { decimals: 0 }));

function Brand({ compactMode }: { compactMode?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-gradient-to-br from-brand-400 to-brand-700 shadow-[0_10px_22px_-12px_rgba(15,168,160,0.9)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="#04181c" strokeWidth="2.4" strokeLinecap="round">
          <path d="M4 19 L10 5 L14 13 L17 8 L20 19" />
        </svg>
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-amber-brand" />
      </span>
      {!compactMode ? (
        <span className="leading-tight">
          <span className="block font-display text-[14.5px] font-bold tracking-tight text-paper">Design Line</span>
          <span className="block text-[10.5px] font-semibold tracking-[0.18em] text-brand-300 uppercase">Agency ERP</span>
        </span>
      ) : null}
    </div>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = normalisePath(usePathname());
  const { data, online, queue, can, actingUser, setActingUser } = useStore();
  const metrics = data ? dashboardMetrics(data) : null;
  const visibleNav = NAV
    .map((group) => ({ ...group, items: group.items.filter((item) => can(item.href.slice(1))) }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {open ? <div className="fixed inset-0 z-40 bg-ink-950/60 backdrop-blur-[2px] lg:hidden" onClick={onClose} /> : null}
      <aside
        className={cn(
          "sidebar-grain dark-scroll fixed inset-y-0 left-0 z-50 flex w-[258px] flex-col overflow-y-auto border-r border-ink-800/80 transition-transform duration-300 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <Brand />
          <button type="button" onClick={onClose} aria-label="Close navigation" className="rounded-lg p-1.5 text-brand-300 hover:bg-white/10 lg:hidden">
            <X size={17} />
          </button>
        </div>

        <nav className="px-3 pb-4">
          {visibleNav.map((group) => (
            <div key={group.group} className="mb-4">
              <p className="mb-1.5 px-2.5 text-[10px] font-bold tracking-[0.16em] text-ink-500 uppercase">{group.group}</p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={cn(
                          "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-all duration-150",
                          active ? "bg-white/10 text-white" : "text-[#a9c2c8] hover:bg-white/[0.06] hover:text-white",
                        )}
                      >
                        {active ? <span className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r bg-amber-brand" /> : null}
                        <Icon size={16.5} className={cn("shrink-0 transition-colors", active ? "text-brand-300" : "text-ink-500 group-hover:text-brand-300")} />
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.href === "/recycle-bin" && data?.meta.counts.recycled ? (
                          <span className="rounded bg-coral/25 px-1.5 py-px text-[10.5px] font-bold text-[#ffb3a5] tnum">{data.meta.counts.recycled}</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mt-auto border-t border-white/10 px-3 py-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.05] p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.12em] text-ink-500 uppercase">
              {online ? <Wifi size={12} className="text-emerald-brand" /> : <WifiOff size={12} className="text-coral" />}
              {online ? "Cloud connected" : "Working offline"}
            </p>
            <p className="tnum font-display text-[17px] font-bold text-paper">
              {metrics && can("cash-bank") ? money(metrics.cash + metrics.bank, { decimals: 0 }) : "••••••"}
            </p>
            <p className="text-[11px] text-[#8fb0b8]">Cash + bank position</p>
            <div className="mt-2 flex items-center gap-1.5">
              <span className={cn("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-brand anim-pulse-ring" : "bg-amber-brand")} />
              <span className="text-[10.5px] text-[#8fb0b8]">
                {queue.length ? `${queue.length} change(s) queued` : online ? "All changes saved" : "Changes held locally"}
              </span>
            </div>
          </div>
        </div>
        <div className="px-3 pb-3">
          <label className="flex flex-col gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-2">
            <span className="shrink-0 text-[10px] font-bold tracking-[0.12em] text-ink-500 uppercase">Acting as</span>
            <select
              value={actingUser?.id ?? ""}
              onChange={(e) => setActingUser(e.target.value)}
              aria-label="Switch active user from sidebar"
              className="min-w-0 flex-1 cursor-pointer rounded bg-ink-900 px-1 py-0.5 text-[12px] font-bold text-paper outline-none"
            >
              {(data?.users ?? []).filter((u) => u.isActive).map((u) => (
                <option key={u.id} value={u.id} className="bg-ink-900 text-paper">
                  {u.name} · {u.role}
                </option>
              ))}
            </select>
          </label>
        </div>
      </aside>
    </>
  );
}

function GlobalSearch() {
  const { data } = useStore();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    if (!data || q.trim().length < 2) return [];
    const term = q.trim().toLowerCase();
    const out: Array<{ label: string; sub: string; href: string; kind: string }> = [];
    for (const p of data.parties) {
      if (p.name.toLowerCase().includes(term) || p.code.toLowerCase().includes(term) || p.phone.includes(term)) {
        out.push({ label: p.name, sub: `${p.type === "vendor" ? "Vendor" : "Customer"} · ${p.code}`, href: `/parties?q=${encodeURIComponent(p.name)}`, kind: "Party" });
      }
    }
    for (const i of data.invoices) {
      if (i.docNo.toLowerCase().includes(term) || i.reference.toLowerCase().includes(term)) {
        const c = data.parties.find((p) => p.id === i.customerId);
        out.push({ label: i.docNo, sub: `${c?.name ?? "—"} · ${money(i.grandTotal, { decimals: 0 })}`, href: `/sales?q=${encodeURIComponent(i.docNo)}`, kind: "Invoice" });
      }
    }
    for (const it of data.items) {
      if (it.name.toLowerCase().includes(term) || it.code.toLowerCase().includes(term)) {
        out.push({ label: it.name, sub: `${it.code} · ${money(it.salePrice, { decimals: 0 })}`, href: `/items?q=${encodeURIComponent(it.name)}`, kind: "Item" });
      }
    }
    for (const e of data.expenses) {
      if (e.docNo.toLowerCase().includes(term) || e.description.toLowerCase().includes(term)) {
        out.push({ label: e.docNo, sub: e.description, href: `/expenses?q=${encodeURIComponent(e.docNo)}`, kind: "Expense" });
      }
    }
    return out.slice(0, 8);
  }, [data, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative w-full max-w-md">
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-faint" />
      <input
        id="global-search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 160)}
        placeholder="Search parties, invoices, items…"
        className="w-full rounded-lg border border-line bg-surface py-2 pr-14 pl-9 text-[13px] text-text placeholder:text-text-faint focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-line bg-paper-2 px-1.5 py-0.5 text-[10px] font-bold text-text-faint">⌘K</kbd>
      {open && results.length ? (
        <ul className="anim-pop absolute top-full right-0 left-0 z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-[0_28px_60px_-28px_rgba(6,19,24,0.6)]">
          {results.map((r) => (
            <li key={`${r.kind}-${r.label}-${r.sub}`}>
              <button
                type="button"
                onMouseDown={() => {
                  router.push(r.href);
                  setQ("");
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-brand-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-text">{r.label}</span>
                  <span className="block truncate text-[11.5px] text-text-faint">{r.sub}</span>
                </span>
                <Badge tone="neutral">{r.kind}</Badge>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const pathname = normalisePath(usePathname());
  const router = useRouter();
  const { data, online, queue, lastSyncAt, actingUser, setActingUser, can } = useStore();
  const [quickOpen, setQuickOpen] = useState(false);
  const current = ALL_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  const m = data ? dashboardMetrics(data) : null;
  const quick = QUICK.filter((q) => can(q.module));
  const activeUsers = (data?.users ?? []).filter((u) => u.isActive);

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5 sm:px-5">
        <button type="button" onClick={onMenu} aria-label="Open navigation" className="rounded-lg border border-line bg-surface p-2 text-text-soft lg:hidden">
          <Menu size={17} />
        </button>

        <div className="min-w-0 flex-1 lg:flex-none">
          <h1 className="truncate font-display text-[17px] leading-tight font-bold tracking-tight text-text">{current?.label ?? "Design Line Agency"}</h1>
          <p className="hidden truncate text-[11.5px] text-text-faint sm:block">{current?.hint ?? "Enterprise resource planning"}</p>
        </div>

        <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1">
          <GlobalSearch />
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              "hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold md:inline-flex",
              online ? "border-emerald-brand/35 bg-emerald-soft text-[#0a6c47]" : "border-amber-brand/45 bg-amber-soft text-[#8a5b0c]",
            )}
          >
            {online ? <Wifi size={13} /> : <WifiOff size={13} />}
            {online ? (queue.length ? `${queue.length} queued` : "Synced") : "Offline"}
            <span className="hidden text-[10.5px] font-normal opacity-70 lg:inline">· {relativeTime(lastSyncAt)}</span>
          </span>

          {quick.length ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickOpen((v) => !v)}
                onBlur={() => setTimeout(() => setQuickOpen(false), 160)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand-700/40 bg-brand-600 px-3 py-2 text-[13px] font-semibold text-white shadow-[0_8px_20px_-10px_rgba(11,136,128,0.9)] transition hover:bg-brand-500"
              >
                <Plus size={15} /> <span className="hidden sm:inline">Create</span>
              </button>
              {quickOpen ? (
                <ul className="anim-pop absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-[0_28px_60px_-28px_rgba(6,19,24,0.6)]">
                  {quick.map((q) => (
                    <li key={q.href}>
                      <button
                        type="button"
                        onMouseDown={() => {
                          router.push(q.href);
                          setQuickOpen(false);
                        }}
                        className="w-full rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-text hover:bg-brand-50"
                      >
                        {q.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <button type="button" aria-label="Notifications" className="relative hidden rounded-lg border border-line bg-surface p-2 text-text-soft hover:text-brand-600 sm:block">
            <Bell size={16} />
            {data && data.meta.counts.recycled > 0 ? <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-coral" /> : null}
          </button>

          <label className="hidden items-center gap-2 rounded-lg border border-line bg-surface py-1 pr-2.5 pl-1 sm:flex">
            <Avatar name={actingUser?.name ?? "Guest"} hue={hueFor(actingUser?.name ?? "guest")} size={28} />
            <span className="flex flex-col leading-tight">
              <span className="text-[9.5px] font-bold tracking-[0.12em] text-text-faint uppercase">Acting as</span>
              <select
                value={actingUser?.id ?? ""}
                onChange={(e) => setActingUser(e.target.value)}
                aria-label="Switch active user"
                className="max-w-[11rem] cursor-pointer bg-transparent text-[12px] font-bold text-text outline-none"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.role}
                  </option>
                ))}
              </select>
            </span>
          </label>
        </div>
      </div>

      <div className="flex items-center gap-4 overflow-hidden border-t border-line-soft bg-ink-900 px-4 py-1.5 text-[11.5px] text-[#9fc0c7]">
        <span className="shrink-0 font-bold tracking-[0.14em] text-brand-300 uppercase">Live ledger</span>
        <div className="relative flex-1 overflow-hidden">
          <div className="marquee-track flex w-max gap-8">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex shrink-0 gap-8">
                <span>Today · {fmtDate(new Date())}</span>
                <span>Sales <b className="tnum text-paper">{fmtMoney(m?.totalSales)}</b></span>
                <span>Received <b className="tnum text-emerald-brand">{fmtMoney(m?.totalReceived)}</b></span>
                <span>Outstanding <b className="tnum text-amber-brand">{fmtMoney(m?.outstanding)}</b></span>
                <span>Vendor Paid <b className="tnum text-[#ffd08a]">{fmtMoney(m?.vendorPaid)}</b></span>
                <span>Vendor Payable <b className="tnum text-[#ff9b88]">{fmtMoney(m?.vendorPayable)}</b></span>
                <span>Expenses <b className="tnum text-[#ff9b88]">{fmtMoney(m?.totalExpenses)}</b></span>
                <span>Cash <b className="tnum text-paper">{fmtMoney(m?.cash)}</b></span>
                <span>Bank <b className="tnum text-paper">{fmtMoney(m?.bank)}</b></span>
                <span>Customers <b className="tnum text-paper">{data?.meta.counts.parties ?? 0}</b></span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useStore();
  return <Toaster toasts={toasts} dismiss={dismiss} />;
}
