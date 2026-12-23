# 배포 가이드 (Vercel · Cloudflare) + 로그인 유지

이 앱은 **Vercel(권장: git 푸시 시 자동 배포)**과 **Cloudflare Workers(기존)** 두 곳에 모두 배포할 수 있다.
두 배포는 서로 독립이며 같은 Google OAuth 클라이언트를 공유한다.

> ⚠️ **가장 흔한 함정**: 새 배포 도메인의 콜백 주소를 Google Cloud Console에 등록하지 않으면 로그인이
> `redirect_uri_mismatch`로 막힌다. 아래 2번을 반드시 먼저 처리할 것.

---

## 1. Vercel 자동 배포 (권장)

매 수정마다 수동 배포할 필요 없이 **git push → 자동 빌드·배포**된다.

### 최초 1회 설정
1. https://vercel.com → **Add New… → Project** → GitHub 저장소 연결.
   - 원격이 `a-scene-tence/calendar.git`로 이동했다는 push 경고가 있으니, **실제 GitHub 저장소 이름을 확인**한
     뒤 그 저장소를 선택한다(이름 불일치 시 엉뚱한 repo에 연결됨).
2. Framework Preset은 **Next.js**로 자동 감지된다(별도 `vercel.json` 불필요).
3. **Settings → Environment Variables**에 2개 등록:

   | 변수 | 환경 | 비고 |
   |---|---|---|
   | `GOOGLE_CLIENT_ID` | Production / Preview | 시크릿 |
   | `GOOGLE_CLIENT_SECRET` | Production / Preview | 시크릿 |

4. **Deploy** 클릭 → `https://<프로젝트>.vercel.app` 발급.

### Production Branch 주의
개발 브랜치가 `claude/personal-dashboard-integration-PjDW6`라 Vercel 기본값(`main`)과 다르다. 둘 중 하나:
- Vercel **Settings → Git → Production Branch**를 위 개발 브랜치로 지정, 또는
- `main`에 머지하는 흐름을 채택(머지 시 자동 Production 배포, 그 외 브랜치는 Preview 배포).

---

## 2. Google Cloud Console 리다이렉트 등록 (필수)

Google Cloud Console → **APIs & Services → Credentials** → 사용 중인 OAuth 2.0 Client →
**Authorized redirect URIs**에 접속하는 도메인마다 추가한다(와일드카드 불가, 정확히 일치해야 함):
```
https://personal-dashboard.skynjy.workers.dev/api/auth/callback
https://<프로젝트>.vercel.app/api/auth/callback
http://localhost:3000/api/auth/callback
```
Vercel Preview처럼 주소가 매번 바뀌는 배포에서는 로그인할 수 없다.
이전에 쓰던 `https://….supabase.co/auth/v1/callback`은 새 버전 동작을 확인한 뒤 삭제한다.

---

## 3. 로그인 정보 저장 방식

별도 DB 없이 이 기기의 브라우저에만 저장한다.
- Google 토큰: 암호화된 httpOnly 쿠키(`lib/session.ts`). 암호화 키는 `GOOGLE_CLIENT_SECRET`에서
  파생하므로 추가 환경변수가 없다. client secret을 교체하면 모두 다시 로그인해야 한다.
- 카테고리 순서·숨김: `localStorage`. **기기 간에 공유되지 않는다.**

---

## 4. Cloudflare Workers 배포 (병행 유지)

기존 방식 그대로 사용 가능. 웹 세션은 `api.cloudflare.com`이 차단되므로 **로컬 PC에서** 실행:
```bash
wrangler secret put GOOGLE_CLIENT_ID      # 최초 1회
wrangler secret put GOOGLE_CLIENT_SECRET  # 최초 1회
npm run deploy                            # opennextjs-cloudflare build && wrangler deploy
```

> OpenNext가 `Next.js version 15.x is not supported`로 빌드를 거부하면 Next.js 지원 종료에 따른 것이다.
> Next.js 16 업그레이드가 정식 해결책이고, 임시로는
> `npx opennextjs-cloudflare build --dangerouslyUseUnsupportedNextVersion && npx wrangler deploy`로 배포한다.

---

## 5. 로그인 7일 만료 해소 (가장 중요)

### 증상
정기적으로 사용해도 약 7일마다 다시 로그인해야 한다.

### 진짜 원인
토큰이 분실돼서가 아니다. Google `refresh_token`은 이미 로그인 쿠키에 저장돼 있다.
원인은 **Google 정책**이다: OAuth 동의화면 게시 상태가 **"Testing"**이면 Google이 발급한 모든
`refresh_token`을 **7일 후 무효화**한다. 이는 서버측 Google 정책이라 토큰 저장 방식·배포 플랫폼
(Vercel/Cloudflare) 변경으로는 우회할 수 없다.

> 즉, **Vercel 전환과 로그인 7일 만료는 무관**하다. 아래 게시 전환이 유일한 근본 해결책이다.

### 해결: 동의화면을 Production으로 게시
1. Google Cloud Console → **APIs & Services → OAuth consent screen** → **PUBLISH APP**
   → 게시 상태가 **"In production"**으로 바뀐다.
2. Calendar는 **민감(sensitive) 스코프**라, 인증을 받지 않은 Production 앱은 로그인 시
   **"Google hasn't verified this app"** 경고가 뜬다 → **Advanced → Go to … (unsafe)**로 1회 통과.
   - 통과 후에는 `refresh_token`이 7일에 만료되지 않는다(개인/소수 사용자에 적합).
3. **전환 후 1회 재로그인 필수**: Testing 시절에 발급된 기존 refresh_token은 이미 무효일 수 있다.
   로그아웃 후 다시 로그인하면(`prompt=consent`로 매번 동의) 영구 refresh_token이 재발급된다.

### (선택) 경고 화면까지 없애려면
전체 앱 인증 필요 — 개인정보처리방침 URL, 홈페이지, 도메인 소유 확인, 스코프 심사. 개인용 앱에는 보통
과하다.

### 만료 외 무효화 사유(참고)
Production이어도 다음에는 refresh_token이 끊긴다: 사용자가 액세스 해제, 6개월 미사용, 동일 client·user에
대해 토큰 한도 초과 등.

---

## 6. 배포 후 검증 체크리스트

- [ ] Vercel: 푸시 → 자동 배포 성공, `https://<app>.vercel.app` 로딩.
- [ ] 로그인 왕복 정상(= Google redirect URI 등록 확인됨).
- [ ] 모바일 뷰포트에서 월 그리드가 한 화면에 들어옴.
- [ ] Google 콘솔 Production 게시 + 1회 재로그인 완료.
- [ ] **7일 이상 경과 후에도 재로그인 없이** 캘린더가 로드됨(핵심 수용 기준).

