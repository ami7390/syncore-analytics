import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { adminService } from "@/lib/admin-service";
import { recordSecurityEvent } from "@/lib/security-events";

type Scope = "login" | "mfa" | "step_up" | "enroll";
export async function guardAuthAttempt(req: NextRequest, scope: Scope, identity: string, actorUserId?: string) {
  if (process.env.REQUIRE_AUTH_RATE_LIMIT !== "true") return null;
  try {
    const secret = process.env.AUTH_RATE_LIMIT_SECRET;
    if (!secret || secret.length < 32) throw new Error("Missing rate limit secret");
    const environment = process.env.VERCEL_ENV === "production" ? "production" : process.env.VERCEL_ENV === "preview" ? "preview" : "local";
    const hash = (value: string) => createHmac("sha256", secret).update(value).digest("hex");
    // Vercel overwrites this header. Never trust a client-supplied X-Forwarded-For.
    const ip = process.env.VERCEL === "1" ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : undefined;
    const { data, error } = await adminService().rpc("reserve_auth_attempt", {
      p_environment: environment, p_scope: scope, p_identity: hash(identity), p_ip: ip ? hash(ip) : null,
    });
    if (error || typeof data !== "number") throw new Error("Rate limit unavailable");
    if (data === 0) return null;
    await recordSecurityEvent({ type: "auth_rate_limited", actorUserId: actorUserId ?? null, details: { scope, environment } });
    return NextResponse.json({ error: "Trop de tentatives. Reessayez plus tard.", code: "AUTH_RATE_LIMITED" }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(data) } });
  } catch {
    return NextResponse.json({ error: "Verification de securite indisponible." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
