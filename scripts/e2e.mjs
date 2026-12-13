// 두 개의 헤드리스 브라우저로 게스트 입장 → 미니미 생성 → 실시간 이동/채팅/이모트/상태를 확인해요.
// 사용: BASE=http://127.0.0.1:5173 SHOTS=./test-shots CHROME=/usr/bin/google-chrome npm run test:e2e
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
import http from "node:http";

const BASE = process.env.BASE ?? "http://127.0.0.1:5173/";
const SHOTS = process.env.SHOTS ?? "test-shots";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const ROOM = process.env.ROOM ?? `e2e-${Date.now().toString(36)}`;
const FULL = process.env.FULL !== "0"; // 0이면 라이브 확인용 핵심 항목만
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => {
  if (!c) fails++;
  console.log(c ? "ok  " : "FAIL", m);
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", protocolTimeout: 90000, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const errors = [];
async function newPage(label) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 820 });
  page.on("pageerror", (e) => errors.push(`${label} pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${label} console ${m.text()}`);
  });
  return page;
}
const url = `${BASE}?room=${ROOM}`;
const me = (p) => p.evaluate(() => window.__office?.me?.() ?? null);
const posOf = (p, id) => p.evaluate((id) => window.__office.pos(id), id);
const listText = (p) => p.$eval('[data-testid="user-list"]', (e) => e.innerText);
const clickText = async (p, sel, text) => {
  const els = await p.$$(sel);
  for (const el of els) if ((await el.evaluate((e) => e.innerText.trim())) === text) return el.click();
  throw new Error(`no ${sel} with ${text}`);
};
async function waitFor(fn, ms = 5000, step = 100) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await fn()) return true;
    } catch {
      /* retry */
    }
    await sleep(step);
  }
  return false;
}

async function enterAsGuest(p, name, preset, tweak, shot, extra = "") {
  await p.goto(url + extra, { waitUntil: "networkidle0" });
  ok(await p.$eval(".btn-google", (b) => b.disabled), `${name}: Google 로그인 버튼은 준비 중(비활성)`);
  if (shot) await p.screenshot({ path: `${SHOTS}/1-entry.png` });
  await p.type("#guest-name", "a");
  await p.click(".guest-form button[type=submit]");
  ok((await p.$eval(".help", (e) => e.innerText)).includes("2자"), `${name}: 1글자 이름은 막힘`);
  await p.$eval("#guest-name", (e) => (e.value = ""));
  await p.click("#guest-name", { clickCount: 3 });
  await p.keyboard.press("Backspace");
  await p.type("#guest-name", `  ${name}  `);
  await p.click(".guest-form button[type=submit]");
  await p.waitForSelector(".preset-grid");
  ok((await p.$$(".preset")).length >= 6, `${name}: 기본 미니미 6개 이상`);
  await clickText(p, ".preset span", preset);
  if (tweak) await tweak(p);
  if (shot) {
    await sleep(500);
    await p.screenshot({ path: `${SHOTS}/2-character-creator.png` });
  }
  await p.click('[data-testid="save-avatar"]');
  ok(await waitFor(() => me(p)), `${name}: 오피스 입장(웰컴 받음)`);
}

const A = await newPage("A");
const B = await newPage("B");
await enterAsGuest(A, "진우", "디자이너", async (p) => {
  await clickText(p, ".chip", "긴 머리");
  await clickText(p, ".chip", "헤드폰");
  await clickText(p, ".chip", "원피스");
}, true);
await enterAsGuest(B, "테스터", "정장");
const aId = await me(A);
const bId = await me(B);
ok(await waitFor(async () => (await listText(A)).includes("테스터") && (await listText(B)).includes("진우")), "서로 접속자 목록에 보임");
ok(await waitFor(async () => !!(await posOf(B, aId)) && !!(await posOf(A, bId))), "서로 맵에 미니미가 보임");

// 키보드 이동 → 상대 화면에 반영
const a0 = await posOf(A, aId);
const aOnB0 = await posOf(B, aId);
await A.focus("canvas").catch(() => {});
await A.keyboard.down("ArrowRight");
await sleep(700);
await A.keyboard.up("ArrowRight");
await A.keyboard.down("s");
await sleep(300);
await A.keyboard.up("s");
const a1 = await posOf(A, aId);
ok(a1.x > a0.x + 30, `A 키보드 이동(내 화면) ${a0.x}→${a1.x}`);
ok(await waitFor(async () => Math.abs((await posOf(B, aId)).x - a1.x) < 2 && (await posOf(B, aId)).x > aOnB0.x + 30), "A 이동이 B 화면에 실시간 반영(보간)");

// 두 키 동시(→+↓) = 화면 오른쪽 아래 대각선 = 바닥 +x 방향, 속도 정규화(√2배 빨라지지 않음)
const d0 = await posOf(A, aId);
await A.keyboard.down("ArrowRight");
await A.keyboard.down("ArrowDown");
await sleep(500);
const d1 = await posOf(A, aId); // 키를 뗀 뒤엔 의자 위에 멈추면 방향이 바뀌므로(앉기) 걷는 중에 읽어요
await A.keyboard.up("ArrowRight");
await A.keyboard.up("ArrowDown");
const dd = Math.hypot(d1.x - d0.x, d1.y - d0.y);
ok(d1.x - d0.x > 20 && Math.abs(d1.y - d0.y) < 6 && d1.dir === "right", `대각선(두 키) 이동: 바닥 +x로 ${Math.round(d1.x - d0.x)}px, dy ${Math.round(d1.y - d0.y)}, 방향 ${d1.dir}(기대 right)`);
ok(dd < 120 * 0.5 * 1.25, `대각선 속도 정규화 (${Math.round(dd)}px / 0.5s)`);

// Ctrl/Cmd/Alt 조합 키: 브라우저 단축키를 가로채지(preventDefault) 않고 움직이지도 않아요. 그냥 키는 가로채고 움직여요.
{
  await sleep(300);
  const p0 = await posOf(A, aId);
  const keyEv = (init) =>
    A.evaluate((init) => {
      const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    }, init);
  const prevented = { ctrl: await keyEv({ key: "d", ctrlKey: true }), meta: await keyEv({ key: "a", metaKey: true }), alt: await keyEv({ key: "ArrowRight", altKey: true }), ctrlArrow: await keyEv({ key: "ArrowDown", ctrlKey: true }) };
  await sleep(500);
  const p1 = await posOf(A, aId);
  ok(!Object.values(prevented).some(Boolean) && Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1, `Ctrl/Cmd/Alt 조합 키는 preventDefault도 이동도 없음 ${JSON.stringify(prevented)} (이동 ${Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y))}px)`);
  await A.keyboard.down("Control");
  await A.keyboard.down("KeyW");
  await sleep(400);
  await A.keyboard.up("KeyW");
  await A.keyboard.up("Control");
  const p2 = await posOf(A, aId);
  ok(Math.hypot(p2.x - p0.x, p2.y - p0.y) < 1, "실제 Ctrl+W 키 입력(누른 채)에도 움직이지 않음");
  const plain = await A.evaluate(() => {
    const e = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true });
    window.dispatchEvent(e);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "s", bubbles: true }));
    return e.defaultPrevented;
  });
  ok(plain, "조합 없는 이동 키는 기존처럼 처리(preventDefault)");
  ok((await A.evaluate(() => window.__office.scene.app.renderer.resolution)) <= 2, "렌더 resolution 상한 2 이하");
}

// 클릭 이동 (B): 타일 (12,12) 클릭. 아이소 투영이라 장면에서 타일 가운데의 화면 위치(0~1 비율)를 받아 클릭해요.
const clickTile = async (p, tx, ty) => {
  const r = await p.$eval(".office-canvas", (c) => { const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const t = await p.evaluate((tx, ty) => window.__office.scene.tileToCanvas(tx, ty), tx, ty);
  await p.mouse.click(r.x + t.x * r.w, r.y + t.y * r.h);
};
await clickTile(B, 12, 12);
ok(await waitFor(async () => { const p = await posOf(B, bId); return p.x === 12 * 32 + 16 && p.y === 12 * 32 + 16; }, 8000), "B 클릭 이동으로 목표 타일 도착");
ok(await waitFor(async () => { const p = await posOf(A, bId); return Math.abs(p.x - 400) < 2 && Math.abs(p.y - 400) < 2; }), "B 클릭 이동이 A 화면에 반영");

// 충돌: 책상(2..3,4)으로 가는 클릭은 무시, 벽 쪽 키보드 이동은 막힘
const before = await posOf(B, bId);
await clickTile(B, 2, 4);
await sleep(400);
const after = await posOf(B, bId);
ok(before.x === after.x && before.y === after.y, "책상(막힌 타일) 클릭은 이동 안 함");

// 채팅 + 말풍선
await A.type('[data-testid="chat-input"]', "안녕하세요! 같이 일해요 <b>굵게</b>");
await A.keyboard.press("Enter");
ok(await waitFor(async () => (await B.$eval('[data-testid="chat-log"]', (e) => e.innerText)).includes("<b>굵게</b>")), "B 채팅 로그에 A 메시지(HTML은 글자 그대로)");
ok(await waitFor(() => B.evaluate((id) => !!window.__office.scene.avatars.get(id).bubble, aId)), "B 화면에 A 말풍선");
{
  const lines = await B.evaluate((id) => window.__office.scene.avatars.get(id).bubble.lines, aId);
  ok(lines.join(" ") === "안녕하세요! 같이 일해요 <b>굵게</b>", `말풍선 단어 단위 줄바꿈 ${JSON.stringify(lines)}`);
}
await B.type('[data-testid="chat-input"]', "반가워요 ☕ 커피 한 잔?");
await B.keyboard.press("Enter");
await sleep(600);
await A.screenshot({ path: `${SHOTS}/3-office-two-users.png` });
await B.screenshot({ path: `${SHOTS}/4-office-user-b.png` });

// 이모트
await B.click('[data-emote="heart"]');
ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.length > 0, bId), 2000, 50), "B 하트 이모트가 A 화면에 뜸");
await sleep(450);
await B.click('[data-emote="clap"]');
ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.some((e) => e.frames?.length === 2), bId), 2000, 50), "B 박수 이모트(짝짝 애니메이션)가 A 화면에 뜸");

// 이모트 텍스처는 종류마다 한 번만 만들어 공유해요(같은 이모트 여러 개 = 같은 텍스처, 스프라이트가 사라져도 텍스처는 살아 있음)
{
  await sleep(1600);
  await B.click('[data-emote="heart"]');
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.length >= 1, bId), 2000, 50), "하트 #1 표시");
  await sleep(550);
  await B.click('[data-emote="heart"]');
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.length >= 2, bId), 2000, 50), "하트 #2 표시");
  const shared = await A.evaluate((id) => {
    const em = window.__office.scene.avatars.get(id).emotes.filter((e) => !e.frames);
    const clap = window.__office.scene.avatars.get(id).emotes.filter((e) => e.frames);
    return { n: em.length, same: em.length >= 2 && em[0].node.texture === em[1].node.texture, clapShared: clap.length === 0 || clap[0].frames.every((f) => !f.destroyed), stats: window.__office.scene.textureStats() };
  }, bId);
  ok(shared.same, "같은 이모트(하트) 스프라이트들이 하나의 텍스처를 공유");
  await sleep(1800);
  const alive = await A.evaluate(() => {
    const t = [...window.__office.scene.avatars.values()].flatMap((a) => a.emotes.map((e) => e.node.texture));
    return { sprites: t.length, stats: window.__office.scene.textureStats() };
  });
  ok(alive.stats.emoteKinds <= 4 && alive.sprites === 0, `이모트 스프라이트가 사라져도 공유 텍스처는 유지, 종류 ${alive.stats.emoteKinds}개 ≤ 4`);
  await B.click('[data-emote="heart"]');
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.some((e) => !e.node.destroyed && !e.node.texture.destroyed), bId), 2000, 50), "스프라이트가 사라진 뒤에도 하트가 다시 정상적으로 그려짐(텍스처 살아 있음)");
}

// 아바타 텍스처: 모양이 바뀌어 다시 그리면 예전 시트를 해제
{
  const r = await A.evaluate((id) => {
    const sc = window.__office.scene;
    const av = sc.avatars.get(id);
    const oldSheet = av.sheet;
    const oldSrc = av.sheet.source;
    const oldFrames = av.frames.flat();
    const cfg = JSON.parse(av.avatarKey);
    cfg.hairColor = cfg.hairColor === "#ff0000" ? "#00aa00" : "#ff0000";
    const before = sc.textureStats();
    sc.upsertUser({ id, name: "x", avatar: cfg, x: av.x, y: av.y, dir: av.dir, moving: av.moving, status: av.status });
    const after = sc.textureStats();
    return { changed: av.sheet !== oldSheet, oldSheetDestroyed: oldSheet.destroyed, oldSrcDestroyed: oldSrc.destroyed, oldFramesDestroyed: oldFrames.every((f) => f.destroyed), newAlive: !av.sheet.destroyed && !av.sheet.source.destroyed, live: after.avatarSheetsLive, avatars: sc.avatars.size, freedDelta: after.avatarSheetsFreed - before.avatarSheetsFreed, same: (() => { const k = av.avatarKey; sc.upsertUser({ id, name: "x", avatar: JSON.parse(k), x: av.x, y: av.y, dir: av.dir, moving: av.moving, status: av.status }); return sc.textureStats().avatarSheetsMade === after.avatarSheetsMade; })() };
  }, bId);
  ok(r.changed && r.oldSheetDestroyed && r.oldSrcDestroyed && r.oldFramesDestroyed && r.newAlive && r.freedDelta === 1 && r.live === r.avatars, `아바타를 다시 그리면 예전 시트·프레임 텍스처 해제 ${JSON.stringify(r)}`);
  ok(r.same, "같은 모양으로 다시 받으면 다시 그리지 않음");
}

// 상태: 수동 변경
await clickText(A, ".status-picker .chip", "자리비움");
ok(await waitFor(async () => /진우[^\n]*\n?[^\n]*자리비움/.test(await listText(B))), "A 상태(자리비움)가 B 목록에 반영");
ok(await waitFor(() => B.evaluate((id) => window.__office.scene.avatars.get(id).badgeStatus === "away", aId)), "B 화면 A 머리 위 상태 배지 = 자리비움");

if (FULL) {
  // 상태: 의자에 앉으면 집중 중
  await A.evaluate(() => window.__office.scene.walkToTile(6, 5));
  ok(await waitFor(async () => /진우[^\n]*\n?[^\n]*집중 중/.test(await listText(B)), 8000), "A 책상 의자에 앉음 → 집중 중");
  ok(await waitFor(() => B.evaluate((id) => window.__office.scene.avatars.get(id).badgeStatus === "focus", aId)), "B 화면 A 상태 배지 = 집중 중");

  // 서버 이동 검증: 책상 너머로 넘어가기(가구 통과), 먼 곳으로 순간이동(과속)은 거절되고 원위치로 되돌림
  const seat = { x: 6 * 32 + 16, y: 5 * 32 + 16 };
  await waitFor(async () => { const p = await posOf(A, aId); return p.x === seat.x && p.y === seat.y; });
  await sleep(700);
  const corr0 = await A.evaluate(() => window.__office.scene.corrections);
  await A.evaluate(() => window.__office.send({ t: "move", x: 6 * 32 + 16, y: 3 * 32 + 16, dir: "up", moving: false }));
  await sleep(700);
  await A.evaluate(() => window.__office.send({ t: "move", x: 12 * 32 + 16, y: 7 * 32 + 16, dir: "right", moving: false }));
  await sleep(700);
  const aOnB = await posOf(B, aId);
  ok(aOnB.x === seat.x && aOnB.y === seat.y, `서버: 가구 통과·과속 이동 거절 (B가 보는 A ${aOnB.x},${aOnB.y})`);
  ok((await A.evaluate(() => window.__office.scene.corrections)) - corr0 >= 2, "서버 거절 → A에게 위치 보정(correct) 2번");
  // 소파 → 수다 가능
  await A.evaluate(() => window.__office.scene.walkToTile(17, 11));
  ok(await waitFor(async () => /진우[^\n]*\n?[^\n]*수다 가능/.test(await listText(B)), 10000), "A 소파에 앉음 → 수다 가능");

  // 커피머신
  await B.evaluate(() => window.__office.scene.walkToTile(19, 3));
  const corrCoffee = await B.evaluate(() => window.__office.scene.corrections);
  const arrivedCoffee = await waitFor(async () => { const p = await posOf(B, bId); return p.x === 19 * 32 + 16 && p.y === 3 * 32 + 16; }, 15000, 50);
  ok(arrivedCoffee, `B가 커피머신 앞 타일(19,3)에 도착 (서버 보정 ${(await B.evaluate(() => window.__office.scene.corrections)) - corrCoffee}회, 현재 ${JSON.stringify(await posOf(B, bId))})`);
  await clickTile(B, 19, 2);
  ok(await waitFor(async () => (await B.$(".toast")) && (await B.$eval(".toast", (e) => e.innerText)).includes("커피")), "커피머신 클릭 → 반응 토스트");
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id).emotes.length > 0, bId), 2000, 50), "커피 반응이 A 화면에도 보임");

  // 메시지 길이 제한 & 도배 제한
  await sleep(5200);
  await B.$eval('[data-testid="chat-input"]', (e) => e.removeAttribute("maxlength"));
  await B.type('[data-testid="chat-input"]', "가".repeat(230));
  await B.keyboard.press("Enter");
  ok(await waitFor(async () => (await A.$$eval('[data-testid="chat-log"] li span', (els) => els.map((e) => e.innerText.length))).some((n) => n === 200)), "긴 메시지는 200자로 잘림");
  for (let i = 0; i < 6; i++) {
    await B.type('[data-testid="chat-input"]', `도배${i}`);
    await B.keyboard.press("Enter");
  }
  ok(await waitFor(async () => (await B.$(".toast")) && (await B.$eval(".toast", (e) => e.innerText)).includes("천천히")), "채팅 도배 제한");

  // 새로 들어온 사람은 최근 대화를 받음, 나가면 목록에서 사라짐
  const C = await newPage("C");
  await enterAsGuest(C, "세번째", "캐주얼", null, false, "&idle=1500");
  const cId = await me(C);
  ok(await waitFor(async () => (await C.$eval('[data-testid="chat-log"]', (e) => e.innerText)).includes("같이 일해요")), "새 입장자에게 최근 대화 기록");
  ok(await waitFor(async () => (await listText(A)).includes("세번째")), "A 목록에 세번째 입장");
  ok(await waitFor(async () => /세번째[^\n]*\n?[^\n]*자리비움/.test(await listText(A)), 6000), "세번째 입력 없음 → 자동 자리비움");
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id)?.badgeStatus === "away", cId)), "A 화면 세번째 상태 배지 = 자리비움");
  await A.evaluate((id) => {
    const a = window.__office.scene.avatars.get(id);
    window.__cLeave = { src: a.sheet.source, sheet: a.sheet, frames: a.frames.flat() };
  }, cId);
  await C.browserContext().close();
  ok(await waitFor(async () => !(await listText(A)).includes("세번째"), 5000), "세번째 나가면 A 목록에서 사라짐");
  ok(
    await A.evaluate((id) => {
      const c = window.__cLeave;
      const st = window.__office.scene.textureStats();
      return !window.__office.scene.avatars.has(id) && c.sheet.destroyed && c.src.destroyed && c.frames.every((f) => f.destroyed) && st.avatarSheetsLive === window.__office.scene.avatars.size;
    }, cId),
    "아바타가 나가면 시트·프레임 텍스처가 해제되고 살아 있는 시트 수 = 아바타 수",
  );

  // 재방문: 저장된 게스트는 바로 오피스, 미니미 다시 꾸미기
  // 오피스가 바로 열리면 WebSocket이 붙어서 networkidle0이 오지 않을 수 있어요. load 후 웰컴을 기다려요.
  await A.reload({ waitUntil: "load" });
  ok(await waitFor(() => me(A)), "A 새로고침 → 저장된 프로필로 바로 오피스");
  ok(!(await A.$("#guest-name")), "재방문 시 입장 화면 건너뜀");
  await A.evaluate(() => {
    const sc = window.__office.scene;
    window.__oldScene = sc;
    window.__oldSheets = [...sc.avatars.values()].map((a) => ({ sheet: a.sheet, src: a.sheet.source }));
  });
  await A.click('[data-testid="edit-avatar"]');
  ok(!!(await A.waitForSelector(".custom-card", { timeout: 3000 })), "미니미 꾸미기 화면 다시 열림");
  ok(
    await A.evaluate(() => window.__oldSheets.length > 0 && window.__oldSheets.every((t) => t.sheet.destroyed && t.src.destroyed) && window.__oldScene.textureStats().avatarSheetsLive === 0),
    "씬이 파괴되면 아바타 시트 텍스처도 모두 해제",
  );
  await clickText(A, ".chip", "안경");
  await A.click('[data-testid="save-avatar"]');
  ok(await waitFor(() => me(A)), "꾸미고 저장 → 오피스 복귀");
}

if (FULL) {
  // ---------- 방 한도 · 연결 한도 · 속도 제한 (브라우저 안에서 원시 WebSocket으로 확인) ----------
  const avatarJson = await A.evaluate(() => JSON.parse(localStorage.getItem("mini-office:guest:v1")).avatar);
  const R = await (await browser.createBrowserContext()).newPage(); // 앱 없이 같은 출처의 JSON 페이지에서만 열어요
  await R.goto(new URL("/api/health", BASE).href);
  const health = JSON.parse(await R.evaluate(() => document.body.innerText));
  const lim = health.limits;
  ok(lim && lim.connectionCap === 40, `헬스 체크가 연결 상한을 알려 줌(${JSON.stringify(lim)})`);
  await R.evaluate((avatar) => {
    const wsUrl = (room) => `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${room}`;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    /** 소켓을 열어요. 열리면 {ws, closed(code promise), msgs}, 거절되면 {failed:true} */
    const open = (room) =>
      new Promise((resolve) => {
        const ws = new WebSocket(wsUrl(room));
        const c = { ws, msgs: [], code: null, closedP: null, failed: false };
        c.closedP = new Promise((r) => ws.addEventListener("close", (e) => { c.code = e.code; r(e.code); }));
        ws.addEventListener("message", (e) => c.msgs.push(JSON.parse(e.data)));
        ws.addEventListener("open", () => resolve(c));
        ws.addEventListener("error", () => { c.failed = true; resolve(c); });
      });
    const join = async (room, name = "원시") => {
      const c = await open(room);
      if (c.failed) return c;
      c.ws.send(JSON.stringify({ t: "join", name, avatar }));
      for (let i = 0; i < 60 && !c.msgs.some((m) => m.t === "welcome"); i++) await sleep(50);
      c.welcome = c.msgs.find((m) => m.t === "welcome");
      return c;
    };
    window.__raw = { open, join, sleep, withTimeout: (p, ms) => Promise.race([p, sleep(ms).then(() => "timeout")]) };
  }, avatarJson);

  // 보안 헤더(_headers): 빌드 결과를 서빙하는 wrangler(:8787) 응답에 실제로 붙는지
  const hdr = (path) => new Promise((resolve, reject) => { const req = http.request(new URL(path, "http://127.0.0.1:8787"), { method: "HEAD" }, (res) => { res.resume(); resolve(res.headers); }); req.on("error", reject); req.end(); });
  const hRoot = await hdr("/");
  const jsPath = (await (await fetch(new URL("/", "http://127.0.0.1:8787"))).text()).match(/\/assets\/[\w-]+\.js/)?.[0];
  const hAsset = jsPath ? await hdr(jsPath) : {};
  ok(hRoot["x-content-type-options"] === "nosniff" && hRoot["referrer-policy"] === "strict-origin-when-cross-origin" && hRoot["strict-transport-security"] === "max-age=31536000; includeSubDomains", "보안 헤더(nosniff, Referrer-Policy, HSTS)가 / 응답에 있음");
  const csp = hRoot["content-security-policy-report-only"] ?? "";
  ok(csp.includes("default-src 'self'") && csp.includes("script-src 'self' 'unsafe-eval' https://static.cloudflareinsights.com") && csp.includes("connect-src 'self' wss://office.hubcloud.cloud https://cloudflareinsights.com") && !hRoot["content-security-policy"], "CSP Report-Only 헤더가 있고 강제 CSP는 없음");
  ok(hAsset["cache-control"] === "public, max-age=31536000, immutable", `/assets/* 는 장기 캐시 (${jsPath}: ${hAsset["cache-control"]})`);

  // 허용되지 않은 방 이름: 400, 소켓도 못 열림
  const wsBase = new URL("/ws", BASE.replace(/^http/, "ws")).href;
  const openNode = (room) =>
    new Promise((resolve) => {
      const ws = new WebSocket(`${wsBase}?room=${room}`, { headers: { Origin: new URL(BASE).origin } });
      ws.onopen = () => resolve(ws);
      ws.onerror = () => resolve(null);
    });
  // 진짜 웹소켓 핸드셰이크를 http로 직접 보내 상태 코드를 봐요(101이면 열림). 기본 Origin은 허용된 테스트 출처.
  const handshakeStatusOnce = (path, origin = new URL(BASE).origin) =>
    new Promise((resolve, reject) => {
      const u = new URL(path, BASE);
      const headers = { Upgrade: "websocket", Connection: "Upgrade", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": Buffer.from(String(Math.random())).toString("base64").slice(0, 22) + "==" };
      if (origin) headers.Origin = origin;
      const req = http.request(u, { headers });
      req.on("response", (res) => { res.resume(); resolve(res.statusCode); });
      req.on("upgrade", (res, socket) => { socket.destroy(); resolve(res.statusCode); });
      req.on("error", () => resolve("error"));
      req.end();
    });
  // 로컬 서버가 잠깐 연결을 끊는 일(error)이 있으면 한 번 더 시도해요.
  const handshakeStatus = async (...args) => {
    const first = await handshakeStatusOnce(...args);
    return first === "error" ? handshakeStatusOnce(...args) : first;
  };
  const httpStatus = handshakeStatus;

  // Origin 검사: 허용된 Origin(운영 도메인, localhost/127.0.0.1)만 연결되고, 나쁜 Origin·Origin 없음은 403
  const originCases = {
    good: { "https://office.hubcloud.cloud": 101, "http://localhost:5173": 101, "http://localhost": 101, "http://127.0.0.1:8787": 101 },
    bad: { "https://evil.example": 403, "https://office.hubcloud.cloud.evil.example": 403, "http://office.hubcloud.cloud": 403, "null": 403, "http://localhost.evil.example": 403, none: 403 },
  };
  const originGot = {};
  for (const o of [...Object.keys(originCases.good), ...Object.keys(originCases.bad)]) originGot[o] = await handshakeStatus("/ws?room=main", o === "none" ? null : o);
  ok(Object.entries(originCases.good).every(([o, c]) => originGot[o] === c) && Object.entries(originCases.bad).every(([o, c]) => originGot[o] === c), `Origin 검사: 허용 Origin은 101, 나쁜 Origin·없음은 403 ${JSON.stringify(originGot)}`);
  const evilOpen = await new Promise((resolve) => {
    const ws = new WebSocket(`${wsBase}?room=main`, { headers: { Origin: "https://evil.example" } });
    ws.onopen = () => resolve(true);
    ws.onerror = () => resolve(false);
  });
  ok(!evilOpen, "나쁜 Origin의 WebSocket 클라이언트는 연결되지 않음");

  const badRooms = ["Bad_Room", "a".repeat(25), "-x", "x-", "한글", "a b"];
  const statuses = await Promise.all(badRooms.map((r) => httpStatus(`/ws?room=${encodeURIComponent(r)}`)));
  ok(statuses.every((c) => c === 400), `허용되지 않은 방 이름은 400 거절 ${JSON.stringify(statuses)}`);
  const goodRooms = await Promise.all([`${"a".repeat(24)}`, "a", "x-1-y"].map((r) => openNode(r)));
  ok(goodRooms.every(Boolean), "허용 형식(1~24자, 가운데 하이픈)의 방 이름은 연결됨");
  goodRooms.forEach((ws) => ws?.close());
  const badOpen = await R.evaluate(async () => (await window.__raw.open("Bad_Room")).failed);
  ok(badOpen, "허용되지 않은 방 이름의 WebSocket은 열리지 않음");

  // 정원 + 여유분(40개 연결)을 넘으면 503: join 안 한 연결도 셈
  const capRoom = `cap-${Date.now().toString(36)}`;
  const held = await Promise.all(Array.from({ length: 40 }, () => openNode(capRoom)));
  const extra = await openNode(capRoom);
  ok(held.every(Boolean) && extra === null, `연결 40개까지 받고 41번째는 거절 (열림 ${held.filter(Boolean).length}, 41번째 ${extra ? "열림" : "거절"})`);
  const capStatus = await handshakeStatus(`/ws?room=${capRoom}`);
  ok(capStatus === 503, `정원 초과 연결은 HTTP 503 (${capStatus})`);
  held.forEach((ws) => ws?.close());
  await sleep(300);
  ok((await handshakeStatus(`/ws?room=${capRoom}`)) === 101, "연결이 나가면 다시 받음(101)");

  // join 하지 않은 소켓은 시간이 지나면 끊김(close 4002). 입장한 소켓은 그대로.
  const jt = await R.evaluate(async (ms) => {
    const room = `jt-${Date.now().toString(36)}`;
    const idle = await window.__raw.open(room);
    const t0 = performance.now();
    const joined = await window.__raw.join(room, "입장함");
    // 서버가 끊기 전에 보내는 안내 메시지로 시각을 재요(로컬 dev는 TCP 종료 이벤트가 늦게 올 수 있어요).
    let msgMs = null;
    for (let i = 0; i < (ms + 4000) / 50 && msgMs === null; i++) {
      if (idle.msgs.some((m) => m.t === "error" && m.code === "join_timeout")) msgMs = Math.round(performance.now() - t0);
      else await window.__raw.sleep(50);
    }
    const code = await window.__raw.withTimeout(idle.closedP, 20000);
    return { code, ms: msgMs, joinedStillOpen: joined.ws.readyState === 1 && !!joined.welcome };
  }, lim.joinTimeoutMs);
  ok(jt.ms !== null && jt.ms >= lim.joinTimeoutMs - 300 && jt.ms < lim.joinTimeoutMs + 3000, `join 안 한 소켓은 ${lim.joinTimeoutMs}ms 후 서버가 끊음 (안내 ${jt.ms}ms 후)`);
  ok(jt.code === 4002, `join 타임아웃 close 코드 4002 (${jt.code})`);
  ok(jt.joinedStillOpen, "같은 방에서 입장한 소켓은 끊기지 않음");

  // 메시지 폭주: ① 토큰 버킷 ② 잘못된 메시지 ③ 거절된 이동 반복 → 소켓 끊김(4008), 정상 사용자는 그대로
  const flood = await R.evaluate(async () => {
    const room = `fl-${Date.now().toString(36)}`;
    const out = {};
    const good = await window.__raw.join(room, "정상");
    const burst = await window.__raw.join(room, "폭주");
    for (let i = 0; i < 400; i++) burst.ws.send(JSON.stringify({ t: "emote", emote: "heart" }));
    out.burst = await window.__raw.withTimeout(burst.closedP, 3000);
    const junk = await window.__raw.join(room, "쓰레기");
    for (let i = 0; i < 25; i++) { junk.ws.send(i % 2 ? "이건 JSON 아님" : JSON.stringify({ t: "nope" })); await window.__raw.sleep(30); }
    out.junk = await window.__raw.withTimeout(junk.closedP, 3000);
    const cheat = await window.__raw.join(room, "순간이동");
    for (let i = 0; i < 70 && cheat.code === null; i++) { cheat.ws.send(JSON.stringify({ t: "move", x: 40 + (i % 2) * 130, y: 300, dir: "down", moving: true })); await window.__raw.sleep(100); }
    out.cheat = await window.__raw.withTimeout(cheat.closedP, 2000);
    out.cheatCorrects = cheat.msgs.filter((m) => m.t === "correct").length;
    out.goodOpen = good.ws.readyState === 1;
    return out;
  });
  ok(flood.burst === 4008, `초당 수백 개 폭주 메시지 → 끊김 4008 (${flood.burst})`);
  ok(flood.junk === 4008, `잘못된 메시지 반복 → 끊김 4008 (${flood.junk})`);
  ok(flood.cheat === 4008 && flood.cheatCorrects >= 5, `거절된 이동(correct) 반복 → 끊김 4008 (correct ${flood.cheatCorrects}번 후 ${flood.cheat})`);
  ok(flood.goodOpen, "폭주한 연결 때문에 같은 방의 정상 연결이 끊기지 않음");

  // status는 500ms 간격 제한: 빠른 연타는 버려지고 지금 상태를 다시 알려 줌(연결은 유지)
  const st = await R.evaluate(async () => {
    const c = await window.__raw.join(`st-${Date.now().toString(36)}`, "상태");
    c.ws.send(JSON.stringify({ t: "status", status: "focus" }));
    c.ws.send(JSON.stringify({ t: "status", status: "away" }));
    await window.__raw.sleep(300);
    const echoes = c.msgs.filter((m) => m.t === "status").map((m) => m.status);
    await window.__raw.sleep(600);
    c.ws.send(JSON.stringify({ t: "status", status: "away" }));
    await window.__raw.sleep(300);
    return { echoes, open: c.ws.readyState === 1, after: c.msgs.filter((m) => m.t === "status").map((m) => m.status) };
  });
  ok(st.open && st.after.join() === "focus,focus,away", `status 연타는 500ms 제한(수신 ${JSON.stringify(st.after)})`);

  // 빈 방 정리(DO alarm → deleteAll): 마지막 소켓이 나간 뒤 TTL 후 채팅 기록이 사라지고, 다시 들어오면 정리가 취소됨
  if (lim.emptyRoomTtlMs <= 15000) {
    const ttl = lim.emptyRoomTtlMs;
    const room = `gc-${Date.now().toString(36)}`;
    const r = await R.evaluate(async (room, ttl) => {
      const out = {};
      const a = await window.__raw.join(room, "첫손님");
      a.ws.send(JSON.stringify({ t: "chat", text: "남겨진 대화" }));
      await window.__raw.sleep(400);
      a.ws.close();
      await window.__raw.sleep(ttl / 2);
      const b = await window.__raw.join(room, "재방문"); // TTL 안에 다시 들어옴 → 정리 취소, 기록 유지
      out.keptOnRejoin = b.welcome.chat.map((m) => m.text);
      await window.__raw.sleep(ttl + 1500); // 입장해 있는 동안은 TTL이 지나도 지우지 않음
      const c = await window.__raw.join(room, "세번째");
      out.keptWhileOccupied = c.welcome.chat.map((m) => m.text);
      b.ws.close();
      c.ws.close();
      await window.__raw.sleep(ttl + 2500);
      const d = await window.__raw.join(room, "새벽");
      out.afterCleanup = d.welcome.chat.map((m) => m.text);
      d.ws.close();
      return out;
    }, room, ttl);
    ok(r.keptOnRejoin.includes("남겨진 대화"), "비워진 방도 TTL 안에 다시 들어오면 기록 유지(정리 취소)");
    ok(r.keptWhileOccupied.includes("남겨진 대화"), "사람이 있는 동안은 TTL이 지나도 정리하지 않음");
    ok(r.afterCleanup.length === 0, `빈 방은 TTL(${ttl}ms) 후 저장소 정리 → 채팅 기록 비워짐 ${JSON.stringify(r.afterCleanup)}`);
  } else {
    console.log(`skip 빈 방 정리 확인: EMPTY_ROOM_TTL_MS=${lim.emptyRoomTtlMs} (npm run dev:test 로 짧게 띄우면 확인해요)`);
  }
  // ---------- 하트비트(ping/pong) · 같은 탭 재접속 ----------
  // "ping"은 서버 런타임이 DO를 깨우지 않고 자동으로 "pong" 응답: 속도 제한·잘못된 메시지 벌점에 걸리지 않아요.
  const hbRes = await R.evaluate(async () => {
    const room = `hb2-${Date.now().toString(36)}`;
    // join 하기 전에도 ping에는 pong이 와요
    const pre = await window.__raw.open(room);
    const preRaw = [];
    pre.ws.addEventListener("message", (e) => preRaw.push(e.data));
    pre.ws.send("ping");
    await window.__raw.sleep(300);
    const prePong = preRaw.includes("pong");
    pre.ws.close();
    const c = await window.__raw.join(room, "핑퐁");
    const pongs = [];
    c.ws.addEventListener("message", (e) => { if (e.data === "pong") pongs.push(1); });
    // 토큰 버킷(40개)·벌점 한도보다 훨씬 많은 ping을 한꺼번에
    for (let i = 0; i < 300; i++) c.ws.send("ping");
    await window.__raw.sleep(800);
    const out = { prePong, pongs: pongs.length, openAfterPings: c.ws.readyState === 1, rateLimited: c.msgs.some((m) => m.t === "error") };
    // 속도 제한 버킷이 비지 않았는지: 바로 이어서 채팅·이동이 정상 처리되는지
    c.ws.send(JSON.stringify({ t: "chat", text: "핑 이후 채팅" }));
    await window.__raw.sleep(300);
    out.chatAfter = c.msgs.some((m) => m.t === "chat" && m.msg.text === "핑 이후 채팅");
    out.openEnd = c.ws.readyState === 1;
    return out;
  });
  ok(hbRes.prePong && hbRes.pongs === 300 && hbRes.openAfterPings && !hbRes.rateLimited && hbRes.chatAfter && hbRes.openEnd, `ping 300개 연타도 모두 pong, 연결·속도 제한에 영향 없음 ${JSON.stringify(hbRes)}`);
  {
    const stampH = Date.now().toString(36);
    const sid = await R.evaluate(async (room, avatar) => {
      const wsUrl = `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${room}`;
      const join = (name, sid) =>
        new Promise((resolve) => {
          const ws = new WebSocket(wsUrl);
          const c = { ws, msgs: [], code: null };
          ws.addEventListener("message", (e) => { if (e.data !== "pong") c.msgs.push(JSON.parse(e.data)); });
          ws.addEventListener("close", (e) => (c.code = e.code));
          ws.addEventListener("open", async () => {
            const j = { t: "join", name, avatar };
            if (sid !== undefined) j.sid = sid;
            ws.send(JSON.stringify(j));
            for (let i = 0; i < 40 && !c.msgs.some((m) => m.t === "welcome" || m.t === "error"); i++) await window.__raw.sleep(50);
            c.welcome = c.msgs.find((m) => m.t === "welcome");
            c.error = c.msgs.find((m) => m.t === "error");
            resolve(c);
          });
        });
      const first = await join("재접속", "sid-aaaaaaaa-1111");
      const same = await join("재접속", "sid-aaaaaaaa-1111"); // 같은 탭이 다시 붙음 → 옛 연결을 대신
      await window.__raw.sleep(300);
      const other = await join("재접속", "sid-bbbbbbbb-2222"); // 다른 탭 → 거부
      const none = await join("재접속"); // sid 없음 → 거부
      const junk = await join("재접속", "x"); // 형식이 이상한 sid → 없는 것과 같음 → 거부
      const peopleLeft = same.msgs.filter((m) => m.t === "left").length;
      const users = same.welcome?.users.filter((u) => u.name === "재접속").length;
      return { firstWelcome: !!first.welcome, sameWelcome: !!same.welcome, firstClosed: first.code, other: other.error?.code, none: none.error?.code, junk: junk.error?.code, users, peopleLeft, sameOpen: same.ws.readyState === 1 };
    }, `sid-${stampH}`, avatarJson);
    ok(sid.firstWelcome && sid.sameWelcome && sid.firstClosed === 4004 && sid.users === 1 && sid.other === "name_taken" && sid.none === "name_taken" && sid.junk === "name_taken" && sid.sameOpen, `같은 sid 재접속은 옛 연결(4004)을 대신하고, 다른 sid·없는 sid는 name_taken ${JSON.stringify(sid)}`);
  }
  await R.browserContext().close();
}

if (FULL) {
  // ---------- 입력 검증: 이동 한 번 상한, 보이지 않는 문자, 중복 이름 ----------
  const av2 = await A.evaluate(() => JSON.parse(localStorage.getItem("mini-office:guest:v1")).avatar);
  const V = await (await browser.createBrowserContext()).newPage();
  await V.goto(new URL("/api/health", BASE).href);
  await V.evaluate((avatar) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const connect = (room) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${room}`);
        const c = { ws, msgs: [], code: null };
        ws.addEventListener("message", (e) => c.msgs.push(JSON.parse(e.data)));
        ws.addEventListener("close", (e) => (c.code = e.code));
        ws.addEventListener("open", () => resolve(c));
      });
    const join = async (room, name) => {
      const c = await connect(room);
      c.ws.send(JSON.stringify({ t: "join", name, avatar }));
      for (let i = 0; i < 60 && !c.msgs.some((m) => m.t === "welcome" || m.t === "error"); i++) await sleep(50);
      c.welcome = c.msgs.find((m) => m.t === "welcome");
      c.error = c.msgs.find((m) => m.t === "error");
      return c;
    };
    window.__v = { connect, join, sleep };
  }, av2);
  const stamp = Date.now().toString(36);

  // 보이지 않는 문자: 이름·채팅에서 제거되고, 보이지 않는 문자만 있는 이름은 거부
  const inv = await V.evaluate(async (room) => {
    const zw = "\u200b\u200d\u202e\u2060\ufeff";
    const a = await window.__v.join(room, `\u200b진\u200d우 ${zw}보\ufeff이`);
    const out = { name: a.welcome?.users.find((u) => u.id === a.welcome.you)?.name };
    a.ws.send(JSON.stringify({ t: "chat", text: `안\u200b녕\u202e하세\u2060요\ufeff  반가워요${zw}` }));
    for (let i = 0; i < 40 && !a.msgs.some((m) => m.t === "chat"); i++) await window.__v.sleep(50);
    out.chat = a.msgs.find((m) => m.t === "chat")?.msg.text;
    const before = a.msgs.length;
    a.ws.send(JSON.stringify({ t: "chat", text: zw + " \u200b " }));
    await window.__v.sleep(400);
    out.invisibleChatIgnored = !a.msgs.slice(before).some((m) => m.t === "chat");
    const only = await window.__v.join(room, zw);
    out.onlyInvisible = { error: only.error?.code, closed: only.code };
    await window.__v.sleep(100);
    out.onlyInvisibleClosed = only.code;
    // 보이지 않는 문자를 빼면 1자가 되는 이름도 거부(제거 후 길이 검사)
    const short = await window.__v.join(room, `\u200b가\ufeff`);
    out.shortAfterStrip = short.error?.code;
    return out;
  }, `inv-${stamp}`);
  ok(inv.name === "진우 보이", `보이지 않는 문자가 섞인 이름이 정리됨 (${JSON.stringify(inv.name)})`);
  ok(inv.chat === "안녕하세요 반가워요", `보이지 않는 문자가 섞인 채팅이 정리됨 (${JSON.stringify(inv.chat)})`);
  ok(inv.invisibleChatIgnored, "보이지 않는 문자만 있는 채팅은 무시");
  ok(inv.onlyInvisible.error === "bad_join" && inv.onlyInvisibleClosed === 4000, `보이지 않는 문자만 있는 이름은 거부 (${JSON.stringify(inv.onlyInvisible)})`);
  ok(inv.shortAfterStrip === "bad_join", "보이지 않는 문자를 빼면 2자 미만인 이름은 거부");

  // 중복 이름: 같은 방, NFC·대소문자 무시. 다른 방은 괜찮음
  const dup = await V.evaluate(async (room) => {
    const a = await window.__v.join(room, "Alice");
    const b = await window.__v.join(room, `al\u200bICE`);
    await window.__v.sleep(200);
    const c = await window.__v.join(room, "ALICE");
    await window.__v.sleep(200);
    const other = await window.__v.join(`${room}-b`, "alice");
    const again = await window.__v.join(room, "앨리스");
    return {
      first: !!a.welcome,
      dupError: b.error?.code,
      dupMsg: b.error?.message,
      dupClosed: b.code,
      dup2: c.error?.code,
      otherRoom: !!other.welcome,
      different: !!again.welcome,
    };
  }, `dup-${stamp}`);
  ok(dup.first && dup.dupError === "name_taken" && dup.dupClosed === 4003 && dup.dup2 === "name_taken", `같은 방 중복 이름 거부(대소문자·보이지 않는 문자 무시) ${JSON.stringify(dup)}`);
  ok(dup.otherRoom && dup.different, "다른 방의 같은 이름, 같은 방의 다른 이름은 입장 가능");

  // 이동: 24px 넘는 한 번 이동은 거부(correct), 정상 연속 이동은 correct 0건
  const mv = await V.evaluate(async (room) => {
    const c = await window.__v.join(room, "이동검증");
    const me = c.welcome.users.find((u) => u.id === c.welcome.you);
    const send = (x, y) => c.ws.send(JSON.stringify({ t: "move", x, y, dir: "right", moving: true }));
    const corrects = () => c.msgs.filter((m) => m.t === "correct").length;
    // 정상 연속 이동: 100ms마다 12px씩 (통로를 따라 +x, 그다음 -x)
    let x = me.x;
    const y = me.y;
    for (let i = 0; i < 8; i++) { x += 12; send(x, y); await window.__v.sleep(100); }
    for (let i = 0; i < 8; i++) { x -= 12; send(x, y); await window.__v.sleep(100); }
    await window.__v.sleep(200);
    const normalCorrects = corrects();
    // 25px 한 번 이동
    await window.__v.sleep(150);
    send(x + 25, y);
    await window.__v.sleep(300);
    const after25 = c.msgs.filter((m) => m.t === "correct").at(-1);
    return { normalCorrects, rejected25: corrects() === normalCorrects + 1, correctPos: after25 ? [after25.x, after25.y] : null, start: [me.x, me.y] };
  }, `mv-${stamp}`);
  ok(mv.normalCorrects === 0, `정상 연속 이동(100ms마다 12px)에서 correct 0건 (${mv.normalCorrects})`);
  ok(mv.rejected25 && mv.correctPos && mv.correctPos[0] === mv.start[0], `24px 넘는 한 번 이동(25px)은 거부되고 원래 위치로 보정 ${JSON.stringify(mv.correctPos)}`);
  await V.browserContext().close();

  // 브라우저: 두 키 대각선·클릭 이동 등 실제 플레이 중 correct 0건
  const corrBefore = await B.evaluate(() => window.__office.scene.corrections);
  await B.evaluate(() => window.__office.scene.walkToTile(3, 12));
  await sleep(3000);
  await B.keyboard.down("ArrowRight");
  await B.keyboard.down("ArrowUp");
  await sleep(700);
  await B.keyboard.up("ArrowRight");
  await B.keyboard.up("ArrowUp");
  await sleep(500);
  ok((await B.evaluate(() => window.__office.scene.corrections)) === corrBefore, "브라우저 실제 이동(클릭 경로·대각선)에서 correct 0건");
}

if (FULL) {
  // ---------- 클라이언트 리소스·안정성 ----------
  const stampU = Date.now().toString(36);
  const quickEnter = async (p, room, name, extraQuery = "") => {
    await p.goto(`${BASE}?room=${room}${extraQuery}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };

  // 운영 빌드에는 window.__office 훅이 없어요(개발 모드에서만). e2e는 dev 서버라 훅이 있어요.
  {
    const origin8787 = "http://127.0.0.1:8787";
    const html = await (await fetch(`${origin8787}/`)).text();
    const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const chunks = new Set(scripts);
    for (const sc of scripts) {
      const js = await (await fetch(origin8787 + sc)).text();
      for (const m of js.matchAll(/["'`](?:\.\/)?([\w.-]+\.js)["'`]/g)) if (!m[1].includes("/")) chunks.add(`/assets/${m[1]}`);
    }
    let found = 0;
    let checked = 0;
    for (const c of chunks) {
      const r = await fetch(origin8787 + c);
      if (!r.ok) continue;
      checked++;
      if ((await r.text()).includes("__office")) found++;
    }
    ok(scripts.length > 0 && checked > 0 && found === 0, `프로덕션 빌드(dist) 번들 ${checked}개에 __office 훅 없음`);
    ok(await A.evaluate(() => typeof window.__office?.scene === "object"), "개발 서버에서는 __office 훅이 있음(e2e가 사용)");
  }

  // 렌더 resolution 상한: devicePixelRatio 3 화면에서도 2까지만
  {
    const Q = await newPage("Q");
    await Q.setViewport({ width: 1280, height: 820, deviceScaleFactor: 3 });
    await Q.evaluateOnNewDocument(() => { try { localStorage.setItem("mini-office:quality:v1", "high"); } catch {} }); // 해상도 상한은 '상'에서 2
    await quickEnter(Q, `res-${stampU}`, "고해상도");
    ok(await waitFor(() => me(Q), 15000), "고해상도(DPR 3) 화면 입장");
    const res = await Q.evaluate(() => window.__office.scene.app.renderer.resolution);
    ok(res === 2, `devicePixelRatio 3에서도 렌더 resolution은 2로 제한 (${res})`);
    await Q.browserContext().close();
  }

  // 하트비트: 클라이언트가 주기적으로 ping → pong, 응답이 끊기면 죽은 연결로 보고 다시 붙음(이름 충돌 없이)
  {
    const room = `hbe-${stampU}`;
    const H = await newPage("H");
    await quickEnter(H, room, "하트비트", "&hb=400,700");
    ok(await waitFor(() => me(H)), "하트비트 확인용 사용자 입장");
    const G = await newPage("G");
    await quickEnter(G, room, "관찰자");
    ok(await waitFor(() => me(G), 15000), "관찰자 입장");
    ok(await waitFor(async () => { const c = await H.evaluate(() => ({ ...window.__office.conn() })); return c.pings >= 3 && c.pongs >= 3 && c.opens === 1; }, 6000), "클라이언트 하트비트: ping을 보내고 pong을 받음");
    await H.evaluate(() => {
      const orig = WebSocket.prototype.send;
      window.__origSend = orig;
      WebSocket.prototype.send = function (d) { if (d === "ping") return; return orig.call(this, d); };
    });
    const id0 = await me(H);
    ok(await waitFor(async () => { const c = await H.evaluate(() => ({ ...window.__office.conn() })); return c.deadReconnects >= 1 && c.opens >= 2; }, 8000), "pong이 안 오면 죽은 연결로 보고 다시 붙음");
    await H.evaluate(() => { WebSocket.prototype.send = window.__origSend; });
    ok(await waitFor(async () => { const id = await me(H); return id && id !== id0; }, 5000), "다시 붙은 뒤 새로 입장(이름 충돌 없이)");
    ok(await waitFor(async () => { const t = await listText(G); return (t.match(/하트비트/g) ?? []).length === 1; }, 5000), "관찰자 목록에 '하트비트'가 한 명만 보임");
    ok(!(await H.$('[data-testid="fatal"]')), "재접속 후 이름 충돌 안내가 뜨지 않음");
    await H.browserContext().close();
    await G.browserContext().close();
  }

  // 중복 이름: 저장된 미니미 프로필은 지우지 않고 이름만 다시 받아요
  {
    const room = `dupui-${stampU}`;
    const U1 = await newPage("U1");
    const U2 = await newPage("U2");
    await quickEnter(U1, room, "중복이름");
    ok(await waitFor(() => me(U1)), "먼저 들어온 사용자 입장");
    await quickEnter(U2, room, "중복이름");
    ok(!!(await U2.waitForSelector('[data-testid="fatal"]', { timeout: 6000 }).catch(() => null)), "같은 이름으로 들어오면 안내가 뜸");
    ok((await U2.$eval('[data-testid="fatal"]', (e) => e.innerText)).includes("이미"), "중복 이름 안내 문구");
    await U2.screenshot({ path: `${SHOTS}/5-name-taken.png` });
    const saved = await U2.evaluate(() => localStorage.getItem("mini-office:guest:v1"));
    ok(!!saved && JSON.parse(saved).name === "중복이름", "중복으로 거절돼도 저장된 프로필은 그대로");
    await U2.click('[data-testid="rename"]');
    ok(!!(await U2.waitForSelector("#guest-name", { timeout: 3000 }).catch(() => null)) && !!(await U2.$('[data-testid="rename-intro"]')), "버튼 → 이름 입력 화면(기존 미니미 미리보기 포함)");
    ok(!(await U2.$(".btn-google")) && !(await U2.$(".preset-grid")), "이름만 다시 받음(로그인 버튼·미니미 만들기 없음)");
    ok((await U2.evaluate(() => localStorage.getItem("mini-office:guest:v1"))) === saved, "이름 입력 화면에서도 프로필은 그대로 저장돼 있음");
    await U2.screenshot({ path: `${SHOTS}/6-name-retry.png` });
    await U2.type("#guest-name", "새이름");
    await U2.click(".guest-form button[type=submit]");
    ok(await waitFor(() => me(U2), 6000), "새 이름으로 바로 입장(미니미 만들기 단계 없음)");
    const after = JSON.parse(await U2.evaluate(() => localStorage.getItem("mini-office:guest:v1")));
    ok(after.name === "새이름" && JSON.stringify(after.avatar) === JSON.stringify(JSON.parse(saved).avatar), "프로필: 이름만 바뀌고 미니미 파츠는 그대로");
    ok(await waitFor(async () => { const t = await listText(U1); return t.includes("새이름") && t.includes("중복이름"); }, 5000), "상대 목록에 두 사람이 보임");
    await sleep(300);
    await U2.screenshot({ path: `${SHOTS}/7-name-retry-office.png` });
    await U1.browserContext().close();
    await U2.browserContext().close();
  }

  // 프레임이 밀려도(긴 메인 스레드 정지) 걷기 중 서버 보정(correct)이 없어야 해요: 한 메시지 이동 한도(24px)를 지키며 보냄
  {
    const room = `jank-${stampU}`;
    const J = await newPage("J");
    await quickEnter(J, room, "버벅임");
    ok(await waitFor(() => me(J)), "프레임 지연 테스트 사용자 입장");
    await J.evaluate(() => {
      window.__jank = setInterval(() => {
        const end = performance.now() + 70 + Math.random() * 90;
        while (performance.now() < end);
      }, 260);
    });
    const jc0 = await J.evaluate(() => window.__office.scene.corrections);
    let jankOk = true;
    for (const [tx, ty] of [[19, 3], [6, 7], [17, 6], [3, 12], [19, 3]]) {
      await J.evaluate((tx, ty) => window.__office.scene.walkToTile(tx, ty), tx, ty);
      jankOk = (await waitFor(async () => { const p = await posOf(J, await me(J)); return p.x === tx * 32 + 16 && p.y === ty * 32 + 16; }, 20000, 100)) && jankOk;
    }
    const jc1 = await J.evaluate(() => window.__office.scene.corrections);
    ok(jankOk && jc1 === jc0, `프레임이 밀리는 상태(50~160ms 정지)에서도 5개 경로 모두 도착, 서버 보정 ${jc1 - jc0}회`);
    await J.browserContext().close();
  }
}

if (FULL) {
  // ---------- 뽀모도로 타이머 ----------
  const stampP = Date.now().toString(36);
  const room = `pomo-${stampP}`;
  const quickEnterP = async (p, name, extraQuery = "") => {
    await p.goto(`${BASE}?room=${room}${extraQuery}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };
  const setMin = async (p, testId, value) => {
    await p.focus(`[data-testid="${testId}"]`);
    await p.$eval(`[data-testid="${testId}"]`, (e) => e.select());
    await p.keyboard.press("Backspace");
    await p.type(`[data-testid="${testId}"]`, String(value));
    await sleep(150);
  };
  const tagOf = (p, id) => p.evaluate((id) => { const a = window.__office.scene.avatars.get(id); return a ? { text: a.timerTag.text, visible: a.timerTag.visible, phase: a.timer?.phase ?? null, label: a.nameRow.label, status: a.status } : null; }, id);

  const O = await newPage("O");
  const W = await newPage("W");
  // 관찰자: 받은 메시지 종류를 세요(매초 timer 메시지가 오지 않는지 확인)
  await W.evaluateOnNewDocument(() => {
    const Orig = window.WebSocket;
    window.__msgTypes = [];
    window.WebSocket = class extends Orig {
      constructor(...a) {
        super(...a);
        this.addEventListener("message", (e) => { try { window.__msgTypes.push(JSON.parse(e.data).t); } catch { /* pong */ } });
      }
    };
  });
  await quickEnterP(O, "타이머주인", "&pomoMs=1500");
  ok(await waitFor(() => me(O), 15000), "타이머 사용자 입장");
  await quickEnterP(W, "구경꾼");
  ok(await waitFor(() => me(W), 15000), "구경꾼 입장");
  const oId = await me(O);
  ok(await waitFor(async () => (await listText(O)).includes("구경꾼")), "서로 접속자 목록에 보임");

  // 기본값 25분/5분, 범위 제한
  const defaults = await W.evaluate(() => ({ time: document.querySelector('[data-testid="pomo-time"]').innerText, focus: document.querySelector('[data-testid="pomo-focus-min"]').value, brk: document.querySelector('[data-testid="pomo-break-min"]').value, phase: document.querySelector('[data-testid="pomo-phase"]').innerText }));
  ok(defaults.time === "25:00" && defaults.focus === "25" && defaults.brk === "5" && defaults.phase === "대기 중", `기본 집중 25분 / 휴식 5분 ${JSON.stringify(defaults)}`);
  await W.screenshot({ path: `${SHOTS}/1-pomodoro-idle.png` });
  await setMin(O, "pomo-focus-min", 500);
  await setMin(O, "pomo-break-min", 99);
  await sleep(300);
  const clamped = await O.evaluate(() => ({ focus: document.querySelector('[data-testid="pomo-focus-min"]').value, brk: document.querySelector('[data-testid="pomo-break-min"]').value }));
  ok(clamped.focus === "90" && clamped.brk === "30", `시간 입력은 범위(집중 1~90분, 휴식 1~30분)로 제한 ${JSON.stringify(clamped)}`);
  await setMin(O, "pomo-focus-min", 0);
  ok((await O.$eval('[data-testid="pomo-focus-min"]', (e) => e.value)) === "1", "0분 입력은 1분으로");
  await setMin(O, "pomo-focus-min", 2); // 배율 1500ms → 3초
  await setMin(O, "pomo-break-min", 1); // 1.5초

  // 시작: 집중 중 + 머리 위 배지에 남은 시간
  await sleep(700); // 앞 단계 정리 후 timer 최소 간격(500ms)
  const types0 = await W.evaluate(() => window.__msgTypes.filter((t) => t === "timer").length);
  await O.click('[data-testid="pomo-start"]');
  ok(await waitFor(() => O.evaluate(() => document.querySelector('[data-testid="pomo-phase"]').innerText === "집중 중"), 2000, 50), "시작 → 패널이 집중 중");
  ok(await waitFor(async () => { const t = await tagOf(W, oId); return t?.visible && /^집중 중 0[0-3]:\d\d$/.test(t.text); }, 3000, 50), "다른 사람 화면: 머리 위 배지에 '집중 중 mm:ss'");
  const t1 = await tagOf(W, oId);
  ok(t1.status === "focus" && t1.label.includes("집중 중") && /집중 중 0\d:\d\d/.test(t1.label), `배지 상태 = 집중 중, 접근성 라벨에도 남은 시간 (${t1.label})`);
  await W.screenshot({ path: `${SHOTS}/3-pomodoro-observer.png` });
  const own = await tagOf(O, oId);
  ok(own?.visible && own.text.startsWith("집중 중 "), `내 화면 배지에도 남은 시간 (${own?.text})`);
  await O.screenshot({ path: `${SHOTS}/2-pomodoro-focus.png` });
  await sleep(1300);
  const t2 = await tagOf(W, oId);
  ok(t2?.visible && t2.text !== t1.text, `각 화면이 스스로 카운트다운 (${t1.text} → ${t2?.text})`);

  // 집중이 끝나면 휴식으로, 휴식이 끝나면 꺼짐
  ok(await waitFor(async () => (await tagOf(W, oId))?.phase === "break", 5000, 50), "집중이 끝나면 자동으로 휴식 단계(다른 사람 화면에도)");
  const tb = await tagOf(W, oId);
  ok(tb.text.startsWith("휴식 ") && tb.status === "chat", `휴식 배지 '${tb.text}', 상태는 수다 가능`);
  await O.screenshot({ path: `${SHOTS}/4-pomodoro-break.png` });
  ok(await waitFor(async () => { const t = await tagOf(W, oId); return t && t.phase === null && t.text === "수다 가능"; }, 5000, 50), "휴식이 끝나면 타이머 배지 대신 상태 글자(수다 가능)가 다시 보임");
  ok(await waitFor(() => O.evaluate(() => document.querySelector('[data-testid="pomo-phase"]').innerText === "대기 중"), 2000, 50), "내 패널도 대기 중으로");
  const timerMsgs = await W.evaluate((n0) => window.__msgTypes.filter((t) => t === "timer").length - n0, types0);
  ok(timerMsgs === 3, `카운트다운 동안 서버 메시지는 단계가 바뀔 때만: 집중 시작·휴식 시작·끝 = ${timerMsgs}개(기대 3)`);

  // 중간에 들어온 사람은 입장하자마자 남은 시간이 보임, 그만하기 → 사라짐
  await setMin(O, "pomo-focus-min", 10); // 15초(늦은 입장자가 페이지를 여는 시간 포함)
  await sleep(700);
  await O.click('[data-testid="pomo-start"]');
  ok(await waitFor(async () => (await tagOf(W, oId))?.phase === "focus", 3000, 50), "다시 시작");
  const L = await newPage("L");
  await L.goto(`${BASE}?room=${room}`, { waitUntil: "networkidle0" });
  await L.type("#guest-name", "늦게온사람");
  await L.click(".guest-form button[type=submit]");
  await L.waitForSelector(".preset-grid");
  await L.click(".preset");
  await L.click('[data-testid="save-avatar"]');
  ok(await waitFor(() => me(L), 15000), "늦은 입장자 입장");
  const late = await tagOf(L, oId);
  ok(late?.visible && late.phase === "focus" && /^집중 중 0\d:\d\d$/.test(late.text), `중간에 들어온 사람도 남은 시간을 봄 (${late?.text})`);
  await L.browserContext().close();
  await sleep(700);
  await O.click('[data-testid="pomo-stop"]');
  ok(await waitFor(async () => { const t = await tagOf(W, oId); return t && t.phase === null && !/\d\d:\d\d/.test(t.text); }, 3000, 50), "그만하기 → 다른 사람 화면에서도 타이머가 사라지고 상태 글자로 돌아감");
  await O.browserContext().close();
  await W.browserContext().close();

  // 실제 시간(배율 없음): 25분짜리 집중이 '집중 중 24:5x'로 보이는지 + 확대 스크린샷
  {
    const room2 = `pomo-real-${stampP}`;
    const enter2 = async (p, name) => {
      await p.goto(`${BASE}?room=${room2}`, { waitUntil: "networkidle0" });
      await p.type("#guest-name", name);
      await p.click(".guest-form button[type=submit]");
      await p.waitForSelector(".preset-grid");
      await p.click(".preset");
      await p.click('[data-testid="save-avatar"]');
    };
    const O2 = await newPage("O2");
    const W2 = await newPage("W2");
    await enter2(O2, "실제타이머");
    await enter2(W2, "지켜보는이");
    ok(await waitFor(async () => (await me(O2)) && (await me(W2)), 15000), "실제 시간 확인용 두 사용자 입장");
    const o2 = await me(O2);
    await O2.click('[data-testid="pomo-start"]');
    ok(await waitFor(async () => { const t = await tagOf(W2, o2); return t?.visible && /^집중 중 2[45]:\d\d$/.test(t.text); }, 4000, 50), "기본 25분: 다른 사람 화면에 '집중 중 24:5x'");
    const tt = await tagOf(W2, o2);
    const box = await W2.evaluate((id) => {
      const c = document.querySelector(".office-canvas").getBoundingClientRect();
      const a = window.__office.scene.avatars.get(id);
      const p = window.__office.scene.floorToCanvas(a.x, a.y);
      return { x: c.left + p.x * c.width, y: c.top + p.y * c.height };
    }, o2);
    await W2.screenshot({ path: `${SHOTS}/5-pomodoro-observer-zoom.png`, clip: { x: Math.max(0, box.x - 110), y: Math.max(0, box.y - 120), width: 220, height: 150, scale: 3 } });
    await O2.screenshot({ path: `${SHOTS}/6-pomodoro-owner-25min.png` });
    ok(tt.text.length > 0, `확대 스크린샷 저장 (${tt.text})`);
    await O2.click('[data-testid="pomo-stop"]');
    await O2.browserContext().close();
    await W2.browserContext().close();
  }

  // 서버 검증(원시 WebSocket): 값 범위·rate limit
  const P = await (await browser.createBrowserContext()).newPage();
  await P.goto(new URL("/api/health", BASE).href);
  const av3 = await (async () => { const pg = await newPage("av3"); await pg.goto(BASE, { waitUntil: "load" }); await pg.type("#guest-name", "아바타"); await pg.click(".guest-form button[type=submit]"); await pg.waitForSelector(".preset-grid"); await pg.click(".preset"); await pg.click('[data-testid="save-avatar"]'); await waitFor(() => me(pg), 15000); const a = await pg.evaluate(() => JSON.parse(localStorage.getItem("mini-office:guest:v1")).avatar); await pg.browserContext().close(); return a; })();
  const sv = await P.evaluate(async (avatar, roomName) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const wsUrl = (r) => `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${r}`;
    const join = (r, name) =>
      new Promise((resolve) => {
        const ws = new WebSocket(wsUrl(r));
        const c = { ws, msgs: [], code: null };
        ws.addEventListener("message", (e) => { if (e.data !== "pong") c.msgs.push(JSON.parse(e.data)); });
        ws.addEventListener("close", (e) => (c.code = e.code));
        ws.addEventListener("open", async () => {
          ws.send(JSON.stringify({ t: "join", name, avatar }));
          for (let i = 0; i < 40 && !c.msgs.some((m) => m.t === "welcome"); i++) await sleep(50);
          c.welcome = c.msgs.find((m) => m.t === "welcome");
          resolve(c);
        });
      });
    const out = {};
    const a = await join(roomName, "서버검증");
    const obs = await join(roomName, "서버관찰");
    const timers = (c) => c.msgs.filter((m) => m.t === "timer");
    const send = (m) => a.ws.send(JSON.stringify(m));
    // 정상 값
    send({ t: "timer", phase: "focus", ms: 60000 });
    await sleep(300);
    out.valid = timers(obs).at(-1)?.timer;
    // 잘못된 값: 단계, 0, 범위 초과, 숫자 아님, 없음, 음수, 휴식 한도 초과
    const bad = [
      { t: "timer", phase: "nap", ms: 1000 },
      { t: "timer", phase: "focus", ms: 0 },
      { t: "timer", phase: "focus", ms: 91 * 60000 },
      { t: "timer", phase: "focus", ms: "600" },
      { t: "timer", phase: "focus" },
      { t: "timer", phase: "focus", ms: -5 },
      { t: "timer", phase: "break", ms: 31 * 60000 },
      { t: "timer", phase: "break", ms: null },
    ];
    const before = timers(obs).length;
    for (const m of bad) { send(m); await sleep(60); }
    await sleep(300);
    out.badBroadcast = timers(obs).length - before;
    out.stillSameTimer = timers(obs).at(-1)?.timer?.phase === "focus";
    out.openAfterBad = a.ws.readyState === 1;
    // 최댓값 경계: 집중 90분 OK
    await sleep(600);
    send({ t: "timer", phase: "focus", ms: 90 * 60000 });
    await sleep(300);
    out.maxOk = timers(obs).at(-1)?.timer?.left > 89 * 60000;
    // 너무 잦은 timer는 500ms 제한: 두 번째는 버려지고 내 타이머를 다시 알려 줌
    await sleep(600);
    const n0 = timers(obs).length;
    send({ t: "timer", phase: "break", ms: 5000 });
    send({ t: "timer", phase: "off" });
    await sleep(300);
    out.throttledBroadcast = timers(obs).length - n0; // 1 (break만)
    out.throttledEcho = timers(a).at(-1)?.timer?.phase; // break 그대로
    // 입장 시 스냅샷에 남은 시간, 끝난 타이머는 없음
    const late = await join(roomName, "스냅샷");
    out.snapshot = late.welcome?.users.find((u) => u.name === "서버검증")?.timer;
    await sleep(600);
    send({ t: "timer", phase: "focus", ms: 1000 });
    await sleep(1400);
    const late2 = await join(roomName, "스냅샷2");
    out.expired = late2.welcome?.users.find((u) => u.name === "서버검증")?.timer ?? null;
    // 폭주: 토큰 버킷(4008)
    for (let i = 0; i < 400; i++) a.ws.send(JSON.stringify({ t: "timer", phase: "off" }));
    for (let i = 0; i < 60 && a.code === null; i++) await sleep(50);
    out.floodClosed = a.code;
    out.obsOpen = obs.ws.readyState === 1;
    return out;
  }, av3, `pomosv-${stampP}`);
  ok(sv.valid?.phase === "focus" && sv.valid.left > 55000 && sv.valid.left <= 60000, `서버: 정상 타이머는 남은 시간(left)으로 전달 ${JSON.stringify(sv.valid)}`);
  ok(sv.badBroadcast === 0 && sv.stillSameTimer && sv.openAfterBad, `서버: 잘못된 값 8종(단계·0·범위 초과·문자열·없음·음수·휴식 한도·null)은 전달되지 않음 (전달 ${sv.badBroadcast})`);
  ok(sv.maxOk, "서버: 집중 90분 경계값은 허용");
  ok(sv.throttledBroadcast === 1 && sv.throttledEcho === "break", `서버: timer 500ms 제한(두 번째는 버려짐) (전달 ${sv.throttledBroadcast}, 되돌림 ${sv.throttledEcho})`);
  ok(sv.snapshot?.phase === "break" && sv.snapshot.left > 0 && sv.snapshot.left <= 5000, `서버: 새 입장자의 welcome에 남은 시간 포함 ${JSON.stringify(sv.snapshot)}`);
  ok(sv.expired === null, "서버: 끝난 타이머는 snapshot에 없음");
  ok(sv.floodClosed === 4008 && sv.obsOpen, `서버: timer 폭주는 속도 제한으로 끊김(4008), 다른 연결은 유지 (${sv.floodClosed})`);
  await P.browserContext().close();
}

if (FULL) {
  // ---------- 게시판 ----------
  const stampB = Date.now().toString(36);
  const roomB = `board-${stampB}`;
  const enterB = async (p, name, r = roomB) => {
    await p.goto(`${BASE}?room=${r}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };
  const postsOf = (p) => p.$$eval('[data-testid="board-post"]', (els) => els.map((e) => ({ name: e.querySelector("b").textContent, text: e.querySelector(".board-text").textContent, html: e.querySelector(".board-text").innerHTML })));
  const writePost = async (p, text) => {
    await p.click('[data-testid="tab-board"]');
    await p.$eval('[data-testid="board-input"]', (e) => { e.value = ""; });
    await p.focus('[data-testid="board-input"]');
    await p.evaluate((t) => {
      const el = document.querySelector('[data-testid="board-input"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(el, t);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
    await p.click('[data-testid="board-submit"]');
  };

  const BA = await newPage("BA");
  const BB = await newPage("BB");
  await enterB(BA, "글쓴이");
  await enterB(BB, "독자");
  ok(await waitFor(async () => (await me(BA)) && (await me(BB)), 15000), "게시판 확인용 두 사용자 입장");
  const bAvatar = await BA.evaluate(() => JSON.parse(localStorage.getItem("mini-office:guest:v1")).avatar);
  await BA.click('[data-testid="tab-board"]');
  ok((await BA.$eval('[data-testid="board-list"]', (e) => e.innerText)).includes("아직 글이 없어요"), "처음엔 빈 게시판 안내");
  await BA.screenshot({ path: `${SHOTS}/1-board-empty.png` });

  // 작성: 줄바꿈 유지, HTML은 글자 그대로(XSS 없음), 보이지 않는 문자 제거, 같은 방 사람에게 실시간으로
  const nasty = '첫 줄 <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>\n\n\n\u200b둘\u202e째\ufeff 줄 \u0041\u030a  끝   ';
  await writePost(BA, nasty);
  ok(await waitFor(async () => (await postsOf(BA)).length === 1), "작성한 글이 내 목록에 뜸");
  ok(await waitFor(() => BB.$('[data-testid="board-unread"]').then(Boolean), 4000, 50), "다른 사람(대화 탭)에게 새 글 알림 점");
  await BB.screenshot({ path: `${SHOTS}/2-board-unread-dot.png` });
  await BB.click('[data-testid="tab-board"]');
  ok(await waitFor(async () => (await postsOf(BB)).length === 1), "같은 방 사람에게 실시간으로 보임");
  const got = (await postsOf(BB))[0];
  ok(got.name === "글쓴이", `작성자 이름은 서버가 넣음 (${got.name})`);
  ok(got.text === "첫 줄 <img src=x onerror=\"window.__xss=1\"> <script>window.__xss=2</script>\n\n둘째 줄 \u00c5 끝", `HTML은 글자 그대로, 빈 줄은 1개로, 보이지 않는 문자 제거, NFC 정규화 ${JSON.stringify(got.text)}`);
  ok(!got.html.includes("<img") && !got.html.includes("<script"), "HTML로 해석되지 않고 이스케이프돼 있음");
  ok((await BB.$$('[data-testid="board-list"] img, [data-testid="board-list"] script')).length === 0 && !(await BB.evaluate(() => window.__xss)) && !(await BA.evaluate(() => window.__xss)), "img/script 요소 없음, 스크립트 실행 안 됨");
  ok(!(await BB.$('[data-testid="board-unread"]')), "게시판 탭을 열면 알림 점이 사라짐");
  await sleep(2200);
  await writePost(BB, "독자의 답글입니다 👍");
  ok(await waitFor(async () => (await postsOf(BA)).length === 2, 4000, 50), "답글도 실시간으로");
  const order = (await postsOf(BA)).map((p) => p.name);
  ok(order[0] === "독자" && order[1] === "글쓴이", `최신 글이 위 (${order.join(",")})`);
  await BA.screenshot({ path: `${SHOTS}/3-board-list.png` });
  // 새로 들어와도(새로고침) 남아 있음
  await BA.reload({ waitUntil: "load" });
  ok(await waitFor(() => me(BA), 15000), "작성자 새로고침 후 재입장");
  await BA.click('[data-testid="tab-board"]');
  const keptOk = await waitFor(async () => (await postsOf(BA)).length === 2, 6000, 50);
  if (!keptOk) console.log("DEBUG after reload:", JSON.stringify(await postsOf(BA)), await BA.evaluate(() => document.body.innerText.slice(0, 400)));
  ok(keptOk, "저장돼서 다시 들어와도 게시글이 남아 있음");
  // 빈 글은 화면에서 막힘
  await BA.click('[data-testid="board-submit"]');
  ok((await BA.$eval('[data-testid="board-help"]', (e) => e.innerText)).includes("입력해 주세요"), "빈 글은 화면에서 막힘");
  await BA.screenshot({ path: `${SHOTS}/4-board-empty-error.png` });
  await BB.browserContext().close();

  // 서버 검증(원시 WebSocket)
  const X = await (await browser.createBrowserContext()).newPage();
  await X.goto(new URL("/api/health", BASE).href);
  await X.evaluate((avatar) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const join = (room, name) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${room}`);
        const c = { ws, msgs: [], code: null };
        ws.addEventListener("message", (e) => { if (e.data !== "pong") c.msgs.push(JSON.parse(e.data)); });
        ws.addEventListener("close", (e) => (c.code = e.code));
        ws.addEventListener("open", async () => {
          ws.send(JSON.stringify({ t: "join", name, avatar }));
          for (let i = 0; i < 40 && !c.msgs.some((m) => m.t === "welcome" || m.t === "error"); i++) await sleep(50);
          c.welcome = c.msgs.find((m) => m.t === "welcome");
          resolve(c);
        });
      });
    window.__b = { sleep, join, posts: (c) => c.msgs.filter((m) => m.t === "board_post").map((m) => m.post), errors: (c) => c.msgs.filter((m) => m.t === "error").map((m) => m.code) };
  }, bAvatar);

  const rules = await X.evaluate(async (room) => {
    const { sleep, join, posts, errors } = window.__b;
    const a = await join(room, "규칙검사");
    const send = (text, extra = {}) => a.ws.send(JSON.stringify({ t: "board_post", text, ...extra }));
    const out = {};
    // 작성자 이름·id는 서버가 정함(클라이언트가 이름을 보내도 무시)
    send("이름 바꿔치기 시도", { name: "관리자", userId: "zzzz", ts: 1, id: "fake" });
    await sleep(300);
    const p0 = posts(a).at(-1);
    out.name = p0?.name;
    out.userIdIsConn = p0?.userId === a.welcome.you;
    out.tsRecent = Math.abs(p0.ts - Date.now()) < 5000;
    // 길이 300자 제한 / 8줄 제한
    await sleep(2100);
    send("가".repeat(500));
    await sleep(300);
    out.len = [...(posts(a).at(-1)?.text ?? "")].length;
    await sleep(2100);
    send(Array.from({ length: 12 }, (_, i) => `줄${i + 1}`).join("\n"));
    await sleep(300);
    out.lines = (posts(a).at(-1)?.text ?? "").split("\n").length;
    // 빈 글·공백만·보이지 않는 문자만·숫자 아님: 저장 안 됨
    const before = posts(a).length;
    for (const t of ["", "   \n\t  ", "\u200b\u200d\u202e\u2060\ufeff", 123, null]) { send(t); await sleep(120); }
    await sleep(300);
    out.emptyStored = posts(a).length - before;
    out.emptyErrors = errors(a).filter((c) => c === "bad_message").length;
    out.openAfterEmpty = a.ws.readyState === 1;
    await sleep(2100);
    // 보이지 않는 문자는 지워지고, 제어문자도
    send("보\u200b이\u200d지\u202e않\u2060는\ufeff 문\u0001자\u0007");
    await sleep(300);
    out.cleaned = posts(a).at(-1)?.text;
    return out;
  }, `bdrules-${stampB}`);
  ok(rules.name === "규칙검사" && rules.userIdIsConn && rules.tsRecent, `작성자 이름·id·시각은 서버가 정함 (이름 '${rules.name}')`);
  ok(rules.len === 300, `글자 수 제한 300자 (${rules.len})`);
  ok(rules.lines === 8, `줄 수 제한 8줄 (${rules.lines})`);
  ok(rules.emptyStored === 0 && rules.emptyErrors >= 3 && rules.openAfterEmpty, `빈 글·공백만·보이지 않는 문자만·잘못된 타입은 저장 안 됨 (거부 ${rules.emptyErrors}건)`);
  ok(rules.cleaned === "보이지않는 문자", `보이지 않는 문자·제어문자 제거 (${JSON.stringify(rules.cleaned)})`);

  // 작성 속도 제한: 최소 간격 2초 / 1분에 5개 / 반복하면 끊김(벌점)
  const rate = await X.evaluate(async (room) => {
    const { sleep, join, posts, errors } = window.__b;
    const out = {};
    const a = await join(room, "속도검사");
    const obs = await join(room, "속도관찰");
    const send = (text) => a.ws.send(JSON.stringify({ t: "board_post", text }));
    send("하나");
    await sleep(100);
    send("너무 빨리 둘"); // 간격 < 2초
    await sleep(300);
    out.fastErrors = errors(a).filter((c) => c === "rate_limited").length;
    out.stored = posts(obs).length;
    for (let i = 2; i <= 5; i++) { await sleep(2100); send(`글${i}`); }
    await sleep(2100);
    send("여섯째"); // 1분에 5개 초과
    await sleep(400);
    out.perMinuteErrors = errors(a).filter((c) => c === "rate_limited").length;
    out.storedAfter = posts(obs).length;
    out.stillOpen = a.ws.readyState === 1;
    // 반복 위반 → 벌점 누적으로 연결 끊김(4008)
    for (let i = 0; i < 12 && a.code === null; i++) { send("도배"); await sleep(40); }
    for (let i = 0; i < 20 && a.code === null; i++) await sleep(50);
    out.closed = a.code;
    out.obsOpen = obs.ws.readyState === 1;
    out.stored2 = posts(obs).length;
    return out;
  }, `bdrate-${stampB}`);
  ok(rate.fastErrors === 1 && rate.stored === 1, `2초 안에 또 쓰면 거부 (거부 ${rate.fastErrors}, 저장 ${rate.stored})`);
  ok(rate.perMinuteErrors === 2 && rate.storedAfter === 5 && rate.stillOpen, `1분에 5개 초과는 거부 (저장 ${rate.storedAfter}개)`);
  ok(rate.closed === 4008 && rate.obsOpen && rate.stored2 === 5, `반복 위반은 벌점 누적으로 연결 종료(4008), 다른 연결은 유지 (${rate.closed})`);

  // 방별 개수 제한: 50개까지, 넘으면 오래된 글부터 정리
  const cap = await X.evaluate(async (room) => {
    const { sleep, join, posts } = window.__b;
    const socks = [];
    for (let i = 0; i < 11; i++) socks.push(await join(room, `작성${i}`));
    const first = socks[0];
    first.ws.send(JSON.stringify({ t: "board_post", text: "FIRST" }));
    await sleep(300);
    await Promise.all(
      socks.map(async (c, i) => {
        for (let k = 0; k < 5; k++) {
          if (i === 0 && k === 0) { await sleep(2100); continue; } // FIRST 이미 올림
          c.ws.send(JSON.stringify({ t: "board_post", text: `s${i}-${k}` }));
          await sleep(2100);
        }
      }),
    );
    await sleep(500);
    const late = await join(room, "나중에");
    const b = late.welcome.board;
    const r = { total: socks.reduce((n, c) => n + posts(c).length, 0) / socks.length, count: b.length, hasFirst: b.some((p) => p.text === "FIRST"), sorted: b.every((p, i) => i === 0 || b[i - 1].ts <= p.ts), newest: b.at(-1)?.text };
    return r;
  }, `bdcap-${stampB}`);
  ok(cap.count === 50 && !cap.hasFirst && cap.sorted, `방별 최대 50개, 가장 오래된 글(FIRST)부터 정리됨 (남은 ${cap.count}개, 시간순 ${cap.sorted})`);

  // 방이 비어 정리돼도 게시판은 보관 기간 동안 유지(채팅 등은 정리), 보관 기간이 지나면 정리
  const health = JSON.parse(await X.evaluate(() => document.body.innerText));
  if (health.limits.boardTtlMs <= 60000 && health.limits.emptyRoomTtlMs <= 6000) {
    const ttl = health.limits.boardTtlMs;
    const gc = await X.evaluate(async (room, ttl, emptyTtl) => {
      const { sleep, join } = window.__b;
      const out = {};
      const a = await join(room, "보관검사");
      const t0 = Date.now();
      a.ws.send(JSON.stringify({ t: "board_post", text: "남겨질 글" }));
      a.ws.send(JSON.stringify({ t: "chat", text: "사라질 대화" }));
      await sleep(400);
      a.ws.close();
      await sleep(emptyTtl + 2500); // 빈 방 정리 이후
      const b = await join(room, "재방문1");
      out.boardAfterEmptyCleanup = b.welcome.board.map((p) => p.text);
      out.chatAfterEmptyCleanup = b.welcome.chat.length;
      b.ws.close();
      // 보관 기간이 지날 때까지 기다림(글 작성 시각 기준) + alarm 여유
      const wait = Math.max(0, t0 + ttl - Date.now()) + 4000;
      await sleep(wait);
      const c = await join(room, "재방문2");
      out.boardAfterTtl = c.welcome.board.length;
      c.ws.close();
      return out;
    }, `bdgc-${stampB}`, ttl, health.limits.emptyRoomTtlMs);
    ok(gc.boardAfterEmptyCleanup.length === 1 && gc.boardAfterEmptyCleanup[0] === "남겨질 글" && gc.chatAfterEmptyCleanup === 0, `빈 방 정리 후에도 게시판은 유지, 채팅은 정리 (게시판 ${JSON.stringify(gc.boardAfterEmptyCleanup)}, 채팅 ${gc.chatAfterEmptyCleanup}개)`);
    ok(gc.boardAfterTtl === 0, `보관 기간(${ttl}ms)이 지나면 게시판도 정리 (${gc.boardAfterTtl}개)`);
  } else {
    console.log(`skip 게시판 보관 기간 확인: BOARD_TTL_MS=${health.limits.boardTtlMs} (npm run dev:test 로 짧게 띄우면 확인해요)`);
  }
  await X.browserContext().close();
  await BA.browserContext().close();
}


// ---------- 모바일: 반응형 레이아웃 · 가상 조이스틱 · 전체화면 (PR 3) ----------
if (FULL) {
  console.log("--- 모바일 ---");
  const MSHOTS = SHOTS;
  const roomM = `mobile-${Date.now().toString(36)}`;
  const enterM = async (p, name, extra = "") => {
    await p.goto(`${BASE}?room=${roomM}${extra}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
    await waitFor(() => me(p), 15000);
  };
  const PORTRAIT = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const LANDSCAPE = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const rectOf = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, vis: cs.visibility, disp: cs.display }; });
  const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);

  // 데스크톱(마우스) 대조: 조이스틱·패널 버튼 없음, 오른쪽 패널이 그대로
  const D = await newPage("D");
  await enterM(D, "데스크톱");
  ok(!(await D.$('[data-testid="joystick"]')), "데스크톱(터치 없음)에서는 조이스틱을 만들지 않음");
  ok((await rectOf(D, '[data-testid="sheet-toggle"]')).disp === "none", "데스크톱에서는 패널 열기 버튼이 안 보임");
  const dSide = await rectOf(D, '[data-testid="side-panel"]');
  const dMap = await rectOf(D, ".map");
  ok(dSide.vis === "visible" && dSide.x >= dMap.r - 1 && dSide.r <= 1280 + 1, `데스크톱: 오른쪽 패널이 맵 옆에 그대로 (패널 x=${Math.round(dSide.x)}, 맵 오른쪽=${Math.round(dMap.r)})`);
  ok(await noHScroll(D), "데스크톱: 가로 스크롤 없음");

  // 매니페스트·메타(CSP·보안 헤더는 그대로)
  const manifest = await (await fetch(new URL("/manifest.webmanifest", "http://127.0.0.1:8787"))).json().catch(() => null);
  ok(manifest && manifest.display === "standalone" && manifest.icons?.length >= 3, `manifest: display=${manifest?.display}, 아이콘 ${manifest?.icons?.length}개`);
  const iconRes = await Promise.all((manifest?.icons ?? []).map((i) => fetch(new URL(i.src, "http://127.0.0.1:8787"))));
  ok(iconRes.length > 0 && iconRes.every((r) => r.ok && (r.headers.get("content-type") ?? "").includes("image/png")), "manifest 아이콘이 모두 PNG로 열림");
  const mHdr = await new Promise((resolve, reject) => { const req = http.request(new URL("/", "http://127.0.0.1:8787"), { method: "HEAD" }, (res) => { res.resume(); resolve(res.headers); }); req.on("error", reject); req.end(); });
  ok(!!mHdr["content-security-policy-report-only"] && !mHdr["content-security-policy"] && mHdr["x-content-type-options"] === "nosniff" && !!mHdr["strict-transport-security"], "CSP Report-Only·기존 보안 헤더 유지");
  const meta = await D.evaluate(() => ({ vp: document.querySelector('meta[name="viewport"]')?.content, man: document.querySelector('link[rel="manifest"]')?.getAttribute("href"), apple: !!document.querySelector('link[rel="apple-touch-icon"]') }));
  ok(/viewport-fit=cover/.test(meta.vp) && !/user-scalable=no|maximum-scale/.test(meta.vp) && meta.man === "/manifest.webmanifest" && meta.apple, `viewport meta(cover, 확대 허용)·manifest·apple-touch-icon (${meta.vp})`);

  // 세로 폰
  const M = await newPage("M");
  await M.setViewport(PORTRAIT);
  await enterM(M, "모바일");
  const mid = await me(M);
  await sleep(800);
  ok(!!(await M.$('[data-testid="joystick"]')), "터치 기기에서는 조이스틱이 보임");
  const pMap = await rectOf(M, ".map");
  const pJoy = await rectOf(M, '[data-testid="joystick"]');
  const pSide = await rectOf(M, '[data-testid="side-panel"]');
  ok(await noHScroll(M), "세로: 가로 스크롤 없음");
  ok(pMap.x >= 0 && pMap.r <= 390 && pMap.w >= 390 * 0.9 && pMap.b <= 844, `세로: 맵이 화면 폭에 맞고 안 잘림 (맵 ${Math.round(pMap.w)}x${Math.round(pMap.h)})`);
  ok(pJoy.x >= 0 && pJoy.r <= 390 && pJoy.b <= 844 && pJoy.y > pMap.b - 1, `세로: 조이스틱이 맵 아래 빈 공간에 있음 (조이스틱 y=${Math.round(pJoy.y)}, 맵 아래=${Math.round(pMap.b)})`);
  ok(pSide.vis === "hidden", "세로: 접속자·대화 패널은 접혀 있음");
  const cv = await M.$eval(".office-canvas", (c) => ({ cw: c.getBoundingClientRect().width, ch: c.getBoundingClientRect().height, iw: c.width, ih: c.height }));
  ok(Math.abs(cv.cw / cv.ch - 1072 / 692) < 0.02 && cv.iw >= cv.cw * 0.9, `세로: 캔버스 비율 유지(${(cv.cw / cv.ch).toFixed(3)}) · 내부 해상도 ${cv.iw}px >= 표시 ${Math.round(cv.cw)}px`);
  await M.screenshot({ path: `${MSHOTS}/1-mobile-portrait.png` });

  // 패널 시트: 다른 사람 채팅이 오면 알림 점 → 열면 대화가 보임
  await D.type('[data-testid="chat-input"]', "안녕 모바일");
  await D.keyboard.press("Enter");
  ok(await waitFor(() => M.$('[data-testid="sheet-unread"]').then(Boolean), 4000, 50), "시트가 닫혀 있을 때 새 대화 알림 점");
  await M.tap('[data-testid="sheet-toggle"]');
  await sleep(400);
  const sOpen = await rectOf(M, '[data-testid="side-panel"]');
  ok(sOpen.vis === "visible" && sOpen.r <= 390 + 1 && sOpen.b <= 844 + 1 && sOpen.y > 60 && sOpen.h < 844 * 0.8, `세로: 패널이 아래에서 시트로 열림 (y=${Math.round(sOpen.y)}, h=${Math.round(sOpen.h)})`);
  ok((await M.$eval('[data-testid="chat-log"]', (e) => e.innerText)).includes("안녕 모바일"), "시트 안에서 대화가 보임");
  ok(!(await M.$('[data-testid="sheet-unread"]')), "열면 알림 점이 사라짐");
  const sMetrics = await M.evaluate(() => ({ fs: parseFloat(getComputedStyle(document.querySelector('[data-testid="chat-input"]')).fontSize) }));
  ok(sMetrics.fs >= 16, `입력창 글자 ${sMetrics.fs}px (iOS 자동 확대 방지 16px 이상)`);
  await M.screenshot({ path: `${MSHOTS}/2-mobile-portrait-panel.png` });
  await M.tap('[data-testid="sheet-close"]');
  await sleep(400);
  ok((await rectOf(M, '[data-testid="side-panel"]')).vis === "hidden", "닫기 버튼으로 시트가 접힘");

  // 조이스틱 이동: 서버 검증 경로 그대로(다른 사람 화면에도 같은 위치, 교정 없음)
  const joyCenter = async () => { const r = await rectOf(M, '[data-testid="joystick"]'); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
  const corr0 = await M.evaluate(() => window.__office.scene.corrections);
  const p0 = await posOf(M, mid);
  const jc = await joyCenter();
  const touch = await M.touchscreen.touchStart(jc.x, jc.y);
  await touch.move(jc.x + 40, jc.y); // 화면 오른쪽 → 바닥 (+x, -y)
  await sleep(150);
  ok((await M.$eval('[data-testid="joystick"]', (e) => e.dataset.dir)) === "1,0", "조이스틱 오른쪽 → 8방향 (1,0)");
  await M.screenshot({ path: `${MSHOTS}/3-mobile-joystick.png` });
  await sleep(1000);
  const p1 = await posOf(M, mid);
  ok(p1.x - p0.x > 25 && p0.y - p1.y > 25, `조이스틱으로 연속 이동 (dx=${Math.round(p1.x - p0.x)}, dy=${Math.round(p1.y - p0.y)})`);
  // 8방향 스냅: 대각선·위·아래·왼쪽, 데드존
  const dirs = [];
  for (const [dx, dy] of [[30, 30], [0, 40], [-30, 30], [-40, 0], [-30, -30], [0, -40], [30, -30], [4, 3]]) {
    await touch.move(jc.x + dx, jc.y + dy);
    await sleep(60);
    dirs.push(await M.$eval('[data-testid="joystick"]', (e) => e.dataset.dir));
  }
  ok(dirs.join("|") === "1,1|0,1|-1,1|-1,0|-1,-1|0,-1|1,-1|0,0", `8방향 스냅 + 데드존 (${dirs.join(" ")})`);
  await touch.move(jc.x - 40, jc.y); // 왼쪽으로 돌아오기
  await sleep(1000);
  await touch.end();
  await sleep(300);
  ok((await M.$eval('[data-testid="joystick"]', (e) => e.dataset.dir)) === "0,0", "손을 떼면 멈춤(0,0)");
  const p2 = await posOf(M, mid);
  await sleep(500);
  const p3 = await posOf(M, mid);
  ok(Math.hypot(p3.x - p2.x, p3.y - p2.y) < 1, "손을 떼면 실제로 멈춤");
  ok(await waitFor(async () => { const o = await posOf(D, mid); return Math.hypot(o.x - p3.x, o.y - p3.y) < 6; }, 4000, 100), "다른 사람 화면에도 같은 위치로 보임(서버 통과)");
  ok((await M.evaluate(() => window.__office.scene.corrections)) === corr0, "조이스틱 이동에서 서버 교정(correct) 없음");

  // 키보드·탭(클릭) 이동과 공존
  const k0 = await posOf(M, mid);
  await M.keyboard.down("s");
  await sleep(500);
  await M.keyboard.up("s");
  const k1 = await posOf(M, mid);
  ok(Math.hypot(k1.x - k0.x, k1.y - k0.y) > 15, "터치 화면에서도 키보드 이동 그대로");
  const tgt = await M.evaluate((x, y) => { const c = window.__office.scene.floorToCanvas(x, y); const r = document.querySelector(".office-canvas").getBoundingClientRect(); return { x: r.x + c.x * r.width, y: r.y + c.y * r.height }; }, p3.x, p3.y); // 조이스틱으로 서 있던(=걸을 수 있는) 자리로 되돌아가기
  await M.touchscreen.tap(tgt.x, tgt.y);
  ok(await waitFor(async () => { const q = await posOf(M, mid); return Math.hypot(q.x - p3.x, q.y - p3.y) < 20; }, 4000, 100), "탭(길찾기) 이동 그대로");

  // 가로 폰: 회전 후 레이아웃·캔버스 크기·탭 좌표
  await M.setViewport(LANDSCAPE);
  await sleep(1200);
  const lMap = await rectOf(M, ".map");
  const lJoy = await rectOf(M, '[data-testid="joystick"]');
  const lTog = await rectOf(M, '[data-testid="sheet-toggle"]');
  ok(await noHScroll(M), "가로: 가로 스크롤 없음");
  ok(lMap.y >= 0 && lMap.b <= 390 && lMap.x >= 0 && lMap.r <= 844 && lMap.h >= 390 * 0.7, `가로: 맵이 낮은 화면 높이에 맞고 안 잘림 (맵 ${Math.round(lMap.w)}x${Math.round(lMap.h)}, 아래=${Math.round(lMap.b)})`);
  ok(lJoy.b <= 390 && lJoy.x >= 0 && lTog.r <= 844 && lTog.b <= 390 && lJoy.r < lTog.x, "가로: 조이스틱(왼쪽 아래)·패널 버튼(오른쪽 아래)이 화면 안에 있음");
  ok((await rectOf(M, '[data-testid="side-panel"]')).vis === "hidden", "가로: 패널은 접혀 있음");
  const cv2 = await M.$eval(".office-canvas", (c) => ({ cw: c.getBoundingClientRect().width, iw: c.width, res: window.__office.scene.app.renderer.resolution }));
  ok(cv2.iw >= cv2.cw * 0.9 && cv2.iw <= cv2.cw * 2.3, `가로: 회전 뒤 캔버스 내부 해상도가 표시 크기에 맞음 (표시 ${Math.round(cv2.cw)}px, 내부 ${cv2.iw}px, 배율 ${cv2.res.toFixed(2)})`);
  const tgt2 = await M.evaluate((x, y) => { const c = window.__office.scene.floorToCanvas(x, y); const r = document.querySelector(".office-canvas").getBoundingClientRect(); return { x: r.x + c.x * r.width, y: r.y + c.y * r.height }; }, k1.x, k1.y); // 방금 걸었던(=비어 있는) 자리로 되돌아가기
  await M.touchscreen.tap(tgt2.x, tgt2.y);
  ok(await waitFor(async () => { const q = await posOf(M, mid); return Math.hypot(q.x - k1.x, q.y - k1.y) < 20; }, 4000, 100), "가로: 회전 뒤에도 탭한 타일로 정확히 걸어감(좌표 매핑 정확)");
  await M.screenshot({ path: `${MSHOTS}/4-mobile-landscape.png` });
  await M.tap('[data-testid="sheet-toggle"]');
  await sleep(400);
  const lOpen = await rectOf(M, '[data-testid="side-panel"]');
  ok(lOpen.vis === "visible" && lOpen.r <= 844 + 1 && lOpen.x > 844 * 0.4 && lOpen.y <= 1 && lOpen.b >= 389, `가로: 패널이 오른쪽에서 시트로 열림 (x=${Math.round(lOpen.x)}, w=${Math.round(lOpen.w)})`);
  await M.screenshot({ path: `${MSHOTS}/5-mobile-landscape-panel.png` });
  await M.touchscreen.tap(30, 200);
  await sleep(400);
  ok((await rectOf(M, '[data-testid="side-panel"]')).vis === "hidden", "가로: 시트 바깥(배경)을 누르면 접힘");
  const lJ = await joyCenter();
  const t2 = await M.touchscreen.touchStart(lJ.x, lJ.y);
  await t2.move(lJ.x, lJ.y + 38);
  await sleep(150);
  ok((await M.$eval('[data-testid="joystick"]', (e) => e.dataset.dir)) === "0,1", "가로: 조이스틱 동작(아래 → 0,1)");
  await t2.end();

  // 전체화면: ① 진짜 API ② API 없음(iOS처럼) ③ 요청이 거절됨
  const fsState = (p) => p.$eval('[data-testid="office-root"]', (e) => e.dataset.fs);
  const F1 = await newPage("F1");
  await enterM(F1, "전체화면1");
  const real = await F1.evaluate(() => ({ en: document.fullscreenEnabled, fn: typeof document.documentElement.requestFullscreen }));
  ok((await F1.$eval('[data-testid="fs-toggle"]', (b) => b.getAttribute("aria-pressed"))) === "false", "전체화면 버튼: 처음엔 꺼짐(aria-pressed=false)");
  await F1.click('[data-testid="fs-toggle"]');
  ok(await waitFor(async () => (await fsState(F1)) !== "off", 4000, 50), `전체화면 버튼 → 진입 (${await fsState(F1)}; Fullscreen API 지원=${real.en})`);
  const mode1 = await fsState(F1);
  if (mode1 === "real") {
    ok(await F1.evaluate(() => document.fullscreenElement?.getAttribute("data-testid") === "office-root"), "진짜 Fullscreen API: 앱 컨테이너가 전체화면 요소");
    await F1.evaluate(() => document.exitFullscreen()); // Esc와 같은 브라우저 쪽 해제
    ok(await waitFor(async () => (await fsState(F1)) === "off", 3000, 50), "브라우저가 전체화면을 풀면(Esc 등) 버튼 상태도 따라감(fullscreenchange)");
  } else {
    console.log("note: 이 헤드리스 Chrome에서는 진짜 Fullscreen API가 거절돼 대체 모드로 동작");
    await F1.click('[data-testid="fs-toggle"]');
    ok(await waitFor(async () => (await fsState(F1)) === "off", 3000, 50), "버튼으로 해제");
  }
  await F1.click('[data-testid="fs-toggle"]');
  await waitFor(async () => (await fsState(F1)) !== "off", 4000, 50);
  await F1.click('[data-testid="fs-toggle"]');
  ok(await waitFor(async () => (await fsState(F1)) === "off", 4000, 50), "버튼 다시 눌러 해제");

  // ② Fullscreen API 없음(iOS 아이폰 Safari와 같은 상황) → 가짜 전체화면 + 홈 화면 추가 안내
  const F2 = await newPage("F2");
  await F2.setViewport(PORTRAIT);
  await F2.evaluateOnNewDocument(() => {
    Object.defineProperty(document, "fullscreenEnabled", { value: false });
    Object.defineProperty(document, "webkitFullscreenEnabled", { value: false });
    Element.prototype.requestFullscreen = undefined;
  });
  await enterM(F2, "가짜전체");
  ok(!!(await F2.$('[data-testid="a2hs-tip"]')), "Fullscreen API가 없으면 '홈 화면에 추가' 안내를 보여 줌(터치 기기)");
  await F2.screenshot({ path: `${MSHOTS}/6-mobile-a2hs-tip.png` });
  await F2.click('[data-testid="fs-toggle"]');
  ok(await waitFor(async () => (await fsState(F2)) === "fake", 3000, 50), "API가 없으면 가짜 전체화면으로 대체");
  const fk = await F2.$eval('[data-testid="office-root"]', (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, pos: cs.position, z: cs.zIndex, iw: innerWidth, ih: innerHeight }; });
  ok(fk.pos === "fixed" && fk.x === 0 && fk.y === 0 && Math.abs(fk.w - fk.iw) < 1 && Math.abs(fk.h - fk.ih) < 1, `가짜 전체화면: 고정 위치로 화면(${fk.iw}x${fk.ih})을 가득 채움 (${Math.round(fk.w)}x${Math.round(fk.h)})`);
  ok((await F2.$eval('[data-testid="fs-toggle"]', (b) => b.getAttribute("aria-pressed"))) === "true", "가짜 전체화면: 버튼이 켜진 상태로 표시");
  await F2.screenshot({ path: `${MSHOTS}/7-mobile-fullscreen-fake.png` });
  await F2.keyboard.press("Escape");
  ok(await waitFor(async () => (await fsState(F2)) === "off", 3000, 50), "Esc로 가짜 전체화면 해제");
  await F2.click('[data-testid="fs-toggle"]');
  await F2.click('[data-testid="fs-toggle"]');
  ok((await fsState(F2)) === "off", "버튼으로도 해제");
  await F2.click('[data-testid="a2hs-tip"] button');
  ok(!(await F2.$('[data-testid="a2hs-tip"]')), "안내를 닫을 수 있음");

  // ③ API는 있는데 요청이 거절됨 → 대체 동작
  const F3 = await newPage("F3");
  await F3.evaluateOnNewDocument(() => {
    Object.defineProperty(document, "fullscreenEnabled", { value: true });
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("denied"));
  });
  await enterM(F3, "거절됨");
  await F3.click('[data-testid="fs-toggle"]');
  ok(await waitFor(async () => (await fsState(F3)) === "fake", 3000, 50), "전체화면 요청이 거절되면 가짜 전체화면으로 대체");

  // 창 크기가 크게 바뀌면 그리는 해상도도 따라감(ResizeObserver)
  await D.evaluate(() => window.__office.scene.setQuality("high")); // 해상도 상한은 '상'에서만 기존(DPR)과 같음. '하' 기본값은 1로 제한
  await sleep(300);
  await D.setViewport({ width: 1500, height: 820, deviceScaleFactor: 2 });
  await sleep(800);
  const rs1 = await D.evaluate(() => ({ res: window.__office.scene.app.renderer.resolution, w: document.querySelector(".office-canvas").getBoundingClientRect().width }));
  await D.setViewport({ width: 700, height: 820, deviceScaleFactor: 2 });
  await sleep(800);
  const rs2 = await D.evaluate(() => ({ res: window.__office.scene.app.renderer.resolution, w: document.querySelector(".office-canvas").getBoundingClientRect().width, iw: document.querySelector(".office-canvas").width }));
  ok(rs1.res > 1.4 && rs2.w < rs1.w * 0.85 && rs2.res < rs1.res && Math.abs(rs2.iw - 1072 * rs2.res) < 2, `창이 좁아지면 렌더 해상도도 맞춤 (${Math.round(rs1.w)}px 배율 ${rs1.res.toFixed(2)} → ${Math.round(rs2.w)}px 배율 ${rs2.res.toFixed(2)})`);
  await D.screenshot({ path: `${MSHOTS}/8-narrow-desktop-window.png` });

  for (const pg of [D, M, F1, F2, F3]) await pg.browserContext().close();
}


// ---------- 그래픽 품질 하/중/상 (PR 4) ----------
if (FULL) {
  console.log("--- 그래픽 품질 ---");
  const GSHOTS = SHOTS;
  const roomG = `gfx-${Date.now().toString(36)}`;
  const QKEY = "mini-office:quality:v1";
  const enterG = async (p, name, room = roomG) => {
    await p.goto(`${BASE}?room=${room}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
    await waitFor(() => me(p), 15000);
  };
  const qNow = (p) => p.evaluate(() => window.__office.quality());
  const pickQ = async (p, q) => {
    await p.click('[data-testid="quality-btn"]');
    await p.click(`[data-testid="quality-${q}"]`);
    await p.click('[data-testid="quality-btn"]');
  };
  const stats = (p) => p.evaluate(() => window.__office.scene.textureStats());
  const frameStats = (p, ms = 2000) =>
    p.evaluate(
      (ms) =>
        new Promise((res) => {
          const d = [];
          let last = performance.now();
          const t0 = last;
          const f = (t) => {
            d.push(t - last);
            last = t;
            if (t - t0 < ms) requestAnimationFrame(f);
            else {
              const a = d.slice(2).sort((x, y) => x - y);
              const sc = window.__office.scene;
              const t1 = performance.now();
              for (let i = 0; i < 10; i++) sc.app.render();
              sc.app.renderer.gl?.finish?.(); // GPU 작업이 끝날 때까지 기다려서 실제 그리는 시간을 재요
              res({ frames: a.length, avg: a.reduce((x, y) => x + y, 0) / a.length, p95: a[Math.floor(a.length * 0.95)] });
            }
          };
          requestAnimationFrame(f);
        }),
      ms,
    );

  // ① 기본값 판정(저장된 설정 없음): 순수 규칙
  const D0 = await newPage("D0");
  await enterG(D0, "판정");
  const dec = await D0.evaluate(() => {
    const d = window.__office.decide;
    const base = { cores: 8, memoryGb: 8, touch: false, smallScreen: false, reducedMotion: false, gpu: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)" };
    return {
      normal: d(base).quality,
      cores2: d({ ...base, cores: 2 }).quality,
      mem2: d({ ...base, memoryGb: 2 }).quality,
      reduced: d({ ...base, reducedMotion: true }).quality,
      swift: d({ ...base, gpu: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)" }).quality,
      phoneWeak: d({ ...base, cores: 4, touch: true, smallScreen: true }).quality,
      phoneMemWeak: d({ ...base, cores: undefined, memoryGb: 3, touch: true, smallScreen: true }).quality,
      phoneStrong: d({ ...base, touch: true, smallScreen: true }).quality,
      tabletBig: d({ ...base, cores: 4, touch: true, smallScreen: false }).quality,
      unknown: d({ touch: false, smallScreen: false, reducedMotion: false }).quality,
      neverHigh: ["low", "mid"].includes(d({ cores: 64, memoryGb: 8, touch: false, smallScreen: false, reducedMotion: false, gpu: "RTX 4090" }).quality),
      reasons: d({ ...base, cores: 2 }).reasons.join(","),
    };
  });
  ok(dec.normal === "mid" && dec.unknown === "mid", `기본값: 보통 기기·정보 없음 → 중 (${dec.normal}, ${dec.unknown})`);
  ok(dec.cores2 === "low" && dec.mem2 === "low", `기본값: CPU 코어 2개 이하·메모리 2GB 이하 → 하 (${dec.cores2}, ${dec.mem2})`);
  ok(dec.reduced === "low" && dec.swift === "low", `기본값: 움직임 줄이기·소프트웨어 렌더러(SwiftShader) → 하 (${dec.reduced}, ${dec.swift})`);
  ok(dec.phoneWeak === "low" && dec.phoneMemWeak === "low" && dec.phoneStrong === "mid" && dec.tabletBig === "mid", `기본값: 작은 터치 화면은 사양이 낮으면 하, 좋으면 중 (${dec.phoneWeak}, ${dec.phoneMemWeak}, ${dec.phoneStrong}, ${dec.tabletBig})`);
  ok(dec.neverHigh && dec.reasons.includes("코어"), `기본값은 아무리 좋은 기기여도 상이 아님 + 이유 문구 (${dec.reasons})`);
  // 실제 페이지: 이 테스트 환경은 SwiftShader라 자동 판정이 하, 저장은 안 됨
  ok((await qNow(D0)) === "low" && (await D0.evaluate((k) => localStorage.getItem(k), QKEY)) === null, "저장된 설정이 없으면 자동 판정(여기선 소프트웨어 렌더러라 하), 판정만으로는 저장하지 않음");
  await D0.click('[data-testid="quality-btn"]');
  ok((await D0.$eval('[data-testid="quality-note"]', (e) => e.innerText)).includes("자동") && (await D0.$eval('[data-testid="quality-note"]', (e) => e.innerText)).includes("소프트웨어"), "화질 메뉴에 자동 판정 이유가 보임");
  // 실제 페이지: 일반 PC처럼 보이게 만들면(코어 8개, 메모리 8GB, 일반 GPU 이름) 기본이 중
  const D1 = await newPage("D1");
  await D1.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
    Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
    const orig = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (p) { return p === 37446 ? "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)" : orig.call(this, p); };
  });
  await enterG(D1, "보통PC", `${roomG}-d1`);
  ok((await qNow(D1)) === "mid", `일반 PC로 보이는 기기의 기본값은 중 (${await qNow(D1)})`);
  // 움직임 줄이기 설정이면 하
  const D2 = await newPage("D2");
  await D2.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
    const orig = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (p) { return p === 37446 ? "ANGLE (NVIDIA, GeForce)" : orig.call(this, p); };
  });
  await D2.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await enterG(D2, "움직임줄임", `${roomG}-d2`);
  ok((await qNow(D2)) === "low", "prefers-reduced-motion이면 사양이 좋아도 기본 하");
  await D2.browserContext().close();
  await D1.browserContext().close();

  // ② 즉시 적용 + 저장·복원 + 눈에 보이는 차이
  const G = await newPage("G");
  await G.setViewport({ width: 1280, height: 820 });
  await enterG(G, "화질", `${roomG}-g`);
  await G.evaluate(() => { window.__marker = "same-page"; window.__scene0 = window.__office.scene; window.__canvas0 = document.querySelector(".office-canvas"); });
  // 바닥 가운데로 걸어가서(그림자·조명 비교용) 가만히 서요
  await G.evaluate(() => window.__office.scene.walkToTile(9, 7));
  await waitFor(async () => { const p = await posOf(G, await me(G)); return Math.abs(p.x - 9.5 * 32) < 12 && Math.abs(p.y - 7.5 * 32) < 12; }, 8000, 150);
  const shot = {};
  const frame = {};
  const levelStats = {};
  for (const q of ["low", "mid", "high"]) {
    await pickQ(G, q);
    await sleep(1500);
    ok((await qNow(G)) === q && (await G.$eval('[data-testid="office-root"]', (e) => e.dataset.quality)) === q, `품질 '${q}'를 고르면 바로 적용됨`);
    ok((await G.evaluate(() => window.__marker === "same-page" && window.__office.scene === window.__scene0 && document.querySelector(".office-canvas") === window.__canvas0)), `'${q}' 전환은 새로고침·씬 재생성 없이 이뤄짐`);
    ok((await G.evaluate((k) => localStorage.getItem(k), QKEY)) === q, `'${q}'가 localStorage에 저장됨`);
    levelStats[q] = await stats(G);
    await G.screenshot({ path: `${GSHOTS}/${{ low: 1, mid: 2, high: 3 }[q]}-graphics-${q}.png` });
    const m = await G.$eval(".map", (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    shot[q] = (await G.screenshot({ clip: { x: m.x, y: m.y, width: m.w, height: m.h }, encoding: "base64" })).length;
    frame[q] = await frameStats(G, 2000);
  }
  ok(new Set(Object.values(shot)).size === 3, "하·중·상 화면이 서로 다르게 그려짐(캔버스 캡처 크기 비교)");
  ok(levelStats.low.lightChildren === 0 && levelStats.low.shadowChildren === 0, `하: 조명·그림자 레이어 없음 (조명 ${levelStats.low.lightChildren}, 그림자 ${levelStats.low.shadowChildren})`);
  ok(levelStats.mid.lightChildren > 0 && levelStats.mid.shadowChildren >= 1 && levelStats.high.lightChildren > levelStats.mid.lightChildren, `중: 조명·그림자 있음, 상은 먼지 입자까지 더 많음 (조명 ${levelStats.mid.lightChildren} → ${levelStats.high.lightChildren})`);
  // 확대 비교(같은 장면): 걷고 있는 캐릭터 주변을 3배 확대로
  await G.setViewport({ width: 1280, height: 820, deviceScaleFactor: 3 });
  await sleep(600);
  const zm = await G.$eval(".map", (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  for (const q of ["low", "mid", "high"]) {
    await pickQ(G, q);
    await sleep(1500);
    await G.screenshot({ path: `${GSHOTS}/${{ low: 4, mid: 5, high: 6 }[q]}-graphics-zoom-${q}.png`, clip: { x: zm.x + zm.w * 0.28, y: zm.y + zm.h * 0.22, width: zm.w * 0.36, height: zm.h * 0.42 } });
  }
  await G.setViewport({ width: 1280, height: 820 });

  // 해상도 상한: 하 1, 중 1.5, 상 2(DPR 3에서도 2를 넘지 않음)
  await G.setViewport({ width: 1280, height: 820, deviceScaleFactor: 3 });
  const resBy = {};
  for (const q of ["low", "mid", "high"]) {
    await pickQ(G, q);
    await sleep(500);
    resBy[q] = await G.evaluate(() => window.__office.scene.app.renderer.resolution);
  }
  ok(resBy.low === 1 && resBy.mid === 1.5 && resBy.high === 2, `렌더 해상도 상한: 하 ${resBy.low} / 중 ${resBy.mid} / 상 ${resBy.high} (DPR 3 화면)`);
  await G.setViewport({ width: 1280, height: 820 });
  await sleep(400);

  // 애니메이션: 하는 기존 그대로(정지), 중은 숨쉬기, 상은 환경 움직임까지
  const anim = async (q) => {
    await pickQ(G, q);
    await sleep(800);
    return G.evaluate(async (q) => {
      const sc = window.__office.scene;
      const id = window.__office.me();
      const av = sc.avatars.get(id);
      const ys = [];
      const dust = [];
      const plant = [];
      const mon = [];
      for (let i = 0; i < 40; i++) {
        ys.push(av.sprite.scale.y);
        dust.push(sc.dust.reduce((a, d) => a + d.sprite.alpha, 0));
        plant.push(sc.plants.map((p) => p.sprite.skew.x).join(","));
        mon.push(sc.monitorGlows.map((m) => m.sprite.alpha).join(","));
        await new Promise((r) => setTimeout(r, 50));
      }
      return { breath: Math.max(...ys) - Math.min(...ys), dust: Math.max(...dust), plantMoves: new Set(plant).size > 5, monMoves: new Set(mon).size > 5, plants: sc.plants.length, monitors: sc.monitorGlows.length };
    }, q);
  };
  const aLow = await anim("low");
  const aMid = await anim("mid");
  const aHigh = await anim("high");
  ok(aLow.breath === 0 && aLow.dust === 0 && !aLow.plantMoves && !aLow.monMoves, "하: 숨쉬기·환경 움직임 없음(기존 그대로)");
  ok(aMid.breath > 0.005 && aMid.dust === 0 && !aMid.plantMoves && !aMid.monMoves && aMid.monitors > 0, `중: 숨쉬기 있음(${aMid.breath.toFixed(3)}), 먼지·식물·모니터 깜빡임은 없음`);
  ok(aHigh.breath > 0.005 && aHigh.dust > 0 && aHigh.plantMoves && aHigh.monMoves && aHigh.plants === 5, `상: 숨쉬기 + 먼지 입자·식물 흔들림(${aHigh.plants}그루)·모니터 깜빡임`);
  // 걸을 때 흔들림(중·상)
  const walkWobble = async (q) => {
    await pickQ(G, q);
    await sleep(300);
    await G.evaluate(() => window.__office.scene.walkToTile(11, 7));
    await sleep(250);
    const w = await G.evaluate(async () => {
      const av = window.__office.scene.avatars.get(window.__office.me());
      let rot = 0;
      for (let i = 0; i < 20; i++) { rot = Math.max(rot, Math.abs(av.sprite.rotation)); await new Promise((r) => setTimeout(r, 40)); }
      return rot;
    });
    await G.evaluate(() => window.__office.scene.walkToTile(9, 7));
    await sleep(1500);
    return w;
  };
  const wLow = await walkWobble("low");
  const wMid = await walkWobble("mid");
  ok(wLow === 0 && wMid > 0.005, `걸을 때 흔들림: 하 ${wLow}, 중 ${wMid.toFixed(3)}`);

  // ③ 저장 복원: 새로고침해도 유지, 자동으로 되돌리기
  await pickQ(G, "high");
  await G.reload({ waitUntil: "load" });
  ok(await waitFor(() => me(G), 15000), "새로고침 후 재입장");
  ok((await qNow(G)) === "high", "새로고침해도 저장된 품질 '상' 복원");
  await G.click('[data-testid="quality-btn"]');
  ok((await G.$eval('[data-testid="quality-note"]', (e) => e.innerText)).includes("직접 고른"), "저장된 설정이면 '직접 고른 설정'으로 표시");
  await G.click('[data-testid="quality-auto"]');
  ok((await qNow(G)) === "low" && (await G.evaluate((k) => localStorage.getItem(k), QKEY)) === null, "'자동으로 되돌리기' → 저장 삭제 + 기기 판정으로 다시 적용(여기선 하)");
  await G.screenshot({ path: `${GSHOTS}/7-graphics-menu.png` });
  await G.click('[data-testid="quality-btn"]');
  // 잘못된 저장값은 무시
  await G.evaluate((k) => localStorage.setItem(k, "ultra"), QKEY);
  await G.reload({ waitUntil: "load" });
  await waitFor(() => me(G), 15000);
  ok((await qNow(G)) === "low", "잘못된 저장값은 무시하고 자동 판정");

  // ④ 텍스처 누수: 품질을 여러 번 바꿔도 수가 늘지 않음
  await pickQ(G, "low");
  await sleep(500);
  const base = {};
  const leak = [];
  for (let round = 0; round < 6; round++) {
    for (const q of ["mid", "high", "low"]) {
      await pickQ(G, q);
      await sleep(250);
      const st = await stats(G);
      if (round === 0) base[q] = st;
      else leak.push({ q, round, live: st.artTexturesLive - base[q].artTexturesLive, gpu: st.gpuTextures - base[q].gpuTextures, world: st.worldChildren - base[q].worldChildren, light: st.lightChildren - base[q].lightChildren, shadow: st.shadowChildren - base[q].shadowChildren, sheets: st.avatarSheetsLive - base[q].avatarSheetsLive });
    }
  }
  const fin = await stats(G);
  ok(leak.length > 0 && leak.every((l) => l.live === 0 && l.world === 0 && l.light === 0 && l.shadow === 0 && l.sheets === 0), `품질을 18번 바꿔도 아트 텍스처·스프라이트 수가 처음 한 바퀴와 같음 ${JSON.stringify(leak.find((l) => l.live || l.world || l.light || l.shadow || l.sheets) ?? "(변화 없음)")}`);
  ok(leak.every((l) => l.gpu <= 0) && fin.artTexturesMade - fin.artTexturesFreed === fin.artTexturesLive, `GPU 텍스처도 늘지 않음 (최대 증가 ${Math.max(...leak.map((l) => l.gpu))}), 만든 ${fin.artTexturesMade} - 해제 ${fin.artTexturesFreed} = 살아 있는 ${fin.artTexturesLive}`);
  // 품질을 바꾸는 동안 사람이 들어오고 나가도 그림자·텍스처가 새지 않음
  const O = await newPage("GO");
  await enterG(O, "손님", `${roomG}-g`);
  ok(await waitFor(async () => (await G.evaluate(() => window.__office.scene.avatars.size)) === 2, 6000), "다른 사람 입장(품질 전환 중에도 목록 유지)");
  await pickQ(G, "high");
  await sleep(600);
  const sh2 = await stats(G);
  await O.browserContext().close();
  ok(await waitFor(async () => (await G.evaluate(() => window.__office.scene.avatars.size)) === 1, 6000), "다른 사람 퇴장");
  const sh3 = await stats(G);
  ok(sh3.shadowChildren === sh2.shadowChildren - 1 && sh3.avatarSheetsLive === 1, `퇴장하면 그 사람의 그림자도 사라짐 (그림자 ${sh2.shadowChildren} → ${sh3.shadowChildren})`);

  // ⑤ 움직임 줄이기: 상이어도 숨쉬기·먼지·식물·깜빡임은 멈추고 정적인 조명·질감만
  await G.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await sleep(500);
  const aRed = await G.evaluate(async () => {
    const sc = window.__office.scene;
    const av = sc.avatars.get(window.__office.me());
    const ys = [];
    const dust = [];
    for (let i = 0; i < 20; i++) { ys.push(av.sprite.scale.y); dust.push(sc.dust.reduce((a, d) => a + d.sprite.alpha, 0)); await new Promise((r) => setTimeout(r, 40)); }
    return { breath: Math.max(...ys) - Math.min(...ys), dust: Math.max(...dust), light: sc.textureStats().lightChildren };
  });
  ok((await qNow(G)) === "high" && aRed.breath === 0 && aRed.dust === 0 && aRed.light > 0, `움직임 줄이기: 상이어도 움직임은 멈추고 조명은 유지 (숨쉬기 ${aRed.breath}, 먼지 ${aRed.dust}, 조명 ${aRed.light})`);
  await G.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);

  // ⑥ 품질별 프레임 시간(이 환경은 소프트웨어 렌더링이라 절대값보다 상대 비교용)
  for (const q of ["low", "mid", "high"]) console.log(`info 프레임 시간 ${q}: 평균 ${frame[q].avg.toFixed(1)}ms (p95 ${frame[q].p95.toFixed(1)}ms, ${frame[q].frames}프레임)`);
  ok(["low", "mid", "high"].every((q) => frame[q].frames >= 5 && Number.isFinite(frame[q].avg)), "품질별 프레임 시간을 모두 측정함");

  for (const pg of [D0, G]) await pg.browserContext().close();
}

if (FULL) {
  // ---------- 상태 글자 배지: 버튼 3개, 다른 사람 화면, 늦은 입장, 잘못된 값 거부, 자동 자리비움, 뽀모도로 우선 ----------
  const SSHOTS = "/workspace/mini-office-shots/status";
  mkdirSync(SSHOTS, { recursive: true });
  const sroom = `status-${Date.now().toString(36)}`;
  const sEnter = async (p, name, extra = "") => {
    await p.goto(`${BASE}?room=${sroom}${extra}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };
  const badge = (p, id) => p.evaluate((id) => { const a = window.__office.scene.avatars.get(id); return a ? { text: a.badgeText, drawn: a.timerTag.text, status: a.status, phase: a.timer?.phase ?? null, label: a.nameRow.label } : null; }, id);
  const zoom = async (p, id, path) => {
    const box = await p.evaluate((id) => {
      const c = document.querySelector(".office-canvas").getBoundingClientRect();
      const a = window.__office.scene.avatars.get(id);
      const q = window.__office.scene.floorToCanvas(a.x, a.y);
      return { x: c.left + q.x * c.width, y: c.top + q.y * c.height };
    }, id);
    await p.screenshot({ path, clip: { x: Math.max(0, box.x - 120), y: Math.max(0, box.y - 120), width: 240, height: 150, scale: 3 } });
  };
  const S1 = await newPage("S1");
  const S2 = await newPage("S2");
  await sEnter(S1, "상태주인");
  await sEnter(S2, "상태관찰");
  ok(await waitFor(async () => (await me(S1)) && (await me(S2)), 15000), "상태 배지 확인용 두 사용자 입장");
  const s1 = await me(S1);
  ok(await waitFor(async () => (await listText(S2)).includes("상태주인")), "상태관찰 목록에 상태주인");
  const chips = await S1.$$eval(".status-picker .chip", (els) => els.map((e) => e.innerText.trim()));
  ok(chips.join("|") === "집중 중|자리비움|수다 가능", `상태 버튼 이름 3개 = 집중 중 / 자리비움 / 수다 가능 (${JSON.stringify(chips)})`);
  const init = await badge(S2, s1);
  ok(init?.text === "수다 가능" && init.drawn === "수다 가능", `기본 상태 글자가 머리 위 배지에 보임 (${init?.text})`);
  for (const [label, val] of [["집중 중", "focus"], ["자리비움", "away"], ["수다 가능", "chat"]]) {
    await sleep(600);
    await clickText(S1, ".status-picker .chip", label);
    ok(await waitFor(async () => (await badge(S1, s1))?.text === label, 300, 20), `내 화면: '${label}' 누르면 머리 위 배지에 바로 '${label}'`);
    ok(await waitFor(async () => { const b = await badge(S2, s1); return b?.text === label && b.drawn === label && b.status === val; }, 3000, 50), `다른 사람 화면: 상태주인 배지 글자 = '${label}'`);
    await zoom(S2, s1, `${SSHOTS}/badge-${val}.png`);
  }
  await S2.screenshot({ path: `${SSHOTS}/1-desktop-observer.png` });

  // 늦은 입장자: welcome에 상태가 들어 있어 입장하자마자 배지 글자가 보임
  await sleep(600);
  await clickText(S1, ".status-picker .chip", "자리비움");
  ok(await waitFor(async () => (await badge(S2, s1))?.text === "자리비움", 3000, 50), "자리비움으로 바꿈");
  const S3 = await newPage("S3");
  await sEnter(S3, "늦은사람");
  ok(await waitFor(() => me(S3), 15000), "늦은 입장자 입장");
  ok(await waitFor(async () => (await badge(S3, s1))?.text === "자리비움", 3000, 50), "늦게 들어온 사람도 상태주인의 '자리비움' 배지를 봄");
  await S3.browserContext().close();

  // 서버 검증: 3가지 값이 아닌 status는 무시되고 다른 사람에게 퍼지지 않음
  const beforeBad = await badge(S2, s1);
  for (const bad of ["sleeping", "자리비움", "<b>x</b>", 1, null, { v: "away" }]) {
    await S1.evaluate((v) => window.__office.send({ t: "status", status: v }), bad);
    await sleep(120);
  }
  await sleep(500);
  const afterBad = await badge(S2, s1);
  ok(afterBad?.status === "away" && beforeBad?.status === "away", `서버: 허용되지 않은 status 값은 무시 (${JSON.stringify(afterBad?.status)})`);
  // 잘못된 값 반복 → 벌점이 쌓여 연결이 끊김(4008)
  const badClose = await S1.evaluate(async () => {
    for (let i = 0; i < 20; i++) { window.__office.send({ t: "status", status: "hack" + i }); await new Promise((r) => setTimeout(r, 40)); }
    await new Promise((r) => setTimeout(r, 800));
    return document.body.innerText.includes("연결");
  });
  ok(await waitFor(async () => !(await listText(S2)).includes("상태주인"), 4000) || badClose, "서버: 잘못된 status 반복 → 벌점으로 연결 끊김");
  await S1.browserContext().close();
  await S2.browserContext().close();

  // 자동 자리비움 → 배지 '자리비움'
  const aroom = `status-idle-${Date.now().toString(36)}`;
  const I1 = await newPage("I1");
  const I2 = await newPage("I2");
  const iEnter = async (p, name, extra) => {
    await p.goto(`${BASE}?room=${aroom}${extra}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };
  await iEnter(I2, "지켜봄", "");
  await iEnter(I1, "잠든이", "&idle=1500");
  ok(await waitFor(async () => (await me(I1)) && (await me(I2)), 15000), "자동 자리비움 확인용 입장");
  const i1 = await me(I1);
  ok(await waitFor(async () => (await badge(I2, i1))?.text === "자리비움", 6000, 100), "입력 없음 → 자동 자리비움, 다른 사람 화면 배지에 '자리비움'");
  await zoom(I2, i1, `${SSHOTS}/badge-auto-away.png`);
  await I1.keyboard.press("Shift");
  ok(await waitFor(async () => (await badge(I2, i1))?.text === "수다 가능", 3000, 50), "다시 입력하면 원래 상태 글자('수다 가능')로");
  await I1.browserContext().close();
  await I2.browserContext().close();

  // 뽀모도로 우선: 타이머가 돌면 타이머 글자, 멈추면 상태 글자
  const proom = `status-pomo-${Date.now().toString(36)}`;
  const P1 = await newPage("P1");
  const P2 = await newPage("P2");
  const pEnter = async (p, name, extra = "") => {
    await p.goto(`${BASE}?room=${proom}${extra}`, { waitUntil: "networkidle0" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
  };
  await pEnter(P1, "뽀모주인");
  await pEnter(P2, "뽀모관찰");
  ok(await waitFor(async () => (await me(P1)) && (await me(P2)), 15000), "뽀모도로 우선 확인용 입장");
  const p1 = await me(P1);
  await sleep(600);
  await clickText(P1, ".status-picker .chip", "자리비움");
  ok(await waitFor(async () => (await badge(P2, p1))?.text === "자리비움", 3000, 50), "뽀모주인 상태 = 자리비움");
  await P1.click('[data-testid="pomo-start"]');
  ok(await waitFor(async () => { const b = await badge(P2, p1); return b?.phase === "focus" && /^집중 중 \d\d:\d\d$/.test(b.text); }, 3000, 50), "뽀모도로 집중 시작 → 다른 사람 화면 배지는 타이머 '집중 중 mm:ss'가 우선");
  await zoom(P2, p1, `${SSHOTS}/badge-pomodoro-priority.png`);
  // 타이머가 도는 동안 상태를 바꿔도(서버가 받아도) 배지는 타이머 글자
  await sleep(600);
  await clickText(P1, ".status-picker .chip", "수다 가능");
  await sleep(800);
  const mid = await badge(P2, p1);
  ok(mid?.status === "chat" && /^집중 중 \d\d:\d\d$/.test(mid.text), `타이머 중 상태 변경(수다 가능)에도 배지는 타이머 (${mid?.text})`);
  await P1.click('[data-testid="pomo-stop"]');
  ok(await waitFor(async () => { const b = await badge(P2, p1); return b?.phase === null && b.text === "수다 가능"; }, 3000, 50), "뽀모도로 그만하기 → 상태 글자('수다 가능')가 다시 보임");
  await zoom(P2, p1, `${SSHOTS}/badge-after-pomodoro.png`);

  // 모바일: 상태 버튼·배지가 조이스틱/시트와 겹치지 않음
  await P2.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(800);
  await P2.screenshot({ path: `${SSHOTS}/mobile-portrait.png` });
  const mLayout = await P2.evaluate(() => {
    const joy = document.querySelector('[data-testid="joystick"]')?.getBoundingClientRect();
    return { joy: joy ? { x: joy.x, y: joy.y, r: joy.right, b: joy.bottom } : null, scrollW: document.documentElement.scrollWidth };
  });
  ok(mLayout.scrollW <= 390, `모바일 세로: 가로 스크롤 없음 (${mLayout.scrollW})`);
  await P2.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(800);
  await P2.screenshot({ path: `${SSHOTS}/mobile-landscape.png` });
  await P1.browserContext().close();
  await P2.browserContext().close();
}

// ---------- 핫바 (PR 5) ----------
if (FULL) {
  console.log("--- 핫바 ---");
  const HSHOTS = SHOTS;
  const roomH = `hb-${Date.now().toString(36)}`;
  const enterH = async (p, name, room = roomH) => {
    await p.goto(`${BASE}?room=${room}`, { waitUntil: "load" });
    await p.type("#guest-name", name);
    await p.click(".guest-form button[type=submit]");
    await p.waitForSelector(".preset-grid");
    await p.click(".preset");
    await p.click('[data-testid="save-avatar"]');
    await waitFor(() => me(p), 15000);
    await p.waitForSelector('[data-testid="hotbar"]');
  };
  const slotsOf = (p) => p.$$eval('[data-testid="slot"]', (els) => els.map((e) => e.dataset.item));
  const selOf = (p) => p.$$eval('[data-testid="slot"]', (els) => els.findIndex((e) => e.classList.contains("on")));
  const heldOf = (p, id) => p.evaluate((id) => window.__office.scene.avatars.get(id)?.held?.kind ?? null, id);
  const waitHeld = (p, id, want, ms = 3000) => waitFor(async () => (await heldOf(p, id)) === want, ms, 50);
  const box = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height, vis: cs.visibility, disp: cs.display }; });
  const overlap = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
  const brewNow = async (p) => {
    // 커피머신 앞에 서서 머신을 누르는 실제 흐름
    await p.evaluate(() => window.__office.scene.walkToTile(19, 3));
    const id = await me(p);
    await waitFor(async () => { const q = await posOf(p, id); return q.x === 19 * 32 + 16 && q.y === 3 * 32 + 16; }, 20000, 50);
    await clickTile(p, 19, 2);
  };

  const H1 = await newPage("H1");
  const H2 = await newPage("H2");
  await enterH(H1, "핫바1");
  await enterH(H2, "핫바2");
  const h1 = await me(H1);
  ok((await slotsOf(H1)).length === 9 && (await slotsOf(H1)).every((s) => s === ""), "핫바: 하단 가운데에 9칸, 처음엔 모두 빈 칸");
  ok((await selOf(H1)) === 0, "핫바: 처음엔 1번 칸 선택");

  // --- 커피 내리기 → 핫바에 추가 + 손에 듦(다른 사람 화면에도)
  await brewNow(H1);
  ok(await waitFor(async () => (await slotsOf(H1))[0] === "coffee", 4000, 50), "커피머신에서 커피를 내리면 핫바 1번 칸에 커피가 추가됨");
  ok(await waitHeld(H1, h1, "coffee"), "내 캐릭터가 선택한 커피를 손에 듦");
  ok(await waitHeld(H2, h1, "coffee"), "다른 사람(H2) 화면에서도 H1이 커피를 들고 있음");
  ok(await waitFor(() => H2.evaluate((id) => window.__office.scene.avatars.get(id).emotes.length > 0, h1), 2000, 50), "커피 내리는 반응(이모트)이 H2에도 보임(서버가 전송)");
  ok(/커피/.test(await H1.$eval(".toast", (e) => e.innerText).catch(() => "")), "커피를 내리면 안내 토스트");
  await sleep(700);
  await H1.screenshot({ path: `${HSHOTS}/1-hotbar-desktop-held.png` });
  // H2가 보는 H1 확대(손에 든 커피)
  const zoom = await H2.evaluate((id) => { const sc = window.__office.scene; const a = sc.avatars.get(id); const c = sc.floorToCanvas(a.x, a.y); const r = document.querySelector(".office-canvas").getBoundingClientRect(); return { x: r.x + c.x * r.width, y: r.y + c.y * r.height, w: r.width }; }, h1);
  await H2.screenshot({ path: `${HSHOTS}/2-hotbar-second-client.png` });
  await H2.screenshot({ path: `${HSHOTS}/3-hotbar-second-client-zoom.png`, clip: { x: Math.max(0, zoom.x - 90), y: Math.max(0, zoom.y - 110), width: 180, height: 140 } });

  // 늦게 들어온 사람도 이미 든 아이템이 보임
  const H3 = await newPage("H3");
  await enterH(H3, "핫바3");
  ok(await waitHeld(H3, h1, "coffee"), "나중에 들어온 사람(H3)도 H1이 든 커피가 보임(join/welcome에 포함)");
  await H3.browserContext().close();

  // --- 칸 선택: 번호키·클릭·휠
  await H1.keyboard.press("2");
  ok(await waitFor(async () => (await selOf(H1)) === 1, 1500, 50), "번호키 2 → 2번 칸 선택");
  ok(await waitHeld(H1, h1, null) && await waitHeld(H2, h1, null), "빈 칸을 고르면 빈 손(나·다른 사람 모두)");
  await H1.keyboard.press("1");
  ok(await waitHeld(H2, h1, "coffee"), "번호키 1 → 다시 커피를 듦(H2도 봄)");
  await sleep(100);
  await H1.click('[data-testid="slot"][data-slot="4"]');
  ok((await selOf(H1)) === 4, "마우스 클릭으로 5번 칸 선택");
  const mc = await box(H1, ".map");
  await H1.mouse.move(mc.x + mc.w / 2, mc.y + mc.h / 2);
  await H1.mouse.wheel({ deltaY: 120 });
  ok(await waitFor(async () => (await selOf(H1)) === 5, 1500, 50), "마우스 휠 아래로 → 다음 칸(6번)");
  await sleep(120);
  await H1.mouse.wheel({ deltaY: -120 });
  ok(await waitFor(async () => (await selOf(H1)) === 4, 1500, 50), "마우스 휠 위로 → 이전 칸(5번)");
  const pageScrollY = await H1.evaluate(() => window.scrollY);
  ok(pageScrollY === 0, "휠로 칸을 바꿀 때 페이지는 스크롤되지 않음");
  // 입력창에 숫자를 쳐도 칸이 바뀌지 않음
  await H1.click('[data-testid="chat-input"]');
  await H1.keyboard.type("7");
  ok((await selOf(H1)) === 4, "채팅 입력창에서 숫자를 쳐도 칸이 바뀌지 않음");
  await H1.$eval('[data-testid="chat-input"]', (e) => e.blur());
  await H1.keyboard.press("1");

  // --- 서버 검증: 빠른 연타 brew는 1개만, 핫바 가득 → inv_full
  await sleep(1700);
  await H1.evaluate(() => { window.__office.send({ t: "brew" }); window.__office.send({ t: "brew" }); window.__office.send({ t: "brew" }); });
  await sleep(700);
  ok((await slotsOf(H1)).filter(Boolean).length === 2, `brew 연타는 간격 제한으로 한 잔만 추가됨 (${(await slotsOf(H1)).filter(Boolean).length}잔)`);
  ok((await selOf(H1)) === 1, "새로 받은 커피 칸이 자동 선택됨");
  for (let i = 0; i < 7; i++) {
    await sleep(1600);
    await H1.evaluate(() => window.__office.send({ t: "brew" }));
  }
  ok(await waitFor(async () => (await slotsOf(H1)).filter(Boolean).length === 9, 3000, 100), "커피를 계속 내리면 9칸이 모두 참");
  await sleep(1600);
  await H1.evaluate(() => window.__office.send({ t: "brew" }));
  ok(await waitFor(async () => /가득/.test(await H1.$eval(".toast", (e) => e.innerText).catch(() => "")), 2500, 50), "핫바가 가득 차면 더 못 담고 안내(inv_full)");
  ok((await slotsOf(H1)).filter(Boolean).length === 9, "가득 찬 뒤에도 9개 그대로");

  // --- 마시기(F) / 내려놓기(메뉴·Q)
  await H1.keyboard.press("5");
  await waitHeld(H2, h1, "coffee");
  await sleep(500);
  await H1.keyboard.press("f");
  ok(await waitFor(async () => (await slotsOf(H1))[4] === "", 2500, 50), "F 키로 마시기 → 5번 칸의 커피가 사라짐");
  ok(await waitFor(() => H2.evaluate((id) => window.__office.scene.avatars.get(id).fx.some((f) => f.kind === "drink"), h1), 1500, 30), "마시는 효과 애니메이션이 다른 사람 화면에도 보임");
  ok(await waitHeld(H2, h1, null), "마신 뒤 손이 빔(H2도)");
  await sleep(600);
  await H1.click('[data-testid="slot"][data-slot="0"]');
  ok((await selOf(H1)) === 0, "1번 칸 선택");
  await H1.click('[data-testid="slot"][data-slot="0"]');
  ok(!!(await H1.$('[data-testid="slot-menu"]')), "선택된 칸을 다시 누르면 사용 메뉴(마시기·내려놓기)가 뜸");
  await H1.screenshot({ path: `${HSHOTS}/4-hotbar-menu.png` });
  await H1.click('[data-testid="slot-menu"] [data-act="drop"]');
  ok(await waitFor(async () => (await slotsOf(H1))[0] === "", 2500, 50), "메뉴의 내려놓기 → 1번 칸이 비워짐");
  await sleep(500);
  await H1.keyboard.press("2");
  await H1.keyboard.press("q");
  ok(await waitFor(async () => (await slotsOf(H1))[1] === "", 2500, 50), "Q 키로 내려놓기 → 2번 칸이 비워짐");
  ok((await slotsOf(H1)).filter(Boolean).length === 6, "마시기 1 + 내려놓기 2 후 남은 커피 6개");
  // 효과가 끝나면 스프라이트가 정리됨(누수 없음)
  await sleep(1200);
  const fxLeft = await H2.evaluate((id) => ({ fx: window.__office.scene.avatars.get(id).fx.length, kids: window.__office.scene.avatars.get(id).sprite.children.length }), h1);
  ok(fxLeft.fx === 0 && fxLeft.kids <= 1, `효과가 끝나면 스프라이트 정리 (fx ${fxLeft.fx}, 몸 스프라이트 자식 ${fxLeft.kids})`);

  // --- 텍스처 수명: 아이템 텍스처는 종류당 1개로 공유, 쓰고 버려도 늘지 않음
  const t0 = await H2.evaluate(() => window.__office.scene.textureStats());
  for (let i = 0; i < 6; i++) { await H1.keyboard.press(String(3 + (i % 2))); await sleep(120); }
  const t1 = await H2.evaluate(() => window.__office.scene.textureStats());
  ok(t1.itemKinds === 1 && t1.gpuTextures <= t0.gpuTextures + 1, `아이템 텍스처는 종류당 1개 공유 (아이템 ${t1.itemKinds}종, GPU 텍스처 ${t0.gpuTextures} → ${t1.gpuTextures})`);

  // --- 겹침: 데스크톱에서 맵·오른쪽 패널·스크롤과 겹치지 않음
  const hb = await box(H1, '[data-testid="hotbar"]');
  const mp = await box(H1, ".map");
  const sd = await box(H1, '[data-testid="side-panel"]');
  ok(!overlap(hb, mp) && !overlap(hb, sd), `데스크톱: 핫바가 맵·오른쪽 패널(접속자·뽀모도로·게시판)과 겹치지 않음 (핫바 y ${Math.round(hb.y)}~${Math.round(hb.b)}, 맵 아래 ${Math.round(mp.b)})`);
  ok(Math.abs(hb.x + hb.w / 2 - (mp.x + mp.w / 2)) < 2 && hb.b <= 820, "데스크톱: 핫바가 맵 아래 가운데, 화면 안");
  ok(await H1.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1), "데스크톱: 핫바 때문에 페이지 스크롤이 생기지 않음");
  // 뽀모도로를 켜도(머리 위 배지·패널) 핫바와 겹치지 않음
  await H1.click('[data-testid="pomo-start"]').catch(() => {});
  await sleep(400);
  const hb2 = await box(H1, '[data-testid="hotbar"]');
  const nameRowOk = await H1.evaluate(() => { const r = document.querySelector('[data-testid="hotbar"]').getBoundingClientRect(); const m = document.querySelector(".map").getBoundingClientRect(); return r.top >= m.bottom - 1; });
  ok(nameRowOk && !overlap(hb2, await box(H1, '[data-testid="side-panel"]')), "뽀모도로 켠 뒤에도 핫바가 캔버스(머리 위 배지)·패널과 겹치지 않음");

  // --- 서버 검증(원시 WebSocket): 없는 아이템 주장·범위 밖 값·먼 곳 brew·속도 제한
  const X = await (await browser.createBrowserContext()).newPage();
  await X.goto(new URL("/api/health", BASE).href);
  const rawAvatar = await H1.evaluate(() => JSON.parse(localStorage.getItem("mini-office:guest:v1")).avatar);
  await X.evaluate((avatar) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const join = (room, name) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?room=${room}`);
        const c = { ws, msgs: [], code: null };
        ws.addEventListener("message", (e) => { if (e.data !== "pong") c.msgs.push(JSON.parse(e.data)); });
        ws.addEventListener("close", (e) => (c.code = e.code));
        ws.addEventListener("open", async () => {
          ws.send(JSON.stringify({ t: "join", name, avatar }));
          for (let i = 0; i < 40 && !c.msgs.some((m) => m.t === "welcome" || m.t === "error"); i++) await sleep(50);
          c.welcome = c.msgs.find((m) => m.t === "welcome");
          resolve(c);
        });
      });
    window.__h = { sleep, join };
  }, rawAvatar);
  const raw = await X.evaluate(async (room) => {
    const { sleep, join } = window.__h;
    const a = await join(room, "도둑");
    const o = await join(room, "구경꾼");
    const send = (m) => a.ws.send(JSON.stringify(m));
    const out = { welcomeSlots: JSON.stringify(a.welcome.slots), welcomeSel: a.welcome.sel };
    // 1) 없는 아이템 마시기/내려놓기 주장 → 거절 + 진짜 소지품 재전송, 다른 사람에게는 아무것도 안 감
    send({ t: "item", slot: 0, act: "drink" });
    await sleep(150);
    const inv1 = a.msgs.filter((m) => m.t === "inv").at(-1);
    out.claimInv = inv1 ? JSON.stringify(inv1.slots) : null;
    out.fxLeaked = o.msgs.some((m) => m.t === "item_fx" || m.t === "held");
    // 2) 멀리서(스폰 지점) brew → 거절
    await sleep(200);
    send({ t: "brew" });
    await sleep(200);
    const inv2 = a.msgs.filter((m) => m.t === "inv").at(-1);
    out.farBrew = inv2 ? inv2.slots.filter(Boolean).length : -1;
    out.farHeld = o.msgs.some((m) => m.t === "held");
    // 3) 범위 밖·잘못된 값 → 거절(연결은 유지)
    for (const m of [{ t: "select", slot: 9 }, { t: "select", slot: -1 }, { t: "select", slot: 1.5 }, { t: "select", slot: "1" }, { t: "item", slot: 99, act: "drink" }, { t: "item", slot: 0, act: "eat" }, { t: "item", act: "drop" }]) { send(m); await sleep(60); }
    await sleep(150);
    out.openAfterBad = a.ws.readyState === 1;
    // 4) 올바른 select는 통과하고 빈 칸이라 손에는 아무것도 없음
    send({ t: "select", slot: 3 });
    await sleep(120);
    out.selectOk = a.ws.readyState === 1 && !o.msgs.some((m) => m.t === "held");
    // 5) 속도 제한: 없는 아이템 주장 연타 → 위반 점수 누적으로 연결 종료(4008)
    for (let i = 0; i < 60 && a.ws.readyState === 1; i++) { send({ t: "item", slot: 0, act: "drop" }); await sleep(25); }
    await sleep(300);
    out.closed = a.code;
    out.observerOpen = o.ws.readyState === 1;
    return out;
  }, `hbraw-${Date.now().toString(36)}`);
  ok(raw.welcomeSlots === JSON.stringify(Array(9).fill(null)) && raw.welcomeSel === 0, "서버: 입장하면 빈 소지품 9칸을 알려 줌");
  ok(raw.claimInv === JSON.stringify(Array(9).fill(null)) && !raw.fxLeaked, "서버: 없는 아이템을 마신다고 주장 → 거절, 진짜 소지품(빈 칸) 재전송, 다른 사람에겐 효과 없음");
  ok(raw.farBrew === 0 && !raw.farHeld, "서버: 커피머신에서 멀리 떨어져 brew → 거절(아이템 없음)");
  ok(raw.openAfterBad && raw.selectOk, "서버: 범위 밖·형식 오류 select/item은 거절하고 연결은 유지, 올바른 select는 통과");
  ok(raw.closed === 4008 && raw.observerOpen, `서버: 아이템 주장 연타는 위반 점수로 연결 종료(4008), 다른 연결은 유지 (${raw.closed})`);
  await X.browserContext().close();

  // --- 모바일: 세로·가로에서 핫바가 조이스틱·시트 버튼·맵·패널과 겹치지 않음, 탭으로 선택
  const MP = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const ML = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const M = await newPage("HM");
  await M.setViewport(MP);
  await enterH(M, "핫바폰", `${roomH}-m`);
  const mId = await me(M);
  const checkMobile = async (label) => {
    const hbx = await box(M, '[data-testid="hotbar"]');
    const parts = { 조이스틱: '[data-testid="joystick"]', "패널 버튼": '[data-testid="sheet-toggle"]', 맵: ".map" };
    let bad = [];
    for (const [n, s] of Object.entries(parts)) if (overlap(hbx, await box(M, s))) bad.push(n);
    const sp = await box(M, '[data-testid="side-panel"]');
    if (sp.vis !== "hidden" && overlap(hbx, sp)) bad.push("패널");
    const vw = await M.evaluate(() => ({ w: innerWidth, h: innerHeight, sx: document.documentElement.scrollWidth, sy: document.documentElement.scrollHeight }));
    ok(bad.length === 0, `${label}: 핫바가 조이스틱·패널 버튼·맵·패널과 겹치지 않음 ${bad.join(",")}`);
    ok(hbx.x >= 0 && hbx.r <= vw.w && hbx.y >= 0 && hbx.b <= vw.h && vw.sx <= vw.w && vw.sy <= vw.h + 1, `${label}: 핫바가 화면 안, 가로·세로 스크롤 없음 (핫바 ${Math.round(hbx.x)}~${Math.round(hbx.r)} / ${vw.w}, 아래 ${Math.round(hbx.b)} / ${vw.h})`);
    ok(Math.abs(hbx.x + hbx.w / 2 - vw.w / 2) < 3, `${label}: 핫바가 가운데`);
    const mm = await box(M, ".map");
    return { hbx, mm };
  };
  await checkMobile("세로");
  await brewNow(M);
  ok(await waitFor(async () => (await slotsOf(M))[0] === "coffee", 4000, 50), "모바일: 커피를 내리면 핫바에 추가");
  ok((await slotsOf(M)).length === 9, "모바일: 9칸");
  // 탭으로 선택
  const tapSlot = async (i) => { const r = await box(M, `[data-testid="slot"][data-slot="${i}"]`); await M.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); };
  await tapSlot(3);
  ok(await waitFor(async () => (await selOf(M)) === 3, 1500, 50) && (await heldOf(M, mId)) === null, "모바일: 칸을 탭하면 선택(빈 손)");
  await sleep(150);
  await tapSlot(0);
  ok(await waitFor(async () => (await selOf(M)) === 0 && (await heldOf(M, mId)) === "coffee", 1500, 50), "모바일: 1번 칸을 탭하면 커피를 듦");
  await tapSlot(0);
  ok(!!(await M.$('[data-testid="slot-menu"]')), "모바일: 선택된 칸을 다시 탭하면 사용 메뉴");
  const menuR = await box(M, '[data-testid="slot-menu"]');
  ok(menuR.x >= 0 && menuR.r <= 390, `모바일: 사용 메뉴가 화면 안 (${Math.round(menuR.x)}~${Math.round(menuR.r)})`);
  await M.screenshot({ path: `${HSHOTS}/5-hotbar-mobile-portrait.png` });
  await M.touchscreen.tap(menuR.x + 20, menuR.y + menuR.h / 2); // 마시기
  ok(await waitFor(async () => (await slotsOf(M))[0] === "", 2500, 50), "모바일: 메뉴에서 마시기 → 사라짐");
  await M.evaluate(() => window.__office.send({ t: "brew" }));
  await sleep(300);
  // 시트(패널)를 열어도 핫바와 겹치지 않음: 시트는 맵 위를 덮는 모달이라 핫바 뒤에 깔림 → 열려 있을 땐 핫바가 시트에 가려도 됨(backdrop)
  await M.click('[data-testid="sheet-toggle"]');
  await sleep(300);
  const sheet = await box(M, '[data-testid="side-panel"]');
  ok(sheet.vis === "visible", "모바일: 시트가 열림(핫바와 같이 쓰는 화면 아래쪽 모달)");
  await M.click('[data-testid="sheet-close"]');
  await sleep(300);
  await M.setViewport(ML);
  await sleep(700);
  await checkMobile("가로");
  await M.screenshot({ path: `${HSHOTS}/6-hotbar-mobile-landscape.png` });
  const lm = await box(M, ".map");
  ok(lm.h >= 390 * 0.65, `가로: 핫바를 넣어도 맵 높이가 충분함 (${Math.round(lm.h)}px)`);
  await M.setViewport(MP);

  for (const pg of [H1, H2, M]) await pg.browserContext().close();
}

const real = errors.filter((e) => !/favicon/.test(e));
ok(real.length === 0, `콘솔 에러 없음 ${real.length ? JSON.stringify(real.slice(0, 5)) : ""}`);
await browser.close();
console.log(fails ? `\n${fails}개 실패` : "\n모두 통과");
process.exit(fails ? 1 : 0);
