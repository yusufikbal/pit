"use client";

import { useEffect } from "react";

/**
 * When a session ends while the page is open (expired, signed out elsewhere,
 * secret rotated), the API answers 401: send the user to the sign-in page,
 * keeping the current address to come back to.
 */
export function SessionWatcher() {
  useEffect(() => {
    const original = window.fetch;
    let redirecting = false;
    window.fetch = async (...args) => {
      const res = await original(...args);
      if (res.status === 401 && !redirecting && window.location.pathname !== "/login") {
        const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
        const u = new URL(url, window.location.href);
        if (u.origin === window.location.origin && u.pathname.startsWith("/api/") && !u.pathname.startsWith("/api/auth/")) {
          redirecting = true;
          const next = window.location.pathname + window.location.search;
          window.location.replace(`/login?signin=1&next=${encodeURIComponent(next)}`);
        }
      }
      return res;
    };
    return () => {
      window.fetch = original;
    };
  }, []);
  return null;
}

/** Signs out and returns to the sign-in page. */
export async function signOut() {
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } finally {
    window.location.replace("/login?signin=1");
  }
}
