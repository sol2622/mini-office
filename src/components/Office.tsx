import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { OfficeScene } from "../game/OfficeScene";
import { DEFAULT_HEARTBEAT, OfficeConnection, type Heartbeat } from "../game/net";
import { CHAT_MAX_LEN, COFFEE_BUFF_MS, COFFEE_SPEED, HELD_LABEL, MENU_PRICE, MENU_WAGE, STATUS_DESC, STATUS_MIN_INTERVAL_MS, isCoffeeKind, isHeldKind, isRideId, isValidRoomName, STATUSES, STATUS_LABEL, clampPomoMin, type BoardPost, BOARD_MAX_POSTS, type ChatMessage, type ClientMsg, type CoffeeKind, type DmMessage, type HeldItem, type HeldKind, type RideId, type ServerMsg, type Status, type UserState } from "../shared/protocol";
import { MAP_IDS, MAP_LABEL, TILE, applyFurnitureEdit, defaultFurniture, getMap, type Furniture, type FurnitureKind, type FurnitureOp, type StationId } from "../shared/map";
import { EditPanel } from "./EditPanel";
import { AvatarPreview } from "./AvatarPreview";
import { BoardPanel } from "./Board";
import { CoffeePicker } from "./CoffeePicker";
import { FoodPicker } from "./FoodPicker";
import { HOTBAR_SLOTS, Hotbar, type HotbarSlot } from "./Hotbar";
import { Joystick, isTouchDevice } from "./Joystick";
import { QualityMenu } from "./QualityMenu";
import { ShopPanel } from "./ShopPanel";
import { clearSavedQuality, decideDefaultQuality, initialQuality, readDeviceSignals, saveQuality, type Quality } from "../game/quality";
import { isStandalone, useFullscreen } from "./useFullscreen";
import { fmt, usePomodoro, type PomodoroApi } from "./Pomodoro";
import {
  defaultProgress,
  loadAccount,
  loadCafeSoundOn,
  loadTodayGoal,
  saveCafeSoundOn,
  saveProgress,
  saveTodayGoal,
  SHOP_SHOES,
  type GuestProfile,
  type PlayerProgress,
} from "../storage";
import { RIDES, travelMult } from "../shared/rides";
import {
  CalendarPage,
  FocusPage,
  MembersPage,
  SettingsPage,
  TasksPage,
  bootstrapWorkspace,
  persistEvents,
  persistTodos,
} from "./WorkspacePages";
import { appendFocusSession, todayISO, type CalendarEvent, type DatedTodo, type FocusSession, type WorkspaceSettings } from "../workspaceData";

/** 지도 확대 범위: 0.8배(조금 작게) ~ 2.5배. 핀치·+/- 버튼이 같은 범위를 써요. */
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.5;
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +z.toFixed(3)));
/** 확대했을 때 지도 가장자리가 화면 밖으로 나가 빈 곳이 보이지 않게 이동 범위를 제한해요. */
const clampPan = (z: number, p: { x: number; y: number }, w: number, h: number) => {
  const mx = Math.max(0, ((z - 1) * w) / 2);
  const my = Math.max(0, ((z - 1) * h) / 2);
  return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
};

type AppView = "office" | "tasks" | "calendar" | "focus" | "members" | "settings";

const NAV: { id: AppView; label: string; icon: string; kbd?: string }[] = [
  { id: "office", label: "작업실", icon: "⌂", kbd: "⌘1" },
  { id: "tasks", label: "할 일", icon: "☑", kbd: "⌘2" },
  { id: "calendar", label: "캘린더", icon: "▦", kbd: "⌘3" },
  { id: "focus", label: "집중 기록", icon: "◷", kbd: "⌘4" },
  { id: "members", label: "멤버", icon: "♧" },
];

function todayLabel() {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase();
}
function todayKo() {
  return new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
}

/** 입력이 없으면 자동으로 자리 비움이 되는 시간. 테스트용으로 ?idle=ms 로 바꿀 수 있어요. */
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

function buffStorageKey(name: string) {
  return `mini-office:coffee-buff:${name}`;
}

function readCoffeeBuff(name: string): number {
  try {
    const n = Number(sessionStorage.getItem(buffStorageKey(name)));
    return Number.isFinite(n) && n > Date.now() ? n : 0;
  } catch {
    return 0;
  }
}

function itemIcon(item: HeldKind): string {
  if (item === "iced") return "🥤";
  if (item === "icecream") return "🍦";
  if (item === "hotdog") return "🌭";
  return "☕";
}

function fmtBuff(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

type Shift = { id: string; name: string };

export function Office({ profile, onEdit, onLogout, onRename }: { profile: GuestProfile; onEdit: () => void; onLogout: () => void; onRename: (taken: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const connRef = useRef<OfficeConnection | null>(null);
  const meRef = useRef<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [users, setUsers] = useState<Record<string, UserState>>({});
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [dms, setDms] = useState<DmMessage[]>([]);
  const [dmPeer, setDmPeer] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardPost[]>([]);
  const [tab, setTab] = useState<"chat" | "dm" | "board">("chat");
  const [boardUnread, setBoardUnread] = useState(false);
  const [dmUnread, setDmUnread] = useState(false);
  const tabRef = useRef<"chat" | "dm" | "board">("chat");
  tabRef.current = tab;
  const [conn, setConn] = useState<"connecting" | "open" | "closed">("connecting");
  const [toast, setToast] = useState<string | null>(null);
  const [coffeeOpen, setCoffeeOpen] = useState(false);
  const [foodOpen, setFoodOpen] = useState<"icecream" | "hotdog" | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  // 편집 모드(가구 배치): 누구나 켤 수 있어요. 고른 가구는 씬이 알려 줘요.
  const [editMode, setEditMode] = useState(false);
  const [selected, setSelected] = useState<Furniture | null>(null);
  const selectedRef = useRef<Furniture | null>(null);
  selectedRef.current = selected;
  const [hotbarSlot, setHotbarSlot] = useState<HotbarSlot>("hands");
  const [ownedCoffee, setOwnedCoffee] = useState<Set<CoffeeKind>>(() => new Set());
  const [carrying, setCarrying] = useState<HeldItem>(null);
  const carryingRef = useRef<HeldItem>(null);
  const [shifts, setShifts] = useState<Partial<Record<StationId, Shift>>>({});
  const shiftsRef = useRef(shifts);
  shiftsRef.current = shifts;
  const orderPending = useRef(false);
  const [coffeeBuffUntil, setCoffeeBuffUntil] = useState(() => readCoffeeBuff(profile.name));
  const coffeeBuffUntilRef = useRef(coffeeBuffUntil);
  coffeeBuffUntilRef.current = coffeeBuffUntil;
  const [progress, setProgress] = useState<PlayerProgress>(() => loadAccount(profile.name)?.progress ?? defaultProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const workEarnAcc = useRef(0);
  const [fatal, setFatal] = useState<string | null>(null);
  const [nameTaken, setNameTaken] = useState(false);
  const [text, setText] = useState("");
  const [dmText, setDmText] = useState("");
  const logRef = useRef<HTMLOListElement>(null);
  const dmLogRef = useRef<HTMLOListElement>(null);
  const chatOpenRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  // 그래픽 품질: 저장된 값이 있으면 그것(예전에 고른 상은 중), 없으면 중.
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
  const mapFrameRef = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(mapFrameRef);
  /** 터치 기기에서만 조이스틱·작은 화면용 패널 버튼을 보여요 */
  const [touch] = useState(isTouchDevice);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef(false);
  sheetRef.current = sheetOpen;
  /** 하단 탭에서 시트를 열 때 어느 패널로 이동할지(모바일 세로) */
  const [sheetFocus, setSheetFocus] = useState<"timer" | "todo" | "members" | null>(null);
  const railRef = useRef<HTMLElement>(null);
  const [chatUnread, setChatUnread] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  chatOpenRef.current = chatOpen;
  const [view, setView] = useState<AppView>("office");
  const [mapView, setMapView] = useState({ z: 1, x: 0, y: 0 });
  const [pinching, setPinching] = useState(false);
  const mapViewRef = useRef(mapView);
  mapViewRef.current = mapView;
  const mapStageRef = useRef<HTMLDivElement>(null);
  const stepMapZoom = (d: number) => {
    const st = mapStageRef.current;
    setMapView((v) => {
      const z = clampZoom(v.z + d);
      return { z, ...clampPan(z, v, st?.clientWidth ?? 0, st?.clientHeight ?? 0) };
    });
  };
  // 두 손가락 핀치 확대/축소 + 두 손가락 이동(확대했을 때 지도 이동). 캐릭터 이동(탭)은 OfficeScene이 핀치 중에는 막아요.
  useEffect(() => {
    const el = mapStageRef.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let g: { d0: number; z0: number; sx: number; sy: number; x0: number; y0: number } | null = null;
    const two = () => [...pts.values()].slice(0, 2);
    const center = () => {
      const [a, b] = two();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = two();
        const c = center();
        const v = mapViewRef.current;
        g = { d0: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), z0: v.z, sx: c.x, sy: c.y, x0: v.x, y0: v.y };
        setPinching(true);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!g || pts.size < 2) return;
      const [a, b] = two();
      const c = center();
      const r = el.getBoundingClientRect();
      const z = clampZoom((g.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0);
      // 처음 손가락 가운데에 있던 지도 위의 점이 계속 손가락 가운데에 오도록 이동값을 정해요
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const x = c.x - cx - (z * (g.sx - cx - g.x0)) / g.z0;
      const y = c.y - cy - (z * (g.sy - cy - g.y0)) / g.z0;
      setMapView({ z, ...clampPan(z, { x, y }, r.width, r.height) });
    };
    const onUp = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size < 2 && g) {
        g = null;
        setPinching(false);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (g || e.ctrlKey || e.metaKey || !e.deltaY || e.defaultPrevented) return;
      if (e.target !== el && !(e.target instanceof Element && e.target.closest(".map-zoom"))) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? r.height : 1;
      const delta = Math.max(-120, Math.min(120, e.deltaY * unit));
      const cx = e.clientX - r.left - r.width / 2;
      const cy = e.clientY - r.top - r.height / 2;
      setMapView((v) => {
        const z = clampZoom(v.z - delta / 600);
        if (z === v.z) return v;
        const x = cx - (cx - v.x) * z / v.z;
        const y = cy - (cy - v.y) * z / v.z;
        return { z, ...clampPan(z, { x, y }, r.width, r.height) };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    const onResize = () => setMapView((v) => ({ z: v.z, ...clampPan(v.z, v, el.clientWidth, el.clientHeight) }));
    window.addEventListener("resize", onResize);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  const [todayGoal, setTodayGoal] = useState(loadTodayGoal);
  const [boot] = useState(bootstrapWorkspace);
  const [todos, setTodos] = useState<DatedTodo[]>(boot.todos);
  const [events, setEvents] = useState<CalendarEvent[]>(boot.events);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>(boot.sessions);
  const [wsSettings, setWsSettings] = useState<WorkspaceSettings>(boot.settings);
  const [cafeSound, setCafeSound] = useState(loadCafeSoundOn);
  const [statusMenu, setStatusMenu] = useState(false);
  const todayTodos = todos.filter((t) => t.date === todayISO());
  const [tipHidden, setTipHidden] = useState(() => {
    try {
      return localStorage.getItem("mini-office:a2hs-tip") === "1";
    } catch {
      return false;
    }
  });
  const showTip = touch && !fs.supported && !isStandalone() && !tipHidden;
  const room = useMemo(roomFromUrl, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const map: Record<string, AppView> = { "1": "office", "2": "tasks", "3": "calendar", "4": "focus" };
      const next = map[e.key];
      if (!next) return;
      e.preventDefault();
      setView(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pomoRef = useRef<PomodoroApi | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const usersRef = useRef<Record<string, UserState>>({});
  const flash = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  };

  const speedNow = (p: PlayerProgress, until: number) => travelMult(p.shoes, p.ride) * (until > Date.now() ? 1 + COFFEE_SPEED : 1);

  useEffect(() => {
    sceneRef.current?.setSpeedMult(speedNow(progress, coffeeBuffUntil));
    const id = meRef.current;
    if (id) sceneRef.current?.setRide(id, progress.ride);
  }, [progress.shoes, progress.ride, coffeeBuffUntil]);

  useEffect(() => {
    connRef.current?.send({ t: "ride", ride: progress.ride });
  }, [progress.ride]);

  useEffect(() => {
    if (!coffeeBuffUntil) return;
    const left = coffeeBuffUntil - Date.now();
    if (left <= 0) {
      setCoffeeBuffUntil(0);
      try {
        sessionStorage.removeItem(buffStorageKey(profile.name));
      } catch {
        /* 저장소가 없어도 버프는 꺼져요 */
      }
      return;
    }
    const id = window.setTimeout(() => setCoffeeBuffUntil(0), left);
    return () => window.clearTimeout(id);
  }, [coffeeBuffUntil, profile.name]);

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
        else if (kind === "food") setFoodOpen(detail === "hotdog" ? "hotdog" : "icecream");
      },
      onWarp: (mapId) => {
        connRef.current?.send({ t: "warp", mapId });
      },
      onEditSelect: (it) => setSelected(it),
      onEditMove: (id, x, y) => {
        sendEdit({ op: "move", id, x, y });
        setSelected((s) => (s && s.id === id ? { ...s, x, y } : s));
      },
    }, qualityRef.current);
    sceneRef.current = scene;
    scene.setSpeedMult(speedNow(progressRef.current, coffeeBuffUntilRef.current));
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
          setDms([]);
          setDmPeer(null);
          setBoard(m.board ?? []);
          // 이 방에서 편집된 배치(없으면 처음 배치)로 맞춰요
          for (const id of MAP_IDS) scene.applyLayout(id, m.layouts?.[id] ?? defaultFurniture(id));
          shiftsRef.current = {};
          setShifts({});
          orderPending.current = false;
          {
            // 재접속 시 손에 든 물건·핫바·맵 복원. 근무는 이어지는 duty 메시지로 다시 채워요.
            const mine = map[m.you];
            const held = isHeldKind(mine?.held) ? mine.held : null;
            carryingRef.current = held;
            setCarrying(held);
            const owned = new Set<CoffeeKind>();
            if (isCoffeeKind(held)) owned.add(held);
            setOwnedCoffee(owned);
            setHotbarSlot(isCoffeeKind(held) ? held : "hands");
            if (mine?.mapId) scene.setMap(mine.mapId, mine.x, mine.y);
          }
          pomoRef.current?.resend(); // 재접속이면 서버가 모르는 내 타이머를 다시 알려요
          scene.setRide(m.you, progressRef.current.ride);
          connRef.current?.send({ t: "ride", ride: progressRef.current.ride });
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
          if (!chatOpenRef.current && !sheetRef.current && m.msg.userId !== meRef.current) setChatUnread(true);
          break;
        case "dm":
          setDms((c) => [...c.slice(-99), m.msg]);
          if ((!chatOpenRef.current || tabRef.current !== "dm") && m.msg.fromId !== meRef.current) setDmUnread(true);
          break;
        case "board_post":
          setBoard((b) => [...b.filter((p) => p.id !== m.post.id), m.post].slice(-BOARD_MAX_POSTS));
          if (tabRef.current !== "board") setBoardUnread(true);
          break;
        case "timer":
          scene.setTimer(m.id, m.timer);
          break;
        case "layout":
          scene.applyLayout(m.mapId, m.furniture);
          // 내가 방금 바꾼(추가한) 가구는 계속 골라 둬요
          if (m.by === meRef.current && m.changed && scene.isEditMode() && m.mapId === scene.getMapId()) scene.selectFurniture(m.changed);
          break;
        case "status":
          scene.setStatus(m.id, m.status);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], status: m.status } } : u));
          break;
        case "emote":
          scene.showEmote(m.id, m.emote);
          break;
        case "ride": {
          const ride = m.ride === null || isRideId(m.ride) ? m.ride : null;
          scene.setRide(m.id, ride);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], ride } } : u));
          break;
        }
        case "hold":
          scene.setHeld(m.id, m.item);
          if (m.id === meRef.current) {
            carryingRef.current = m.item;
            setCarrying(m.item);
          }
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], held: m.item } } : u));
          break;
        case "duty": {
          const prev = shiftsRef.current[m.station];
          const next = { ...shiftsRef.current };
          if (m.userId && m.name) next[m.station] = { id: m.userId, name: m.name };
          else delete next[m.station];
          shiftsRef.current = next;
          setShifts(next);
          if (m.userId === meRef.current) flash("근무를 시작했어요. 원할 때 그만둘 수 있어요.");
          else if (prev?.id === meRef.current && !m.userId) flash("근무를 그만뒀어요.");
          break;
        }
        case "served": {
          orderPending.current = false;
          const cur = progressRef.current;
          if (cur.coins < MENU_PRICE) {
            flash(`돈이 부족해요 (필요 ${MENU_PRICE}원)`);
            break;
          }
          const paid = { ...cur, coins: cur.coins - MENU_PRICE };
          progressRef.current = paid;
          setProgress(paid);
          saveProgress(profile.name, paid);
          const item = m.item;
          carryingRef.current = item;
          setCarrying(item);
          if (isCoffeeKind(item)) {
            setHotbarSlot(item);
            setOwnedCoffee((prev) => new Set(prev).add(item));
            connRef.current?.send({ t: "emote", emote: "coffee" });
          } else setHotbarSlot("hands");
          scene.setHeld(meRef.current ?? "", item);
          connRef.current?.send({ t: "hold", item });
          flash(`${itemIcon(item)} 직원에게 ${HELD_LABEL[item]} 받았어요 · ${MENU_PRICE}원`);
          break;
        }
        case "wage": {
          const amount = Math.max(0, Math.min(MENU_WAGE, Math.floor(m.amount)));
          if (amount > 0) {
            const paid = { ...progressRef.current, coins: progressRef.current.coins + amount };
            progressRef.current = paid;
            setProgress(paid);
            saveProgress(profile.name, paid);
          }
          flash(`${itemIcon(m.item)} ${HELD_LABEL[m.item]} 전달 +${amount}원`);
          break;
        }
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
          if (m.code === "order_rejected" || m.code === "rate_limited") orderPending.current = false;
          if (m.code === "name_taken") {
            setFatal(m.message);
            setNameTaken(true);
          } else if (m.code === "full" || m.code === "bad_join") setFatal(m.message);
          else {
            if (m.code === "edit_rejected" || m.code === "rate_limited") sceneRef.current?.revertEditPreview();
            flash(m.message);
          }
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
        /** 테스트용: 이 탭이 알고 있는 맵 가구 배치 */
        layout: (mapId?: "office" | "plaza") => getMap(mapId ?? scene.getMapId()).furniture.map((o) => ({ ...o })),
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

  // ----- 편집 모드 -----
  const sendEdit = (edit: FurnitureOp) => {
    const scene = sceneRef.current;
    if (!scene) return;
    connRef.current?.send({ t: "furn", mapId: scene.getMapId(), edit });
  };
  const toggleEdit = (on?: boolean) => {
    const next = on ?? !editMode;
    setEditMode(next);
    sceneRef.current?.setEditMode(next);
    if (!next) setSelected(null);
    else flash("✥ 편집 모드: 가구를 눌러 고르고, 끌어서 옮겨요");
  };
  const moveSelected = (dx: number, dy: number) => {
    const it = selectedRef.current;
    if (it) sendEdit({ op: "move", id: it.id, x: it.x + dx, y: it.y + dy });
  };
  const rotateSelected = () => {
    const it = selectedRef.current;
    if (it) sendEdit({ op: "rotate", id: it.id });
  };
  const deleteSelected = () => {
    const it = selectedRef.current;
    if (it) sendEdit({ op: "delete", id: it.id });
  };
  /** 새 가구는 내 캐릭터 가까운 빈자리에 놓아요(서버가 다시 검사해요). */
  const addFurniture = (kind: FurnitureKind) => {
    const scene = sceneRef.current;
    const meId = meRef.current;
    if (!scene || !meId) return;
    const mapId = scene.getMapId();
    const p = scene.getPosition(meId);
    const mx = Math.floor((p?.x ?? 8 * TILE) / TILE);
    const my = Math.floor((p?.y ?? 8 * TILE) / TILE);
    const list = getMap(mapId).furniture;
    for (let r = 1; r <= 12; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = mx + dx;
          const y = my + dy;
          const res = applyFurnitureEdit(list, { op: "add", kind, x, y }, mapId, { occupied: [[mx, my]], newId: () => "tmp" });
          if (res.ok) {
            sendEdit({ op: "add", kind, x, y });
            return;
          }
        }
    flash("근처에 놓을 빈자리가 없어요.");
  };
  const resetLayout = () => {
    const scene = sceneRef.current;
    if (scene) connRef.current?.send({ t: "furn_reset", mapId: scene.getMapId() });
  };
  // 편집 모드 단축키: Delete/Backspace 지우기, R 돌리기, Esc 선택 해제(입력칸에서는 무시)
  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!selectedRef.current) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "r" || e.key === "R") rotateSelected();
      else if (e.key === "Escape") sceneRef.current?.selectFurniture(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode]);
  const updateUsers = (fn: (u: Record<string, UserState>) => Record<string, UserState>) => {
    usersRef.current = fn(usersRef.current);
    setUsers(usersRef.current);
  };

  // 서버는 status를 500ms에 한 번만 받아요. 너무 붙어서 보내야 하면(예: 자동 자리 비움 직후 복귀) 마지막 것만 조금 미뤄서 보내요.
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

  // 자동 자리 비움: 한동안 키보드·마우스 입력이 없으면 자리 비움, 다시 입력하면 원래 상태로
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
      if (pomoRef.current?.run?.phase === "focus") return; // 집중 타이머가 도는 동안은 자리 비움으로 바꾸지 않아요
      autoAwayPrev.current = cur;
      sendStatus("away");
      flash("🌙 한동안 입력이 없어서 자리 비움으로 바꿨어요");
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
    if (auto) flash(s === "focus" ? "💻 책상에 앉았어요 · 집중 중" : "🛋️ 소파에 앉았어요 · 대화 가능");
  }

  // 개인 뽀모도로: 집중이 시작되면 상태를 집중 중, 휴식이 시작되면 대화 가능으로 바꾸고, 서버에는 단계가 바뀔 때만 남은 시간을 보내요.
  // 집중을 끝까지 마쳤을 때만(why=next로 휴식 진입) 집중 기록에 남겨요.
  const pomo = usePomodoro({
    onPhase: (phase, ms, why) => {
      if (phase) {
        connRef.current?.send({ t: "timer", phase, ms });
        if (why === "resend") return;
        if (phase === "break" && why === "next") {
          const mins = pomoRef.current?.settings.focus ?? Math.round(ms / 60_000);
          appendFocusSession(mins);
          setFocusSessions((s) => [{ id: `f${Date.now()}`, endedAt: Date.now(), minutes: mins }, ...s].slice(0, 100));
        }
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

  const sendDm = (e: FormEvent) => {
    e.preventDefault();
    const t = dmText.trim();
    const peer = dmPeer;
    const myId = meRef.current;
    if (!t || !peer || !myId) return;
    const body = t.slice(0, CHAT_MAX_LEN);
    connRef.current?.send({ t: "dm", toId: peer, text: body });
    // 서버는 상대에게만 보내므로, 보낸 사람은 로컬에 붙여요.
    setDms((c) => [
      ...c.slice(-99),
      { id: `local-${Date.now()}`, fromId: myId, fromName: profile.name, toId: peer, text: body, ts: Date.now() },
    ]);
    setDmText("");
  };

  const payCoins = (amount: number): boolean => {
    const cur = progressRef.current;
    if (cur.coins < amount) return false;
    const next = { ...cur, coins: cur.coins - amount };
    progressRef.current = next;
    setProgress(next);
    saveProgress(profile.name, next);
    return true;
  };

  const applyCarry = (item: HeldItem) => {
    carryingRef.current = item;
    setCarrying(item);
    if (isCoffeeKind(item)) {
      setHotbarSlot(item);
      setOwnedCoffee((prev) => new Set(prev).add(item));
    } else setHotbarSlot("hands");
    sceneRef.current?.setHeld(meRef.current ?? "", item);
    connRef.current?.send({ t: "hold", item });
  };

  const applyHold = (slot: HotbarSlot) => applyCarry(slot === "hands" ? null : slot);

  const selectHotbar = (slot: HotbarSlot) => {
    if (slot !== "hands" && !ownedCoffee.has(slot)) {
      flash("커피머신에서 먼저 뽑아 주세요");
      return;
    }
    applyHold(slot);
  };

  const otherStaff = (station: StationId): Shift | null => {
    const s = shiftsRef.current[station];
    if (!s || s.id === meRef.current) return null;
    return s;
  };

  const buyAt = (station: StationId, item: HeldKind) => {
    if (progressRef.current.coins < MENU_PRICE) {
      flash(`돈이 부족해요 (필요 ${MENU_PRICE}원)`);
      return;
    }
    if (otherStaff(station)) {
      if (sceneRef.current?.nearbyStation() !== station) {
        flash("직원에게 받으려면 가까이 가 주세요");
        return;
      }
      if (orderPending.current) return;
      orderPending.current = true;
      window.setTimeout(() => {
        orderPending.current = false;
      }, 4000);
      connRef.current?.send({ t: "order", station, item });
      setCoffeeOpen(false);
      setFoodOpen(null);
      return;
    }
    if (!payCoins(MENU_PRICE)) {
      flash(`돈이 부족해요 (필요 ${MENU_PRICE}원)`);
      return;
    }
    applyCarry(item);
    if (isCoffeeKind(item)) connRef.current?.send({ t: "emote", emote: "coffee" });
    setCoffeeOpen(false);
    setFoodOpen(null);
    flash(`${itemIcon(item)} ${HELD_LABEL[item]} ${isCoffeeKind(item) ? "내렸어요" : "샀어요"} · ${MENU_PRICE}원`);
  };

  const brewCoffee = (kind: CoffeeKind) => buyAt("cafe", kind);

  const consumeHeld = () => {
    const item = carryingRef.current;
    if (isCoffeeKind(item)) {
      setOwnedCoffee((prev) => {
        const n = new Set(prev);
        n.delete(item);
        return n;
      });
      applyCarry(null);
      const until = Date.now() + COFFEE_BUFF_MS;
      coffeeBuffUntilRef.current = until;
      setCoffeeBuffUntil(until);
      try {
        sessionStorage.setItem(buffStorageKey(profile.name), String(until));
      } catch {
        /* 이번 접속 동안만 유지 */
      }
      connRef.current?.send({ t: "emote", emote: "coffee" });
      flash("☕ 마셨어요. 5분 동안 이동 속도 +5%");
      return;
    }
    if (item === "icecream" || item === "hotdog") {
      applyCarry(null);
      flash(item === "icecream" ? "🍦 아이스크림을 먹었어요" : "🌭 핫도그를 먹었어요");
    }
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
    const next = { ...progress, coins: progress.coins - SHOP_SHOES.price, shoes: true };
    progressRef.current = next;
    setProgress(next);
    saveProgress(profile.name, next);
    setShopOpen(false);
    flash(progress.ride ? `👟 ${SHOP_SHOES.name} 구매! 내리면 이동 속도 +20%` : `👟 ${SHOP_SHOES.name} 구매! 이동 속도 +20%`);
  };

  const onRide = (id: RideId) => {
    const cur = progressRef.current;
    const spec = RIDES[id];
    if (cur.rides.includes(id)) {
      const ride = cur.ride === id ? null : id;
      const next = { ...cur, ride };
      progressRef.current = next;
      setProgress(next);
      saveProgress(profile.name, next);
      flash(ride ? `${spec.icon} ${spec.name} 탑승. ${spec.desc}` : `${spec.icon} ${spec.name}에서 내렸어요`);
      return;
    }
    if (cur.coins < spec.price) {
      flash(`돈이 부족해요 (필요 ${spec.price}원)`);
      return;
    }
    const next = { ...cur, coins: cur.coins - spec.price, rides: [...cur.rides, id], ride: id };
    progressRef.current = next;
    setProgress(next);
    saveProgress(profile.name, next);
    setShopOpen(false);
    flash(`${spec.icon} ${spec.name} 구매! ${spec.desc}`);
  };

  const ownedCoffeeRef = useRef(ownedCoffee);
  ownedCoffeeRef.current = ownedCoffee;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // 1–9 / 넘패드 1–9: 핫바 슬롯(지금은 1–3만 물건, 4–9는 빈 칸)
      const digit = /^Digit([1-9])$/.exec(e.code) ?? /^Numpad([1-9])$/.exec(e.code);
      if (!digit) return;
      e.preventDefault();
      const idx = Number(digit[1]) - 1;
      const slot = HOTBAR_SLOTS[idx];
      if (!slot) {
        flash("아직 비어 있는 칸이에요");
        return;
      }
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
  useEffect(() => {
    dmLogRef.current?.scrollTo({ top: dmLogRef.current.scrollHeight });
  }, [dms, dmPeer]);

  const [, forceTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => forceTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);

  const list = Object.values(users).sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name, "ko")));
  const friends = list.filter((u) => u.id !== me);
  const dmThread = dmPeer
    ? dms.filter((m) => (m.fromId === me && m.toId === dmPeer) || (m.fromId === dmPeer && m.toId === me))
    : [];
  const myStatus = me ? users[me]?.status : undefined;
  const pomoLeft = pomo.run ? pomo.run.endsAt - Date.now() : pomo.settings.focus * 60_000;
  const pomoTotal = pomo.run
    ? (pomo.run.phase === "focus" ? pomo.settings.focus : pomo.settings.break) * 60_000
    : pomo.settings.focus * 60_000;
  const pomoProgress = pomo.run ? Math.max(0, Math.min(100, ((pomoTotal - Math.max(0, pomoLeft)) / pomoTotal) * 100)) : 0;

  const updateTodos = (next: DatedTodo[]) => {
    setTodos(next);
    persistTodos(next);
  };
  const addTodo = () => {
    const text = window.prompt("오늘 할 일을 적어 주세요");
    if (!text?.trim()) return;
    updateTodos([...todos, { id: `t${Date.now()}`, text: text.trim().slice(0, 80), done: false, date: todayISO() }]);
  };
  const updateEvents = (next: CalendarEvent[]) => {
    setEvents(next);
    persistEvents(next);
  };

  /** 모바일 하단 탭: 오른쪽 패널을 시트로 열고 해당 패널로 스크롤해요. */
  const openPanel = (focus: "timer" | "todo" | "members") => {
    setView("office");
    setChatOpen(false);
    setSheetFocus(focus);
    setSheetOpen(true);
  };
  const goOffice = () => {
    setView("office");
    setSheetOpen(false);
    setChatOpen(false);
    setSheetFocus(null);
  };
  const toggleChatTab = () => {
    setView("office");
    setSheetOpen(false);
    setChatOpen((v) => !v);
    setChatUnread(false);
    setDmUnread(false);
  };
  const goView = (v: AppView) => {
    setView(v);
    setSheetOpen(false);
    setChatOpen(false);
  };
  const activeTab: "office" | "todo" | "timer" | "members" | "chat" | null = chatOpen
    ? "chat"
    : sheetOpen && sheetFocus === "todo"
      ? "todo"
      : sheetOpen && sheetFocus === "timer"
        ? "timer"
        : sheetOpen && sheetFocus === "members"
          ? "members"
          : view === "office" && !sheetOpen
            ? "office"
            : null;
  useEffect(() => {
    const rail = railRef.current;
    if (!sheetOpen || !rail) return;
    const id = sheetFocus === "timer" ? "panel-timer" : sheetFocus === "todo" ? "panel-todo" : sheetFocus === "members" ? "panel-members" : null;
    const el = id ? document.getElementById(id) : null;
    const head = rail.querySelector<HTMLElement>(".sheet-head");
    rail.scrollTop = el ? Math.max(0, el.offsetTop - (head?.offsetHeight ?? 0) - 4) : 0;
  }, [sheetOpen, sheetFocus]);

  const pageTitle: Record<AppView, string> = {
    office: "우리들의 작업실",
    tasks: "할 일",
    calendar: "캘린더",
    focus: "집중 기록",
    members: "멤버",
    settings: "설정",
  };

  return (
    <main ref={rootRef} className={`office view-${view}${editMode ? " editing" : ""}${fs.fake ? " fake-fs" : ""}${fs.active ? " is-fs" : ""}`} data-testid="office-root" data-quality={quality} data-fs={fs.real ? "real" : fs.fake ? "fake" : "off"}>
      <header className="topbar">
        <div className="brand-crumb">
          <div className="brand-mark" aria-hidden>
            ✿
          </div>
          <div className="brand-copy">
            <strong>MOYEO STUDIO</strong>
            <span>우리들의 온라인 작업실 · #{room}</span>
          </div>
        </div>
        <nav className="top-main-nav" aria-label="상단 메뉴">
          {NAV.map((n) => (
            <button key={n.id} type="button" className={view === n.id ? "top-tab active" : "top-tab"} onClick={() => setView(n.id)}>
              <span aria-hidden>{n.icon}</span> {n.label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <div className="connection-pill">
            <span className="online-dot" />
            <span>{conn === "open" ? "연결됨" : conn === "connecting" ? "연결 중…" : "다시 연결 중…"}</span>
          </div>
          <span className="coins" data-testid="coins" title="업무 의자에서 1분당 1원. 커피를 마시면 5분 동안 이동 속도 +5%">
            💰 {progress.coins}원{progress.shoes ? " · 👟" : ""}{progress.ride ? ` · ${RIDES[progress.ride].icon}` : ""}
            {coffeeBuffUntil > Date.now() ? ` · ☕ ${fmtBuff(coffeeBuffUntil - Date.now())}` : ""}
          </span>
          <QualityMenu quality={quality} source={qSource} reasons={qReasons} onPick={pickQuality} onAuto={autoQuality} />
          <button className="icon-button" type="button" onClick={() => setView("settings")} title="설정" aria-label="설정">
            ⚙
          </button>
          <button className="icon-button" type="button" onClick={onEdit} data-testid="edit-avatar" title="미니미 꾸미기">
            ✎
          </button>
          <button className="icon-button" type="button" onClick={onLogout} title="나가기">
            ⎋
          </button>
        </div>
      </header>

      <div className="app-shell">
        <aside className="sidebar">
          <div className="nav-label">WORKSPACE</div>
          <nav className="main-nav" aria-label="주 메뉴">
            {NAV.map((n) => (
              <button key={n.id} type="button" className={view === n.id ? "nav-item active" : "nav-item"} onClick={() => setView(n.id)}>
                <span className="nav-icon" aria-hidden>
                  {n.icon}
                </span>
                <span>{n.label}</span>
                {n.kbd && <kbd>{n.kbd}</kbd>}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button type="button" className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => setView("settings")}>
              <span className="nav-icon" aria-hidden>
                ⚙
              </span>
              <span>설정</span>
            </button>
          </div>
        </aside>

        <div className="main-area">
          <section className={view === "office" ? "view active" : "view"} id="view-office">
            <div className="page-heading">
              <div>
                <div className="eyebrow">{todayLabel()}</div>
                <h1>
                  {pageTitle.office} <span className="heading-sparkle">✦</span>
                </h1>
                <p>각자의 자리에서, 함께 보내는 오늘.</p>
              </div>
            </div>

            <div className="office-layout">
              <div className="office-center">
                <div className="section-toolbar">
                  <div className="section-title">
                    <span className="live-pulse" />
                    <strong>오피스 맵</strong>
                    <span className="muted-count">{list.length}명 접속 중</span>
                  </div>
                  <div className="map-controls">
                    <button type="button" className="square-button" aria-label="축소" onClick={() => stepMapZoom(-0.2)}>
                      −
                    </button>
                    <button type="button" className="square-button" aria-label="확대" onClick={() => stepMapZoom(0.2)}>
                      ＋
                    </button>
                    {!isStandalone() && (
                      <button type="button" className="square-button" data-testid="fs-toggle" aria-pressed={fs.active} title={fs.active ? "전체화면 해제" : "전체화면"} onClick={fs.toggle}>
                        ⛶
                      </button>
                    )}
                  </div>
                </div>

                {editMode && (
                  <EditPanel
                    mapId={sceneRef.current?.getMapId() ?? "office"}
                    selected={selected}
                    onMove={moveSelected}
                    onRotate={rotateSelected}
                    onDelete={deleteSelected}
                    onAdd={addFurniture}
                    onReset={resetLayout}
                    onDone={() => toggleEdit(false)}
                  />
                )}

                <div className="map-frame" ref={mapFrameRef} id="mapFrame">
                  <div className="map-stage" ref={mapStageRef}>
                    <div className={pinching ? "map-zoom pinching" : "map-zoom"} data-testid="map-zoom" style={{ transform: `translate(${mapView.x}px, ${mapView.y}px) scale(${mapView.z})` }}>
                      <div className="map" ref={host} />
                    </div>
                    <button
                      type="button"
                      className={editMode ? "edit-toggle active" : "edit-toggle"}
                      data-testid="edit-toggle"
                      aria-pressed={editMode}
                      title={editMode ? "편집 모드 끄기" : "편집 모드: 가구 옮기기·돌리기·추가·지우기"}
                      onClick={() => toggleEdit()}
                    >
                      ✥ <span>{editMode ? "편집 중" : "편집"}</span>
                    </button>
                    <CoffeePicker
                      open={coffeeOpen}
                      staffName={shifts.cafe && shifts.cafe.id !== me ? shifts.cafe.name : null}
                      onPick={brewCoffee}
                      onClose={() => setCoffeeOpen(false)}
                    />
                    <FoodPicker
                      open={foodOpen !== null}
                      kind={foodOpen}
                      staffName={foodOpen && shifts[foodOpen] && shifts[foodOpen].id !== me ? shifts[foodOpen].name : null}
                      onBuy={(kind) => buyAt(kind, kind)}
                      onClose={() => setFoodOpen(null)}
                    />
                    <ShopPanel
                      open={shopOpen}
                      coins={progress.coins}
                      hasShoes={progress.shoes}
                      ownedRides={progress.rides}
                      activeRide={progress.ride}
                      onBuyShoes={buyShoes}
                      onRide={onRide}
                      onClose={() => setShopOpen(false)}
                    />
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
                  </div>
                  <div className="map-caption">
                    <span>✦</span> 바닥 클릭=이동 · 의자 클릭=착석 · 포탈로 광장
                    <span className="caption-divider">·</span>
                    <span className="spacer" />
                    <span className="map-legend">
                      <i className="legend-dot" /> 접속 중
                    </span>
                  </div>
                </div>

                {showTip && (
                  <div className="a2hs" role="note" data-testid="a2hs-tip">
                    <span>
                      📲 주소창 없이 크게 보려면 공유 버튼 → <b>홈 화면에 추가</b>로 열어 보세요.
                    </span>
                    <button
                      className="btn btn-ghost"
                      aria-label="안내 닫기"
                      onClick={() => {
                        setTipHidden(true);
                        try {
                          localStorage.setItem("mini-office:a2hs-tip", "1");
                        } catch {
                          /* ignore */
                        }
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>

              {sheetOpen && <div className="sheet-backdrop" data-testid="sheet-backdrop" onClick={() => setSheetOpen(false)} />}
              <aside ref={railRef} className={sheetOpen ? "right-rail open" : "right-rail"} data-testid="side-panel">
                <div className="sheet-head">
                  <b>패널</b>
                  <span className="sheet-links" role="group" aria-label="바로가기">
                    <button type="button" className="sheet-link" onClick={() => goView("calendar")}>
                      캘린더
                    </button>
                    <button type="button" className="sheet-link" onClick={() => goView("focus")}>
                      집중 기록
                    </button>
                    <button type="button" className="sheet-link" onClick={() => goView("settings")}>
                      설정
                    </button>
                    <button type="button" className="sheet-link" onClick={onEdit}>
                      꾸미기
                    </button>
                    <button type="button" className="sheet-link" onClick={onLogout}>
                      나가기
                    </button>
                  </span>
                  <button className="btn btn-ghost" data-testid="sheet-close" aria-label="패널 닫기" onClick={() => setSheetOpen(false)}>
                    ✕ 닫기
                  </button>
                </div>

                <section className="panel my-profile-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="panel-kicker">MY STATUS</span>
                      <h3>나의 프로필</h3>
                    </div>
                    <span className="profile-online">
                      <i />
                      온라인
                    </span>
                  </div>
                  <div className="right-profile-row">
                    <div className="right-profile-avatar">
                      <AvatarPreview avatar={profile.avatar} scale={2} walk={false} />
                    </div>
                    <div className="right-profile-copy">
                      <strong>{profile.name}</strong>
                      <button
                        type="button"
                        className="profile-status-button"
                        aria-expanded={statusMenu}
                        onClick={() => setStatusMenu((v) => !v)}
                      >
                        <i className={`status-dot ${myStatus ?? "chat"}`} />
                        <span>{myStatus ? STATUS_LABEL[myStatus] : "상태"}</span>
                        <b>⌄</b>
                      </button>
                    </div>
                  </div>
                  <div className="status-picker" role="radiogroup" aria-label="내 상태">
                    {STATUSES.map((s) => (
                      <button
                        key={s}
                        role="radio"
                        aria-checked={myStatus === s}
                        className={myStatus === s ? `chip on ${s}` : "chip"}
                        title={STATUS_DESC[s]}
                        onClick={() => {
                          setMyStatus(s);
                          setStatusMenu(false);
                        }}
                      >
                        {STATUS_LABEL[s]}
                      </button>
                    ))}
                  </div>
                  {myStatus && <p className="timer-caption status-desc" data-testid="status-desc">{STATUS_DESC[myStatus]}</p>}
                  <div className="goal-field">
                    <label htmlFor="today-goal">오늘 목표</label>
                    <input
                      id="today-goal"
                      value={todayGoal}
                      maxLength={80}
                      placeholder="오늘 꼭 하고 싶은 일을 적어 보세요"
                      onChange={(e) => {
                        setTodayGoal(e.target.value);
                        saveTodayGoal(e.target.value);
                      }}
                    />
                  </div>
                </section>

                <section className="panel timer-panel" id="panel-timer" data-testid="pomo-panel" aria-label="집중 타이머">
                  <div className="panel-heading">
                    <div>
                      <span className="panel-kicker">FOCUS</span>
                      <h3>집중 타이머</h3>
                    </div>
                    <span className={pomo.run ? `pomo-phase ${pomo.run.phase}` : "pomo-phase"} data-testid="pomo-phase">
                      {!pomo.run ? "대기 중" : pomo.run.phase === "focus" ? "집중 중" : "휴식 중"}
                    </span>
                  </div>
                  <div className="timer-row">
                    <div>
                      <div className="timer-display" data-testid="pomo-time" role="timer">
                        {fmt(pomoLeft)}
                      </div>
                      <div className="timer-caption">원하는 시간만큼 집중해요</div>
                    </div>
                    <div className="timer-buttons">
                      {pomo.run ? (
                        <button className="btn" data-testid="pomo-stop" onClick={pomo.stop}>
                          그만하기
                        </button>
                      ) : (
                        <button className="btn btn-primary" data-testid="pomo-start" onClick={pomo.start}>
                          시작
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="timer-progress">
                    <span style={{ width: `${pomoProgress}%` }} />
                  </div>
                  <div className="pomo-set">
                    <label className="pomo-field">
                      집중
                      <input
                        type="number"
                        data-testid="pomo-focus-min"
                        min={1}
                        max={90}
                        value={pomo.settings.focus}
                        disabled={!!pomo.run}
                        onChange={(e) => pomo.setSettings({ ...pomo.settings, focus: clampPomoMin("focus", e.target.value) })}
                      />
                      분
                    </label>
                    <label className="pomo-field">
                      휴식
                      <input
                        type="number"
                        data-testid="pomo-break-min"
                        min={1}
                        max={30}
                        value={pomo.settings.break}
                        disabled={!!pomo.run}
                        onChange={(e) => pomo.setSettings({ ...pomo.settings, break: clampPomoMin("break", e.target.value) })}
                      />
                      분
                    </label>
                  </div>
                </section>

                <section className="panel" id="panel-todo">
                  <div className="todo-head">
                    <div>
                      <span className="panel-kicker">TODAY</span>
                      <h3>오늘 할 일</h3>
                    </div>
                    <button type="button" className="icon-button" aria-label="할 일 추가" onClick={addTodo}>
                      ＋
                    </button>
                  </div>
                  <div className="todo-date">{todayKo()}</div>
                  <div className="quick-task-list">
                    {todayTodos.length === 0 && <div className="timer-caption">아직 할 일이 없어요. ＋로 추가해 보세요.</div>}
                    {todayTodos.map((t) => (
                      <label key={t.id} className={t.done ? "quick-task done" : "quick-task"}>
                        <input
                          className="task-check"
                          type="checkbox"
                          checked={t.done}
                          onChange={() => updateTodos(todos.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                        />
                        <span>{t.text}</span>
                      </label>
                    ))}
                  </div>
                  <button type="button" className="add-inline" onClick={() => setView("tasks")}>
                    전체 보기 ↗
                  </button>
                </section>

                <section className="panel member-panel" id="panel-members">
                  <div className="panel-heading">
                    <div>
                      <span className="panel-kicker">RIGHT NOW</span>
                      <h3>접속 중인 멤버</h3>
                    </div>
                    <span className="member-count">{list.length}</span>
                  </div>
                  <ul className="users" data-testid="user-list">
                    {list.map((u) => (
                      <li key={u.id} className="member-row">
                        <AvatarPreview avatar={u.avatar} scale={1} walk={false} />
                        <span className="uname">
                          {u.name}
                          {u.id === me && <em> (나)</em>}
                        </span>
                        {wsSettings.showFriendStatus && <span className={`status ${u.status}`}>{STATUS_LABEL[u.status]}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              </aside>
            </div>
          </section>

          <section className={view === "tasks" ? "view active" : "view"}>
            <TasksPage todos={todos} onChange={updateTodos} />
          </section>
          <section className={view === "calendar" ? "view active" : "view"}>
            <CalendarPage todos={todos} events={events} onEvents={updateEvents} />
          </section>
          <section className={view === "focus" ? "view active" : "view"}>
            <FocusPage sessions={focusSessions} />
          </section>
          <section className={view === "members" ? "view active" : "view"}>
            <MembersPage list={list} me={me} room={room} showStatus={wsSettings.showFriendStatus} onCopy={flash} />
          </section>
          <section className={view === "settings" ? "view active" : "view"}>
            <SettingsPage profile={profile} settings={wsSettings} onSettings={setWsSettings} onEdit={onEdit} onFlash={flash} />
          </section>

          <div className="bottom-dock" role="toolbar" aria-label="빠른 행동">
            <div className="dock-me">
              <AvatarPreview avatar={profile.avatar} scale={1} walk={false} />
              <strong>{profile.name}</strong>
              <button
                type="button"
                className="dock-status"
                onClick={() => setStatusMenu((v) => !v)}
                aria-label={"상태 변경, 현재 " + (myStatus ? STATUS_LABEL[myStatus] : "상태")}
              >
                <i className={`status-dot ${myStatus ?? "chat"}`} />
                {myStatus ? STATUS_LABEL[myStatus] : "상태"} ⌄
              </button>
            </div>
            <div className="dock-actions">
              <button type="button" className="dock-action" onClick={() => connRef.current?.send({ t: "emote", emote: "wave" })}>
                <span>✋</span>인사
              </button>
              <button type="button" className="dock-action" onClick={() => connRef.current?.send({ t: "emote", emote: "clap" })}>
                <span>👏</span>응원
              </button>
              {(() => {
                const mine = me ? (Object.entries(shifts) as [StationId, Shift][]).find(([, s]) => s.id === me)?.[0] : undefined;
                const near = mine ? null : sceneRef.current?.nearbyStation() ?? null;
                if (!mine && !near) return null;
                const station = mine ?? near;
                return (
                  <button
                    type="button"
                    className="dock-action"
                    data-testid="duty-toggle"
                    onClick={() => {
                      if (!station) return;
                      connRef.current?.send({ t: "duty", station, on: !mine });
                    }}
                  >
                    <span>{mine ? "🚪" : "🧑‍🍳"}</span>
                    {mine ? "그만두기" : "일하기"}
                  </button>
                );
              })()}
              <button
                type="button"
                className="dock-action"
                data-testid={isCoffeeKind(carrying) ? "drink-coffee" : carrying === "icecream" || carrying === "hotdog" ? "eat-food" : "dock-coffee"}
                onClick={() => {
                  if (isCoffeeKind(carrying) || carrying === "icecream" || carrying === "hotdog") consumeHeld();
                  else setCoffeeOpen(true);
                }}
              >
                <span>{carrying === "icecream" || carrying === "hotdog" ? "🍽️" : "☕"}</span>
                {isCoffeeKind(carrying) ? "마시기" : carrying === "icecream" || carrying === "hotdog" ? "먹기" : "커피"}
              </button>
              <button
                type="button"
                className="dock-action"
                onClick={() => {
                  if (pomo.run) pomo.stop();
                  else pomo.start();
                }}
              >
                <span>🍅</span>함께 집중
              </button>
              <button
                type="button"
                className={chatOpen ? "dock-action dock-chat active" : "dock-action dock-chat"}
                onClick={() => {
                  setSheetOpen(false);
                  setChatOpen((v) => !v);
                  setChatUnread(false);
                  setDmUnread(false);
                }}
              >
                <span>▤</span>채팅
                {(chatUnread || dmUnread || boardUnread) && <span className="dot" data-testid="sheet-unread" aria-label="새 글" />}
              </button>
            </div>
            <Hotbar selected={hotbarSlot} owned={ownedCoffee} onSelect={selectHotbar} />
            <button
              type="button"
              className="dock-sound"
              aria-pressed={cafeSound}
              onClick={() => {
                const next = !cafeSound;
                setCafeSound(next);
                saveCafeSoundOn(next);
                flash(next ? "🎵 카페소음을 켰어요 (데모)" : "🔇 카페소음을 껐어요");
              }}
            >
              {cafeSound ? "🔊" : "🔈"} 카페소음
            </button>
          </div>
        </div>
      </div>

      <div className={chatOpen ? "chat-drawer open" : "chat-drawer"} aria-label="채팅">
        <div className="chat-drawer-head">
          <div>
            <span className="panel-kicker">SAY HELLO</span>
            <h3>작업실 채팅</h3>
          </div>
          <button type="button" className="icon-button" aria-label="채팅 닫기" onClick={() => setChatOpen(false)}>
            ×
          </button>
        </div>
        <div className="tabs" role="tablist" aria-label="대화와 게시판">
          <button
            role="tab"
            aria-selected={tab === "chat"}
            className={tab === "chat" ? "tab on" : "tab"}
            data-testid="tab-chat"
            onClick={() => {
              setTab("chat");
              setChatUnread(false);
            }}
          >
            전체 채팅
            {chatUnread && tab !== "chat" && <span className="dot" aria-label="새 채팅" />}
          </button>
          <button
            role="tab"
            aria-selected={tab === "dm"}
            className={tab === "dm" ? "tab on" : "tab"}
            data-testid="tab-dm"
            onClick={() => {
              setTab("dm");
              setDmUnread(false);
            }}
          >
            친구 DM
            {dmUnread && tab !== "dm" && <span className="dot" data-testid="dm-unread" aria-label="새 DM" />}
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
            게시판 {board.length > 0 && <span className="count">{board.length}</span>}
            {boardUnread && <span className="dot" data-testid="board-unread" aria-label="새 글" />}
          </button>
        </div>
        <section className="panel chat" hidden={tab !== "chat"}>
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
        <section className="panel chat dm-panel" hidden={tab !== "dm"} data-testid="dm-panel">
          <div className="dm-peers" role="listbox" aria-label="DM 상대">
            {friends.length === 0 && <p className="empty">아직 같이 있는 친구가 없어요.</p>}
            {friends.map((u) => (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={dmPeer === u.id}
                className={dmPeer === u.id ? "dm-peer on" : "dm-peer"}
                data-testid={`dm-peer-${u.id}`}
                onClick={() => setDmPeer(u.id)}
              >
                <b>{u.name}</b>
                {wsSettings.showFriendStatus && <span className={`status ${u.status}`}>{STATUS_LABEL[u.status]}</span>}
              </button>
            ))}
          </div>
          <ol className="log" ref={dmLogRef} data-testid="dm-log">
            {!dmPeer && <li className="empty">왼쪽에서 친구를 고른 뒤 메시지를 보내 보세요.</li>}
            {dmPeer && dmThread.length === 0 && <li className="empty">아직 주고받은 메시지가 없어요.</li>}
            {dmThread.map((c) => (
              <li key={c.id} className={c.fromId === me ? "mine" : ""}>
                <b>{c.fromName}</b>
                <span>{c.text}</span>
                <time>{new Date(c.ts).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</time>
              </li>
            ))}
          </ol>
          <form onSubmit={sendDm} className="chat-form">
            <input
              className="input"
              value={dmText}
              maxLength={CHAT_MAX_LEN}
              onChange={(e) => setDmText(e.target.value)}
              placeholder={dmPeer ? "친구에게만 보이는 메시지" : "먼저 친구를 골라 주세요"}
              aria-label="DM 메시지"
              data-testid="dm-input"
              disabled={!dmPeer}
            />
            <button className="btn btn-primary" type="submit" disabled={!dmPeer}>
              보내기
            </button>
          </form>
        </section>
        <section className="panel boardcard" hidden={tab !== "board"}>
          <BoardPanel posts={board} me={me} onPost={(t) => connRef.current?.send({ t: "board_post", text: t })} />
        </section>
      </div>

      {!sheetOpen && (
        <button
          className="btn btn-primary sheet-toggle"
          data-testid="sheet-toggle"
          onClick={() => {
            setChatOpen(false);
            setSheetFocus(null);
            setSheetOpen(true);
          }}
        >
          💬 패널
          {(chatUnread || dmUnread || boardUnread) && <span className="dot" data-testid="sheet-unread-mobile" aria-label="새 글" />}
        </button>
      )}
      {view !== "office" && (
        <button type="button" className="back-office" onClick={goOffice}>
          ← 작업실
        </button>
      )}
      <nav className="tab-bar" aria-label="하단 탭" data-testid="tab-bar">
        {(
          [
            ["office", "⌂", "작업실", goOffice],
            ["todo", "☑", "할 일", () => openPanel("todo")],
            ["timer", "◷", "타이머", () => openPanel("timer")],
            ["members", "♧", "멤버", () => openPanel("members")],
            ["chat", "💬", "채팅", toggleChatTab],
          ] as const
        ).map(([id, icon, label, onClick]) => (
          <button key={id} type="button" className={activeTab === id ? "tab-item active" : "tab-item"} aria-current={activeTab === id ? "page" : undefined} data-testid={"bottom-tab-" + id} onClick={onClick}>
            <span className="tab-icon" aria-hidden>
              {icon}
            </span>
            <span>{label}</span>
            {id === "chat" && (chatUnread || dmUnread || boardUnread) && <i className="dot" aria-label="새 글" />}
          </button>
        ))}
      </nav>
      {touch && <Joystick onDir={(x, y) => sceneRef.current?.setJoystick(x, y)} />}
    </main>
  );
}
