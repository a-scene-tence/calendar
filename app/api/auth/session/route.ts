import { NextRequest, NextResponse } from "next/server";
import { getAccessToken } from "@/lib/google-oauth";
import { isAuthConfigured, readSession } from "@/lib/session";

// ?verify=1 이면 토큰이 실제로 유효한지까지 확인한다. 로그인 화면이 만료된 세션을
// 로그인 상태로 보고 메인으로 되돌려 보내는 무한 왕복을 막기 위함.
export async function GET(request: NextRequest) {
  const session = await readSession();
  let loggedIn = session !== null;
  if (loggedIn && request.nextUrl.searchParams.get("verify") === "1") {
    loggedIn = (await getAccessToken()).token !== null;
  }
  return NextResponse.json(
    {
      configured: isAuthConfigured(),
      loggedIn,
      email: loggedIn ? session?.email ?? "" : "",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
