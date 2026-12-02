import { cookies } from "next/headers";
import { authCookieOptions, isAuthCookie } from "@/lib/session-config";
import { supabaseServer } from "@/lib/supabase/server";

export async function clearCurrentSession(supabase: Awaited<ReturnType<typeof supabaseServer>>) {
  const jar = await cookies();
  const authCookies = jar.getAll().filter(({ name }) => isAuthCookie(name));
  // The registry is already revoked. Clear the browser even if Auth is unavailable.
  try { await supabase.auth.signOut({ scope: "local" }); }
  catch { console.error("[Session] Supabase signout unavailable"); }
  for (const { name } of authCookies) {
    jar.set(name, "", { ...authCookieOptions(), maxAge: 0 });
  }
  jar.set("syncore_step_up", "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0,
  });
}
