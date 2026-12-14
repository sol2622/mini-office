import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { OfficeScene } from "../game/OfficeScene";
import { DEFAULT_HEARTBEAT, OfficeConnection, type Heartbeat } from "../game/net";
import { CHAT_MAX_LEN, HELD_LABEL, STATUS_MIN_INTERVAL_MS, isValidRoomName, EMOTES, EMOTE_LABEL, STATUSES, STATUS_LABEL, type BoardPost, BOARD_MAX_POSTS, type ChatMessage, type ClientMsg, type Emote, type HeldKind, type ServerMsg, type Status, type UserState } from "../shared/protocol";
import { MAP_LABEL } from "../shared/map";
import { AvatarPreview } from "./AvatarPreview";
import { BoardPanel } from "./Board";
import { CoffeePicker } from "./CoffeePicker";
import { Hotbar, type HotbarSlot } from "./Hotbar";
import { Joystick, isTouchDevice } from "./Joystick";
import { QualityMenu } from "./QualityMenu";
import { ShopPanel } from "./ShopPanel";
import { clearSavedQuality, decideDefaultQuality, initialQuality, readDeviceSignals, saveQuality, type Quality } from "../game/quality";
import { isStandalone, useFullscreen } from "./useFullscreen";
import { PomodoroPanel, usePomodoro, type PomodoroApi } from "./Pomodoro";
import { defaultProgress, loadAccount, saveProgress, SHOP_SHOES, type GuestProfile, type PlayerProgress } from "../storage";

const EMOTE_ICON: Record<Emote, string> = { wave: "👋", heart: "❤️", clap: "👏", coffee: "☕" };

/** 입력이 없으면 자동으로 자리비움이 되는 시간. 테스트용으로 ?idle=ms 로 바꿀 수 있어요. */
function idleMsFromUrl() {
  const v = Number(new URLSearchParams(location.search).get("idle"));
  return Number.isFinite(v) && v >= 1000 ? v : 5 * 60 * 1000;
}

/** 개발 모드 전용: ?hb=핑간격ms,응답제한ms 로 하트비트 시간을 줄여 테스트해요. 프로덕션에서는 항상 기본값이에요. */
function heartbeatFromQuery(): Heartbeat {
  if (!import.meta.env.DEV) return DEFAULT_HEARTBEAT;
  const [ping, timeout] = (new URLSearchParams(location.search).get("hb") ?? "").split(",").map(Number);
  if (ping >= 200 && timeout >= 200) return { pingMs: ping, pongTimeoutMs: timeout };
  return DEFAULT_HEARTBEAT;
}

function roomFromUrl() {
  const r = new URLSearchParams(location.search).get("room") ?? "main";
  return isValidRoomName(r) ? r : "main";
}

export function Office({ profile, onEdit, onLogout, onRename }: { profile: GuestProfile; onEdit: () => void; onLogout: () => void; onRename: (taken: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const connRef = useRef<OfficeConnection | null>(null);
  const meRef = useRef<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [users, setUsers] = useState<Record<string, UserState>>({});
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [board, setBoard] = useState<BoardPost[]>([]);
  const [tab, setTab] = useState<"chat" | "board">("chat");
  const [boardUnread, setBoardUnread] = useState(false);
  const tabRef = useRef<"chat" | "board">("chat");
  tabRef.current = tab;
  const [conn, setConn] = useState<"connecting" | "open" | "closed">("connecting");
  const [toast, setToast] = useState<string | null>(null);
  const [coffeeOpen, setCoffeeOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [hotbarSlot, setHotbarSlot] = useState<HotbarSlot>("hands");
  const [ownedCoffee, setOwnedCoffee] = useState<Set<HeldKind>>(() => new Set());
  const [progress, setProgress] = useState<PlayerProgress>(() => loadAccount(profile.name)?.progress ?? defaultProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const workEarnAcc = useRef(0);
  const [fatal, setFatal] = useState<string | null>(null);
  const [nameTaken, setNameTaken] = useState(false);
  const [text, setText] = useState("");
  const logRef = useRef<HTMLOListElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  // 그래픽 품질: 저장된 값이 있으면 그것, 없으면 기기를 보고 하/중 중에서 정해요(상은 직접 고를 때만).
  const [q0] = useState(initialQuality);
  const [quality, setQuality] = useState<Quality>(q0.quality);
  const [qSource, setQSource] = useState<"saved" | "auto">(q0.source);
  const [qReasons, setQReasons] = useState<string[]>(q0.reasons);
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const pickQuality = (q: Quality) => {
    saveQuality(q);
    setQuality(q);
    setQSource("saved");
    setQReasons(["직접 고른 설정"]);
  };
  const autoQuality = () => {
    clearSavedQuality();
    const d = decideDefaultQuality(readDeviceSignals());
    setQuality(d.quality);
    setQSource("auto");
    setQReasons(d.reasons);
  };
  const fs = useFullscreen(rootRef);
  /** 터치 기기에서만 조이스틱·작은 화면용 패널 버튼을 보여요 */
  const [touch] = useState(isTouchDevice);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef(false);
  sheetRef.current = sheetOpen;
  const [chatUnread, setChatUnread] = useState(false);
  const [tipHidden, setTipHidden] = useState(() => {
    try {
      return localStorage.getItem("mini-office:a2hs-tip") === "1";
    } catch {
      return false;
    }
  });
  const showTip = touch && !fs.supported && !isStandalone() && !tipHidden;
  const room = useMemo(roomFromUrl, []);

  const pomoRef = useRef<PomodoroApi | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const usersRef = useRef<Record<string, UserState>>({});
  const flash = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  };

  useEffect(() => {
    sceneRef.current?.setSpeedMult(progress.shoes ? 1 + SHOP_SHOES.speedBonus : 1);
  }, [progress.shoes]);

  // 업무 의자(집중)에 앉아 있으면 1분당 1원
  useEffect(() => {
    const id = window.setInterval(() => {
      const meId = meRef.current;
      const u = meId ? usersRef.current[meId] : null;
      if (!u || u.status !== "focus") {
        workEarnAcc.current = 0;
        return;
      }
      workEarnAcc.current += 1;
      if (workEarnAcc.current < 60) return;
      workEarnAcc.current = 0;
      setProgress((p) => {
        const next = { ...p, coins: p.coins + 1 };
        saveProgress(profile.name, next);
        return next;
      });
      flash("💼 근무 수당 +1원");
    }, 1000);
    return () => window.clearInterval(id);
  }, [profile.name]);

  useEffect(() => {
    const scene = new OfficeScene({
      onMove: (x, y, dir, moving) => connRef.current?.send({ t: "move", x, y, dir, moving }),
      onSeat: (kind) => setMyStatus(kind === "focus" ? "focus" : "chat", true),
      onInteract: (kind, detail) => {
        if (kind === "coffee") setCoffeeOpen(true);
        else if (kind === "shop") setShopOpen(true);
        else if (kind === "food") flash(detail === "icecream" ? "🍦 아이스크림 트럭이에요!" : "🌭 핫도그 트럭이에요!");
      },
      onWarp: (mapId) => {
        connRef.current?.send({ t: "warp", mapId });
      },
    }, qualityRef.current);
    sceneRef.current = scene;
    scene.setSpeedMult(progressRef.current.shoes ? 1 + SHOP_SHOES.speedBonus : 1);
    const ready = scene.init(host.current!);

    const onMsg = (m: ServerMsg) => {
      switch (m.t) {
        case "welcome": {
          // 재접속이면 기존 사람들을 지우고 새로 그려요.
          for (const id of Object.keys(usersRef.current)) scene.removeUser(id);
          meRef.current = m.you;
          setMe(m.you);
          const map: Record<string, UserState> = {};
          for (const u of m.users) {
            map[u.id] = u;
            scene.upsertUser(u);
          }
          scene.setMe(m.you);
          usersRef.current = map;
          setUsers(map);
          setChat(m.chat);
          setBoard(m.board ?? []);
          {
            // 재접속 시 손에 든 커피·핫바·맵 복원
            const mine = map[m.you];
            const owned = new Set<HeldKind>();
            if (mine?.held === "americano" || mine?.held === "iced") owned.add(mine.held);
            setOwnedCoffee(owned);
            setHotbarSlot(mine?.held === "americano" || mine?.held === "iced" ? mine.held : "hands");
            if (mine?.mapId) scene.setMap(mine.mapId, mine.x, mine.y);
          }
          pomoRef.current?.resend(); // 재접속이면 서버가 모르는 내 타이머를 다시 알려요
          break;
        }
        case "joined":
          scene.upsertUser(m.user);
          updateUsers((u) => ({ ...u, [m.user.id]: m.user }));
          break;
        case "moved":
          scene.setRemoteTarget(m.id, m.x, m.y, m.dir, m.moving);
          break;
        case "correct":
          // 서버가 이동을 거절(과속·벽 통과): 서버 위치로 되돌려요
          scene.correctMe(m.x, m.y);
          break;
        case "chat":
          scene.showBubble(m.msg.userId, m.msg.text);
          setChat((c) => [...c.slice(-99), m.msg]);
          if (!sheetRef.current && m.msg.userId !== meRef.current) setChatUnread(true);
          break;
        case "board_post":
          setBoard((b) => [...b.filter((p) => p.id !== m.post.id), m.post].slice(-BOARD_MAX_POSTS));
          if (tabRef.current !== "board") setBoardUnread(true);
          break;
        case "timer":
          scene.setTimer(m.id, m.timer);
          break;
        case "status":
          scene.setStatus(m.id, m.status);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], status: m.status } } : u));
          break;
        case "emote":
          scene.showEmote(m.id, m.emote);
          break;
        case "hold":
          scene.setHeld(m.id, m.item);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], held: m.item } } : u));
          break;
        case "warped":
          scene.applyWarp(m.id, m.mapId, m.x, m.y);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], mapId: m.mapId, x: m.x, y: m.y, moving: false } } : u));
          if (m.id === meRef.current) flash(`🗺️ ${MAP_LABEL[m.mapId]}(으)로 이동했어요`);
          break;
        case "left":
          scene.removeUser(m.id);
          updateUsers((u) => {
            const n = { ...u };
            delete n[m.id];
            return n;
          });
          break;
        case "error":
          if (m.code === "name_taken") {
            setFatal(m.message);
            setNameTaken(true);
          } else if (m.code === "full" || m.code === "bad_join") setFatal(m.message);
          else flash(m.message);
          break;
      }
    };

    let connection: OfficeConnection | null = null;
    ready.then(() => {
      if (sceneRef.current !== scene) return;
      connection = new OfficeConnection(room, () => ({ t: "join", name: profile.name, avatar: profile.avatar }), onMsg, setConn, heartbeatFromQuery());
      connRef.current = connection;
      connection.connect();
    });
    // 테스트·디버그용 훅: 개발 모드에서만 만들어요(프로덕션 번들에는 들어가지 않아요).
    if (import.meta.env.DEV) {
      (window as unknown as { __office?: unknown }).__office = {
        scene,
        me: () => meRef.current,
        pos: (id?: string) => scene.getPosition(id ?? meRef.current ?? ""),
        /** 테스트용: 원시 메시지 보내기(서버 검증 확인) */
        send: (m: ClientMsg) => connRef.current?.send(m),
        /** 테스트용: 하트비트 통계 */
        conn: () => connRef.current?.stats,
        quality: () => scene.getQuality(),
        decide: decideDefaultQuality,
      };
    }

    return () => {
      connection?.close();
      connRef.current = null;
      sceneRef.current = null;
      scene.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, profile]);

  // 품질을 바꾸면 새로고침 없이 바로 적용해요.
  useEffect(() => {
    sceneRef.current?.setQuality(quality);
  }, [quality]);

  const updateUsers = (fn: (u: Record<string, UserState>) => Record<string, UserState>) => {
    usersRef.current = fn(usersRef.current);
    setUsers(usersRef.current);
  };

  // 서버는 status를 500ms에 한 번만 받아요. 너무 붙어서 보내야 하면(예: 자동 자리비움 직후 복귀) 마지막 것만 조금 미뤄서 보내요.
  const lastStatusSent = useRef(0);
  const pendingStatus = useRef<{ s: Status; timer: number } | null>(null);
  function sendStatus(s: Status) {
    if (pendingStatus.current) window.clearTimeout(pendingStatus.current.timer);
    pendingStatus.current = null;
    const wait = STATUS_MIN_INTERVAL_MS + 30 - (Date.now() - lastStatusSent.current);
    const go = () => {
      pendingStatus.current = null;
      lastStatusSent.current = Date.now();
      connRef.current?.send({ t: "status", status: s });
    };
    // 내 머리 위 배지는 서버 응답을 기다리지 않고 바로 바꿔요(서버가 거절하면 서버가 알려 준 지금 상태로 돌아가요).
    const id = meRef.current;
    if (id) {
      sceneRef.current?.setStatus(id, s);
      updateUsers((u) => (u[id] ? { ...u, [id]: { ...u[id], status: s } } : u));
    }
    if (wait <= 0) go();
    else pendingStatus.current = { s, timer: window.setTimeout(go, wait) };
  }

  // 자동 자리비움: 한동안 키보드·마우스 입력이 없으면 자리비움, 다시 입력하면 원래 상태로
  const autoAwayPrev = useRef<Status | null>(null);
  useEffect(() => {
    const idleMs = idleMsFromUrl();
    let last = Date.now();
    const active = () => {
      last = Date.now();
      const id = meRef.current;
      const prev = autoAwayPrev.current;
      if (id && prev && usersRef.current[id]?.status === "away") {
        autoAwayPrev.current = null;
        sendStatus(prev);
      }
    };
    const timer = window.setInterval(() => {
      const id = meRef.current;
      const cur = id ? usersRef.current[id]?.status : undefined;
      if (!id || !cur || cur === "away" || Date.now() - last < idleMs) return;
      if (pomoRef.current?.run?.phase === "focus") return; // 집중 타이머가 도는 동안은 자리비움으로 바꾸지 않아요
      autoAwayPrev.current = cur;
      sendStatus("away");
      flash("🌙 한동안 입력이 없어서 자리비움으로 바꿨어요");
    }, 500);
    const evs = ["keydown", "pointerdown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, active, { passive: true }));
    return () => {
      window.clearInterval(timer);
      evs.forEach((e) => window.removeEventListener(e, active));
    };
  }, []);

  function setMyStatus(s: Status, auto = false) {
    const id = meRef.current;
    if (!id) return;
    autoAwayPrev.current = null;
    if (usersRef.current[id]?.status === s) return;
    sendStatus(s);
    if (auto) flash(s === "focus" ? "💻 책상에 앉았어요 · 집중 중" : "🛋️ 소파에 앉았어요 · 수다 가능");
  }

  // 개인 뽀모도로: 집중이 시작되면 상태를 집중 중, 휴식이 시작되면 수다 가능으로 바꾸고, 서버에는 단계가 바뀔 때만 남은 시간을 보내요.
  const pomo = usePomodoro({
    onPhase: (phase, ms, why) => {
      if (phase) {
        connRef.current?.send({ t: "timer", phase, ms });
        if (why === "resend") return;
        setMyStatus(phase === "focus" ? "focus" : "chat");
        flash(phase === "focus" ? "🍅 집중 시작! 힘내요" : "☕ 집중 끝! 휴식 시간이에요");
      } else {
        connRef.current?.send({ t: "timer", phase: "off" });
        if (why === "done") flash("🌿 휴식 끝! 다시 시작해 볼까요?");
      }
    },
  });
  pomoRef.current = pomo;

  const sendChat = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    connRef.current?.send({ t: "chat", text: t.slice(0, CHAT_MAX_LEN) });
    setText("");
  };

  const applyHold = (slot: HotbarSlot) => {
    const item = slot === "hands" ? null : slot;
    setHotbarSlot(slot);
    sceneRef.current?.setHeld(meRef.current ?? "", item);
    connRef.current?.send({ t: "hold", item });
  };

  const selectHotbar = (slot: HotbarSlot) => {
    if (slot !== "hands" && !ownedCoffee.has(slot)) {
      flash("커피머신에서 먼저 뽑아 주세요");
      return;
    }
    applyHold(slot);
  };

  const brewCoffee = (kind: HeldKind) => {
    setCoffeeOpen(false);
    setOwnedCoffee((prev) => new Set(prev).add(kind));
    connRef.current?.send({ t: "emote", emote: "coffee" });
    applyHold(kind);
    flash(`${kind === "iced" ? "🥤" : "☕"} ${HELD_LABEL[kind]} 내렸어요! 핫바에서 바꿔 들 수 있어요`);
  };

  const buyShoes = () => {
    if (progress.shoes) {
      flash("이미 운동화를 갖고 있어요");
      return;
    }
    if (progress.coins < SHOP_SHOES.price) {
      flash(`돈이 부족해요 (필요 ${SHOP_SHOES.price}원)`);
      return;
    }
    const next = { coins: progress.coins - SHOP_SHOES.price, shoes: true };
    setProgress(next);
    saveProgress(profile.name, next);
    sceneRef.current?.setSpeedMult(1 + SHOP_SHOES.speedBonus);
    setShopOpen(false);
    flash(`👟 ${SHOP_SHOES.name} 구매! 이동 속도 +20%`);
  };

  const ownedCoffeeRef = useRef(ownedCoffee);
  ownedCoffeeRef.current = ownedCoffee;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const map: Record<string, HotbarSlot> = { Digit1: "hands", Digit2: "americano", Digit3: "iced", Numpad1: "hands", Numpad2: "americano", Numpad3: "iced" };
      const slot = map[e.code];
      if (!slot) return;
      e.preventDefault();
      if (slot !== "hands" && !ownedCoffeeRef.current.has(slot)) {
        flash("커피머신에서 먼저 뽑아 주세요");
        return;
      }
      const item = slot === "hands" ? null : slot;
      setHotbarSlot(slot);
      const id = meRef.current;
      if (id) sceneRef.current?.setHeld(id, item);
      connRef.current?.send({ t: "hold", item });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [chat]);

  const list = Object.values(users).sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name, "ko")));
  const myStatus = me ? users[me]?.status : undefined;

  return (
    <main ref={rootRef} className={`office${fs.fake ? " fake-fs" : ""}${fs.active ? " is-fs" : ""}`} data-testid="office-root" data-quality={quality} data-fs={fs.real ? "real" : fs.fake ? "fake" : "off"}>
      <header className="office-head">
        <div className="logo small">
          <span className="logo-dot" />
          미니오피스
        </div>
        <span className="room">#{room}</span>
        <span className={`conn ${conn}`}>{conn === "open" ? "연결됨" : conn === "connecting" ? "연결 중…" : "다시 연결 중…"}</span>
        <span className="coins" data-testid="coins" title="업무 의자에서 1분당 1원">
          💰 {progress.coins}원{progress.shoes ? " · 👟" : ""}
        </span>
        <div className="spacer" />
        <div className="me-chip">
          <AvatarPreview avatar={profile.avatar} scale={1} walk={false} />
          <span>{profile.name}</span>
        </div>
        <QualityMenu quality={quality} source={qSource} reasons={qReasons} onPick={pickQuality} onAuto={autoQuality} />
        {!isStandalone() && (
          <button className="btn btn-ghost fs-btn" onClick={fs.toggle} aria-pressed={fs.active} data-testid="fs-toggle" title={fs.active ? "전체화면 해제" : "전체화면"}>
            <span aria-hidden>⛶</span>
            <span className="hide-compact">{fs.active ? " 전체화면 해제" : " 전체화면"}</span>
            <span className="sr-only">{fs.active ? "전체화면 해제" : "전체화면"}</span>
          </button>
        )}
        <button className="btn btn-ghost" onClick={onEdit} data-testid="edit-avatar">
          <span className="hide-compact">미니미 </span>꾸미기
        </button>
        <button className="btn btn-ghost" onClick={onLogout}>
          나가기
        </button>
      </header>

      <div className="office-body">
        <section className="map-wrap">
          <div className="map" ref={host} />
          <p className="hint">이동 · 책상=집중(분당 1원) · 아래 빛나는 바닥으로 광장 · 광장 상점·푸드트럭 · 핫바 1~3</p>
          {showTip && (
            <div className="a2hs" role="note" data-testid="a2hs-tip">
              <span>📲 주소창 없이 크게 보려면 공유 버튼 → <b>홈 화면에 추가</b>로 열어 보세요.</span>
              <button
                className="btn btn-ghost"
                aria-label="안내 닫기"
                onClick={() => {
                  setTipHidden(true);
                  try {
                    localStorage.setItem("mini-office:a2hs-tip", "1");
                  } catch {
                    /* 저장 못 해도 이번엔 닫아요 */
                  }
                }}
              >
                ✕
              </button>
            </div>
          )}
          <Hotbar selected={hotbarSlot} owned={ownedCoffee} onSelect={selectHotbar} />
          <CoffeePicker open={coffeeOpen} onPick={brewCoffee} onClose={() => setCoffeeOpen(false)} />
          <ShopPanel open={shopOpen} coins={progress.coins} hasShoes={progress.shoes} onBuyShoes={buyShoes} onClose={() => setShopOpen(false)} />
          {toast && (
            <div className="toast" role="status">
              {toast}
            </div>
          )}
          {fatal && (
            <div className="fatal" role="alert" data-testid="fatal">
              <div className="fatal-box">
                <p>{fatal}</p>
                {nameTaken && (
                  <button className="btn btn-primary" data-testid="rename" onClick={() => onRename(profile.name)}>
                    이름만 다시 정하기
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {sheetOpen && <div className="sheet-backdrop" data-testid="sheet-backdrop" onClick={() => setSheetOpen(false)} />}
        <aside className={sheetOpen ? "side open" : "side"} data-testid="side-panel">
          <div className="sheet-head">
            <b>패널</b>
            <button className="btn btn-ghost" data-testid="sheet-close" aria-label="패널 닫기" onClick={() => setSheetOpen(false)}>
              ✕ 닫기
            </button>
          </div>
          <section className="card panel">
            <h2>
              접속자 <span className="count">{list.length}</span>
            </h2>
            <ul className="users" data-testid="user-list">
              {list.map((u) => (
                <li key={u.id}>
                  <AvatarPreview avatar={u.avatar} scale={1} walk={false} />
                  <span className="uname">
                    {u.name}
                    {u.id === me && <em> (나)</em>}
                  </span>
                  <span className={`status ${u.status}`}>{STATUS_LABEL[u.status]}</span>
                </li>
              ))}
            </ul>
            <div className="status-picker" role="radiogroup" aria-label="내 상태">
              {STATUSES.map((s) => (
                <button key={s} role="radio" aria-checked={myStatus === s} className={myStatus === s ? `chip on ${s}` : "chip"} onClick={() => setMyStatus(s)}>
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="emotes">
              {EMOTES.filter((e) => e !== "coffee").map((e) => (
                <button key={e} className="emote-btn" data-emote={e} onClick={() => connRef.current?.send({ t: "emote", emote: e })} title={EMOTE_LABEL[e]}>
                  <span aria-hidden>{EMOTE_ICON[e]}</span> {EMOTE_LABEL[e]}
                </button>
              ))}
            </div>
          </section>

          <PomodoroPanel pomo={pomo} />

          <div className="tabs" role="tablist" aria-label="대화와 게시판">
            <button role="tab" aria-selected={tab === "chat"} className={tab === "chat" ? "tab on" : "tab"} data-testid="tab-chat" onClick={() => setTab("chat")}>
              💬 대화
            </button>
            <button
              role="tab"
              aria-selected={tab === "board"}
              className={tab === "board" ? "tab on" : "tab"}
              data-testid="tab-board"
              onClick={() => {
                setTab("board");
                setBoardUnread(false);
              }}
            >
              📌 게시판 {board.length > 0 && <span className="count">{board.length}</span>}
              {boardUnread && <span className="dot" data-testid="board-unread" aria-label="새 글" />}
            </button>
          </div>
          <section className="card panel chat" hidden={tab !== "chat"}>
            <h2>대화</h2>
            <ol className="log" ref={logRef} data-testid="chat-log">
              {chat.length === 0 && <li className="empty">아직 대화가 없어요. 먼저 인사해 보세요!</li>}
              {chat.map((c) => (
                <li key={c.id} className={c.userId === me ? "mine" : ""}>
                  <b>{c.name}</b>
                  <span>{c.text}</span>
                  <time>{new Date(c.ts).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</time>
                </li>
              ))}
            </ol>
            <form onSubmit={sendChat} className="chat-form">
              <input
                className="input"
                value={text}
                maxLength={CHAT_MAX_LEN}
                onChange={(e) => setText(e.target.value)}
                placeholder="메시지 입력 후 Enter (말풍선으로 떠요)"
                aria-label="채팅 메시지"
                data-testid="chat-input"
              />
              <button className="btn btn-primary" type="submit">
                보내기
              </button>
            </form>
          </section>

          <section className="card panel boardcard" hidden={tab !== "board"}>
            <BoardPanel posts={board} me={me} onPost={(text) => connRef.current?.send({ t: "board_post", text })} />
          </section>
        </aside>
      </div>

      {!sheetOpen && (
        <button
          className="btn btn-primary sheet-toggle"
          data-testid="sheet-toggle"
          onClick={() => {
            setSheetOpen(true);
            setChatUnread(false);
          }}
        >
          💬 대화·접속자
          {(chatUnread || boardUnread) && <span className="dot" data-testid="sheet-unread" aria-label="새 글" />}
        </button>
      )}
      {touch && <Joystick onDir={(x, y) => sceneRef.current?.setJoystick(x, y)} />}
    </main>
  );
}
