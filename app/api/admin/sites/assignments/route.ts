import { guardStepUp } from "@/lib/step-up";
import { NextRequest, NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { adminService } from "@/lib/admin-service";
export const runtime = "nodejs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function PUT(req: NextRequest) {
 const actor = await getAccess();
 if (actor?.role !== "owner") return NextResponse.json({ error: "Accès réservé à l'Admin principal" }, { status: 403 });
 const stepUp = await guardStepUp(req, actor.user.id); if (stepUp) return stepUp;
 let input: unknown;
 try { input = await req.json(); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
 if (!input || typeof input !== "object") return NextResponse.json({ error: "Données invalides" }, { status: 400 });
 const { siteId, userIds } = input as { siteId?: unknown; userIds?: unknown };
 if (typeof siteId !== "string" || !uuid.test(siteId) || !Array.isArray(userIds) || userIds.length > 100 || userIds.some(x => typeof x !== "string" || !uuid.test(x))) return NextResponse.json({ error: "Affectations invalides" }, { status: 400 });
 const { error } = await adminService().rpc("replace_site_assignments", {
  p_owner_id: actor.user.id, p_site_id: siteId, p_user_ids: [...new Set(userIds as string[])],
 });
 if (error?.code === "SG001") return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
 if (error?.code === "SG004") return NextResponse.json({ error: "Sélectionnez uniquement des administrateurs actifs" }, { status: 400 });
 if (error?.code === "SG005") return NextResponse.json({ error: "Site introuvable" }, { status: 404 });
 if (error) return NextResponse.json({ error: "Affectation impossible, réessayez" }, { status: 500 });
 return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
