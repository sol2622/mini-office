// 두 개의 헤드리스 브라우저로 게스트 입장 → 미니미 생성 → 실시간 이동/채팅/이모트/상태를 확인해요.
// 사용: BASE=http://127.0.0.1:5173 SHOTS=./test-shots CHROME=/usr/bin/google-chrome npm run test:e2e
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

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

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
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
await A.keyboard.up("ArrowRight");
await A.keyboard.up("ArrowDown");
const d1 = await posOf(A, aId);
const dd = Math.hypot(d1.x - d0.x, d1.y - d0.y);
ok(d1.x - d0.x > 20 && Math.abs(d1.y - d0.y) < 3 && d1.dir === "right", `대각선(두 키) 이동: 바닥 +x로 ${Math.round(d1.x - d0.x)}px, 방향 SE`);
ok(dd < 120 * 0.5 * 1.25, `대각선 속도 정규화 (${Math.round(dd)}px / 0.5s)`);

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

// 상태: 수동 변경
await clickText(A, ".status-picker .chip", "자리 비움");
ok(await waitFor(async () => /진우[^\n]*\n?[^\n]*자리 비움/.test(await listText(B))), "A 상태(자리 비움)가 B 목록에 반영");
ok(await waitFor(() => B.evaluate((id) => window.__office.scene.avatars.get(id).badgeStatus === "away", aId)), "B 화면 A 머리 위 상태 배지 = 자리 비움");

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
  await waitFor(async () => { const p = await posOf(B, bId); return p.x === 19 * 32 + 16 && p.y === 3 * 32 + 16; }, 8000);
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
  ok(await waitFor(async () => /세번째[^\n]*\n?[^\n]*자리 비움/.test(await listText(A)), 6000), "세번째 입력 없음 → 자동 자리 비움");
  ok(await waitFor(() => A.evaluate((id) => window.__office.scene.avatars.get(id)?.badgeStatus === "away", cId)), "A 화면 세번째 상태 배지 = 자리 비움");
  await C.browserContext().close();
  ok(await waitFor(async () => !(await listText(A)).includes("세번째"), 5000), "세번째 나가면 A 목록에서 사라짐");

  // 재방문: 저장된 게스트는 바로 오피스, 미니미 다시 꾸미기
  // 오피스가 바로 열리면 WebSocket이 붙어서 networkidle0이 오지 않을 수 있어요. load 후 웰컴을 기다려요.
  await A.reload({ waitUntil: "load" });
  ok(await waitFor(() => me(A)), "A 새로고침 → 저장된 프로필로 바로 오피스");
  ok(!(await A.$("#guest-name")), "재방문 시 입장 화면 건너뜀");
  await A.click('[data-testid="edit-avatar"]');
  ok(!!(await A.waitForSelector(".custom-card", { timeout: 3000 })), "미니미 꾸미기 화면 다시 열림");
  await clickText(A, ".chip", "안경");
  await A.click('[data-testid="save-avatar"]');
  ok(await waitFor(() => me(A)), "꾸미고 저장 → 오피스 복귀");
}

const real = errors.filter((e) => !/favicon/.test(e));
ok(real.length === 0, `콘솔 에러 없음 ${real.length ? JSON.stringify(real.slice(0, 5)) : ""}`);
await browser.close();
console.log(fails ? `\n${fails}개 실패` : "\n모두 통과");
process.exit(fails ? 1 : 0);
