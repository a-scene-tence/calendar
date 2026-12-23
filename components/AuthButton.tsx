"use client";

import { useEffect, useState } from "react";

type SessionInfo = { configured: boolean; loggedIn: boolean; email: string };

export default function AuthButton() {
  const [session, setSession] = useState<SessionInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: SessionInfo | null) => {
        if (active) setSession(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (res?.ok) location.reload();
  }

  if (!session?.configured) return null;

  if (!session.loggedIn) {
    return (
      <a
        href="/login"
        className="rounded-none bg-accent text-[var(--ink)] border border-[var(--border)] px-3.5 py-1.5 text-xs font-semibold transition hover:bg-accent-hover active:scale-95"
      >
        로그인
      </a>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-gray-400 truncate max-w-[140px]">
        {session.email}
      </span>
      <button
        onClick={signOut}
        className="rounded-none bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600 transition hover:bg-gray-200 active:scale-95"
      >
        로그아웃
      </button>
    </div>
  );
}
