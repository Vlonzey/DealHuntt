import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncAllRetailers } from "@/lib/integrations";
import { logError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized. Set CRON_SECRET and send Authorization: Bearer <secret>." }, { status: 401 });
  }
  try {
    const results = await syncAllRetailers();
    return NextResponse.json({
      ok: true,
      ranAt: new Date().toISOString(),
      checked: results.length,
      connected: results.filter((r) => r.status === "CONNECTED").length,
      results,
    });
  } catch (err) {
    await logError({ message: "Price check job failed", context: String(err), path: "/api/jobs/price-check" });
    return NextResponse.json({ error: "Price check job failed." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return run(req);
}

export async function GET(req: Request) {
  return run(req);
}
