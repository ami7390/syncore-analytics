import { currentDevice, devicesRequired } from "@/lib/devices";
import { sessionsRequired } from "@/lib/session-config";
import { checkSession, verifiedSession } from "@/lib/sessions";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export type Role = "owner" | "admin" | "director";

async function getMembership() {
  const supabase = await supabaseServer();
  const identity = await verifiedSession(supabase);
  if (!identity) return null;

  const { data, error } = await supabase
    .from("admin_users")
    .select("role, active")
    .eq("user_id", identity.user.id)
    .maybeSingle();

  if (error || !data?.active || !["owner", "admin", "director"].includes(data.role)) {
    return null;
  }
  return { ...identity, supabase, role: data.role as Role };
}

// MFA onboarding can use a registered session before the browser is approved.
export async function getMember() {
  const member = await getMembership();
  if (!member || !sessionsRequired()) return member;
  try {
    return member.authId && await checkSession(member.user.id, member.authId) ? member : null;
  } catch {
    return null;
  }
}

export async function getIdentity(touch = false) {
  const member = await getMembership();
  if (!member) return null;
  const { user, role, supabase, authId, aal } = member;

  if (process.env.REQUIRE_MFA === "true" || devicesRequired()) {
    if (authId) {
      if (aal !== "aal2") return null;
    } else {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || data?.currentLevel !== "aal2") return null;
    }
  }

  if (!authId) return { user, role, sessionId: null, deviceApproved: devicesRequired() ? null : true };
  try {
    const session = await checkSession(user.id, authId, touch);
    return session ? { user, role, sessionId: session.id, deviceApproved: session.device_approved } : null;
  } catch {
    return null;
  }
}

async function hasApprovedDevice(identity: NonNullable<Awaited<ReturnType<typeof getIdentity>>>) {
  if (identity.deviceApproved !== null) return identity.deviceApproved;
  try {
    return (await currentDevice(identity.user.id))?.status === "approved";
  } catch {
    return false;
  }
}

export async function getAccess(touch = false) {
  const identity = await getIdentity(touch);
  return identity && await hasApprovedDevice(identity) ? identity : null;
}

export async function requireAccess() {
  const identity = await getIdentity();
  if (!identity) redirect(sessionsRequired() ? "/login" : "/non-autorise");
  if (!await hasApprovedDevice(identity)) redirect("/appareil");
  return identity;
}
