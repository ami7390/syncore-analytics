import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { currentDevice, deviceEnvironment } from "@/lib/devices";
const name = "syncore_step_up";
export const stepUpRequired = () => process.env.REQUIRE_STEP_UP === "true";
export async function binding(userId: string) {
  const supabase = await supabaseServer();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || user?.id !== userId) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString());
  const device = await currentDevice(userId);
  if (claims.sub !== userId || claims.aal !== "aal2" || typeof claims.session_id !== "string" || device?.status !== "approved") return null;
  return JSON.stringify([userId, claims.session_id, device.id, deviceEnvironment()]);
}
function signature(value: string) {
  const key = process.env.STEP_UP_SECRET;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("Step-up secret unavailable");
  return createHmac("sha256", key).update(value).digest("hex");
}
export async function issueStepUp(userId: string) {
  const b = await binding(userId);
  if (!b) throw new Error("Step-up binding unavailable");
  const expires = String(Date.now() + 300000);
  (await cookies()).set(name, `${expires}.${signature(b + ":" + expires)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 300 });
}
export async function guardStepUp(req: NextRequest, userId: string) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({ error: "Origine refusee" }, { status: 403 });
  if (!stepUpRequired()) return null;
  try {
    const b = await binding(userId);
    const raw = (await cookies()).get(name)?.value ?? "";
    const [expires, mac] = raw.split(".");
    if (b && /^\d{13}$/.test(expires) && Number(expires) > Date.now() && Number(expires) <= Date.now() + 300000 && /^[a-f0-9]{64}$/.test(mac ?? "") && timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(signature(b + ":" + expires), "hex"))) return null;
  } catch { /* fail closed */ }
  return NextResponse.json({ error: "Nouvelle verification MFA requise", code: "STEP_UP_REQUIRED" }, { status: 403, headers: { "Cache-Control": "no-store" } });
}
