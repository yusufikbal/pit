"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { useState } from "react";
import { HeroMotif } from "./HeroMotif";
import { Logo } from "./Logo";

/** Sign-in form. Fields carry the autocomplete hints browsers use to offer saving the password. */
export function LoginForm({ configured }: { configured: boolean }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        const dest = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") && !next.startsWith("/login") ? next : "/";
        window.location.replace(dest);
        return;
      }
      setError(body.error ?? "Sign-in failed.");
      setPassword("");
    } catch {
      setError("The PIT server could not be reached.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative isolate flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#ffffff_0%,#ffffff_45%,#fff6ee_100%)] px-5">
      <HeroMotif />
      <div className="pit-rise relative w-full max-w-[400px]">
        <div className="flex justify-center">
          <Logo height={56} showTagline />
        </div>
        <form
          onSubmit={submit}
          method="post"
          className="mt-10 rounded-[14px] bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,0.06),0_12px_40px_rgba(0,0,0,0.08)]"
          aria-describedby={error ? "login-error" : undefined}
        >
          <p className="flex items-center gap-2 text-[13px] font-medium text-mute">
            <Lock className="size-3.5" aria-hidden />
            Private access
          </p>
          <h1 className="mt-1 text-[24px] font-medium tracking-[-0.01em] text-ink">Sign in</h1>

          {!configured && (
            <p className="mt-4 rounded-[8px] bg-[#FFF6EE] px-3.5 py-2.5 text-[13.5px] text-[#B8540B]">
              Sign-in is not configured on this server. Access stays closed until it is set up.
            </p>
          )}

          <label className="mt-6 block text-[13px] font-medium text-ink" htmlFor="login-user">
            User name
          </label>
          <input
            id="login-user"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={100}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-[8px] border border-black/15 px-3.5 text-[15px] text-ink outline-none focus:border-transparent focus:shadow-[0_0_0_2px_#f07f22]"
          />

          <label className="mt-4 block text-[13px] font-medium text-ink" htmlFor="login-pass">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="login-pass"
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              maxLength={1024}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-[8px] border border-black/15 pr-11 pl-3.5 text-[15px] text-ink outline-none focus:border-transparent focus:shadow-[0_0_0_2px_#f07f22]"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 grid w-11 place-items-center text-mute hover:text-ink"
            >
              {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>

          <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[13.5px] text-ink">
            <input
              type="checkbox"
              name="remember"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-4 accent-[#F07F22]"
            />
            Keep me signed in on this device (30 days)
          </label>

          {error && (
            <p id="login-error" role="alert" className="mt-4 rounded-[8px] bg-[#FDF4F4] px-3.5 py-2.5 text-[13.5px] text-[#A12F2F]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !configured}
            className="mt-6 h-11 w-full rounded-[8px] bg-orange text-[15px] font-medium text-white transition-colors hover:bg-orange-strong disabled:opacity-60"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-5 text-center text-[12px] text-mute">
          Use &quot;Keep me signed in&quot; only on your own device. Your browser can also save the password.
        </p>
      </div>
    </main>
  );
}
