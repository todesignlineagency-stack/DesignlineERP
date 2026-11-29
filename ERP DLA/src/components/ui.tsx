"use client";

import {
  useEffect, useId, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Info, Search, X } from "lucide-react";
import { cn } from "@/lib/format";

/* ------------------------------- buttons ------------------------------- */
type Variant = "primary" | "secondary" | "ghost" | "danger" | "amber" | "dark";
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-500 shadow-[0_8px_20px_-10px_rgba(11,136,128,0.9)] border border-brand-700/40",
  secondary: "bg-surface text-text border border-line hover:border-brand-300 hover:bg-brand-50/60",
  ghost: "bg-transparent text-text-soft hover:bg-paper-2/70 hover:text-text border border-transparent",
  danger: "bg-coral text-white hover:brightness-110 border border-coral/40 shadow-[0_8px_20px_-10px_rgba(240,86,62,0.9)]",
  amber: "bg-amber-brand text-ink-950 hover:brightness-105 border border-amber-brand/50 shadow-[0_8px_20px_-10px_rgba(242,169,59,0.9)]",
  dark: "bg-ink-900 text-paper hover:bg-ink-800 border border-ink-700",
};

export function Button({
  variant = "secondary", size = "md", icon, className, children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-2.5 py-1.5 text-[12px]" : size === "lg" ? "px-5 py-3 text-[15px]" : "px-3.5 py-2 text-[13px]",
        VARIANTS[variant], className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest} title={label} aria-label={label}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface text-text-soft transition hover:border-brand-300 hover:text-brand-600 active:translate-y-px",
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------- surfaces ------------------------------ */
export function Panel({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(16,34,43,0.04),0_12px_28px_-24px_rgba(16,34,43,0.5)]", className)}>
      {children}
    </div>
  );
}

export function PanelHead({ title, subtitle, right, icon }: { title: string; subtitle?: string; right?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
      <div className="flex items-center gap-2.5">
        {icon ? <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">{icon}</span> : null}
        <div>
          <h3 className="font-display text-[15px] font-semibold tracking-tight text-text">{title}</h3>
          {subtitle ? <p className="text-[12px] text-text-faint">{subtitle}</p> : null}
        </div>
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2">{right}</div> : null}
    </div>
  );
}

/* -------------------------------- badges ------------------------------- */
export type Tone = "brand" | "amber" | "coral" | "electric" | "emerald" | "plum" | "neutral";
const TONES: Record<Tone, string> = {
  brand: "bg-brand-50 text-brand-700 border-brand-200",
  amber: "bg-amber-soft text-[#8a5b0c] border-amber-brand/40",
  coral: "bg-coral-soft text-[#9b2d1b] border-coral/35",
  electric: "bg-electric-soft text-[#14459b] border-electric/30",
  emerald: "bg-emerald-soft text-[#0a6c47] border-emerald-brand/35",
  plum: "bg-[#f0e9f7] text-[#54327a] border-plum/30",
  neutral: "bg-paper-2/70 text-text-soft border-line",
};

export function Badge({ tone = "neutral", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase", TONES[tone], className)}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<string, Tone> = {
  Paid: "emerald", Partial: "amber", Unpaid: "coral", Draft: "neutral", Cancelled: "neutral",
  confirmed: "electric", delivered: "emerald", draft: "neutral", cancelled: "neutral",
  customer: "brand", vendor: "plum", product: "electric", service: "amber",
  in: "emerald", out: "coral", cash: "amber", bank: "electric", cheque: "plum", online: "brand", credit: "coral",
};

/* -------------------------------- fields ------------------------------- */
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-bold tracking-wide text-text-soft uppercase">{label}</span>
        {hint ? <span className="text-[11px] text-text-faint">{hint}</span> : null}
      </span>
      {children}
      {error ? <span className="mt-1 flex items-center gap-1 text-[11.5px] font-medium text-coral"><AlertTriangle size={12} />{error}</span> : null}
    </label>
  );
}

const CONTROL =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13.5px] text-text placeholder:text-text-faint transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100 disabled:bg-paper-2/60";

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cn(CONTROL, className)} />;
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cn(CONTROL, "min-h-[76px] resize-y leading-relaxed", className)} />;
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(CONTROL, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 fill=%22none%22 stroke=%22%2352646d%22 stroke-width=%222%22><path d=%22M2 4l4 4 4-4%22/></svg>')] bg-[length:12px] bg-[right_10px_center] bg-no-repeat pr-8", className)}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button" onClick={() => onChange(!checked)} role="switch" aria-checked={checked}
      className="inline-flex items-center gap-2.5 text-[13px] font-semibold text-text"
    >
      <span className={cn("relative h-5 w-9 rounded-full transition-colors duration-200", checked ? "bg-brand-500" : "bg-line")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-200", checked ? "left-4.5" : "left-0.5")} />
      </span>
      {label}
    </button>
  );
}

export function SearchBox({ value, onChange, placeholder = "Search…", className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-faint" />
      <input
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className={cn(CONTROL, "pl-9")}
      />
      {value ? (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-text-faint hover:bg-paper-2 hover:text-text">
          <X size={13} />
        </button>
      ) : null}
    </div>
  );
}

/* -------------------------------- tables ------------------------------- */
export function TableShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[720px] border-collapse text-left">{children}</table>
    </div>
  );
}

export function TH({ children, className, align = "left", onClick, sorted }: { children?: ReactNode; className?: string; align?: "left" | "right" | "center"; onClick?: () => void; sorted?: "asc" | "desc" | null }) {
  return (
    <th
      onClick={onClick}
      className={cn(
        "sticky top-0 z-10 border-b border-line bg-paper-2/80 px-3 py-2.5 text-[11px] font-bold tracking-[0.06em] text-text-soft uppercase backdrop-blur",
        align === "right" && "text-right", align === "center" && "text-center",
        onClick && "cursor-pointer select-none hover:text-brand-700", className,
      )}
    >
      <span className={cn("inline-flex items-center gap-1", align === "right" && "flex-row-reverse")}>
        {children}
        {sorted ? <span className="text-brand-600">{sorted === "asc" ? "▲" : "▼"}</span> : null}
      </span>
    </th>
  );
}

export function TD({ children, className, align = "left", ...rest }: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" | "center" }) {
  return (
    <td {...rest} className={cn("border-b border-line-soft px-3 py-2.5 text-[13px] text-text", align === "right" && "text-right", align === "center" && "text-center", className)}>
      {children}
    </td>
  );
}

export function TR({ children, className, ...rest }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr {...rest} className={cn("transition-colors hover:bg-brand-50/40", className)}>
      {children}
    </tr>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-paper text-brand-500">{icon ?? <Info size={22} />}</div>
      <h4 className="font-display text-[16px] font-semibold text-text">{title}</h4>
      <p className="max-w-sm text-[13px] leading-relaxed text-text-soft">{body}</p>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg", className)} />;
}

/* --------------------------------- tabs -------------------------------- */
export function Tabs<T extends string>({ tabs, value, onChange, size = "md" }: { tabs: Array<{ id: T; label: string; count?: number; icon?: ReactNode }>; value: T; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-paper-2/60 p-1">
      {tabs.map((t) => (
        <button
          key={t.id} type="button" onClick={() => onChange(t.id)}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg font-semibold transition-all duration-150",
            size === "sm" ? "px-2.5 py-1.5 text-[12px]" : "px-3.5 py-2 text-[13px]",
            value === t.id ? "bg-surface text-brand-700 shadow-[0_2px_8px_-4px_rgba(16,34,43,0.4)]" : "text-text-soft hover:text-text",
          )}
        >
          {t.icon}
          {t.label}
          {t.count !== undefined ? (
            <span className={cn("rounded px-1.5 py-px text-[10.5px] tnum", value === t.id ? "bg-brand-50 text-brand-700" : "bg-line-soft text-text-faint")}>{t.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- overlays ------------------------------ */
export function Modal({ open, onClose, title, subtitle, children, footer, size = "md" }: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const resetScroll = () => {
      if (rootRef.current) rootRef.current.scrollTop = 0;
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    };
    resetScroll();
    const raf = requestAnimationFrame(resetScroll);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  const width = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-4xl", xl: "max-w-6xl" }[size];
  return createPortal(
    <div
      ref={rootRef}
      style={{ zIndex: 9999 }}
      className="print-root fixed inset-0 flex items-start justify-center overflow-y-auto bg-ink-950/60 p-3 backdrop-blur-[3px] sm:p-5"
    >
      <div className={cn("anim-pop print-sheet my-auto flex max-h-[calc(100vh-1.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_40px_100px_-30px_rgba(6,19,24,0.7)] sm:max-h-[calc(100vh-2.5rem)]", width)}>
        <div className="no-print flex shrink-0 items-start justify-between gap-4 border-b border-line-soft px-5 py-3.5">
          <div>
            <h3 className="font-display text-[17px] font-semibold tracking-tight text-text">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-[12.5px] text-text-soft">{subtitle}</p> : null}
          </div>
          <IconButton label="Close" onClick={onClose}><X size={15} /></IconButton>
        </div>
        <div ref={bodyRef} className="print-body flex-1 overflow-y-auto px-5 py-3.5">{children}</div>
        {footer ? <div className="no-print flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-paper/60 px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, accent = "#0FA8A0" }: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; accent?: string;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const raf = requestAnimationFrame(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; });
    return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div style={{ zIndex: 9999 }} className="fixed inset-0 flex justify-end bg-ink-950/55 backdrop-blur-[3px]" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="anim-slide flex h-full w-full max-w-2xl flex-col border-l border-line bg-paper shadow-[-30px_0_80px_-40px_rgba(6,19,24,0.8)]"
      >
        <header className="relative flex shrink-0 items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4">
          <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: `linear-gradient(90deg, ${accent}, transparent)` }} />
          <div>
            <h3 className="font-display text-[18px] font-semibold tracking-tight text-text">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-[12.5px] text-text-soft">{subtitle}</p> : null}
          </div>
          <IconButton label="Close panel" onClick={onClose}><X size={15} /></IconButton>
        </header>
        <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3.5">{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, body, confirmLabel = "Confirm", tone = "danger", phrase,
}: {
  open: boolean; onClose: () => void; onConfirm: (typed?: string) => void; title: string; body: ReactNode;
  confirmLabel?: string; tone?: "danger" | "primary"; phrase?: string;
}) {
  const [typed, setTyped] = useState("");
  useEffect(() => { if (open) setTyped(""); }, [open]);
  const ready = !phrase || typed.trim() === phrase;
  return (
    <Modal
      open={open} onClose={onClose} title={title} size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} disabled={!ready} onClick={() => { onConfirm(typed); onClose(); }} icon={<Check size={14} />}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px] leading-relaxed text-text-soft">
        {body}
        {phrase ? (
          <Field label={`Type "${phrase}" to confirm`}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={phrase} autoFocus />
          </Field>
        ) : null}
      </div>
    </Modal>
  );
}

/* -------------------------------- toasts ------------------------------- */
export function Toaster({ toasts, dismiss }: { toasts: Array<{ id: string; title: string; body?: string; tone: string; action?: { label: string; run: () => void } }>; dismiss: (id: string) => void }) {
  const toneStyle: Record<string, string> = {
    success: "border-emerald-brand/40 bg-emerald-soft text-[#0a6c47]",
    danger: "border-coral/40 bg-coral-soft text-[#9b2d1b]",
    warning: "border-amber-brand/50 bg-amber-soft text-[#8a5b0c]",
    info: "border-electric/35 bg-electric-soft text-[#14459b]",
  };
  return (
    <div style={{ zIndex: 10000 }} className="no-print pointer-events-none fixed right-3 bottom-3 flex w-[min(23rem,calc(100vw-1.5rem))] flex-col gap-2 sm:right-5 sm:bottom-5">
      {toasts.map((t) => (
        <div key={t.id} className={cn("anim-pop pointer-events-auto rounded-xl border px-3.5 py-3 shadow-[0_20px_45px_-24px_rgba(6,19,24,0.65)] backdrop-blur", toneStyle[t.tone] ?? toneStyle.info)}>
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5">{t.tone === "success" ? <Check size={15} /> : t.tone === "danger" || t.tone === "warning" ? <AlertTriangle size={15} /> : <Info size={15} />}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold">{t.title}</p>
              {t.body ? <p className="mt-0.5 text-[12px] leading-snug opacity-90">{t.body}</p> : null}
              {t.action ? (
                <button type="button" onClick={() => { t.action?.run(); dismiss(t.id); }} className="mt-1.5 rounded border border-current/30 px-2 py-0.5 text-[11.5px] font-bold uppercase hover:bg-white/50">
                  {t.action.label}
                </button>
              ) : null}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="rounded p-0.5 opacity-60 hover:opacity-100"><X size={13} /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ pagination ----------------------------- */
export function Pagination({ page, pageCount, total, onPage }: { page: number; pageCount: number; total: number; onPage: (p: number) => void }) {
  if (pageCount <= 1) return <p className="px-4 py-3 text-[12px] text-text-faint">{total} record{total === 1 ? "" : "s"}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3">
      <p className="text-[12px] text-text-faint">
        Page <span className="tnum font-semibold text-text-soft">{page}</span> of <span className="tnum">{pageCount}</span> · {total} records
      </p>
      <div className="flex items-center gap-1.5">
        <IconButton label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className="disabled:opacity-40"><ChevronLeft size={15} /></IconButton>
        {Array.from({ length: Math.min(pageCount, 6) }, (_, i) => {
          const start = Math.max(1, Math.min(page - 2, pageCount - 5));
          const p = start + i;
          if (p > pageCount) return null;
          return (
            <button
              key={p} type="button" onClick={() => onPage(p)}
              className={cn("h-8 min-w-8 rounded-lg border px-2 text-[12.5px] font-semibold tnum transition", p === page ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-surface text-text-soft hover:border-brand-300")}
            >
              {p}
            </button>
          );
        })}
        <IconButton label="Next page" disabled={page >= pageCount} onClick={() => onPage(page + 1)} className="disabled:opacity-40"><ChevronRight size={15} /></IconButton>
      </div>
    </div>
  );
}

/* ------------------------------ misc bits ------------------------------ */
export function Avatar({ name, hue, size = 34 }: { name: string; hue: string; size?: number }) {
  const letters = useMemo(
    () => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join(""),
    [name],
  );
  return (
    <span
      className="grid shrink-0 place-items-center rounded-lg font-display font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(150deg, ${hue}, ${hue}aa)` }}
    >
      {letters || "?"}
    </span>
  );
}

export function KeyVal({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line-soft py-2 last:border-0">
      <span className="text-[11.5px] font-bold tracking-wide text-text-faint uppercase">{label}</span>
      <span className={cn("text-right text-[13px] font-semibold text-text", mono && "tnum")}>{value}</span>
    </div>
  );
}

export function useDebounced<T>(value: T, delay = 220) {
  const [v, setV] = useState(value);
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
    const t = setTimeout(() => setV(ref.current), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function FormGrid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 | 4 }) {
  return <div className={cn("grid gap-3.5", cols === 1 && "grid-cols-1", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-2 lg:grid-cols-3", cols === 4 && "sm:grid-cols-2 lg:grid-cols-4")}>{children}</div>;
}

export function useAutoId(prefix: string) {
  const id = useId();
  return `${prefix}-${id}`;
}