# 미니오피스 (mini-office)

싸이월드 미니룸 느낌의 **온라인 공유 오피스**예요. 각자 미니미로 들어와 같은 사무실에서 실시간으로 움직이고, 말풍선으로 대화하며 같이 일해요.

> 지금은 **테스트판(MVP)** 이에요. 로그인 없이 게스트(이름 + 미니미)로 들어와요. Google 로그인은 "준비 중"으로만 보여요.

## 기능

- **입장 화면**: Google 로그인(준비 중) 아래에 게스트 입장. 이름은 2~12자.
- **미니미 만들기**: 기본 미니미 8종(개발자, 디자이너, 캐주얼, 정장, 후드티, 원피스, 스포티, 아티스트) 중 하나를 고르고 피부색, 헤어와 머리색, 눈, 상의와 색, 하의와 색, 신발과 색, 액세서리(안경/모자/헤드폰)를 바꿔요. 걷는 미리보기가 있어요. 저장하면 이 브라우저에 남아서 다음엔 바로 오피스로 들어가고, 상단 "미니미 꾸미기"로 언제든 다시 꾸밀 수 있어요.
- **오피스**: 싸이월드 미니룸 같은 아이소메트릭(2:1 마름모 바닥, 뒤쪽 벽 두 면) 픽셀아트 사무실(책상, 의자, 소파, 커피머신, 화분, 화이트보드, 책장). 방향키/WASD는 화면 방향 그대로(→ 화면 오른쪽, ↑ 화면 위쪽, 두 키를 같이 누르면 바닥 줄을 따라) 움직이고, 바닥 클릭(길찾기)으로도 이동해요. 벽과 가구엔 부딪히고, 가구 앞뒤로 자연스럽게 가려져요. 다른 사람은 실시간으로 부드럽게 움직여요.
- **말풍선 채팅**: 보내면 머리 위에 5초간 말풍선이 뜨고, 오른쪽 대화 기록에 남아요. 새로 들어오면 최근 대화를 받아요. 200자 제한, 5초에 5개 제한.
- **상태와 활동**: 접속자 목록과 상태(집중 중 / 자리 비움 / 수다 가능). 각 미니미 머리 위 이름표에 상태 배지가 떠요. 5분 동안 키보드·마우스 입력이 없으면 자동으로 자리 비움이 되고, 다시 입력하면 원래 상태로 돌아가요(`?idle=ms`로 시간 변경 가능, 테스트용). 책상 의자에 앉으면 집중 중, 소파에 앉으면 수다 가능으로 자동으로 바뀌어요. 손 흔들기·하트·박수 이모트, 커피머신을 누르면 커피 반응.
- 방 하나에 최대 30명. 주소에 `?room=이름`(영문 소문자·숫자·가운데 하이픈, 1~24자)을 붙이면 다른 방으로 가요. 이 형식이 아니면 서버가 400으로 거절해요.

## 로컬에서 실행

Node.js 20 이상이 필요해요.

```bash
npm install
npm run dev        # wrangler dev(:8787, Worker + Durable Object) + vite(:5173)
```

브라우저에서 http://localhost:5173 을 열고, 다른 창(시크릿 창)을 하나 더 열면 두 사람이 같이 있는 걸 볼 수 있어요.

그 밖의 명령:

```bash
npm run dev:test   # test:e2e 용: join 타임아웃 2.5초, 빈 방 정리 4초로 줄여서 띄워요 (기본은 10초 / 10분)
```

```bash
npm run typecheck  # 프론트 + Worker 타입 검사
npm run build      # dist/ 에 프론트 빌드
npm run preview    # 빌드한 결과를 wrangler dev 하나로 실행(:8787, 배포와 같은 구조)
npm run test:e2e   # 헤드리스 크롬 2~3개로 입장·이동·채팅·이모트·상태 확인 (dev 서버가 떠 있어야 해요)
```

`test:e2e`는 방 한도 확인(빈 방 정리)을 하려면 `npm run dev:test`로 띄운 서버가 필요해요(기본 `npm run dev`에서는 그 항목만 건너뛰어요).

`test:e2e`는 `BASE`(기본 http://127.0.0.1:5173/), `CHROME`(크롬 경로), `SHOTS`(스크린샷 폴더) 환경변수를 받아요.

## 구조

```
브라우저 (React + Vite + PixiJS)
  ├─ 입장 / 미니미 만들기 / 오피스 화면 (React)
  ├─ 맵, 미니미, 말풍선, 이모트 (PixiJS, 코드로 그린 픽셀아트)
  └─ WebSocket  /ws?room=main
        │
Cloudflare Worker (worker/index.ts)
  ├─ 정적 파일(dist/) 서빙  ← Workers Static Assets
  └─ /ws → 방 이름으로 Durable Object 찾기
        │
Durable Object  OfficeRoom (worker/room.ts)   방 하나 = DO 하나
  ├─ WebSocket Hibernation API (접속자 없으면 메모리에서 내려감)
  ├─ 접속자 상태: 소켓 attachment(이름, 미니미, 위치, 상태)
  └─ 최근 대화 100개: DO storage (SQLite 기반)
```

- `src/shared/` : 클라이언트와 서버가 같이 쓰는 코드(메시지 형식, 미니미 검증, 맵/충돌/길찾기).
- `src/avatar/` : 미니미 파츠 그리기, 기본 미니미.
- `src/game/` : Pixi 장면, 아이소 좌표 변환(`iso.ts`), 가구/배경 그림, 이모트, WebSocket 연결. 위치·충돌·서버 검증은 바닥(타일) 좌표 그대로고 그릴 때만 아이소로 투영해요.
- `src/assets/manifest.ts` : 그림 바꿔 끼우는 곳. 출처는 [ASSETS.md](./ASSETS.md).

### 메시지

| 방향 | 메시지 |
| --- | --- |
| 클라이언트 → 서버 | `join {name, avatar}`, `move {x, y, dir, moving}`, `chat {text}`, `status {status}`, `emote {emote}`, `leave` |
| 서버 → 클라이언트 | `welcome {you, users, chat}`, `joined`, `moved`, `chat`, `status`, `emote`, `left`, `error` |

서버는 모든 입력을 다시 검사해요: 이름/미니미 화이트리스트 검사, 이동은 초당 약 10회로 제한하고 벽·가구 안이나 순간이동은 거절, 채팅은 제어문자 제거·200자·5초에 5개 제한, 방 인원 30명.

내 이동은 내 화면에서 먼저 움직이고(클라이언트 예측) 초당 10번까지만 서버로 보내요. 다른 사람은 받은 위치로 부드럽게 따라가요(보간).

## 배포 (나중에)

Cloudflare 계정에 Workers와 Durable Objects(SQLite 기반, 무료 플랜 가능)가 필요해요. D1, R2, KV는 아직 안 써요.

```bash
npx wrangler login          # 처음 한 번 (또는 CLOUDFLARE_API_TOKEN 환경변수)
npm run deploy              # 빌드 후 wrangler deploy
```

- 처음 배포하면 `https://mini-office.<계정 서브도메인>.workers.dev` 로 열려요.
- Durable Object 마이그레이션(`v1`, `OfficeRoom`)은 `wrangler.jsonc`에 있고 배포할 때 같이 적용돼요.
- 커스텀 도메인(예: `office.hubcloud.cloud`)은 Cloudflare 대시보드 Workers → 설정 → 도메인에서 따로 붙여요.

## 다음에 할 것

- Google 로그인 + D1(사용자, 미니미, 방 저장)
- 1:1 대화, 근처 사람끼리만 보이는 말풍선
- 개인 방(미니홈피) 꾸미기, 방명록, 같이 쓰는 뽀모도로 타이머
- 모바일 조작(가상 패드)

## 서버 한도 (worker/limits.ts)

| 항목 | 값 |
| --- | --- |
| 방 이름 | `^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$` (1~24자) |
| 동시 연결(입장 전 포함) | 정원 30 + 여유 10 = 40, 넘으면 503 |
| 입장(join) 제한 시간 | 연결 후 10초 (DO alarm으로 끊음, close 4002) |
| 빈 방 정리 | 마지막 소켓이 나간 뒤 10분 (DO alarm → `storage.deleteAll()`), 다시 들어오면 취소 |
| 메시지 속도 | 토큰 버킷 40개, 초당 20개 충전 (정상 이동은 초당 ~10개) |
| 위반 점수 | 30점에 close 4008. 초당 1점 감소. 버킷 초과 1 · 잘못된 메시지 2 · 거절된 이동(correct) 1 · join 반복 5 · 상태/이모트/채팅 연타 1 |
| status 간격 | 500ms |

## 보안 설정 (PR B)

- **`/ws` Origin 검사**: `https://office.hubcloud.cloud`, `http://localhost[:포트]`, `http://127.0.0.1[:포트]` 만 연결돼요. 다른 Origin이나 Origin이 없는 요청은 403이에요. 브라우저가 아닌 WebSocket 클라이언트(Node 스크립트 등)로 접속할 땐 `Origin` 헤더에 허용된 값을 넣어 주세요.
- **`wrangler.jsonc`**: `workers_dev: false`, `preview_urls: false` (workers.dev 주소와 미리보기 주소로 열리지 않게).
- **`public/_headers`**: 정적 자산 응답에 보안 헤더(nosniff, Referrer-Policy, HSTS, CSP Report-Only)를 붙여요. Vite가 빌드할 때 `dist/_headers`로 복사되고, Worker는 `/ws`·`/api/*` 외 요청을 정적 자산으로 넘기므로 적용돼요. Vite 개발 서버(:5173)에서는 붙지 않아요. `/assets/*`는 파일 이름에 내용 해시가 있어서 1년 캐시(`immutable`)해요.
