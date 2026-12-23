import { NextResponse } from "next/server";
import { getAccessToken } from "@/lib/google-oauth";

export type TokenResult = { token: string } | { error: NextResponse };

export async function getProviderToken(): Promise<TokenResult> {
  const result = await getAccessToken();
  if (result.token !== null) return { token: result.token };
  return {
    error:
      result.reason === "unauthorized"
        ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        : NextResponse.json({ error: "Google 토큰 갱신 실패" }, { status: 502 }),
  };
}
