"use client";

import { useCallback, useEffect, useState } from "react";

type Session = { id: string; browser: string; created_at: string; last_seen_at: string };
type SessionList = { sessions: Session[]; currentId: string };
const date = (value: string) => new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function SessionManager() {
  const [list, setList] = useState<SessionList | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/sessions", { cache: "no-store" });
      if (response.status === 401) return window.location.replace("/login");
      if (!response.ok) throw new Error("Lecture des sessions indisponible.");
      setList(await response.json());
    } catch {
      setError("Lecture des sessions indisponible.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function revoke(action: "remote" | "global", id?: string) {
    const confirmation = action === "global"
      ? "Déconnecter tous vos navigateurs, y compris celui-ci ?"
      : "Révoquer cette session à distance ?";
    if (!window.confirm(confirmation)) return;

    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/auth/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id }),
      });
      if (response.status === 401) return window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) await load();
        throw new Error(result.error);
      }
      if (action === "global") return window.location.replace("/login");
      setList(current => current && { ...current, sessions: current.sessions.filter(session => session.id !== id) });
      setMessage("Session révoquée.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Révocation indisponible.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p className="muted">Vos sessions expirent après 30 minutes d’inactivité ou après 8 heures de connexion.</p>
    {!list && !error && <p role="status">Chargement des sessions…</p>}
    {list && <ul>
      {list.sessions.map(session => <li key={session.id}>
        <p><strong>{session.browser}</strong>{session.id === list.currentId && " · Session actuelle"}</p>
        <p className="muted">Connexion {date(session.created_at)} · Dernière activité {date(session.last_seen_at)}</p>
        {session.id !== list.currentId && <button className="btn secondary" disabled={busy} onClick={() => void revoke("remote", session.id)}>Révoquer</button>}
      </li>)}
    </ul>}
    {message && <p role="status">{message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {list && <button className="btn secondary" disabled={busy} onClick={() => void revoke("global")}>Déconnecter toutes mes sessions</button>}
  </>;
}
