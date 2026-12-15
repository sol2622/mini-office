# 화면 회귀 테스트 (Playwright 스크린샷)

모바일·데스크톱 레이아웃이 의도치 않게 바뀌지 않았는지 `toHaveScreenshot`으로 비교해요. 기준 화면은 [docs/mobile-layout.md](mobile-layout.md)와 같아요.

## 실행

```bash
npm run test:visual                          # 비교
npm run test:visual -- --update-snapshots    # 기준 이미지 다시 만들기(디자인을 일부러 바꿨을 때만)
npm run test:visual -- -g "390x844"          # 한 화면만
npx playwright show-report                   # 실패했을 때 HTML 리포트(차이 이미지)
```

- 개발 서버(wrangler dev :8787 + vite :5173)는 `playwright.config.ts`의 `webServer`가 테스트 안에서 띄우고 끝나면 내려요. 외부 네트워크는 쓰지 않아요.
- 처음 한 번은 `npx playwright install chromium`(Docker 이미지에는 이미 들어 있어요).
- 기준 이미지는 `tests/visual/__screenshots__/`에 있어요. `*.png` 하나가 화면 하나이고, PR에서 이미지가 바뀌면 리뷰어가 눈으로 확인해요.

## 무엇을 찍나요

| 화면 | 크기 | 메인 | 열린 상태 |
| --- | --- | --- | --- |
| 폰 세로 | 360x800, 390x844, 430x932 | 작업실 | 하단 탭 '타이머'(바닥 시트) |
| 폰 가로 | 780x360, 800x360, 844x390, 932x430 | 작업실 | '패널' 버튼(옆 서랍) |
| 태블릿 세로 | 768x1024 | 작업실 | 하단 탭 '타이머' |
| 데스크톱 | 1440x900 | 작업실 | '할 일' 페이지(패널은 늘 보여서) |

총 18장. 폰·태블릿은 터치 기기(`isMobile`, `hasTouch`)로 열어요.

## 결과가 늘 같게 하는 방법

- **고정 입력**: 이름 "고정", 첫 번째 기본 미니미, 화면별 고정 방 이름(`vr-<크기>-main` 등). 서버가 시작 위치를 무작위로 고르기 때문에, 입장 뒤 항상 같은 칸(첫 시작점)으로, 같은 방향(오른쪽)으로 걸어가서 서요.
- **움직임 정지**: `reducedMotion: 'reduce'`(숨쉬기·먼지·조명 일렁임 정지) + 스크린샷의 `animations: 'disabled'` + CSS 애니메이션·전환 끄기 + 그림이 한 번 그려진 뒤 Pixi 티커 정지(`scene.app.ticker.stop()`). 토스트는 숨겨요.
- **시계·타이머**: `page.clock.setFixedTime`으로 2026-12-15 10:00(KST)에 고정. 시각(`<time>`)·타이머 숫자·토스트는 `mask`로 가려요.
- **그래픽 품질 고정**: localStorage `mini-office:quality:v1 = mid`.
- **글꼴 고정**: 앱 글꼴 목록의 첫 이름 `Malgun Gothic`을 저장소에 넣은 Gothic A1 부분 글꼴(`tests/visual/fonts/`, SIL Open Font License, 화면에 쓰는 글자만 담은 woff)로 대신 등록해요. PC마다 설치된 한글 글꼴이 달라도 글자 모양이 같아요. `document.fonts.ready`를 기다린 뒤 찍어요. (이모지·일부 기호는 운영체제 글꼴이에요.)
- 이 부분 글꼴은 화면에 새 한글을 추가하면 모자랄 수 있어요. 그때는 `tests/visual/fonts/`를 다시 만들어요(`pyftsubset`으로 `src` 안의 글자를 넣어서).

## 기준 이미지를 만든 환경 / CI

- CI(`.github/workflows/visual.yml`)는 공식 이미지 `mcr.microsoft.com/playwright:v1.66.0-jammy` 컨테이너에서 돌아요. `@playwright/test` 버전(`1.66.0`, 정확히 고정)과 이미지 태그를 **항상 같이** 올려요.
- 이 PR의 기준 이미지는 Docker를 쓸 수 없는 작업 박스(Linux, Playwright 1.66.0 Chromium 160 headless, SwiftShader 소프트웨어 WebGL)에서 만들었어요. 같은 Playwright 번들 Chromium을 쓰지만 컨테이너와 완전히 같은 환경은 아니라서, 비교에 `maxDiffPixelRatio: 0.005`(0.5%)와 `threshold: 0.08` 여유를 두었어요. 위 글꼴 고정 덕분에 글자는 같고, 남는 차이는 이모지·기호 글꼴과 안티앨리어싱 정도예요.
- 그래서 CI에서 처음 실패하는데 차이가 가장자리 몇 픽셀이 아니라 눈에 띄는 정도라면 컨테이너에서 기준을 다시 만드는 걸 권해요:

  ```bash
  docker run --rm -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.66.0-jammy \
    bash -c "npm ci && npm run test:visual -- --update-snapshots"
  ```

  그다음 `git diff --stat tests/visual/__screenshots__`로 바뀐 이미지를 확인하고 커밋해요.
- 같은 PC에서 두 번 연속 돌려도 통과하는 걸 확인했어요(18장 × 2회).

## 실패했을 때

1. Actions → 실패한 실행 → Artifacts의 `visual-report`를 내려받아요(`playwright-report/`, `test-results/`).
2. `npx playwright show-report playwright-report`로 열면 기대/실제/차이 이미지를 슬라이더로 볼 수 있어요.
3. 의도한 변경이면 `--update-snapshots`로 기준을 갱신해서 같은 PR에 넣고, 아니면 코드를 고쳐요.

## 한계

- 이미지 비교는 개발 서버(`vite` dev)에서 해요(테스트가 `window.__office` 개발용 훅으로 캐릭터를 세워요). 빌드 결과물(`dist`)은 비교하지 않아요.
- 캐릭터 말풍선·채팅·다른 사람 등 여러 명이 있는 장면은 찍지 않아요(한 명만 접속).
- 코어 게임 움직임(애니메이션)은 일부러 멈춘 장면만 비교해요.
