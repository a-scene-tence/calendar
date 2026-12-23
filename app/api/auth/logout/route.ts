import { NextResponse } from "next/server";
import { clearSession } from "@/lib/session";

// 이 기기의 쿠키만 지운다(Google 권한을 해제하면 다른 기기까지 로그아웃됨).
export async function POST() {
  await clearSession();
  return NextResponse.json({ ok: true });
}
