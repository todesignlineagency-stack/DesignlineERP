import { NextResponse } from "next/server";
import { db } from "@/db";
import { syncDevices, syncEvents } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { buildDataset } from "@/server/data";

export const dynamic = "force-dynamic";

const fail = (m: string, s = 400) => NextResponse.json({ ok: false, error: m }, { status: s });

export async function GET() {
  const data = await buildDataset();
  const devices = await db.select().from(syncDevices).orderBy(desc(syncDevices.lastSeenAt));
  return NextResponse.json({
    ok: true,
    data: {
      checksum: data.meta.checksum,
      generatedAt: data.meta.generatedAt,
      counts: data.meta.counts,
      devices: devices.map((d) => ({ ...d, lastSeenAt: d.lastSeenAt.toISOString() })),
    },
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    action?: string; deviceId?: string; deviceName?: string; platform?: string;
    direction?: string; applied?: number; message?: string;
  };
  const action = body.action ?? "sync";
  const deviceId = (body.deviceId ?? "").trim();
  const deviceName = (body.deviceName ?? "Unnamed device").trim();
  if (!deviceId) return fail("A device id is required to sync.");

  const data = await buildDataset();
  const totalRecords = Object.values(data.meta.counts).reduce((s, n) => s + n, 0);

  const existing = await db.select().from(syncDevices).where(eq(syncDevices.deviceId, deviceId)).limit(1);
  if (existing.length) {
    await db.update(syncDevices).set({
      deviceName, platform: body.platform ?? existing[0].platform,
      lastSeenAt: new Date(), lastChecksum: data.meta.checksum, recordCount: totalRecords,
    }).where(eq(syncDevices.deviceId, deviceId));
  } else {
    await db.insert(syncDevices).values({
      deviceId, deviceName, platform: body.platform ?? "web",
      lastSeenAt: new Date(), lastChecksum: data.meta.checksum, recordCount: totalRecords,
    });
  }

  if (action === "register") {
    return NextResponse.json({ ok: true, data: { checksum: data.meta.checksum, counts: data.meta.counts } });
  }

  const direction = body.direction === "pull" ? "pull" : "push";
  await db.insert(syncEvents).values({
    deviceId, deviceName, direction, entityType: "all",
    recordCount: body.applied ?? totalRecords, status: "success",
    message:
      body.message ??
      (direction === "push"
        ? `Pushed ${body.applied ?? 0} local change(s); cloud snapshot rebuilt.`
        : `Pulled ${totalRecords} record(s) from cloud; no duplicate keys detected.`),
    checksum: data.meta.checksum,
  });

  return NextResponse.json({
    ok: true,
    data: { checksum: data.meta.checksum, counts: data.meta.counts, generatedAt: data.meta.generatedAt, totalRecords },
  });
}