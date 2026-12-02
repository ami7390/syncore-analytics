import { adminService } from "@/lib/admin-service";
import type { SecurityEventType } from "@/lib/security-events";

type Event = { type: SecurityEventType; actorUserId: string | null; subjectUserId?: string; details?: Record<string, string | boolean> };
const labels: Partial<Record<SecurityEventType, string>> = {
  session_ended: "Révocation de sessions",
  auth_rate_limited: "Limite de tentatives atteinte",
  step_up_failed: "Echec de verification renforcee", mfa_failed: "Echec de validation MFA", device_requested: "Nouvelle demande de navigateur",
  device_decision: "Decision sur un navigateur", user_created: "Creation d'un utilisateur", user_updated: "Modification des permissions ou du compte",
};
async function post(url: string, body: object, headers: Record<string,string> = {}) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!response.ok) throw new Error("Delivery failed");
}
export async function sendSecurityAlert(event: Event) {
  if (process.env.SECURITY_ALERTS_ENABLED !== "true" || !labels[event.type]) return;
  const env = process.env.VERCEL_ENV === "production" ? "production" : "preview";
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.SECURITY_TELEGRAM_CHAT_ID;
  const key = process.env.RESEND_API_KEY, from = process.env.SECURITY_EMAIL_FROM, to = process.env.SECURITY_EMAIL_TO;
  const channels = [ ...(token && chat ? ["telegram"] : []), ...(key && from && to ? ["email"] : []) ];
  const message = ["Syncore Analytics - Alerte de securite", `Environnement : ${env}`, labels[event.type], `Date UTC : ${new Date().toISOString()}`, `Utilisateur : ${event.actorUserId}`, event.subjectUserId ? `Compte concerne : ${event.subjectUserId}` : "", event.details?.status ? `Decision : ${event.details.status}` : "", event.details?.deviceId ? `Demande : ${event.details.deviceId}` : "", event.details?.reason === "global" ? "Toutes les sessions" : event.details?.reason === "remote" ? "Une session distante" : "", "Consultez votre administration habituelle. Aucun code ni secret ne doit etre transmis."].filter(Boolean).join("\n");
  await Promise.all(channels.map(async channel => {
    try {
      const { data, error } = await adminService().rpc("claim_security_alert", { p_environment: env, p_channel: channel, p_event: event.type, p_actor: event.actorUserId ?? "00000000-0000-0000-0000-000000000000" });
      if (error) throw new Error("Throttle unavailable");
      if (!data) return;
      if (channel === "telegram") await post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: chat, text: message });
      else await post("https://api.resend.com/emails", { from, to: [to], subject: `[Syncore ${env}] ${labels[event.type]}`, text: message }, { Authorization: `Bearer ${key}` });
    } catch { console.error(`[Security alerts] ${channel} delivery failed`); }
  }));
}
