import { NextRequest, NextResponse } from "next/server";
import { sessionsRequired } from "@/lib/session-config";
import { clearCurrentSession } from "@/lib/session-logout";
import { endSessions, verifiedSession } from "@/lib/sessions";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return reply({ error: "Origine refusée." }, 403);
  const supabase = await supabaseServer();
  if (!sessionsRequired()) {
    const { error } = await supabase.auth.signOut();
    return error ? reply({ error: "Déconnexion impossible." }, 500) : reply({ ok: true });
  }

  try {
    const identity = await verifiedSession(supabase);
    if (identity?.authId) await endSessions(identity.user.id, identity.authId, null, "signed_out");
    await clearCurrentSession(supabase);
    return reply({ ok: true });
  } catch {
    return reply({ error: "Déconnexion indisponible. Réessayez." }, 503);
  }
}
