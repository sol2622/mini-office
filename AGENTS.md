# 미니오피스 작업 지침

이 저장소는 React·Vite·PixiJS 프런트엔드와 Cloudflare Worker·Durable Object로 만든 공유 작업실입니다. 작업을 시작할 때 README.md, package.json, package-lock.json과 관련 코드를 읽고 기존 구조와 스타일을 따르세요. 기본 작업 수준은 STANDARD입니다.

## 변경 원칙

- 요청한 동작과 완료 기준을 먼저 확인하고 관련 범위만 수정합니다. 기존 사용자 변경, 저장 데이터 형식과 클라이언트·서버의 공유 메시지 형식을 보존합니다.
- 기능을 바꿀 때 정상·경계·예외 동작에 맞는 테스트를 추가하거나 갱신합니다. 버그는 가능하면 수정 전 재현을 확인합니다.
- 인증·권한, Durable Object 저장 데이터 또는 실시간 메시지를 바꾸면 영향 범위와 복구 방법을 검토합니다. 비밀값을 코드·로그·문서에 남기지 않습니다.
- 운영 방의 데이터로 테스트하지 않습니다. 외부 발송·결제·실제 배포를 검증 과정에서 실행하지 않습니다.
- 통과를 위해 기존 검사를 약화하지 않습니다. 실행하지 않은 명령은 통과로 보고하지 않습니다.

## 실제 검증 명령

Node.js 22와 package-lock.json 기준으로 `npm ci` 후 변경 범위에 맞춰 다음 명령을 실행합니다.

| 명령 | 용도 |
| --- | --- |
| `npm run typecheck` | 앱·Worker·테스트 타입 검사 |
| `npm run check:map` | 맵 배치·편집 규칙 검사 |
| `npm run build` | 앱 타입 검사와 Vite 빌드 |
| `npm run test:visual` | Playwright 스크린샷 검사. 기준 이미지와 동일한 Playwright 1.66.0 환경이 필요함 |

실시간 기능을 바꾼 경우 격리된 로컬 개발 서버를 `npm run dev:test`로 띄운 뒤 관련 `npm run test:e2e`, `npm run test:edit`, `npm run test:admin`을 실행합니다. 운영 URL을 테스트 대상으로 쓰지 마세요. 저장소에는 별도 lint 스크립트가 없으므로 lint를 실행했다고 보고하지 않습니다.

`.github/workflows/visual.yml`은 PR과 main 푸시에서 타입 검사·빌드·맵·시각 검사를 수행합니다. `.github/workflows/deploy.yml`은 main 푸시 시 Cloudflare에 배포합니다. 따라서 커밋·푸시·병합·배포는 명시적으로 요청받은 경우에만 수행합니다.

완료 보고에는 변경 이유, 실행한 명령과 실제 결과, 실패·미실행 항목과 남은 위험을 간단히 적습니다. 선택적인 하네스 모드 설명이 필요할 때는 접근 권한이 있다면 `sol2622/ai-harness`의 AGENTS.md를 참고합니다. 실행기나 훅은 별도 요청 없이 설치하지 않습니다.
