import { cookies } from "next/headers";

// 로그인 상태를 DB 없이 암호화(AES-GCM) httpOnly 쿠키로 보관한다.
// - SESSION: refresh_token(장기). 로그인/로그아웃 때만 쓴다.
// - ACCESS : access_token 캐시(~1시간). 갱신할 때마다 다시 쓴다.
// 갱신이 SESSION을 건드리지 않으므로 로그아웃과 겹친 요청이 로그인을 되살리지 않고,
// sid가 다르면 무시하므로 계정 전환 뒤 이전 계정의 토큰이 쓰이지 않는다.
const SESSION_COOKIE = "dnd_session";
const ACCESS_COOKIE = "dnd_access";
export const OAUTH_COOKIE = "dnd_oauth";
const SESSION_MAX_AGE = 400 * 24 * 60 * 60; // 브라우저 허용 상한(400일)

export type Session = { sid: string; refreshToken: string; email: string };
type Access = { sid: string; token: string; expiresAt: number };

export function isAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Base64Url(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(digest));
}

// 암호화 키는 서버 전용 시크릿인 GOOGLE_CLIENT_SECRET에서 파생(별도 환경변수 불필요).
// client secret을 교체하면 기존 쿠키는 무효가 되어 재로그인이 필요하다.
async function getKey(): Promise<CryptoKey> {
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!secret) throw new Error("GOOGLE_CLIENT_SECRET is not set");
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: enc.encode("do-and-done/cookie/v1"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

// 쿠키 이름을 추가 인증 데이터로 묶어 다른 쿠키의 값과 바꿔치기할 수 없게 한다.
export async function writeEncryptedCookie(name: string, value: unknown, maxAge: number) {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(name) },
    await getKey(),
    enc.encode(JSON.stringify(value))
  );
  (await cookies()).set(
    name,
    `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`,
    cookieOptions(maxAge)
  );
}

export async function readEncryptedCookie<T>(name: string): Promise<T | null> {
  const raw = (await cookies()).get(name)?.value;
  if (!raw || !isAuthConfigured()) return null;
  const [iv, data] = raw.split(".");
  if (!iv || !data) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(Buffer.from(iv, "base64url")),
        additionalData: new TextEncoder().encode(name),
      },
      await getKey(),
      new Uint8Array(Buffer.from(data, "base64url"))
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null; // 위변조 또는 키 교체 — 로그아웃 상태로 취급
  }
}

export function readSession(): Promise<Session | null> {
  return readEncryptedCookie<Session>(SESSION_COOKIE);
}

export async function writeSession(session: Session) {
  await writeEncryptedCookie(SESSION_COOKIE, session, SESSION_MAX_AGE);
}

export async function readAccessToken(sid: string): Promise<string | null> {
  const access = await readEncryptedCookie<Access>(ACCESS_COOKIE);
  if (!access || access.sid !== sid || access.expiresAt - Date.now() < 60_000) return null;
  return access.token;
}

export async function writeAccessToken(sid: string, token: string, expiresIn: number) {
  const access: Access = { sid, token, expiresAt: Date.now() + expiresIn * 1000 };
  await writeEncryptedCookie(ACCESS_COOKIE, access, expiresIn);
}

export async function clearSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(ACCESS_COOKIE);
}
