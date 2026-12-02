import { adminService } from "@/lib/admin-service";
import { deviceHash, devicesRequired } from "@/lib/devices";
import { sessionEnvironment, sessionsRequired } from "@/lib/session-config";
import { supabaseServer } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof supabaseServer>>;
type SecuritySession = { id: string; device_approved: boolean };

export const sessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readSessionClaims(token: string, userId: string) {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (claims.sub === userId && typeof claims.session_id === "string" && sessionIdPattern.test(claims.session_id)) {
      return { authId: claims.session_id as string, aal: claims.aal === "aal2" ? "aal2" : "aal1" };
    }
  } catch { /* An unreadable token cannot identify a session. */ }
  return null;
}

export async function verifiedSession(supabase: ServerClient) {
  if (!sessionsRequired()) {
    const { data: { user }, error } = await supabase.auth.getUser();
    return !error && user ? { user, authId: null, aal: null } : null;
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session) return null;
  const { data: { user }, error } = await supabase.auth.getUser(session.access_token);
  if (error || !user) return null;
  const claims = readSessionClaims(session.access_token, user.id);
  return claims ? { user, ...claims } : null;
}

function browserLabel(agent: string) {
  const browser = /Edg(?:A|iOS)?\//.test(agent) ? "Edge"
    : /(?:Chrome|CriOS)\//.test(agent) ? "Chrome"
    : /(?:Firefox|FxiOS)\//.test(agent) ? "Firefox"
    : /Safari\//.test(agent) ? "Safari" : "Navigateur";
  const system = /iPhone|iPad/.test(agent) ? "iOS"
    : /Android/.test(agent) ? "Android"
    : /Windows/.test(agent) ? "Windows"
    : /Macintosh/.test(agent) ? "macOS"
    : /Linux/.test(agent) ? "Linux" : null;
  return system ? `${browser} · ${system}` : browser;
}

export async function startSession(userId: string, accessToken: string, userAgent: string) {
  const claims = readSessionClaims(accessToken, userId);
  if (!claims) return false;
  const { data, error } = await adminService().rpc("start_security_session", {
    p_auth_session_id: claims.authId,
    p_user_id: userId,
    p_environment: sessionEnvironment(),
    p_device_hash: devicesRequired() ? await deviceHash(true) : null,
    p_browser: browserLabel(userAgent),
  });
  if (error) throw error;
  return data === true;
}

export async function checkSession(userId: string, authId: string, touch = false) {
  const { data, error } = await adminService().rpc("check_security_session", {
    p_auth_session_id: authId,
    p_user_id: userId,
    p_environment: sessionEnvironment(),
    p_device_hash: devicesRequired() ? await deviceHash() : null,
    p_require_device: devicesRequired(),
    p_touch: touch,
  }).maybeSingle<SecuritySession>();
  if (error) throw error;
  return data;
}

type SessionSummary = { id: string; browser: string; created_at: string; last_seen_at: string };
export async function listSessions(userId: string) {
  const { data, error } = await adminService().rpc("list_security_sessions", {
    p_user_id: userId,
    p_environment: sessionEnvironment(),
  }).returns<SessionSummary[]>();
  if (error) throw error;
  return data ?? [];
}

export async function endSessions(userId: string, currentId: string, targetId: string | null, reason: "signed_out" | "remote" | "global") {
  const { data, error } = await adminService().rpc("end_security_sessions", {
    p_user_id: userId,
    p_environment: sessionEnvironment(),
    p_current_id: currentId,
    p_target_id: targetId,
    p_reason: reason,
  });
  if (error) throw error;
  return data as number;
}
