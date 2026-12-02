import { NextRequest, NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { sessionsRequired } from "@/lib/session-config";

export const runtime = "nodejs";
const reply = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!sessionsRequired()) return reply(404);
  return reply(await getAccess() ? 204 : 401);
}

export async function POST(request: NextRequest) {
  if (!sessionsRequired()) return reply(404);
  if (request.headers.get("origin") !== request.nextUrl.origin) return reply(403);
  return reply(await getAccess(true) ? 204 : 401);
}
