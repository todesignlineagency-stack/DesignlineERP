"use client";

import { useRef, useState } from "react";
import {
  Building2, DatabaseBackup, Download, FileSpreadsheet, ImagePlus, Receipt, Save, ShieldCheck,
  Trash2, Upload, UserCog, Users,
} from "lucide-react";
import { useStore } from "@/lib/store";
import type { UserRow } from "@/lib/calc";
import { cn, fmtDate, hueFor, money } from "@/lib/format";
import { exportExcel } from "@/lib/exporters";
import { PageHeader } from "@/components/stat";
import {
  Avatar, Badge, Button, ConfirmDialog, Field, FormGrid, IconButton, Input, Modal, Panel, PanelHead,
  TableShell, TD, TH, TR, Tabs, Textarea, Toggle,
} from "@/components/ui";

const MODULES = ["dashboard", "parties", "items", "sales", "payments", "cash-bank", "expenses", "reports", "import", "sync", "settings", "recycle-bin"];
const ROLES = ["owner", "admin", "manager", "accountant", "sales", "viewer"];

export default function SettingsPage() {
  const { data, post, refresh, toast, create, update, remove } = useStore();
  const [tab, setTab] = useState<"company" | "documents" | "users" | "backup">("company");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => ({ ...(data?.settings ?? {}) }) as Record<string, unknown>);
  const [loaded, setLoaded] = useState(false);
  const [userForm, setUserForm] = useState<{ id?: string; name: string; email: string; role: string; permissions: string[]; isActive: boolean } | null>(null);
  const [confirmUser, setConfirmUser] = useState<UserRow | null>(null);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [restoreFile, setRestoreFile] = useState<{ name: string; dump: unknown } | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);

  if (!data) return null;
  if (!loaded) { setForm({ ...data.settings }); setLoaded(true); }

  const s = (k: string) => String(form[k] ?? "");
  const set = (k: string, v: unknown) => setForm((prev) => ({ ...prev, [k]: v }));

  async function saveSettings() {
    setSaving(true);
    const patched = await fetch("/api/settings", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(form),
    });
    const json = (await patched.json()) as { ok: boolean; error?: string };
    setSaving(false);
    if (!json.ok) { toast({ tone: "danger", title: "Could not save settings", body: json.error ?? "" }); return; }
    await refresh(true);
    toast({ tone: "success", title: "Settings saved", body: "Documents, currency and company details updated everywhere." });
  }

  async function saveUser() {
    if (!userForm) return;
    if (!userForm.name.trim() || !userForm.email.trim()) { toast({ tone: "danger", title: "Name and email required" }); return; }
    if (userForm.id) await update("users", { ...userForm }, `${userForm.name} updated`);
    else await create("users", { ...userForm }, `${userForm.name} added to the team`);
    setUserForm(null);
  }

  function exportEverything() {
    if (!data) return;
    exportExcel([
      { name: "parties", rows: data.parties.map((p) => ({ Code: p.code, Type: p.type, Name: p.name, Contact: p.contactPerson, Phone: p.phone, Email: p.email, City: p.city, Address: p.address, "Opening Balance": p.openingBalance, "Balance Type": p.openingBalanceType })) },
      { name: "items", rows: data.items.map((i) => ({ Code: i.code, Name: i.name, Type: i.type, Unit: i.unit, "Sale Price": i.salePrice, "Purchase Price": i.purchasePrice, Stock: i.stockQty, "Reorder Level": i.lowStockLevel, Description: i.description })) },
      { name: "invoices", rows: data.invoices.map((i) => ({ "Doc #": i.docNo, Date: i.date, Customer: data.parties.find((p) => p.id === i.customerId)?.name ?? "", Status: i.status, Subtotal: i.subtotal, Discount: i.discountTotal, Tax: i.taxTotal, Total: i.grandTotal, Reference: i.reference })) },
      { name: "invoice-lines", rows: data.invoiceItems.map((l) => ({ Invoice: data.invoices.find((i) => i.id === l.invoiceId)?.docNo ?? "", Item: l.description, Qty: l.qty, Unit: l.unit, Rate: l.rate, "Discount %": l.discountPct, "Tax %": l.taxPct, Total: l.lineTotal })) },
      { name: "payments", rows: data.payments.map((p) => ({ "Doc #": p.docNo, Date: p.date, Party: data.parties.find((x) => x.id === p.partyId)?.name ?? "", Direction: p.direction, Method: p.method, Amount: p.amount, Invoice: data.invoices.find((i) => i.id === p.invoiceId)?.docNo ?? "", Reference: p.reference })) },
      { name: "expenses", rows: data.expenses.map((e) => ({ "Doc #": e.docNo, Date: e.date, Head: data.expenseCategories.find((c) => c.id === e.categoryId)?.name ?? "", Description: e.description, Method: e.method, Vendor: data.parties.find((p) => p.id === e.vendorId)?.name ?? "", Amount: e.amount })) },
      { name: "cash-bank", rows: data.cashMovements.map((c) => ({ "Doc #": c.docNo, Date: c.date, Type: c.type, Amount: c.amount, Description: c.description })) },
      { name: "recycle-bin", rows: data.recycled.map((r) => ({ Type: r.entityLabel, "Record #": r.recordNo, Party: r.partyName, Description: r.description, Amount: r.amount, Deleted: r.deletedAt })) },
    ], `dla-erp-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast({ tone: "success", title: "Workbook exported", body: "Eight sheets covering every module." });
  }

  async function runRestore(phrase?: string) {
    if (!restoreFile) return;
    if (restoreMode === "replace" && phrase?.trim() !== "REPLACE ALL DATA") return;
    const res = await post("/api/backup", { mode: restoreMode, confirm: phrase, dump: restoreFile.dump });
    if (!res.ok) { toast({ tone: "danger", title: "Restore failed", body: res.error ?? "" }); return; }
    const d = res.data as { mode: string; inserted: number };
    await refresh(true);
    setRestoreFile(null);
    toast({
      tone: "success", title: "Backup restored",
      body: d.mode === "replace" ? `${d.inserted} records written after a full replace.` : `${d.inserted} missing records merged in; existing rows untouched.`,
    });
  }

  return (
    <div className="px-4 py-5 sm:px-6">
      <PageHeader
        kicker="Configuration"
        title="Settings"
        description="Company identity, document numbering, team permissions, backups and full data export. Nothing here deletes business records."
        actions={<Button variant="primary" icon={<Save size={15} />} disabled={saving} onClick={saveSettings}>{saving ? "Saving…" : "Save settings"}</Button>}
      />

      <div className="mb-4">
        <Tabs
          value={tab} onChange={setTab}
          tabs={[
            { id: "company", label: "Company", icon: <Building2 size={14} /> },
            { id: "documents", label: "Invoice & receipt", icon: <Receipt size={14} /> },
            { id: "users", label: "Users & permissions", count: data.users.length, icon: <Users size={14} /> },
            { id: "backup", label: "Backup & export", icon: <DatabaseBackup size={14} /> },
          ]}
        />
      </div>

      {tab === "company" ? (
        <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <Panel className="anim-rise">
            <PanelHead title="Company profile" subtitle="Appears on every invoice, receipt and PDF" icon={<Building2 size={15} />} />
            <div className="space-y-4 px-4 py-4">
              <FormGrid>
                <Field label="Company name"><Input value={s("companyName")} onChange={(e) => set("companyName", e.target.value)} /></Field>
                <Field label="Tagline"><Input value={s("tagline")} onChange={(e) => set("tagline", e.target.value)} /></Field>
                <Field label="Phone"><Input value={s("phone")} onChange={(e) => set("phone", e.target.value)} /></Field>
                <Field label="Email"><Input value={s("email")} onChange={(e) => set("email", e.target.value)} /></Field>
                <Field label="Website"><Input value={s("website")} onChange={(e) => set("website", e.target.value)} /></Field>
                <Field label="Tax / NTN"><Input value={s("taxNumber")} onChange={(e) => set("taxNumber", e.target.value)} /></Field>
              </FormGrid>
              <Field label="Address"><Textarea value={s("address")} onChange={(e) => set("address", e.target.value)} className="min-h-[64px]" /></Field>
              <FormGrid cols={4}>
                <Field label="Currency code"><Input value={s("currency")} onChange={(e) => set("currency", e.target.value)} /></Field>
                <Field label="Currency symbol"><Input value={s("currencySymbol")} onChange={(e) => set("currencySymbol", e.target.value)} /></Field>
                <Field label="Default tax %"><Input type="number" step="0.01" value={s("defaultTaxRate")} onChange={(e) => set("defaultTaxRate", e.target.value)} /></Field>
                <Field label="Fiscal year starts"><Input value={s("fiscalYearStart")} onChange={(e) => set("fiscalYearStart", e.target.value)} placeholder="07-01" /></Field>
              </FormGrid>
              <FormGrid>
                <Field label="Bank name"><Input value={s("bankName")} onChange={(e) => set("bankName", e.target.value)} /></Field>
                <Field label="Bank account / IBAN"><Input value={s("bankAccount")} onChange={(e) => set("bankAccount", e.target.value)} /></Field>
                <Field label="Opening cash in hand"><Input type="number" step="0.01" value={s("openingCash")} onChange={(e) => set("openingCash", e.target.value)} /></Field>
                <Field label="Opening bank balance"><Input type="number" step="0.01" value={s("openingBank")} onChange={(e) => set("openingBank", e.target.value)} /></Field>
              </FormGrid>
              <div className="flex items-center justify-between rounded-lg border border-line bg-paper/60 px-3.5 py-3">
                <Toggle checked={Boolean(form.syncEnabled)} onChange={(v) => set("syncEnabled", v)} label="Cloud sync enabled" />
                <span className="text-[11.5px] text-text-faint">Turn off to work strictly on this device</span>
              </div>
            </div>
          </Panel>

          <div className="grid gap-4">
            <Panel className="anim-rise" style={{ animationDelay: "60ms" }}>
              <PanelHead title="Logo" subtitle="PNG or SVG, stored with your settings" icon={<ImagePlus size={15} />} />
              <div className="px-4 py-4">
                <div className="flex items-center gap-4">
                  <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-paper">
                    {form.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={String(form.logoUrl)} alt="Company logo" className="h-full w-full object-contain" />
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="#0FA8A0" strokeWidth="2.2" strokeLinecap="round"><path d="M4 19 L10 5 L14 13 L17 8 L20 19" /></svg>
                    )}
                  </span>
                  <div className="flex-1 space-y-2">
                    <Button
                      variant="secondary" className="w-full" icon={<Upload size={14} />}
                      onClick={() => logoRef.current?.click()}
                    >
                      Upload logo
                    </Button>
                    {form.logoUrl ? <Button variant="ghost" className="w-full" onClick={() => set("logoUrl", null)}>Remove logo</Button> : null}
                    <input
                      ref={logoRef} type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        if (f.size > 400_000) { toast({ tone: "danger", title: "Logo too large", body: "Keep it under 400 KB for fast document rendering." }); return; }
                        const reader = new FileReader();
                        reader.onload = () => set("logoUrl", String(reader.result));
                        reader.readAsDataURL(f);
                        e.target.value = "";
                      }}
                    />
                    <p className="text-[11.5px] text-text-faint">Shown on printed invoices and PDF exports.</p>
                  </div>
                </div>
              </div>
            </Panel>

            <Panel className="anim-rise" style={{ animationDelay: "120ms" }}>
              <PanelHead title="Document preview" subtitle="How the header will print" />
              <div className="px-4 py-4">
                <div className="rounded-lg border border-line bg-white p-4">
                  <div className="flex items-start justify-between border-b-2 border-ink-900 pb-2">
                    <div>
                      <p className="font-display text-[15px] font-bold text-ink-900">{s("companyName")}</p>
                      <p className="text-[10.5px] tracking-[0.14em] text-brand-600 uppercase">{s("tagline")}</p>
                    </div>
                    <p className="font-display text-[14px] font-bold text-brand-600">INVOICE</p>
                  </div>
                  <p className="mt-2 text-[11px] text-text-soft">{s("address")}</p>
                  <p className="text-[11px] text-text-soft">{s("phone")} · {s("email")} · {s("taxNumber")}</p>
                  <p className="tnum mt-2 text-[11px] text-text-faint">Next document: {s("invoicePrefix")}-{String(data.invoices.length + 1).padStart(4, "0")}</p>
                  <p className="tnum text-[11px] text-text-faint">Sample amount: {money(125000)}</p>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      ) : null}

      {tab === "documents" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel className="anim-rise">
            <PanelHead title="Numbering" subtitle="Prefixes used when documents are created" icon={<Receipt size={15} />} />
            <div className="space-y-4 px-4 py-4">
              <FormGrid>
                <Field label="Invoice prefix" hint={`${s("invoicePrefix")}-0001`}><Input value={s("invoicePrefix")} onChange={(e) => set("invoicePrefix", e.target.value)} /></Field>
                <Field label="Receipt prefix" hint={`${s("receiptPrefix")}-0001`}><Input value={s("receiptPrefix")} onChange={(e) => set("receiptPrefix", e.target.value)} /></Field>
                <Field label="Payment prefix" hint={`${s("paymentPrefix")}-0001`}><Input value={s("paymentPrefix")} onChange={(e) => set("paymentPrefix", e.target.value)} /></Field>
                <Field label="Expense prefix" hint={`${s("expensePrefix")}-0001`}><Input value={s("expensePrefix")} onChange={(e) => set("expensePrefix", e.target.value)} /></Field>
              </FormGrid>
              <p className="rounded-lg border border-line bg-paper/60 px-3 py-2.5 text-[12px] text-text-soft">
                Numbering is generated server-side by reading the highest existing number, so imports and multi-device entry never collide.
              </p>
            </div>
          </Panel>
          <Panel className="anim-rise" style={{ animationDelay: "60ms" }}>
            <PanelHead title="Printed wording" subtitle="Terms and footers on customer documents" />
            <div className="space-y-4 px-4 py-4">
              <Field label="Invoice terms"><Textarea value={s("invoiceTerms")} onChange={(e) => set("invoiceTerms", e.target.value)} /></Field>
              <Field label="Invoice footer"><Textarea value={s("invoiceFooter")} onChange={(e) => set("invoiceFooter", e.target.value)} className="min-h-[60px]" /></Field>
              <Field label="Receipt footer"><Textarea value={s("receiptFooter")} onChange={(e) => set("receiptFooter", e.target.value)} className="min-h-[60px]" /></Field>
            </div>
          </Panel>
        </div>
      ) : null}

      {tab === "users" ? (
        <Panel className="anim-rise">
          <PanelHead
            title="Users & permissions" subtitle="Who can reach which module" icon={<UserCog size={15} />}
            right={<Button variant="primary" size="sm" icon={<Users size={14} />} onClick={() => setUserForm({ name: "", email: "", role: "manager", permissions: ["dashboard", "sales", "parties"], isActive: true })}>Add user</Button>}
          />
          <TableShell>
            <thead><tr><TH>User</TH><TH>Role</TH><TH>Module access</TH><TH>Status</TH><TH align="right">Actions</TH></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <TR key={u.id}>
                  <TD>
                    <span className="flex items-center gap-2.5">
                      <Avatar name={u.name} hue={hueFor(u.name)} size={32} />
                      <span><span className="block text-[13px] font-semibold text-text">{u.name}</span><span className="block text-[11.5px] text-text-faint">{u.email}</span></span>
                    </span>
                  </TD>
                  <TD><Badge tone={u.role === "owner" ? "brand" : u.role === "admin" ? "electric" : "neutral"}>{u.role}</Badge></TD>
                  <TD className="max-w-[320px]">
                    <span className="flex flex-wrap gap-1">
                      {u.permissions.includes("*")
                        ? <Badge tone="emerald">Full access</Badge>
                        : u.permissions.slice(0, 5).map((p) => <Badge key={p} tone="neutral">{p}</Badge>)}
                      {!u.permissions.includes("*") && u.permissions.length > 5 ? <Badge tone="neutral">+{u.permissions.length - 5}</Badge> : null}
                    </span>
                  </TD>
                  <TD><Badge tone={u.isActive ? "emerald" : "neutral"} dot>{u.isActive ? "active" : "disabled"}</Badge></TD>
                  <TD align="right">
                    <span className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setUserForm({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: u.permissions, isActive: u.isActive })}>Edit</Button>
                      <IconButton label={`Remove ${u.name}`} className="hover:border-coral hover:text-coral" onClick={() => setConfirmUser(u)}><Trash2 size={14} /></IconButton>
                    </span>
                  </TD>
                </TR>
              ))}
            </tbody>
          </TableShell>
        </Panel>
      ) : null}

      {tab === "backup" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel className="anim-rise">
            <PanelHead title="Backup" subtitle="Download a complete JSON snapshot" icon={<DatabaseBackup size={15} />} />
            <div className="space-y-3 px-4 py-4 text-[12.5px] leading-relaxed text-text-soft">
              <p>The backup contains every table — including records currently sitting in the Recycle Bin — with original IDs and timestamps, so a restore re-links perfectly.</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ["Live records", String(data.meta.totalRecords)],
                  ["Deleted / held", String(data.meta.counts.recycled)],
                  ["Checksum", data.meta.checksum],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-line bg-paper/60 px-3 py-2">
                    <p className="text-[10.5px] font-bold tracking-wide text-text-faint uppercase">{k}</p>
                    <p className="tnum text-[14px] font-bold text-text">{v}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <a href="/api/backup" download className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-700/40 bg-brand-600 px-3.5 py-2 text-[13px] font-semibold text-white shadow-[0_8px_20px_-10px_rgba(11,136,128,0.9)] transition hover:bg-brand-500"><Download size={15} />Download backup (.json)</a>
                <Button variant="secondary" icon={<FileSpreadsheet size={15} />} onClick={exportEverything}>Export all data (.xlsx)</Button>
              </div>
              <p className="text-[11.5px] text-text-faint">Last snapshot generated {fmtDate(data.meta.generatedAt)}.</p>
            </div>
          </Panel>

          <Panel className="anim-rise" style={{ animationDelay: "60ms" }}>
            <PanelHead title="Restore" subtitle="Merge is safe; replace overwrites" icon={<ShieldCheck size={15} />} />
            <div className="space-y-3 px-4 py-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {(["merge", "replace"] as const).map((mode) => (
                  <button
                    key={mode} type="button" onClick={() => setRestoreMode(mode)}
                    className={cn("rounded-xl border px-3.5 py-2.5 text-left transition", restoreMode === mode ? (mode === "merge" ? "border-emerald-brand bg-emerald-soft" : "border-coral bg-coral-soft") : "border-line bg-surface hover:border-brand-300")}
                  >
                    <span className="block text-[13px] font-bold text-text">{mode === "merge" ? "Merge missing records" : "Replace everything"}</span>
                    <span className="block text-[11.5px] text-text-soft">{mode === "merge" ? "Existing rows are never touched" : "Requires typed confirmation"}</span>
                  </button>
                ))}
              </div>
              <div
                onClick={() => restoreRef.current?.click()}
                className="cursor-pointer rounded-xl border-2 border-dashed border-line bg-paper/60 px-4 py-6 text-center transition hover:border-brand-300"
              >
                <Upload size={20} className="mx-auto text-brand-500" />
                <p className="mt-1.5 text-[13px] font-semibold text-text">{restoreFile ? restoreFile.name : "Choose a backup .json file"}</p>
                <p className="text-[11.5px] text-text-faint">{restoreFile ? "Ready to restore" : "Nothing is written until you confirm"}</p>
                <input
                  ref={restoreRef} type="file" accept="application/json,.json" className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const text = await f.text();
                      setRestoreFile({ name: f.name, dump: JSON.parse(text) });
                      toast({ tone: "info", title: "Backup file loaded", body: "Choose a mode and press restore." });
                    } catch {
                      toast({ tone: "danger", title: "Invalid backup file", body: "That file is not valid JSON." });
                    }
                    e.target.value = "";
                  }}
                />
              </div>
              <Button
                variant={restoreMode === "replace" ? "danger" : "primary"} className="w-full" disabled={!restoreFile}
                icon={<Upload size={15} />}
                onClick={() => (restoreMode === "replace" ? setRestoreConfirm(true) : runRestore())}
              >
                {restoreMode === "replace" ? "Replace all data from backup" : "Merge backup into live data"}
              </Button>
            </div>
          </Panel>
        </div>
      ) : null}

      <Modal
        open={!!userForm} onClose={() => setUserForm(null)} size="md"
        title={userForm?.id ? `Edit ${userForm.name}` : "Add team member"}
        subtitle="Module access controls which sidebar entries the person can open."
        footer={
          <>
            <Button variant="ghost" onClick={() => setUserForm(null)}>Cancel</Button>
            <Button variant="primary" onClick={saveUser}>{userForm?.id ? "Save changes" : "Add user"}</Button>
          </>
        }
      >
        {userForm ? (
          <div className="space-y-4">
            <FormGrid>
              <Field label="Full name"><Input value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} autoFocus /></Field>
              <Field label="Email"><Input type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></Field>
              <Field label="Role">
                <select
                  value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13.5px]"
                >
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <Field label="Account status">
                <div className="pt-2"><Toggle checked={userForm.isActive} onChange={(v) => setUserForm({ ...userForm, isActive: v })} label={userForm.isActive ? "Active" : "Disabled"} /></div>
              </Field>
            </FormGrid>
            <div>
              <p className="mb-2 text-[11.5px] font-bold tracking-wide text-text-soft uppercase">Module permissions</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setUserForm({ ...userForm, permissions: userForm.permissions.includes("*") ? [] : ["*"] })}
                  className={cn("rounded-lg border px-2.5 py-2 text-[12.5px] font-semibold transition", userForm.permissions.includes("*") ? "border-emerald-brand bg-emerald-soft text-[#0a6c47]" : "border-line bg-surface text-text-soft hover:border-brand-300")}
                >
                  Full access
                </button>
                {MODULES.map((mod) => {
                  const on = userForm.permissions.includes(mod) || userForm.permissions.includes("*");
                  return (
                    <button
                      key={mod} type="button" disabled={userForm.permissions.includes("*")}
                      onClick={() => setUserForm({
                        ...userForm,
                        permissions: userForm.permissions.includes(mod) ? userForm.permissions.filter((p) => p !== mod) : [...userForm.permissions, mod],
                      })}
                      className={cn("rounded-lg border px-2.5 py-2 text-left text-[12.5px] font-semibold capitalize transition disabled:opacity-60", on ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line bg-surface text-text-soft hover:border-brand-300")}
                    >
                      {mod.replace("-", " & ")}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!confirmUser} onClose={() => setConfirmUser(null)}
        onConfirm={() => confirmUser && remove("users", confirmUser.id, `${confirmUser.name} moved to Recycle Bin`)}
        title="Remove this user?" confirmLabel="Move to Recycle Bin"
        body={<p><b className="text-text">{confirmUser?.name}</b> will lose access. The record moves to the Recycle Bin and can be restored.</p>}
      />

      <ConfirmDialog
        open={restoreConfirm} onClose={() => setRestoreConfirm(false)} phrase="REPLACE ALL DATA" confirmLabel="Replace all data"
        onConfirm={(typed) => runRestore(typed)}
        title="Replace the entire database from backup?"
        body={
          <>
            <p>Every current customer, vendor, order, payment, expense and cash entry will be deleted and rewritten from <b className="text-text">{restoreFile?.name}</b>.</p>
            <p className="text-coral">Download a fresh backup first if you are not certain.</p>
          </>
        }
      />
    </div>
  );
}