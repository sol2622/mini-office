# 에셋 출처

이 테스트판에는 **외부 이미지 파일이 하나도 없어요.** 모든 그림은 코드로 직접 그린 픽셀아트예요.
싸이월드 원본 그림이나 다른 게임의 그림은 쓰지 않았어요(저작권).

| 무엇 | 파일 | 출처 / 라이선스 |
| --- | --- | --- |
| 미니미(피부·헤어·눈·상의·하의·신발·액세서리, 아이소 4방향 SW/SE/NE/NW 걷기) | `src/avatar/draw.ts` | 이 저장소에서 직접 그림 |
| 기본 미니미 8종 | `src/avatar/presets.ts` | 이 저장소에서 직접 만듦 |
| 아이소메트릭 바닥(2:1 마름모 마루)·뒤쪽 벽 두 면·러그·벽걸이(창문, 화이트보드, 액자, 시계) | `src/game/art.ts` (`drawBackground`), 좌표 변환 `src/game/iso.ts` | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 아이소 가구(책상, 의자, 소파, 커피테이블, 카운터, 커피머신, 화분, 책장). 의자·소파는 방석(사람 뒤)과 등받이(사람 앞) 두 층 | `src/game/art.ts` (`drawFurniture`) | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 그래픽 품질 중/상용 디테일(마루 나뭇결, 러그 무늬, 벽지, 판넬·몰딩, 가구 하이라이트·그라데이션)과 조명(창가 빛줄기, 벽등 글로우, 비네팅, 색 그레이딩), 그림자(부드러운 타원), 먼지 입자, 모니터 글로우 | `src/game/art.ts`(디테일 단계 1·2), `src/game/artfx.ts` | 이 저장소에서 직접 그림(Canvas 2D 다각형·그라데이션, 외부 이미지 없음) |
| 이모트 아이콘(손 흔들기, 하트, 커피: 픽셀맵 / 박수: 두 손바닥이 마주치는 2프레임 애니메이션 + 충격선, Canvas 2D 벡터) | `src/game/emotes.ts` | 이 저장소에서 직접 그림 |
| 상태 배지 아이콘(집중 중=과녁, 자리비움=초승달, 수다 가능=말풍선) | `src/game/OfficeScene.ts` (`drawBadge`, Pixi Graphics) | 이 저장소에서 직접 그림 |
| 홈 화면 아이콘(PNG 3종 + apple-touch-icon): 분홍 방 안의 미니미 | `scripts/make-icons.py`로 그려서 `public/icon-*.png`, `public/apple-touch-icon.png`에 저장 | 이 저장소에서 직접 그림(Pillow 사각형) |
| 핫바 아이템 그림(커피 컵 10x10 픽셀맵: 핫바 칸 아이콘과 캐릭터가 손에 든 모습이 같은 그림) | `src/game/items.ts` (손에 든 모습·마시기/내려놓기 효과는 `src/game/OfficeScene.ts`, 반짝임은 Pixi Graphics) | 이 저장소에서 직접 그림(Canvas 2D 픽셀맵, 외부 이미지 없음) |
| 핫바 UI(칸·선택 테두리·사용 메뉴) | `src/components/Hotbar.tsx` + `src/styles.css` | CSS로 그림(이미지 없음) |
| 가상 조이스틱 | `src/components/Joystick.tsx` + `src/styles.css` | CSS로 그림(이미지 없음) |
| 글꼴 | 시스템 글꼴(Gothic A1 / Noto Sans KR / Apple SD Gothic Neo / 맑은 고딕) | 웹폰트 파일을 포함하지 않음 |

## 그림 바꿔 끼우기

- 가구: `src/assets/manifest.ts`의 `FURNITURE_ART`에 `{ src: "/assets/desk.png", offsetY: 64 }`처럼 넣으면 그 가구는 PNG로 그려져요. 이미지는 `public/assets/`에 두면 돼요. 아이소 기준이라 이미지 크기는 가로 `(w+h)*32`, 세로 `(w+h)*16 + offsetY`px이고, 가구 바닥 마름모가 이미지 아래쪽에 오게 그려요.
- 미니미: 시트 레이아웃은 프레임 24×32px, 가로 3칸(서기/왼발/오른발) × 세로 4줄(down=SW 앞모습 / left=NW 뒷모습 / right=SE 앞모습 / up=NE 뒷모습)이에요. 같은 레이아웃이면 PNG 시트로 바꿀 수 있어요.

외부 에셋을 추가할 땐 **CC0 등 라이선스를 확인한 것만** 쓰고, 이 표에 출처 URL과 라이선스를 적어 주세요.
