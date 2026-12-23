"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const ERROR_MESSAGES: Record<string, string> = {
  denied: "로그인이 취소되었습니다.",
  scope: "캘린더 권한이 필요합니다. 동의 화면에서 Google Calendar 항목을 체크해 주세요.",
  state: "로그인 요청이 만료되었습니다. 다시 시도해 주세요.",
  exchange: "Google 로그인에 실패했습니다. 다시 시도해 주세요.",
};

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 이미 로그인된 세션이 있으면 동의화면을 거치지 않고 바로 메인으로.
  useEffect(() => {
    let active = true;
    const code = new URLSearchParams(location.search).get("error");
    if (code) setError(ERROR_MESSAGES[code] ?? ERROR_MESSAGES.exchange);
    fetch("/api/auth/session?verify=1")
      .then((r) => r.json())
      .then((data: { configured: boolean; loggedIn: boolean }) => {
        if (!active) return;
        if (data.loggedIn) {
          router.replace("/");
          return;
        }
        setConfigured(data.configured);
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  // Google에서 뒤로가기로 돌아오면(bfcache) 버튼이 "이동 중"에 멈추지 않게 한다.
  useEffect(() => {
    const reset = () => setLoading(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  function signIn(switchAccount: boolean) {
    setLoading(true);
    location.assign(`/api/auth/login${switchAccount ? "?switch=1" : ""}`);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[var(--paper)]">
      <div className="w-full max-w-sm bg-[var(--surface)] rounded-none border border-[var(--border)] p-8 text-center animate-pop">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Do & Done" className="mx-auto mb-3 h-14 w-auto" />
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink)] mb-1">
          Do &amp; Done
        </h1>
        {checking ? (
          <p className="text-gray-400 text-sm mt-4">확인 중...</p>
        ) : configured ? (
          <>
            <p className="text-gray-500 text-sm mt-2 mb-7">
              Google 계정으로 로그인하세요
            </p>
            {error && <p className="text-red-500 text-sm -mt-3 mb-5">{error}</p>}
            <button
              onClick={() => signIn(false)}
              disabled={loading}
              className="w-full rounded-none bg-accent text-[var(--ink)] border border-[var(--border)] py-3 text-sm font-semibold transition hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? "이동 중..." : "Google로 계속하기"}
            </button>
            <button
              onClick={() => signIn(true)}
              disabled={loading}
              className="mt-3 text-xs text-gray-500 underline underline-offset-2 transition hover:text-gray-700 disabled:opacity-50"
            >
              다른 계정으로 로그인
            </button>
            <p className="text-[11px] text-gray-400 mt-5 leading-relaxed">
              현재 Google 검증 전(테스트 모드)입니다. 동의 화면에 &ldquo;확인되지 않은
              앱&rdquo; 경고가 뜨면 <strong>고급 → 안전하지 않은 페이지로 이동</strong>을
              눌러 진행하세요.
            </p>
          </>
        ) : (
          <p className="text-amber-600 text-sm mt-2">
            Google 로그인 환경변수(<code>GOOGLE_CLIENT_ID</code>,{" "}
            <code>GOOGLE_CLIENT_SECRET</code>)가 설정되지 않았습니다.
          </p>
        )}
      </div>
    </div>
  );
}
