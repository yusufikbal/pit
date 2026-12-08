"use client";

import { useCallback, useEffect, useState } from "react";
import type { Library } from "@/lib/library/model";

export interface LibraryState {
  loading: boolean;
  library: Library | null;
  storage: "blob" | "file" | null;
  /** Why the library cannot be stored or read, if so. */
  storageProblem: string | null;
  error: string | null;
  reload: () => Promise<void>;
}

/** One request per page load; shared by the home suggestions and the Drug Search page. */
type Loaded = { library: Library | null; storage: LibraryState["storage"]; storageProblem: string | null };
let shared: Promise<Loaded> | null = null;

function fetchLibrary() {
  return fetch("/api/library", { cache: "no-store" })
    .then(async (r) => {
      const body = (await r.json()) as
        | { ok: true; data: Loaded }
        | { ok: false; error: { message: string } };
      if (!body.ok) throw new Error(body.error.message);
      return body.data;
    });
}

export function useLibrary(enabled = true): LibraryState {
  const [state, setState] = useState<Omit<LibraryState, "reload">>({
    loading: enabled,
    library: null,
    storage: null,
    storageProblem: null,
    error: null,
  });

  const load = useCallback(async (force: boolean) => {
    if (force || !shared) shared = fetchLibrary();
    const p = shared;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const d = await p;
      setState({ loading: false, library: d.library, storage: d.storage, storageProblem: d.storageProblem ?? null, error: null });
    } catch (e) {
      if (p === shared) shared = null;
      setState((s) => ({ ...s, loading: false, error: (e as Error).message || "The library could not be loaded." }));
    }
  }, []);

  useEffect(() => {
    if (enabled) void load(false);
  }, [enabled, load]);

  return { ...state, reload: () => load(true) };
}
