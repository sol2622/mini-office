# 에셋 출처

이 테스트판에는 **외부 이미지 파일이 하나도 없어요.** 모든 그림은 코드로 직접 그린 픽셀아트예요.
싸이월드 원본 그림이나 다른 게임의 그림은 쓰지 않았어요(저작권).

| 무엇 | 파일 | 출처 / 라이선스 |
| --- | --- | --- |
| 미니미(피부·헤어·눈·상의·하의·신발·액세서리, 아이소 4방향 SW/SE/NE/NW 걷기) | `src/avatar/draw.ts` | 이 저장소에서 직접 그림 |
| 기본 미니미 8종 | `src/avatar/presets.ts` | 이 저장소에서 직접 만듦 |
| 아이소메트릭 바닥(2:1 마름모 마루)·뒤쪽 벽 두 면·러그·벽걸이(창문, 화이트보드, 액자, 시계) | `src/game/art.ts` (`drawBackground`), 좌표 변환 `src/game/iso.ts` | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 아이소 가구(따뜻한 핑크·피치·우드 톤, 의자는 연두. 책상, 의자, 소파, 커피테이블, 카운터, 커피머신, 화분, 책장). 의자·소파는 방석(사람 뒤)과 등받이(사람 앞) 두 층 | `src/game/art.ts` (`drawFurniture`) | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 벚꽃 창(하늘·언덕·벚나무·꽃구름·커튼)·분홍 "Moyeo Studio" 네온 간판(벽면을 따라 기울인 글자 + 글로우)·벽시계·카페 카운터 위 벽 선반(화분·덩굴)·이음새 없는 마루(방 전체를 한 번에 깐 판자 줄) | `src/game/art.ts` (`drawBackground`, `planeText`/`planeBlob`/`planeMatrix`) | 이 저장소에서 직접 그림(Canvas 2D). 글자는 시스템 글꼴을 쓰고 글꼴 파일은 넣지 않음 |
| 식탁 의자(크림색 4다리·살대 등받이·분홍 방석, 방향 4가지), 사무용 의자(방향 4가지), 진열장(케이크 유리 케이스), "Cafe" 샌드위치 보드, 오토만, 큰 화분 변형 2종(몬스테라·튤립), 책상 스탠드 | `src/game/art.ts` (`chairArt`, `drawFurniture`) | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 앞면이 +x(E)를 보는 카운터·커피머신·책장·진열장·샌드위치 보드 | `src/game/art.ts` (`Refl`: S용 그림을 좌우 반전해서 같은 코드로 그림) | 이 저장소에서 직접 그림 |
| 카페 바 스툴, 한 덩어리 소파(sofaSet: 등받이·칸별 방석·팔걸이·쿠션), 안락의자(방향 4가지), 포탈 게이트(기둥·들보·"광장/오피스" 라벨 판), 카운터 위 소품(계산대·케이크 돔·컵 쟁반), 연분홍·크림 커피머신, 유리 쇼케이스 진열장 | `src/game/art.ts` (`drawFurniture`, `armchairArt`, `drawGate`) | 이 저장소에서 직접 그림(Canvas 2D 다각형) |
| 그래픽 품질 중/상용 디테일(마루 나뭇결, 러그 무늬, 벽지, 판넬·몰딩, 가구 하이라이트·그라데이션)과 조명(창가 빛줄기, 벽등 글로우, 비네팅, 색 그레이딩), 그림자(부드러운 타원), 먼지 입자, 모니터 글로우 | `src/game/art.ts`(디테일 단계 1·2), `src/game/artfx.ts` | 이 저장소에서 직접 그림(Canvas 2D 다각형·그라데이션, 외부 이미지 없음) |
| 이모트 아이콘(손 흔들기, 하트, 분노, 커피: 픽셀맵 / 박수: 두 손바닥이 마주치는 2프레임 애니메이션 + 충격선, Canvas 2D 벡터) | `src/game/emotes.ts` | 이 저장소에서 직접 그림 |
| 이름표(둥근 말풍선 알약 + 아래 꼬리, 내 캐릭터는 왕관, 상태 색 점. 상태 글자·뽀모도로 타이머는 그대로) | `src/game/OfficeScene.ts` (`drawBadge`, Pixi Graphics) | 이 저장소에서 직접 그림 |
| 홈 화면 아이콘(PNG 3종 + apple-touch-icon): 분홍 방 안의 미니미 | `scripts/make-icons.py`로 그려서 `public/icon-*.png`, `public/apple-touch-icon.png`에 저장 | 이 저장소에서 직접 그림(Pillow 사각형) |
| 가상 조이스틱 | `src/components/Joystick.tsx` + `src/styles.css` | CSS로 그림(이미지 없음) |
| 글꼴 | 시스템 글꼴(Gothic A1 / Noto Sans KR / Apple SD Gothic Neo / 맑은 고딕) | 웹폰트 파일을 포함하지 않음 |
| 에스프레소 머신 · ㄴ자 카운터 (map-objects-2) | art.ts coffeeMachine / counter | 코드로 그림(드립 트레이·그룹헤드·포터필터·스팀 완드). 가로 카운터는 소품 없이 상판만 |
| 편집 모드: 편집 버튼·도구 막대·가구 추가 목록, 고른 가구 강조(파란 상자·바닥 마름모·푸른 빛), 옆으로 돌린(E) 포탈·소파 | `src/components/EditPanel.tsx` + `src/styles.css`, `src/game/OfficeScene.ts` drawSelection(Pixi Graphics), `src/game/art.ts` REFLECTABLE | CSS·이모지·코드로 그림(이미지 파일 없음). 옆으로 돌린 포탈·소파는 기존 그림을 좌우 반전 |
| 광장 수정: 지붕 위 핫도그 장식, 방향별 벤치(S·W·E), 분수 쪽(E)을 보는 아이스크림 트럭 | `src/game/art.ts` drawHotdogTruck / bench / REFLECTABLE | 코드로 그림. 아이스크림 트럭은 기존 그림을 좌우 반전 |

## 그림 바꿔 끼우기

- 가구: `src/assets/manifest.ts`의 `FURNITURE_ART`에 `{ src: "/assets/desk.png", offsetY: 64 }`처럼 넣으면 그 가구는 PNG로 그려져요. 이미지는 `public/assets/`에 두면 돼요. 아이소 기준이라 이미지 크기는 가로 `(w+h)*32`, 세로 `(w+h)*16 + offsetY`px이고, 가구 바닥 마름모가 이미지 아래쪽에 오게 그려요.
- 미니미: 시트 레이아웃은 프레임 24×32px, 가로 3칸(서기/왼발/오른발) × 세로 4줄(down=SW 앞모습 / left=NW 뒷모습 / right=SE 앞모습 / up=NE 뒷모습)이에요. 같은 레이아웃이면 PNG 시트로 바꿀 수 있어요.

외부 에셋을 추가할 땐 **CC0 등 라이선스를 확인한 것만** 쓰고, 이 표에 출처 URL과 라이선스를 적어 주세요.
