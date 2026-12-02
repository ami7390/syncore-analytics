import type { CookieOptions } from "@supabase/ssr";

export const sessionEnvironment = () => process.env.VERCEL_ENV === "production" ? "production" : "preview";
export const sessionsRequired = () => process.env.REQUIRE_ADVANCED_SESSIONS === "true";

export function authCookieOptions() {
  if (!sessionsRequired()) return undefined;
  return {
    name: `syncore_auth_${sessionEnvironment()}_v1`,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  } satisfies CookieOptions & { name: string };
}

export function isAuthCookie(name: string) {
  const base = authCookieOptions()?.name;
  return !!base && (name === base || name.startsWith(`${base}.`));
}
