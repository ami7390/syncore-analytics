import { NextRequest, NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { sessionsRequired } from "@/lib/session-config";
import { clearCurrentSession } from "@/lib/session-logout";
import { endSessions, listSessions, sessionIdPattern } from "@/lib/sessions";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  if (!sessionsRequired()) return reply({ error: "Fonction indisponible." }, 404);
  const actor = await getAccess();
  if (!actor?.sessionId) return reply({ error: "Reconnectez-vous." }, 401);
  try {
    return reply({ sessions: await listSessions(actor.user.id), currentId: actor.sessionId });
  } catch {
    return reply({ error: "Lecture des sessions indisponible." }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!sessionsRequired()) return reply({ error: "Fonction indisponible." }, 404);
  if (request.headers.get("origin") !== request.nextUrl.origin) return reply({ error: "Origine refusée." }, 403);
  const actor = await getAccess();
  if (!actor?.sessionId) return reply({ error: "Reconnectez-vous." }, 401);

  const body = await request.json().catch(() => null);
  const { action, id } = body ?? {};
  if (action !== "global" && (action !== "remote" || typeof id !== "string" || !sessionIdPattern.test(id) || id === actor.sessionId)) {
    return reply({ error: "Action invalide." }, 400);
  }

  try {
    const count = await endSessions(actor.user.id, actor.sessionId, action === "remote" ? id : null, action);
    if (!count) return reply({ error: "Session expirée ou déjà révoquée." }, 409);

    // The database has already committed both revocation and its audit records.
    if (action === "global") await clearCurrentSession(await supabaseServer());
    await sendSecurityAlert({ type: "session_ended", actorUserId: actor.user.id, details: { reason: action } });
    return reply({ ok: true });
  } catch {
    return reply({ error: "Révocation indisponible. Réessayez." }, 503);
  }
}
