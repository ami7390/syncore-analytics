import { adminService } from "@/lib/admin-service";

import { sendSecurityAlert } from "@/lib/security-alerts";

export type SecurityEventType =
  | "auth_rate_limited"
  | "step_up_verified"
  | "step_up_failed"
  | "mfa_verified"
  | "mfa_failed"
  | "device_requested"
  | "user_created"
  | "user_updated"
  | "device_decision"
  | "session_ended";

// Server-side only. Never include passwords, MFA codes, secrets or tokens.
export async function recordSecurityEvent(event: {
  type: SecurityEventType;
  actorUserId: string | null;
  subjectUserId?: string;
  details?: Record<string, string | boolean>;
}) {
  try {
    const { error } = await adminService().from("security_events").insert({
      actor_user_id: event.actorUserId,
      event_type: event.type,
      subject_user_id: event.subjectUserId ?? null,
      details: event.details ?? {},
    });
    if (error) console.error("[Security events] Insert failed", error.code);
  } catch {
    console.error("[Security events] Unavailable");
  }
  try { await sendSecurityAlert(event); } catch { console.error("[Security alerts] Unavailable"); }
}
