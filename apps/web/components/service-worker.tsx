"use client";

import { useEffect } from "react";

/** Registers the service worker that makes musica installable and usable offline. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error: unknown) => {
      console.error("musica: service worker registration failed", error);
    });
  }, []);
  return null;
}
