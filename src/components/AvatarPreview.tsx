import { useEffect, useRef } from "react";
import type { AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAME_H, FRAME_W, WALK_CYCLE, buildAvatarSheet } from "../avatar/draw";
import type { Dir } from "../shared/protocol";
import { testCharacterUrl } from "../game/testArt/characters";

const isTestArt = typeof location !== "undefined" && location.pathname.startsWith("/test");

/** 미니미 미리보기. walk=true면 4방향을 돌며 걷는 모습을 보여줘요. */
export function AvatarPreview({ avatar, scale = 4, walk = true, dir = "down" }: { avatar: AvatarConfig; scale?: number; walk?: boolean; dir?: Dir }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = isTestArt;
    const sheet = isTestArt ? new Image() : buildAvatarSheet(avatar);
    let raf = 0;
    const start = performance.now();
    const order: Dir[] = ["down", "right", "up", "left"];
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const d = walk ? order[Math.floor(t / 1.6) % 4] : dir;
      const f = walk ? WALK_CYCLE[Math.floor(t * 8) % 4] : 0;
      ctx.clearRect(0, 0, c.width, c.height);
      if (!isTestArt || (sheet as HTMLImageElement).complete && (sheet as HTMLImageElement).naturalWidth) {
        ctx.drawImage(sheet, f * (isTestArt ? 112 : FRAME_W), DIR_ROWS.indexOf(d) * (isTestArt ? 144 : FRAME_H), isTestArt ? 112 : FRAME_W, isTestArt ? 144 : FRAME_H, 0, 0, FRAME_W * scale, FRAME_H * scale);
      }
      if (walk) raf = requestAnimationFrame(draw);
    };
    if (isTestArt) {
      (sheet as HTMLImageElement).onload = () => { if (!walk) draw(performance.now()); };
      (sheet as HTMLImageElement).src = testCharacterUrl(avatar);
    }
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [avatar, scale, walk, dir]);
  return <canvas ref={ref} width={FRAME_W * scale} height={FRAME_H * scale} className="pixel" aria-hidden />;
}
