"use client";

import { useEffect } from "react";

const interval = 60_000;
const endpoint = "/api/auth/sessions/activity";
const inputEvents = ["pointerdown", "keydown", "wheel"] as const;

export default function SessionActivity() {
  useEffect(() => {
    let lastSent = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    async function check(touch = false) {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch(endpoint, {
          method: touch ? "POST" : "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401 && !controller.signal.aborted) window.location.replace("/login");
      } catch { /* Retry on the next check or interaction. */ }
    }

    function sendActivity() {
      pending = undefined;
      lastSent = Date.now();
      void check(true);
    }

    function activity(event: Event) {
      if (!event.isTrusted || pending !== undefined) return;
      const delay = lastSent + interval - Date.now();
      if (delay <= 0) sendActivity();
      else pending = setTimeout(sendActivity, delay);
    }

    const verify = () => { void check(); };
    const timer = setInterval(verify, interval);
    document.addEventListener("visibilitychange", verify);
    window.addEventListener("pageshow", verify);
    for (const event of inputEvents) document.addEventListener(event, activity, { passive: true });
    verify();

    return () => {
      controller.abort();
      clearInterval(timer);
      if (pending !== undefined) clearTimeout(pending);
      document.removeEventListener("visibilitychange", verify);
      window.removeEventListener("pageshow", verify);
      for (const event of inputEvents) document.removeEventListener(event, activity);
    };
  }, []);

  return null;
}
