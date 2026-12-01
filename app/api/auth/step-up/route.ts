import { guardAuthAttempt } from "@/lib/auth-rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { supabaseServer } from "@/lib/supabase/server";
import { binding, issueStepUp, stepUpRequired } from "@/lib/step-up";
import { recordSecurityEvent } from "@/lib/security-events";
export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req: NextRequest) {
  if (!stepUpRequired() || req.headers.get("origin") !== req.nextUrl.origin) return reply({ error: "Acces refuse" }, 403);
  try {
    const actor = await getAccess();
    if (!actor || actor.role === "director" || !await binding(actor.user.id)) return reply({ error: "Acces refuse" }, 403);
    const body = await req.json();
    if (typeof body?.code !== "string" || !/^\d{6}$/.test(body.code) || typeof body?.factorId !== "string") return reply({ error: "Code invalide" }, 400);
    const blocked = await guardAuthAttempt(req, "step_up", actor.user.id, actor.user.id);
    if (blocked) return blocked;
    const supabase = await supabaseServer();
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError || !factors?.totp.some(f => f.id === body.factorId && f.status === "verified")) return reply({ error: "Facteur indisponible" }, 400);
    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: body.factorId });
    if (challengeError || !challenge) return reply({ error: "Verification indisponible" }, 429);
    const { error } = await supabase.auth.mfa.verify({ factorId: body.factorId, challengeId: challenge.id, code: body.code });
    if (error) {
      await recordSecurityEvent({ type: "step_up_failed", actorUserId: actor.user.id });
      return reply({ error: "Code incorrect ou expire" }, 401);
    }
    await issueStepUp(actor.user.id);
    await recordSecurityEvent({ type: "step_up_verified", actorUserId: actor.user.id });
    return reply({ ok: true });
  } catch { return reply({ error: "Verification indisponible" }, 503); }
}
