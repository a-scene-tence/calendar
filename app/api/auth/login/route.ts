import { NextRequest, NextResponse } from "next/server";
import { CALENDAR_SCOPE, getBaseUrl, getRedirectUri } from "@/lib/google-oauth";
import {
  OAUTH_COOKIE,
  isAuthConfigured,
  randomToken,
  sha256Base64Url,
  writeEncryptedCookie,
} from "@/lib/session";

export async function GET(request: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.redirect(`${getBaseUrl(request)}/login`);
  }

  const state = randomToken();
  const verifier = randomToken();
  await writeEncryptedCookie(OAUTH_COOKIE, { state, verifier }, 10 * 60);

  // consent를 빼면 이미 동의한 계정에는 refresh_token이 오지 않아
  // 새 기기나 재로그인에서 로그인을 유지할 수 없다.
  const switchAccount = request.nextUrl.searchParams.get("switch") === "1";
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: getRedirectUri(request),
    response_type: "code",
    scope: `openid email ${CALENDAR_SCOPE}`,
    access_type: "offline",
    prompt: switchAccount ? "select_account consent" : "consent",
    state,
    code_challenge: await sha256Base64Url(verifier),
    code_challenge_method: "S256",
  });
  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params}`
  );
}
