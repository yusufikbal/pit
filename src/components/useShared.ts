"use client";

import { useEffect, useState } from "react";

const shared = new Map<string, Promise<unknown>>();

/** GET a JSON API ({ ok, data } | { ok: false, error }) once per page load and share the result. */
export function useShared<T>(url: string | null): { data: T | null; error: string | null; loaded: boolean } {
  const [state, setState] = useState<{ data: T | null; error: string | null; loaded: boolean }>({ data: null, error: null, loaded: false });
  useEffect(() => {
    if (!url) return;
    let p = shared.get(url) as Promise<T> | undefined;
    if (!p) {
      p = fetch(url).then(async (r) => {
        const body = (await r.json()) as { ok: true; data: T } | { ok: false; error: { message: string } };
        if (!body.ok) throw new Error(body.error.message);
        return body.data;
      });
      shared.set(url, p);
    }
    let alive = true;
    p.then((data) => alive && setState({ data, error: null, loaded: true })).catch((e: Error) => {
      shared.delete(url);
      if (alive) setState({ data: null, error: e.message, loaded: true });
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return state;
}
