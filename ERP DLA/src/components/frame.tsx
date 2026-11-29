"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Sidebar, Topbar, Toasts } from "@/components/shell";
import { moduleFromPath, useStore } from "@/lib/store";
import { Skeleton } from "@/components/ui";

function BootError({ message }: { message: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-6">
      <div className="max-w-md rounded-2xl border border-coral/30 bg-coral-soft px-6 py-7 text-center">
        <h2 className="font-display text-[18px] font-bold text-[#9b2d1b]">Cannot reach the ERP database</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-[#9b2d1b]/85">{message}</p>
        <p className="mt-3 text-[12px] text-[#9b2d1b]/70">Your saved records are untouched. Reconnect and reload to continue.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-coral px-4 py-2 text-[13px] font-semibold text-white">
          Retry connection
        </button>
      </div>
    </div>
  );
}

function AccessDenied({ moduleKey }: { moduleKey: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-6">
      <div className="max-w-md rounded-2xl border border-amber-brand/40 bg-amber-soft px-6 py-7 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-surface text-[#8a5b0c]">
          <ShieldAlert size={22} />
        </span>
        <h2 className="mt-3 font-display text-[18px] font-bold text-[#8a5b0c]">Access restricted</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-[#8a5b0c]/90">
          The active user does not have permission for <b className="capitalize">{moduleKey.replace(/-/g, " ")}</b>.
          Switch user from the top bar, or ask an owner to update permissions in Settings.
        </p>
        <Link
          href="/dashboard"
          className="mt-4 inline-flex rounded-lg bg-brand-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-500"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-72" />
      <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
    </div>
  );
}

export function ErpFrame({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();
  const { loading, error, data, can } = useStore();
  const moduleKey = moduleFromPath(pathname);

  useEffect(() => {
    setNavOpen(false);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return (
    <div className="erp-canvas min-h-screen">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="relative z-10 lg:pl-[258px]">
        <Topbar onMenu={() => setNavOpen(true)} />
        <main key={pathname} className="anim-fade min-h-[calc(100vh-7rem)]">
          {error && !data ? (
            <BootError message={error} />
          ) : loading && !data ? (
            <PageSkeleton />
          ) : can(moduleKey) ? (
            children
          ) : (
            <AccessDenied moduleKey={moduleKey} />
          )}
        </main>
        <footer className="no-print border-t border-line px-5 py-4 text-[11.5px] text-text-faint">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>© {new Date().getFullYear()} Design Line Agency · ERP workspace</span>
            <span className="tnum">
              {data ? `${data.meta.totalRecords ?? 0} live records · checksum ${data.meta.checksum}` : "connecting…"}
            </span>
          </div>
        </footer>
      </div>
      <Toasts />
    </div>
  );
}
