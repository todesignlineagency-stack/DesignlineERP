"use client";

import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { cn, money } from "@/lib/format";
import { Sparkline } from "@/components/charts";

export function StatCard({
  label, value, sub, icon, accent = "#0FA8A0", trend, spark, delay = 0, onClick,
}: {
  label: string; value: string; sub?: string; icon: ReactNode; accent?: string;
  trend?: number; spark?: number[]; delay?: number; onClick?: () => void;
}) {
  return (
    <button
      type="button" onClick={onClick} disabled={!onClick}
      className={cn(
        "anim-rise group relative w-full overflow-hidden rounded-xl border border-line bg-surface p-4 text-left shadow-[0_1px_2px_rgba(16,34,43,0.04),0_14px_30px_-26px_rgba(16,34,43,0.6)] transition-all duration-200",
        onClick && "hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-[0_18px_38px_-24px_rgba(15,168,160,0.55)]",
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${accent}, ${accent}22)` }} />
      <span
        className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-[0.09] transition-transform duration-500 group-hover:scale-125"
        style={{ background: accent }}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-bold tracking-[0.12em] text-text-faint uppercase">{label}</p>
          <p className="tnum mt-1.5 font-display text-[22px] leading-none font-bold tracking-tight text-text">{value}</p>
          {sub ? <p className="mt-1.5 truncate text-[11.5px] text-text-soft">{sub}</p> : null}
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ background: `${accent}18`, color: accent }}>
          {icon}
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        {trend !== undefined ? (
          <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold", trend >= 0 ? "bg-emerald-soft text-[#0a6c47]" : "bg-coral-soft text-[#9b2d1b]")}>
            {trend >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend >= 0 ? "+" : ""}{trend.toFixed(1)}%
          </span>
        ) : <span />}
        {spark && spark.length > 1 ? <Sparkline values={spark} color={accent} width={92} height={30} /> : null}
      </div>
    </button>
  );
}

export function MiniStat({ label, value, tone = "text" }: { label: string; value: number | string; tone?: "text" | "emerald" | "coral" | "amber" | "brand" }) {
  const toneClass = {
    text: "text-text", emerald: "text-[#0a6c47]", coral: "text-[#9b2d1b]", amber: "text-[#8a5b0c]", brand: "text-brand-700",
  }[tone];
  return (
    <div className="rounded-lg border border-line bg-paper/60 px-3 py-2.5">
      <p className="text-[10.5px] font-bold tracking-[0.1em] text-text-faint uppercase">{label}</p>
      <p className={cn("tnum mt-1 font-display text-[16px] font-bold", toneClass)}>{typeof value === "number" ? money(value, { decimals: 0 }) : value}</p>
    </div>
  );
}

export function PageHeader({ title, kicker, description, actions }: { title: string; kicker: string; description: string; actions?: ReactNode }) {
  return (
    <div className="anim-rise mb-4 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-[11px] font-bold tracking-[0.18em] text-brand-600 uppercase">{kicker}</p>
        <h2 className="mt-1 font-display text-[26px] leading-tight font-bold tracking-tight text-text sm:text-[30px]">{title}</h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-text-soft">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}