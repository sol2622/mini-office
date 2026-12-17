import { OfficeScene } from "./game/OfficeScene";
import { TILE, getMap, setMapFurniture, seatAt, type Furniture } from "./shared/map";
import { toScreen, VIEW_W, VIEW_H } from "./game/iso";
import { PRESETS } from "./avatar/presets";
import "./prototype.css";

// Local tab only. The reference table's long edge points NE, with a chair on the NW edge.
const table: Furniture = { id: "prototype-table", kind: "meetingTable", x: 7, y: 7, w: 2, h: 3, solid: true };
const chair: Furniture = { id: "prototype-chair", kind: "diningChair", x: 6, y: 9, w: 1, h: 1, solid: false, seat: "focus", facing: "E" };
setMapFurniture("office", [table, chair]);
// Bound movement to the visible test region. No production map is modified.
const bounds = { x0: 5, x1: 10, y0: 6, y1: 11 };
const map = getMap("office");
map.blocked.forEach((row, y) => row.forEach((_, x) => {
  if (x < bounds.x0 || x > bounds.x1 || y < bounds.y0 || y > bounds.y1) row[x] = true;
}));
const center = (x: number, y: number) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE });
const spawn = center(10, 9);
const state = document.querySelector<HTMLElement>("#state")!;
const host = document.querySelector<HTMLElement>("#scene")!;
const viewport = document.querySelector<HTMLElement>("#viewport")!;
const me = "local-prototype";
let seatEvents = 0;
const scene = new OfficeScene({
  onMove: (x, y, _dir, moving) => {
    const seated = !moving && !!seatAt(x, y);
    state.textContent = moving ? "이동 중" : seated ? "착석 중" : "서 있는 중";
    scene.setStatus(me, seated ? "focus" : "chat");
  },
  onSeat: () => { seatEvents++; scene.setStatus(me, "focus"); },
  onInteract: () => {}, onWarp: () => {},
}, "mid");
await scene.init(host);
scene.upsertUser({ id: me, name: "미니미", ...spawn, dir: "left", avatar: { ...PRESETS[0].avatar, hairColor: "#5b3a29", topColor: "#8e5cc8", accessory: "none" }, moving: false, status: "chat" });
scene.setMe(me);
state.textContent = "서 있는 중";

// Existing canvas remains in world coordinates; crop and scale it as a camera, not a new map renderer.
const middle = toScreen(8 * TILE, 9 * TILE);
const crop = { x: middle.x - 200, y: middle.y - 142, w: 400, h: 270 };
function resize() {
  const scale = viewport.clientWidth / crop.w;
  Object.assign(host.style, { width: VIEW_W * scale + "px", height: VIEW_H * scale + "px", left: -crop.x * scale + "px", top: -crop.y * scale + "px" });
}
new ResizeObserver(resize).observe(viewport);
resize();
document.querySelector("#reset")!.addEventListener("click", () => {
  scene.correctMe(spawn.x, spawn.y);
  scene.setStatus(me, "chat");
  state.textContent = "서 있는 중";
});
// Read-only QA access for actual rendered layers and collision tests.
Object.assign(window, { prototypeQA: { scene, me, table, chair, crop, center, toScreen, seatEvents: () => seatEvents } });
