"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import type { Dataset, UserRow } from "@/lib/calc";
import { setCurrencySymbol } from "@/lib/format";

export type Toast = {
  id: string;
  title: string;
  body?: string;
  tone: "success" | "danger" | "info" | "warning";
  action?: { label: string; run: () => void };
};

export type QueuedOp = {
  id: string;
  entity: string;
  method: string;
  body: unknown;
  queuedAt: string;
  label: string;
  /** Set when the server rejected a queued change. It is kept for review, not retried silently. */
  lastError?: string;
};

type PostResult = { ok: boolean; data?: unknown; error?: string };

type StoreValue = {
  data: Dataset | null;
  loading: boolean;
  error: string | null;
  online: boolean;
  queue: QueuedOp[];
  lastSyncAt: string | null;
  deviceId: string;
  deviceName: string;
  actingUser: UserRow | null;
  setActingUser: (id: string) => void;
  can: (moduleKey: string) => boolean;
  refresh: (silent?: boolean) => Promise<void>;
  create: (entity: string, body: unknown, label?: string) => Promise<Record<string, unknown> | null>;
  update: (entity: string, body: unknown, label?: string) => Promise<Record<string, unknown> | null>;
  remove: (entity: string, id: string, label?: string) => Promise<boolean>;
  post: (path: string, body: unknown) => Promise<PostResult>;
  flushQueue: () => Promise<void>;
  discardQueued: (id: string) => void;
  toast: (t: Omit<Toast, "id">) => void;
  toasts: Toast[];
  dismiss: (id: string) => void;
};

const Ctx = createContext<StoreValue | null>(null);
const QUEUE_KEY = "dla-erp-offline-queue";
const DEVICE_KEY = "dla-erp-device";
const USER_KEY = "dla-erp-acting-user";

/** The first path segment doubles as the permission key, e.g. /cash-bank -> "cash-bank". */
export function moduleFromPath(pathname: string): string {
  return pathname.split("/").filter(Boolean)[0] ?? "dashboard";
}

function readQueue(): QueuedOp[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedOp[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(ops: QueuedOp[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(ops));
  } catch {
    /* storage unavailable: the in-memory queue still works for this session */
  }
}

/** DELETE requests carry the id in the query string; every other method posts a JSON body. */
function recordUrl(entity: string, method: string, body: unknown) {
  if (method === "DELETE") {
    const id = String((body as { id?: string } | null)?.id ?? "");
    return `/api/records/${entity}?id=${encodeURIComponent(id)}`;
  }
  return `/api/records/${entity}`;
}

async function readJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function StoreProvider({ children, initialData = null }: { children: ReactNode; initialData?: Dataset | null }) {
  const [data, setData] = useState<Dataset | null>(() => {
    if (initialData) setCurrencySymbol(initialData.settings.currencySymbol);
    return initialData;
  });
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(initialData?.meta.generatedAt ?? null);
  const [device, setDevice] = useState({ id: "", name: "This browser" });
  const [actingUserId, setActingUserId] = useState<string | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
      timers.current[id] = setTimeout(() => dismiss(id), t.action ? 9000 : 4800);
      return id;
    },
    [dismiss],
  );

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      const json = (await res.json()) as { ok: boolean; data?: Dataset; error?: string };
      if (!json.ok || !json.data) throw new Error(json.error ?? "Unable to reach the ERP server.");
      setData(json.data);
      setCurrencySymbol(json.data.settings.currencySymbol);
      setError(null);
      setOnline(true);
      setLastSyncAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
      setOnline(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let info = { id: "", name: "" };
    try {
      const stored = localStorage.getItem(DEVICE_KEY);
      if (stored) info = JSON.parse(stored) as { id: string; name: string };
    } catch {
      /* ignore */
    }
    if (!info.id) {
      const ua = navigator.userAgent;
      const platform = /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "macOS" : /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : "Linux";
      info = { id: `dev-${crypto.randomUUID().slice(0, 8)}`, name: `${platform} · ${new Date().toLocaleDateString("en-GB")}` };
      try {
        localStorage.setItem(DEVICE_KEY, JSON.stringify(info));
      } catch {
        /* ignore */
      }
    }
    let storedUser: string | null = null;
    try {
      storedUser = localStorage.getItem(USER_KEY);
    } catch {
      /* ignore */
    }

    setDevice({ id: info.id, name: info.name });
    setActingUserId(storedUser);
    setQueue(readQueue());
    void refresh(Boolean(initialData));

    const goOnline = () => {
      setOnline(true);
      void refresh(true);
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const pendingTimers = timers.current;
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      Object.values(pendingTimers).forEach(clearTimeout);
    };
    // Runs once on mount. initialData only skips the first loading state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  const persistQueue = useCallback((next: QueuedOp[]) => {
    setQueue(next);
    writeQueue(next);
  }, []);

  const post = useCallback(async (path: string, body: unknown): Promise<PostResult> => {
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      return (await readJson<PostResult>(res)) ?? { ok: false, error: `Server error (HTTP ${res.status}).` };
    } catch {
      return { ok: false, error: "You appear to be offline." };
    }
  }, []);

  const flushQueue = useCallback(async () => {
    const pending = readQueue();
    if (!pending.length) return;
    const done = new Set<string>();
    const rejected = new Map<string, string>();

    for (const op of pending) {
      let res: Response;
      try {
        res = await fetch(recordUrl(op.entity, op.method, op.body), {
          method: op.method,
          headers: op.method === "DELETE" ? undefined : { "content-type": "application/json" },
          body: op.method === "DELETE" ? undefined : JSON.stringify(op.body),
        });
      } catch {
        continue; // still offline: this change stays queued, untouched
      }
      const json = await readJson<{ ok: boolean; error?: string }>(res);
      if (json?.ok) done.add(op.id);
      else rejected.set(op.id, json?.error ?? `Server rejected the change (HTTP ${res.status}).`);
    }

    // Re-read storage so changes queued during this flush are never overwritten.
    persistQueue(
      readQueue()
        .filter((op) => !done.has(op.id))
        .map((op) => (rejected.has(op.id) ? { ...op, lastError: rejected.get(op.id) } : op)),
    );
    await refresh(true);

    if (done.size) {
      await post("/api/sync", {
        action: "sync",
        deviceId: device.id,
        deviceName: device.name,
        direction: "push",
        applied: done.size,
        message: `Replayed ${done.size} offline change(s) after reconnecting.`,
      });
      toast({ tone: "success", title: "Offline changes synced", body: `${done.size} queued change(s) applied to the cloud copy.` });
    }
    if (rejected.size) {
      toast({
        tone: "warning",
        title: `${rejected.size} queued change(s) need review`,
        body: "Open Sync & Share to see the reason and discard them.",
      });
    }
  }, [device.id, device.name, persistQueue, post, refresh, toast]);

  // Auto-replay only changes that have never been rejected, so a bad change cannot loop forever.
  const pendingCount = useMemo(() => queue.filter((op) => !op.lastError).length, [queue]);
  useEffect(() => {
    if (online && pendingCount > 0) void flushQueue();
  }, [online, pendingCount, flushQueue]);

  const discardQueued = useCallback(
    (id: string) => {
      persistQueue(readQueue().filter((op) => op.id !== id));
      toast({ tone: "info", title: "Queued change discarded", body: "It will not be sent to the cloud." });
    },
    [persistQueue, toast],
  );

  const mutate = useCallback(
    async (entity: string, method: "POST" | "PATCH" | "DELETE", body: unknown, label: string) => {
      let res: Response;
      try {
        res = await fetch(recordUrl(entity, method, body), {
          method,
          headers: method === "DELETE" ? undefined : { "content-type": "application/json" },
          body: method === "DELETE" ? undefined : JSON.stringify(body),
        });
      } catch {
        // Network failure: keep the change on this device and replay it on reconnect.
        const op: QueuedOp = { id: crypto.randomUUID(), entity, method, body, queuedAt: new Date().toISOString(), label };
        persistQueue([...readQueue(), op]);
        setOnline(false);
        toast({ tone: "warning", title: "Saved offline", body: `"${label}" is queued and will sync automatically when you reconnect.` });
        return null;
      }
      const json = await readJson<{ ok: boolean; data?: Record<string, unknown>; error?: string }>(res);
      if (!json?.ok) {
        toast({
          tone: "danger",
          title: "Could not save",
          body: json?.error ?? `Server error (HTTP ${res.status}). Nothing was changed.`,
        });
        return null;
      }
      await refresh(true);
      toast({ tone: "success", title: label });
      return json.data ?? {};
    },
    [persistQueue, refresh, toast],
  );

  const create = useCallback(
    (entity: string, body: unknown, label = "Record created") => mutate(entity, "POST", body, label),
    [mutate],
  );
  const update = useCallback(
    (entity: string, body: unknown, label = "Record updated") => mutate(entity, "PATCH", body, label),
    [mutate],
  );
  const remove = useCallback(
    async (entity: string, id: string, label = "Moved to Recycle Bin") =>
      (await mutate(entity, "DELETE", { id }, label)) !== null,
    [mutate],
  );

  /** Active user = the one picked in the top bar, falling back to the first owner. */
  const actingUser = useMemo<UserRow | null>(() => {
    if (!data) return null;
    const active = data.users.filter((u) => u.isActive);
    return active.find((u) => u.id === actingUserId) ?? active.find((u) => u.role === "owner") ?? active[0] ?? null;
  }, [data, actingUserId]);

  const can = useCallback(
    (moduleKey: string) => {
      if (!actingUser) return true;
      return actingUser.permissions.includes("*") || actingUser.permissions.includes(moduleKey);
    },
    [actingUser],
  );

  const setActingUser = useCallback((id: string) => {
    setActingUserId(id);
    try {
      localStorage.setItem(USER_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      data, loading, error, online, queue, toasts, dismiss, toast, lastSyncAt,
      deviceId: device.id, deviceName: device.name,
      actingUser, setActingUser, can,
      refresh, create, update, remove, post, flushQueue, discardQueued,
    }),
    [
      data, loading, error, online, queue, toasts, dismiss, toast, lastSyncAt, device.id, device.name,
      actingUser, setActingUser, can, refresh, create, update, remove, post, flushQueue, discardQueued,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

export function useDataset() {
  const { data } = useStore();
  return data;
}
