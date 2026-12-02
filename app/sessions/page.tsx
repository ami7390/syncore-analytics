import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/access";
import { sessionsRequired } from "@/lib/session-config";
import SessionManager from "@/components/session-manager";

export const dynamic = "force-dynamic";

export default async function SessionsPage() {
  if (!sessionsRequired()) notFound();
  const { role } = await requireAccess();
  return <main className="wrap section">
    <section className="panel">
      <Link className="muted" href={role === "director" ? "/directeur" : "/admin"}>← Retour au tableau de bord</Link>
      <h1>Sessions actives</h1>
      <SessionManager />
    </section>
  </main>;
}
