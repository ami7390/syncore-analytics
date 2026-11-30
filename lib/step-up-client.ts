// Client helper: retry only a request explicitly rejected before mutation.
export async function sensitiveFetch(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  if (response.status !== 403) return response;
  const result = await response.clone().json().catch(() => null);
  if (result?.code !== "STEP_UP_REQUIRED") return response;
  const factors = await fetch("/api/auth/mfa", { cache: "no-store" });
  const data = await factors.json();
  if (!factors.ok || !data.factors?.length) throw new Error("Facteur MFA indisponible");
  const code = window.prompt("Operation sensible : saisissez votre code Google Authenticator (6 chiffres).");
  if (code === null) throw new Error("Operation annulee");
  const verification = await fetch("/api/auth/step-up", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ factorId: data.factors[0].id, code }) });
  const verified = await verification.json();
  if (!verification.ok) throw new Error(verified.error ?? "Verification impossible");
  return fetch(url, init);
}
