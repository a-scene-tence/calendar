import type { NextRequest } from "next/server";
import {
  clearSession,
  readAccessToken,
  readSession,
  writeAccessToken,
} from "@/lib/session";

export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type GoogleTokens = {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  scope?: string;
};

// 프록시(Vercel/Cloudflare) 뒤에서도 사용자가 접속한 주소를 기준으로 삼는다.
export function getBaseUrl(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host");
  if (!host) return new URL(request.url).origin;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return `${proto || "https"}://${host}`;
}

// 로그인 요청과 코드 교환에서 완전히 같은 값이어야 한다.
export function getRedirectUri(request: NextRequest): string {
  return `${getBaseUrl(request)}/api/auth/callback`;
}

export function requestTokens(params: Record<string, string>): Promise<Response> {
  return fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      ...params,
    }),
    cache: "no-store",
  });
}

export type AccessResult =
  | { token: string }
  | { token: null; reason: "unauthorized" | "unavailable" };

// 캐시된 access_token을 돌려주고, 만료됐거나 force면 refresh_token으로 갱신한다.
// 재로그인이 필요한 경우(unauthorized)와 일시적 장애(unavailable)를 구분한다.
export async function getAccessToken(
  opts: { force?: boolean } = {}
): Promise<AccessResult> {
  const session = await readSession();
  if (!session) return { token: null, reason: "unauthorized" };

  if (!opts.force) {
    const cached = await readAccessToken(session.sid);
    if (cached) return { token: cached };
  }

  try {
    const res = await requestTokens({
      grant_type: "refresh_token",
      refresh_token: session.refreshToken,
    });
    const json = (await res.json().catch(() => ({}))) as GoogleTokens & {
      error?: string;
    };
    if (res.ok && json.access_token) {
      await writeAccessToken(session.sid, json.access_token, json.expires_in ?? 3600);
      return { token: json.access_token };
    }
    console.warn("[google-oauth] refresh failed", res.status, json.error);
    if (json.error === "invalid_grant") {
      // refresh_token이 만료·해제됨 — 남겨두면 로그인 화면이 로그인 상태로 오인한다.
      await clearSession();
      return { token: null, reason: "unauthorized" };
    }
  } catch (e) {
    console.warn("[google-oauth] refresh error", e);
  }
  return { token: null, reason: "unavailable" };
}
