import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  CALENDAR_SCOPE,
  getBaseUrl,
  getRedirectUri,
  requestTokens,
  type GoogleTokens,
} from "@/lib/google-oauth";
import {
  OAUTH_COOKIE,
  randomToken,
  readEncryptedCookie,
  writeAccessToken,
  writeSession,
} from "@/lib/session";

// 화면 표시용. Google 토큰 엔드포인트에서 TLS로 직접 받은 값이라 서명 검증은 생략한다.
function emailFromIdToken(idToken?: string): string {
  try {
    const payload = JSON.parse(
      Buffer.from(idToken!.split(".")[1], "base64url").toString("utf8")
    ) as { email?: string };
    return payload.email ?? "";
  } catch {
    return "";
  }
}

export async function GET(request: NextRequest) {
  const baseUrl = getBaseUrl(request);
  const fail = (reason: string) =>
    NextResponse.redirect(`${baseUrl}/login?error=${reason}`);

  const params = request.nextUrl.searchParams;
  const store = await cookies();
  const pending = await readEncryptedCookie<{ state: string; verifier: string }>(
    OAUTH_COOKIE
  );
  store.delete(OAUTH_COOKIE);

  if (!pending || params.get("state") !== pending.state) return fail("state");
  const code = params.get("code");
  if (!code) return fail("denied");

  let tokens: GoogleTokens;
  try {
    const res = await requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: getRedirectUri(request),
      code_verifier: pending.verifier,
    });
    if (!res.ok) {
      console.warn("[auth] code exchange failed", res.status, await res.text());
      return fail("exchange");
    }
    tokens = (await res.json()) as GoogleTokens;
  } catch (e) {
    console.warn("[auth] code exchange error", e);
    return fail("exchange");
  }

  if (!tokens.access_token || !tokens.refresh_token) return fail("exchange");
  // 동의 화면에서 캘린더 체크를 해제하면 로그인은 되지만 API가 전부 403이 된다.
  if (!tokens.scope?.split(" ").includes(CALENDAR_SCOPE)) return fail("scope");

  const sid = randomToken();
  await writeSession({
    sid,
    refreshToken: tokens.refresh_token,
    email: emailFromIdToken(tokens.id_token),
  });
  await writeAccessToken(sid, tokens.access_token, tokens.expires_in ?? 3600);

  // 이전 버전(Supabase 로그인)이 남긴 쿠키에는 토큰이 들어 있어 함께 정리한다.
  for (const { name } of store.getAll()) {
    if (/^sb-.+-auth-token/.test(name)) store.delete(name);
  }
  return NextResponse.redirect(`${baseUrl}/`);
}
