"use client";

import { useState } from "react";
import { Logo } from "./Logo";

/** Plain sign-in form. The autocomplete hints let the browser offer to save the password. */
export function LoginForm({ problems }: { problems: string[] }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = problems.length === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, remember }),
        credentials: "same-origin",
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        const next = new URL(window.location.href).searchParams.get("next");
        const safe = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") && !next.startsWith("/login");
        window.location.replace(safe ? next : "/");
        return;
      }
      setError(body.error ?? "Sign-in failed.");
      setPassword("");
    } catch {
      setError("The server could not be reached.");
    } finally {
      setBusy(false);
    }
  };

  const input =
    "mt-1 h-11 w-full rounded-[8px] border border-black/15 px-3 text-[15px] text-ink outline-none focus:border-ink";

  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-white px-5">
      <form onSubmit={submit} method="post" className="w-full max-w-[320px]">
        <div className="mb-8 flex justify-center">
          <Logo height={40} />
        </div>

        {!configured && (
          <div className="mb-5 rounded-[8px] bg-[#FFF6EE] px-3 py-2.5 text-[13px] text-[#B8540B]">
            <p className="font-medium">Sign-in is not set up on this server.</p>
            <ul className="mt-1 list-disc pl-4">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}

        <label className="block text-[13px] text-mute">
          User name
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={100}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={input}
          />
        </label>

        <label className="mt-4 block text-[13px] text-mute">
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={1024}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
        </label>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-[13.5px] text-ink">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[#F07F22]" />
          Remember me
        </label>

        {error && (
          <p id="login-error" role="alert" className="mt-4 text-[13.5px] text-[#A12F2F]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !configured}
          className="mt-6 h-11 w-full rounded-[8px] bg-ink text-[15px] font-medium text-white transition-colors hover:bg-black disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
