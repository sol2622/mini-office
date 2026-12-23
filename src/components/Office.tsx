import { MemberAdminActions } from "./MemberAdminActions";
import { useChatPanel, useMessageList } from "./useChatPanel";
import "./chat.css";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { OfficeScene } from "../game/OfficeScene";
import { DEFAULT_HEARTBEAT, OfficeConnection, type Heartbeat } from "../game/net";
import { CHAT_MAX_LEN, STATUS_DESC, STATUS_MIN_INTERVAL_MS, isRideId, isValidRoomName, memberPresenceLabel, STATUSES, STATUS_LABEL, clampPomoMin, type BoardPost, BOARD_MAX_POSTS, type ChatMessage, type ClientMsg, type DmMessage, type HeldItem, type PersonalNotes, type ReactionEmote, type RideId, type RoomMember, type ServerMsg, type Status, type UserState } from "../shared/protocol";
import { nameKey } from "../shared/text";
import { LAYOUT_LOCKED, MAP_IDS, MAP_LABEL, TILE, applyFurnitureEdit, defaultFurniture, getMap, setMapFurniture, type Furniture, type FurnitureKind, type FurnitureOp } from "../shared/map";
import { testFurniture } from "../shared/testLayout";
import { VIEW_H } from "../game/iso";
import { EditPanel } from "./EditPanel";
import { AvatarPreview } from "./AvatarPreview";
import { BoardPanel } from "./Board";
import { Joystick, isTouchDevice } from "./Joystick";
import { QualityMenu } from "./QualityMenu";
import { ShopPanel } from "./ShopPanel";
import { TextPrompt } from "./TextPrompt";
import { clearSavedQuality, decideDefaultQuality, initialQuality, readDeviceSignals, saveQuality, type Quality } from "../game/quality";
import { isStandalone, useFullscreen } from "./useFullscreen";
import { fmt, usePomodoro, type PomodoroApi } from "./Pomodoro";
import {
  defaultProgress,
  loadAccount,
  loadTodayGoal,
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
import { appendFocusSession, saveTodoCategories, todayISO, type CalendarEvent, type DatedTodo, type FocusSession, type TodoCategory, type WorkspaceSettings } from "../workspaceData";

/** 지도 확대 범위: 0.8배(조금 작게) ~ 2.5배. ＋/− 버튼만 이 범위를 써요. */
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.5;
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +z.toFixed(3)));
/** 확대했을 때 지도 가장자리가 화면 밖으로 나가 빈 곳이 보이지 않게 이동 범위를 제한해요. */
const clampPan = (z: number, p: { x: number; y: number }, mapW: number, mapH: number, viewW: number, viewH: number) => {
  const mx = Math.max(0, (z * mapW - viewW) / 2);
  const my = Math.max(0, (z * mapH - viewH) / 2);
  return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
};

type AppView = "office" | "tasks" | "calendar" | "focus" | "members" | "settings";

const REACTIONS: { id: ReactionEmote; icon: string; label: string }[] = [
  { id: "wave", icon: "✋", label: "인사" },
  { id: "heart", icon: "❤️", label: "하트" },
  { id: "clap", icon: "👏", label: "응원" },
  { id: "anger", icon: "😠", label: "분노" },
];

type MemberRow = {
  key: string;
  id: string | null;
  name: string;
  avatar: UserState["avatar"];
  status: Status | "offline";
  mine: boolean;
};

function memberRowsOf(directory: RoomMember[], users: Record<string, UserState>, me: string | null): MemberRow[] {
  const online = new Map<string, UserState>();
  for (const u of Object.values(users)) online.set(nameKey(u.name), u);
  const seen = new Set<string>();
  const rows: MemberRow[] = [];
  const add = (name: string, avatar: UserState["avatar"]) => {
    const key = nameKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const live = online.get(key);
    rows.push({
      key,
      id: live?.id ?? null,
      name: live?.name ?? name,
      avatar: live?.avatar ?? avatar,
      status: !live ? "offline" : live.status,
      mine: !!live && live.id === me,
    });
  };
  for (const m of directory) add(m.name, m.avatar);
  for (const u of Object.values(users)) add(u.name, u.avatar);
  const rank = (row: MemberRow) => (row.mine ? 0 : row.status === "offline" ? 3 : row.status === "away" ? 2 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "ko"));
  return rows;
}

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
  if (location.pathname.startsWith("/test")) return "asset-test";
  const r = new URLSearchParams(location.search).get("room") ?? "main";
  return isValidRoomName(r) ? r : "main";
}

type ReadReceipts = { board: string[]; dms: string[] };
function receiptsKey(room: string, name: string) {
  return `mini-office:read:v1:${encodeURIComponent(room)}:${encodeURIComponent(nameKey(name))}`;
}
function loadReceipts(key: string): ReadReceipts | null {
  try {
    const value = localStorage.getItem(key);
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Partial<ReadReceipts>;
    return {
      board: Array.isArray(record.board) ? record.board.filter((id): id is string => typeof id === "string") : [],
      dms: Array.isArray(record.dms) ? record.dms.filter((id): id is string => typeof id === "string") : [],
    };
  } catch { return null; }
}
function saveReceipts(key: string, receipts: ReadReceipts) {
  try { localStorage.setItem(key, JSON.stringify(receipts)); } catch { /* private browsing / full storage */ }
}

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
  const [unreadPosts, setUnreadPosts] = useState<string[]>([]);
  const readKey = receiptsKey(roomFromUrl(), profile.name);
  const readReceipts = useRef<ReadReceipts | null>(loadReceipts(readKey));
  const boardUnread = board.filter(p => unreadPosts.includes(p.id)).length;
  const [directory, setDirectory] = useState<RoomMember[]>([]);
  const [unreadPeers, setUnreadPeers] = useState<string[]>([]);
  const dmUnread = unreadPeers.length > 0;
  const peerRef = useRef(dmPeer);
  peerRef.current = dmPeer;
  const tabRef = useRef<"chat" | "dm" | "board">("chat");
  tabRef.current = tab;
  const [conn, setConn] = useState<"connecting" | "open" | "closed">("connecting");
  const [toast, setToast] = useState<string | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  // 편집 모드(가구 배치). 배치가 확정되면 버튼과 서버 모두 잠겨요.
  const [editMode, setEditMode] = useState(false);
  const [selected, setSelected] = useState<Furniture | null>(null);
  const selectedRef = useRef<Furniture | null>(null);
  selectedRef.current = selected;
  const [carrying, setCarrying] = useState<HeldItem>(null);
  const carryingRef = useRef<HeldItem>(null);
  carryingRef.current = carrying;
  const lastCupChange = useRef(-Infinity);
  // 커피머신을 누르면 커피를 들고, 들고 있을 때 다시 누르면 맨손이 돼요.
  const holdCup = (item: "americano" | null) => {
    const now = performance.now();
    if (!meRef.current || now - lastCupChange.current < 220) return;
    lastCupChange.current = now;
    connRef.current?.send({ t: "hold", item });
  };
  const [progress, setProgress] = useState<PlayerProgress>(() => loadAccount(profile.name)?.progress ?? defaultProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const workEarnAcc = useRef(0);
  const [fatal, setFatal] = useState<string | null>(null);
  // 관리자 모드: 왼쪽 위 꽃 표시(✿)를 누르면 켜지고 다시 누르면 꺼져요(비밀번호 없음). 켜져 있을 때만 멤버 목록에 삭제·강퇴가 보여요.
  const [adminMode, setAdminMode] = useState(false);
  const [nameTaken, setNameTaken] = useState(false);
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const dmText = dmPeer ? drafts["dm:" + dmPeer] ?? "" : "";
  const setDmText = (value: string) => {
    if (dmPeer) setDrafts(old => ({ ...old, ["dm:" + dmPeer]: value }));
  };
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
  /** 하단 탭에서 시트를 열 때 어느 패널로 이동할지(모바일 세로) */
  const [sheetFocus, setSheetFocus] = useState<"timer" | "todo" | "members" | null>(null);
  const [todoPrompt, setTodoPrompt] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  const [chatUnread, setChatUnread] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  chatOpenRef.current = chatOpen;
  const [view, setView] = useState<AppView>("office");
  const [mapView, setMapView] = useState({ z: 1, x: 0, y: 0 });
  const testPage = location.pathname.startsWith("/test");
  const [panMode, setPanMode] = useState(false);
  const panModeRef = useRef(false);
  panModeRef.current = panMode;
  const panPointer = useRef<{ id: number; x: number; y: number } | null>(null);
  // 확대했을 때(z > 1) 스페이스를 누른 채 끌면 캐릭터 대신 지도를 옮겨요(화면 이동).
  const spaceHeld = useRef(false);
  const spacePan = useRef(false);
  const mapZoomRef = useRef(1);
  const editModeRef = useRef(false);
  // 스페이스+드래그로 옮긴 뒤에는 확대가 바뀌거나 내가 움직일 때까지 그 화면을 유지해요(따라가기로 되돌아가지 않게).
  const [spacePanned, setSpacePanned] = useState(false);
  const spacePannedRef = useRef(false);
  spacePannedRef.current = spacePanned;
  mapZoomRef.current = mapView.z;
  const mapStageRef = useRef<HTMLDivElement>(null);
  editModeRef.current = editMode;
  /** 지도를 키워 방이 잘리면, 내 캐릭터가 화면 한가운데에 오도록 보이는 범위를 옮겨요. */
  const followPan = useCallback((z: number) => {
    const stage = mapStageRef.current;
    const map = stage?.querySelector(".map");
    const mw = map instanceof HTMLElement ? map.clientWidth : 0;
    const mh = map instanceof HTMLElement ? map.clientHeight : 0;
    const vw = stage?.clientWidth ?? 0;
    const vh = stage?.clientHeight ?? 0;
    const id = meRef.current;
    const scene = sceneRef.current;
    const pos = id && scene ? scene.getPosition(id) : null;
    const n = pos && scene ? scene.floorToCanvas(pos.x, pos.y) : null;
    if (n) n.y -= 28 / VIEW_H;
    const raw = n && z > 1 && mw > 0 && mh > 0 ? { x: (0.5 - n.x) * mw * z, y: (0.5 - n.y) * mh * z } : { x: 0, y: 0 };
    return clampPan(z, raw, mw || vw, mh || vh, vw || mw, vh || mh);
  }, []);
  const stepMapZoom = useCallback((d: number) => {
    setMapView((v) => {
      const z = clampZoom(v.z + d);
      if (z <= 1 && panModeRef.current) { panModeRef.current = false; setPanMode(false); }
      if (spacePannedRef.current) { spacePannedRef.current = false; setSpacePanned(false); }
      return { z, ...followPan(z) };
    });
  }, [followPan]);
  useEffect(() => {
    const stage = mapStageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".map-zoom") || !event.deltaY) return;
      event.preventDefault();
      // 마우스 휠과 터치패드의 스크롤 양을 모두 적당한 확대 단계로 바꿔요.
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * stage.clientHeight : event.deltaY;
      const amount = Math.min(0.2, Math.max(0.02, Math.abs(pixels) * 0.002));
      stepMapZoom(pixels < 0 ? amount : -amount);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stepMapZoom]);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setMapView((v) => {
        if (panModeRef.current || spacePannedRef.current) return v;
        const pan = followPan(v.z);
        if (Math.abs(pan.x - v.x) < 0.5 && Math.abs(pan.y - v.y) < 0.5) return v;
        return { z: v.z, ...pan };
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onResize = () => setMapView((v) => panModeRef.current || spacePannedRef.current ? v : ({ z: v.z, ...followPan(v.z) }));
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [followPan]);
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t instanceof HTMLElement ? t : null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (mapZoomRef.current <= 1 || editModeRef.current) return;
      spaceHeld.current = true;
      // 버튼·링크에 포커스가 있으면 스페이스로 누르는 기본 동작은 그대로 둬요.
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!(el && el.closest("button, a, [role=button]"))) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === " ") spaceHeld.current = false;
    };
    const blur = () => { spaceHeld.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  // 내가 움직이기 시작하면(걷기·앉기 등 위치가 바뀌면) 다시 내 캐릭터를 따라가요.
  useEffect(() => {
    if (!spacePanned) return;
    const id = meRef.current;
    const start = id ? sceneRef.current?.getPosition(id) : null;
    const timer = window.setInterval(() => {
      const me = meRef.current;
      const pos = me ? sceneRef.current?.getPosition(me) : null;
      if (!start || !pos) return;
      if (Math.hypot(pos.x - start.x, pos.y - start.y) > 1) { spacePannedRef.current = false; setSpacePanned(false); }
    }, 150);
    return () => window.clearInterval(timer);
  }, [spacePanned]);
  const [todayGoal, setTodayGoal] = useState(loadTodayGoal);
  const [boot] = useState(bootstrapWorkspace);
  const [todos, setTodos] = useState<DatedTodo[]>(boot.todos);
  const [categories, setCategories] = useState<TodoCategory[]>(boot.categories);
  const [events, setEvents] = useState<CalendarEvent[]>(boot.events);
  const notesRef = useRef<PersonalNotes>({ goal: todayGoal, todos, categories, events });
  notesRef.current = { goal: todayGoal, todos, categories, events };
  const notesReady = useRef(false);
  const notesDirty = useRef(false);
  const notesTimer = useRef(0);
  const scheduleNotesSave = () => {
    notesDirty.current = true;
    if (!notesReady.current) return;
    window.clearTimeout(notesTimer.current);
    notesTimer.current = window.setTimeout(() => {
      notesDirty.current = false;
      connRef.current?.send({ t: "notes", ...notesRef.current });
    }, 400);
  };
  const applyServerNotes = (n: PersonalNotes) => {
    notesRef.current = n;
    setTodayGoal(n.goal);
    saveTodayGoal(n.goal);
    setTodos(n.todos);
    persistTodos(n.todos);
    setCategories(n.categories);
    saveTodoCategories(n.categories);
    setEvents(n.events);
    persistEvents(n.events);
  };
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>(boot.sessions);
  const [wsSettings, setWsSettings] = useState<WorkspaceSettings>(boot.settings);
  const [statusMenu, setStatusMenu] = useState(false);
  const profileStatusRef = useRef<HTMLDivElement>(null);
  const [dockStatusOpen, setDockStatusOpen] = useState(false);
  const dockStatusRef = useRef<HTMLDivElement>(null);
  const [personMenu, setPersonMenu] = useState<{ id: string; name: string; x: number; y: number } | null>(null);
  const [followId, setFollowId] = useState<string | null>(null);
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

  useEffect(() => {
    if (!dockStatusOpen && !statusMenu) return;
    const onPointer = (e: PointerEvent) => {
      if (dockStatusOpen && !dockStatusRef.current?.contains(e.target as Node)) setDockStatusOpen(false);
      if (statusMenu && !profileStatusRef.current?.contains(e.target as Node)) setStatusMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDockStatusOpen(false);
      setStatusMenu(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [dockStatusOpen, statusMenu]);

  const sendEmote = (emote: ReactionEmote) => {
    connRef.current?.send({ t: "emote", emote });
  };

  useEffect(() => {
    if (!personMenu) return;
    const timer = window.setTimeout(() => setPersonMenu(null), 3000);
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(".person-menu")) return;
      setPersonMenu(null);
    };
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [personMenu]);

  const pomoRef = useRef<PomodoroApi | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const usersRef = useRef<Record<string, UserState>>({});
  const flash = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  };
  const speedNow = (p: PlayerProgress) => travelMult(p.shoes, p.ride);

  useEffect(() => {
    sceneRef.current?.setSpeedMult(speedNow(progress));
    const id = meRef.current;
    if (id) sceneRef.current?.setRide(id, progress.ride);
  }, [progress.shoes, progress.ride]);

  useEffect(() => {
    connRef.current?.send({ t: "ride", ride: progress.ride });
  }, [progress.ride]);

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
    if (testPage) setMapFurniture("office", testFurniture());
    const scene = new OfficeScene({
      onMove: (x, y, dir, moving) => connRef.current?.send({ t: "move", x, y, dir, moving }),
      onSeat: (kind) => setMyStatus(kind === "focus" ? "focus" : "chat", true),
      onLeaveSeat: (kind) => {
        if (testPage && kind === "focus" && !pomoRef.current?.run && meRef.current && usersRef.current[meRef.current]?.status === "focus") setMyStatus("chat");
      },
      onInteract: (kind) => {
        if (kind === "coffee") {
          const holding = carryingRef.current === "americano" || carryingRef.current === "iced";
          holdCup(holding ? null : "americano");
          flash(holding ? "맨손이 되었어요" : "☕ 커피를 들었어요");
        } else if (kind === "shop") setShopOpen(true);
      },
      onWarp: (mapId) => {
        connRef.current?.send({ t: "warp", mapId });
      },
      onEditSelect: (it) => setSelected(it),
      onEditMove: (id, x, y) => {
        sendEdit({ op: "move", id, x, y });
        setSelected((s) => (s && s.id === id ? { ...s, x, y } : s));
      },
      onPerson: (id, name, x, y) => {
        window.setTimeout(() => setPersonMenu({ id, name, x, y }), 0);
      },
      onFollow: (id) => setFollowId(id),
      onNotice: (message) => flash(message),
    }, qualityRef.current);
    sceneRef.current = scene;
    scene.setSpeedMult(speedNow(progressRef.current));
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
          setDirectory(m.members ?? []);
          setChat(m.chat ?? []);
          setDms(m.dms ?? []);
          setDmPeer(null);
          setBoard(m.board ?? []);
          // 처음 입장할 때 기존 글은 읽은 것으로 시작하고, 이후 재접속에서는 놓친 새 글을 알려요.
          const seen = readReceipts.current ?? {
            board: (m.board ?? []).map((post) => post.id),
            dms: (m.dms ?? []).map((msg) => msg.id),
          };
          readReceipts.current = seen;
          saveReceipts(readKey, seen);
          setUnreadPosts((m.board ?? [])
            .filter((post) => nameKey(post.name) !== nameKey(profile.name) && !seen.board.includes(post.id))
            .map((post) => post.id));
          setUnreadPeers([...new Set((m.dms ?? [])
            .filter((msg) => nameKey(msg.toName) === nameKey(profile.name) && !seen.dms.includes(msg.id))
            .map((msg) => nameKey(msg.fromName)))]);
          notesReady.current = true;
          if (notesDirty.current) scheduleNotesSave();
          else if (m.notes) applyServerNotes(m.notes);
          else if (notesRef.current.goal || notesRef.current.todos.length || notesRef.current.events.length) {
            connRef.current?.send({ t: "notes", ...notesRef.current });
          }
          // 이 방에서 편집된 배치(없으면 처음 배치)로 맞춰요
          for (const id of MAP_IDS) scene.applyLayout(id, testPage && id === "office" ? testFurniture() : (m.layouts?.[id] ?? defaultFurniture(id)));
          {
            const mine = map[m.you];
            const held = mine?.held === "americano" ? "americano" : null;
            setCarrying(held);
            if (mine?.mapId) scene.setMap(mine.mapId, mine.x, mine.y);
          }
          pomoRef.current?.resend(); // 재접속이면 서버가 모르는 내 타이머를 다시 알려요
          scene.setRide(m.you, progressRef.current.ride);
          connRef.current?.send({ t: "ride", ride: progressRef.current.ride });
          break;
        }
        case "members":
          setDirectory(m.members ?? []);
          break;
        case "joined":
          scene.upsertUser(m.user);
          updateUsers((u) => ({ ...u, [m.user.id]: m.user }));
          setDirectory((d) => [...d.filter((x) => nameKey(x.name) !== nameKey(m.user.name)), { name: m.user.name, avatar: m.user.avatar }]);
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
          if ((!chatOpenRef.current || tabRef.current !== "chat") && m.msg.userId !== meRef.current) setChatUnread(true);
          break;
        case "dm":
          setDms((c) => [...c.slice(-99), m.msg]);
          {
            const sender = nameKey(m.msg.fromName);
            if (m.msg.fromId !== meRef.current && (!chatOpenRef.current || tabRef.current !== "dm" || peerRef.current !== sender)) {
              setUnreadPeers(old => old.includes(sender) ? old : [...old, sender]);
            }
          }
          break;
        case "board_post":
          setBoard((b) => [...b.filter((p) => p.id !== m.post.id), m.post].slice(-BOARD_MAX_POSTS));
          if (nameKey(m.post.name) !== nameKey(profile.name) && !(chatOpenRef.current && tabRef.current === "board")) {
            setUnreadPosts(ids => [...ids.filter(id => id !== m.post.id).slice(-BOARD_MAX_POSTS + 1), m.post.id]);
          }
          break;
        case "board_delete":
          setBoard((b) => b.filter((p) => p.id !== m.id));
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
          scene.showEmote(m.id, m.emote, m.mark);
          if (!m.mirror && scene.getFollow() === m.id && m.id !== meRef.current) {
            connRef.current?.send({ t: "emote", emote: m.emote, mirror: true, ...(m.mark === 0 || m.mark === 1 ? { mark: m.mark } : {}) });
          }
          break;
        case "ride": {
          const ride = m.ride === null || isRideId(m.ride) ? m.ride : null;
          scene.setRide(m.id, ride);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], ride } } : u));
          if (scene.getFollow() === m.id && m.id !== meRef.current) {
            const mine = meRef.current ? scene.avatars.get(meRef.current) : undefined;
            if (mine && (mine.ride ?? null) !== ride) connRef.current?.send({ t: "ride", ride });
          }
          break;
        }
        case "hold":
          scene.setHeld(m.id, m.item);
          if (m.id === meRef.current) {
            setCarrying(m.item);
          }
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], held: m.item } } : u));
          if (scene.getFollow() === m.id && m.id !== meRef.current) {
            const want = m.item === "americano" || m.item === "iced" ? "americano" : null;
            const mine = meRef.current ? scene.avatars.get(meRef.current) : undefined;
            if (mine && (mine.held ?? null) !== want) holdCup(want);
          }
          break;
        case "warped":
          scene.applyWarp(m.id, m.mapId, m.x, m.y);
          updateUsers((u) => (u[m.id] ? { ...u, [m.id]: { ...u[m.id], mapId: m.mapId, x: m.x, y: m.y, moving: false } } : u));
          if (m.id === meRef.current) flash(`🗺️ ${MAP_LABEL[m.mapId]}(으)로 이동했어요`);
          break;
        case "left":
          if (scene.getFollow() === m.id) scene.setFollow(null);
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
          else {
            if (m.code === "edit_rejected" || m.code === "rate_limited") sceneRef.current?.revertEditPreview();
            if (m.code === "admin_rejected" && /강퇴되었어요|삭제되었어요/.test(m.message)) setFatal(m.message);
            else flash(m.message);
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
    if (LAYOUT_LOCKED) return;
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

  const panel = useChatPanel(chatOpen, tab === "dm" && !!dmPeer,
    () => setChatOpen(false), () => setDmPeer(null));
  useEffect(() => {
    if (!chatOpen) return;
    if (tab === "chat") setChatUnread(false);
    const seen = readReceipts.current;
    if (!seen) return;
    if (tab === "board") {
      setUnreadPosts([]);
      seen.board = [...new Set([...seen.board, ...board.map((post) => post.id)])].slice(-BOARD_MAX_POSTS);
      saveReceipts(readKey, seen);
    }
    if (tab === "dm" && dmPeer) {
      setUnreadPeers(old => old.filter(key => key !== dmPeer));
      const threadIds = dms.filter((msg) =>
        (nameKey(msg.fromName) === dmPeer && nameKey(msg.toName) === nameKey(profile.name)) ||
        (nameKey(msg.toName) === dmPeer && nameKey(msg.fromName) === nameKey(profile.name))
      ).map((msg) => msg.id);
      seen.dms = [...new Set([...seen.dms, ...threadIds])].slice(-400);
      saveReceipts(readKey, seen);
    }
  }, [chatOpen, tab, dmPeer, board, dms, readKey, profile.name]);

  const [, forceTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => forceTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);

  const onlineCount = Object.values(users).length;
  const memberRows = memberRowsOf(directory, users, me);
  const kickMember = (name: string) => {
    if (!window.confirm(name + " 님을 강퇴할까요? 지금 연결이 끊겨요.")) return;
    connRef.current?.send({ t: "kick", name });
  };
  const deleteMember = (name: string) => {
    if (!window.confirm(name + " 님을 멤버 명단에서 삭제할까요? 접속 중이면 연결도 끊겨요.")) return;
    connRef.current?.send({ t: "member_delete", name });
  };
  const friends = memberRows.filter((u) => !u.mine);
  const meKey = nameKey(profile.name);
  const dmThread = dmPeer
    ? dms.filter((m) => {
        const from = nameKey(m.fromName);
        const to = nameKey(m.toName);
        return (from === meKey && to === dmPeer) || (from === dmPeer && to === meKey);
      })
    : [];
  const roomList = useMessageList(chatOpen && tab === "chat" ? "room" : null, chat.at(-1)?.id);
  const directList = useMessageList(chatOpen && tab === "dm" ? dmPeer : null, dmThread.at(-1)?.id);
  const sendDm = (e: FormEvent) => {
    e.preventDefault();
    const t = dmText.trim();
    const peer = memberRows.find((u) => u.key === dmPeer);
    const myId = meRef.current;
    if (!t || !peer || !myId) return;
    const body = t.slice(0, CHAT_MAX_LEN);
    connRef.current?.send({ t: "dm", toId: peer.id ?? undefined, toName: peer.name, text: body });
    // 서버는 상대에게만 보내므로, 보낸 사람은 로컬에 붙여요. 다시 들어오면 저장된 기록이 이어져요.
    setDms((c) => [
      ...c.slice(-399),
      { id: `local-${Date.now()}`, fromId: myId, fromName: profile.name, toId: peer.id ?? "", toName: peer.name, text: body, ts: Date.now() },
    ]);
    setDmText("");
  };
  const myStatus = me ? users[me]?.status : undefined;
  const pomoLeft = pomo.run ? pomo.run.endsAt - Date.now() : pomo.settings.focus * 60_000;
  const pomoTotal = pomo.run
    ? (pomo.run.phase === "focus" ? pomo.settings.focus : pomo.settings.break) * 60_000
    : pomo.settings.focus * 60_000;
  const pomoProgress = pomo.run ? Math.max(0, Math.min(100, ((pomoTotal - Math.max(0, pomoLeft)) / pomoTotal) * 100)) : 0;

  const updateTodos = (next: DatedTodo[]) => {
    setTodos(next);
    persistTodos(next);
    notesRef.current = { ...notesRef.current, todos: next };
    scheduleNotesSave();
  };
  const updateCategories = (next: TodoCategory[]) => {
    setCategories(next);
    saveTodoCategories(next);
    notesRef.current = { ...notesRef.current, categories: next };
    scheduleNotesSave();
  };
  const addTodo = (text: string) => {
    updateTodos([...todos, { id: `t${Date.now()}`, text, done: false, date: todayISO() }]);
    setTodoPrompt(false);
  };
  const updateEvents = (next: CalendarEvent[]) => {
    setEvents(next);
    persistEvents(next);
    notesRef.current = { ...notesRef.current, events: next };
    scheduleNotesSave();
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
    if (!chatOpen) {
      panel.opener.current = document.querySelector('[data-testid="bottom-tab-chat"]');
      setTab("chat");
    }
    setView("office");
    setSheetOpen(false);
    setChatOpen((v) => !v);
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
    <main ref={rootRef} className={`office${testPage ? " test-art" : ""} view-${view}${chatOpen ? " with-chat" : ""}${editMode ? " editing" : ""}${fs.fake ? " fake-fs" : ""}${fs.active ? " is-fs" : ""}`} data-testid="office-root" data-quality={quality} data-fs={fs.real ? "real" : fs.fake ? "fake" : "off"}>
      <header className="topbar">
        <div className="brand-crumb">
          <button
            type="button"
            className={adminMode ? "brand-mark admin-on" : "brand-mark"}
            data-testid="admin-toggle"
            aria-pressed={adminMode}
            aria-label={adminMode ? "관리자 모드 끄기" : "관리자 모드 켜기"}
            title={adminMode ? "관리자 모드 끄기" : "관리자 모드 켜기"}
            onClick={() => {
              setAdminMode((v) => !v);
              flash(adminMode ? "관리자 모드를 껐어요" : "🛡️ 관리자 모드를 켰어요");
            }}
          >
            ✿
          </button>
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
          <QualityMenu quality={quality} source={qSource} reasons={qReasons} onPick={pickQuality} onAuto={autoQuality} />
          <button className="icon-button" type="button" onClick={() => setView("settings")} title="설정" aria-label="설정">
            ⚙
          </button>
          <button className="icon-button" type="button" onClick={onEdit} data-testid="edit-avatar" title={testPage ? "캐릭터 바꾸기" : "미니미 꾸미기"}>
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
                    <span className="muted-count">{onlineCount}명 접속 중</span>
                  </div>
                  <div className="map-controls">
                    <button type="button" className="square-button" aria-label="축소" onClick={() => stepMapZoom(-0.2)}>
                      −
                    </button>
                    <button type="button" className="square-button" aria-label="확대" onClick={() => stepMapZoom(0.2)}>
                      ＋
                    </button>
                    {testPage && <button type="button" className="square-button" aria-pressed={panMode} disabled={mapView.z <= 1} onClick={() => setPanMode(v => !v)}>{panMode ? "맵 이동 켜짐 ↔" : "맵 이동 ↔"}</button>}
                    {testPage && <button type="button" className="square-button" onClick={() => { setPanMode(false); setMapView({ z: 1, x: 0, y: 0 }); }}>화면 초기화</button>}
                    {!isStandalone() && (
                      <button type="button" className="square-button" data-testid="fs-toggle" aria-pressed={fs.active} title={fs.active ? "전체화면 해제" : "전체화면"} onClick={fs.toggle}>
                        ⛶
                      </button>
                    )}
                  </div>
                </div>

                {!LAYOUT_LOCKED && editMode && (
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
                  <div className="map-stage" ref={mapStageRef}
                    onPointerDownCapture={e => {
                      const spaceDrag = !panMode && spaceHeld.current && mapView.z > 1 && !editMode && e.pointerType !== "touch" && e.button === 0;
                      if (spaceDrag) spacePan.current = true;
                      if (!panMode && !spaceDrag) return;
                      panPointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
                      e.currentTarget.setPointerCapture(e.pointerId);
                      e.preventDefault(); e.stopPropagation();
                    }}
                    onPointerMoveCapture={e => {
                      const p = panPointer.current;
                      if (!(panMode || spacePan.current) || !p || p.id !== e.pointerId) return;
                      if (spacePan.current && !spacePannedRef.current) { spacePannedRef.current = true; setSpacePanned(true); }
                      const stage = mapStageRef.current;
                      const map = stage?.querySelector(".map");
                      const mw = map instanceof HTMLElement ? map.clientWidth : 0;
                      const mh = map instanceof HTMLElement ? map.clientHeight : 0;
                      if (stage) setMapView(v => ({ ...v, ...clampPan(v.z, { x: v.x + e.clientX - p.x, y: v.y + e.clientY - p.y }, mw, mh, stage.clientWidth, stage.clientHeight) }));
                      panPointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
                      e.preventDefault(); e.stopPropagation();
                    }}
                    onPointerUpCapture={e => { const wasSpace = spacePan.current; spacePan.current = false; if (panMode || wasSpace) { panPointer.current = null; e.preventDefault(); e.stopPropagation(); } }}
                    onPointerCancelCapture={e => { const wasSpace = spacePan.current; spacePan.current = false; if (panMode || wasSpace) { panPointer.current = null; e.preventDefault(); e.stopPropagation(); } }}
                  >
                    <div className="map-zoom" data-testid="map-zoom" style={{ transform: `translate(${mapView.x}px, ${mapView.y}px) scale(${mapView.z})` }}>
                      <div className="map" ref={host} />
                    </div>
                    {!LAYOUT_LOCKED && (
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
                    )}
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
                    <span>✦</span> 바닥 클릭=이동 · 의자 클릭=착석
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
                      <div className="profile-status-wrap" ref={profileStatusRef}>
                        <button
                          type="button"
                          className="profile-status-button"
                          data-testid="profile-status"
                          aria-haspopup="menu"
                          aria-expanded={statusMenu}
                          aria-controls="profile-status-menu"
                          onClick={() => {
                            setStatusMenu((v) => !v);
                            setDockStatusOpen(false);
                          }}
                        >
                          <i className={`status-dot ${myStatus ?? "chat"}`} />
                          <span>{myStatus ? STATUS_LABEL[myStatus] : "상태"}</span>
                          <b>⌄</b>
                        </button>
                        {statusMenu && (
                          <ul id="profile-status-menu" className="profile-status-menu" role="menu" aria-label="내 상태" data-testid="profile-status-menu">
                            {STATUSES.map((s) => (
                              <li key={s} role="none">
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={myStatus === s}
                                  className={myStatus === s ? "on" : undefined}
                                  title={STATUS_DESC[s]}
                                  data-testid={"profile-status-" + s}
                                  onClick={() => {
                                    setMyStatus(s);
                                    setStatusMenu(false);
                                  }}
                                >
                                  <i className={`status-dot ${s}`} />
                                  {STATUS_LABEL[s]}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                  {myStatus && <p className="timer-caption status-desc" data-testid="status-desc">{STATUS_DESC[myStatus]}</p>}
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
                    <button type="button" className="icon-button" aria-label="할 일 추가" data-testid="add-today-task" onClick={() => setTodoPrompt(true)}>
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
                      <h3>작업실 멤버</h3>
                    </div>
                    <span className="member-count">{memberRows.length}</span>
                  </div>
                  <ul className="users" data-testid="user-list">
                    {memberRows.map((u) => (
                      <li key={u.key} className={u.status === "offline" ? "member-row offline" : "member-row"}>
                        <AvatarPreview avatar={u.avatar} scale={1} walk={false} />
                        <span className="uname">
                          {u.name}
                          {u.mine && <em> (나)</em>}
                        </span>
                        <span className={`status ${u.status}`} data-testid={"member-status-" + u.key}>{memberPresenceLabel(u.status)}</span>
                        {adminMode && !u.mine && <MemberAdminActions name={u.name} online={u.status !== "offline"} onKick={kickMember} onDelete={deleteMember} />}
                      </li>
                    ))}
                  </ul>
                </section>
              </aside>
            </div>
          </section>

          <section className={view === "tasks" ? "view active" : "view"}>
            <TasksPage todos={todos} onChange={updateTodos} categories={categories} onCategoriesChange={updateCategories} />
          </section>
          <section className={view === "calendar" ? "view active" : "view"}>
            <CalendarPage todos={todos} events={events} onEvents={updateEvents} />
          </section>
          <section className={view === "focus" ? "view active" : "view"}>
            <FocusPage sessions={focusSessions} />
          </section>
          <section className={view === "members" ? "view active" : "view"}>
            <MembersPage rows={memberRows} room={room} onCopy={flash} admin={adminMode} onKick={kickMember} onDelete={deleteMember} />
          </section>
          <section className={view === "settings" ? "view active" : "view"}>
            <SettingsPage profile={profile} settings={wsSettings} onSettings={setWsSettings} onEdit={onEdit} onFlash={flash} />
          </section>

          <div className="bottom-dock" role="toolbar" aria-label="빠른 행동">
            <div className="dock-me">
              <AvatarPreview avatar={profile.avatar} scale={1} walk={false} />
              <strong>{profile.name}</strong>
              <div className="dock-status-wrap" ref={dockStatusRef}>
                <button
                  type="button"
                  className="dock-status"
                  data-testid="dock-status"
                  aria-haspopup="menu"
                  aria-expanded={dockStatusOpen}
                  aria-controls="dock-status-menu"
                  onClick={() => {
                    setDockStatusOpen((v) => !v);
                  }}
                  aria-label={"상태 변경, 현재 " + (myStatus ? STATUS_LABEL[myStatus] : "상태")}
                >
                  <i className={`status-dot ${myStatus ?? "chat"}`} />
                  {myStatus ? STATUS_LABEL[myStatus] : "상태"} ⌄
                </button>
                {dockStatusOpen && (
                  <ul id="dock-status-menu" className="dock-status-menu" role="menu" aria-label="내 상태" data-testid="dock-status-menu">
                    {STATUSES.map((s) => (
                      <li key={s} role="none">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={myStatus === s}
                          className={myStatus === s ? "on" : undefined}
                          title={STATUS_DESC[s]}
                          data-testid={"dock-status-" + s}
                          onClick={() => {
                            setMyStatus(s);
                            setDockStatusOpen(false);
                          }}
                        >
                          <i className={`status-dot ${s}`} />
                          {STATUS_LABEL[s]}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="dock-actions">
              {followId && (
                <button type="button" className="dock-action follow-stop" data-testid="follow-stop" onClick={() => sceneRef.current?.setFollow(null)}>
                  <span>👣</span>
                  {(users[followId]?.name ?? "상대") + " 따라가는 중"}
                </button>
              )}
              {REACTIONS.map((e) => (
                <button key={e.id} type="button" className="dock-action" data-emote={e.id} data-testid={"dock-emote-" + e.id} onClick={() => sendEmote(e.id)}>
                  <span>{e.icon}</span>
                  {e.label}
                </button>
              ))}
              <button
                type="button"
                className={chatOpen ? "dock-action dock-chat active" : "dock-action dock-chat"}
                onClick={(e) => {
                  if (!chatOpen) panel.opener.current = e.currentTarget;
                  setSheetOpen(false);
                  setChatOpen((v) => !v);
                }}
              >
                <span>▤</span>채팅
                {(chatUnread || dmUnread || boardUnread > 0) && <span className="dot" data-testid="sheet-unread" aria-label="새 글" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div ref={panel.drawer} className={chatOpen ? "chat-drawer open" : "chat-drawer"}
        style={panel.compact ? undefined : panel.popupStyle} role="dialog" aria-modal={panel.compact || undefined} aria-label="채팅 팝업">
        <div role="separator" className="chat-resizer" aria-label="채팅창 크기 조절" title="끌어서 채팅창 크기 조절"
          aria-valuemin={320} aria-valuemax={panel.limit()} aria-valuenow={panel.geometry.width}
          aria-valuetext={`${panel.geometry.width} × ${panel.geometry.height} 픽셀`}
          tabIndex={panel.compact ? -1 : 0} onKeyDown={panel.arrows}
          onPointerDown={panel.startResize} onPointerMove={panel.resize}
          onPointerUp={panel.finishResize} onPointerCancel={panel.finishResize} />
        <div className="chat-drawer-head" onPointerDown={panel.startMove} onPointerMove={panel.move}
          onPointerUp={panel.finishMove} onPointerCancel={panel.finishMove}>
          <button type="button" className="chat-back" aria-label="뒤로가기" onClick={panel.back}>←</button>
          <h3>{tab === "board" ? "공지 게시판" : tab === "dm" ? friends.find(u => u.key === dmPeer)?.name ?? "친구 DM" : "전체 채팅"}</h3>
          <button type="button" className="chat-close" aria-label="채팅 닫기" onClick={() => setChatOpen(false)}>×</button>
        </div>
        <div className="tabs" role="tablist" aria-label="대화와 게시판">
          <button
            role="tab"
            aria-selected={tab === "chat"}
            className={tab === "chat" ? "tab on" : "tab"}
            data-testid="tab-chat"
            onClick={() => {
              setTab("chat");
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
              if (panel.compact) setDmPeer(null);
              setTab("dm");
            }}
          >
            친구 DM
            {dmUnread && <span className="dot" data-testid="dm-unread" aria-label="새 DM" />}
          </button>
          <button
            role="tab"
            aria-selected={tab === "board"}
            className={tab === "board" ? "tab on" : "tab"}
            data-testid="tab-board"
            onClick={() => {
              setTab("board");
            }}
          >
            공지
            {boardUnread > 0 && <span className="count" data-testid="board-unread" aria-label="새 글">{boardUnread}</span>}
          </button>
        </div>
        <section className="panel chat" hidden={tab !== "chat"}>
          <ol className="log" ref={roomList.ref} onScroll={roomList.onScroll} data-testid="chat-log">
            {chat.length === 0 && <li className="empty">아직 대화가 없어요. 먼저 인사해 보세요!</li>}
            {chat.map((c) => (
              <li key={c.id} className={c.userId === me ? "mine" : ""}>
                <b>{c.name}</b>
                <span>{c.text}</span>
                <time>{new Date(c.ts).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</time>
              </li>
            ))}
          </ol>
          {roomList.pending && <button type="button" className="chat-jump" onClick={roomList.jump}>새 메시지 ↓</button>}
          <form onSubmit={sendChat} className="chat-form">
            <input
              className="input"
              value={text}
              maxLength={CHAT_MAX_LEN}
              onChange={(e) => setText(e.target.value)}
              placeholder="메시지를 입력하세요"
              aria-label="채팅 메시지"
              data-testid="chat-input"
            />
            <button className="btn btn-primary" type="submit">
              보내기
            </button>
          </form>
        </section>
        <section className={`panel chat dm-panel${dmPeer ? " in-thread" : ""}`} hidden={tab !== "dm"} data-testid="dm-panel">
          <div className="dm-peers" role="listbox" aria-label="DM 상대">
            {friends.length === 0 && <p className="empty">아직 같이 있는 친구가 없어요.</p>}
            {friends.map((u) => (
              <button
                key={u.key}
                type="button"
                role="option"
                aria-selected={dmPeer === u.key}
                className={dmPeer === u.key ? "dm-peer on" : "dm-peer"}
                data-testid={`dm-peer-${u.key}`}
                onClick={() => setDmPeer(u.key)}
              >
                <b>{u.name}{unreadPeers.includes(u.key) && <i className="dot" aria-label="새 DM" />}</b>
                <span className={`status ${u.status}`}>{memberPresenceLabel(u.status)}</span>
              </button>
            ))}
          </div>
          <ol className="log" ref={directList.ref} onScroll={directList.onScroll} data-testid="dm-log">
            {!dmPeer && <li className="empty">대화할 친구를 선택해 주세요.</li>}
            {dmPeer && dmThread.length === 0 && <li className="empty">아직 주고받은 메시지가 없어요.</li>}
            {dmThread.map((c) => (
              <li key={c.id} className={nameKey(c.fromName) === meKey ? "mine" : ""}>
                <b>{c.fromName}</b>
                <span>{c.text}</span>
                <time>{new Date(c.ts).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
              </li>
            ))}
          </ol>
          {directList.pending && <button type="button" className="chat-jump" onClick={directList.jump}>새 메시지 ↓</button>}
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
          <BoardPanel
            posts={board}
            me={me}
            myName={profile.name}
            onPost={(t) => connRef.current?.send({ t: "board_post", text: t })}
            onDelete={(id) => connRef.current?.send({ t: "board_delete", id })}
          />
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
          {(chatUnread || dmUnread || boardUnread > 0) && <span className="dot" data-testid="sheet-unread-mobile" aria-label="새 글" />}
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
            {id === "chat" && (chatUnread || dmUnread || boardUnread > 0) && <i className="dot" aria-label="새 글" />}
          </button>
        ))}
      </nav>
      {personMenu && (
        <div className="person-menu" role="menu" aria-label={personMenu.name + " 행동"} data-testid="person-menu" style={{ left: personMenu.x, top: personMenu.y }}>
          <button
            type="button"
            role="menuitem"
            data-testid="person-dm"
            onClick={() => {
              const key = nameKey(personMenu.name);
              setPersonMenu(null);
              if (!chatOpen) panel.opener.current = document.querySelector(panel.compact ? '[data-testid="bottom-tab-chat"]' : ".dock-chat");
              setDmPeer(key);
              setTab("dm");
              setSheetOpen(false);
              setChatOpen(true);
              window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-testid="dm-input"]')?.focus(), 40);
            }}
          >
            DM 보내기
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="person-follow"
            onClick={() => {
              const id = personMenu.id;
              const name = personMenu.name;
              setPersonMenu(null);
              if (followId === id) sceneRef.current?.setFollow(null);
              else {
                sceneRef.current?.setFollow(id);
                flash(name + " 님을 두 발 뒤에서 따라가요");
              }
            }}
          >
            {followId === personMenu.id ? "따라가기 해제" : "따라가기"}
          </button>
        </div>
      )}
      {touch && <Joystick onDir={(x, y) => sceneRef.current?.setJoystick(x, y)} />}
      <TextPrompt
        open={todoPrompt}
        title="오늘 할 일"
        hint="오늘 목록에 추가돼요."
        placeholder="할 일을 적어 주세요"
        confirm="추가"
        testId="today-prompt"
        onConfirm={addTodo}
        onClose={() => setTodoPrompt(false)}
      />
    </main>
  );
}

