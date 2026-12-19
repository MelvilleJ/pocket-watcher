import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runMonthlyReports } from "@/lib/reports/monthly";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ ok: false }, { status: 401 });

  // Defaults to the month that just closed; ?year=&month= (month 0-11) re-runs an older one.
  const params = new URL(request.url).searchParams;
  const year = Number(params.get("year"));
  const month = Number(params.get("month"));
  const period =
    params.has("year") || params.has("month")
      ? Number.isInteger(year) && Number.isInteger(month) && month >= 0 && month <= 11
        ? { year, month }
        : null
      : undefined;
  if (period === null) return NextResponse.json({ ok: false, error: "Bad year or month." }, { status: 400 });

  const result = await runMonthlyReports(period);
  return NextResponse.json({ ok: true, ...result });
}