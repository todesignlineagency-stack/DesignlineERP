import { NextResponse } from "next/server";
import { buildDataset } from "@/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await buildDataset();
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load data";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}