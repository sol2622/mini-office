# Mini Office GPT 프리뷰

GPT 수정본은 작업용 디렉터리 `mini-office-gpt`, Git 브랜치 `gpt/moyeo-studio`에서 관리합니다. 현재 Grok 작업이나 운영 브랜치 `main`에 덮어쓰지 않습니다.

| 용도 | Wrangler 설정 | Worker |
| --- | --- | --- |
| 운영 | `wrangler.jsonc` | `mini-office` |
| GPT 프리뷰 | `wrangler.gpt.jsonc` | `mini-office-gpt` |

프리뷰는 별도의 Worker와 Durable Object를 사용합니다. 운영 도메인과 채팅·접속 데이터는 연결하지 않습니다.
`Deploy Mini Office GPT preview` 워크플로는 GPT 브랜치에 푸시할 때만 실행됩니다. 배포가 성공하면 해당 실행의 Cloudflare 단계에 `workers.dev` 주소가 표시됩니다.

로컬 확인: `npm ci && npm run dev`. 브랜치에서 수동으로 배포하려면 Cloudflare 권한이 있는 환경에서 `npm run typecheck && npm run build && npx wrangler deploy --config wrangler.gpt.jsonc`를 실행하세요.

목업에서 가져온 것은 작업실 레이아웃, 핑크 톤, 선 아이콘, 패널과 액션 바, 유리 코너 및 간판입니다. 목업의 사용자 이름·할 일·접속 인원은 예시이므로 반영하지 않았습니다.
