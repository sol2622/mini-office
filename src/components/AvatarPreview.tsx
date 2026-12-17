import { useEffect, useRef } from "react";
import type { AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAME_H, FRAME_W, WALK_CYCLE } from "../avatar/draw";
import { buildIllustratedSheet, ILLUSTRATION_H, ILLUSTRATION_W } from "../avatar/drawIllustrated";
import type { Dir } from "../shared/protocol";

/** 미니미 미리보기. walk=true면 4방향을 돌며 걷는 모습을 보여줘요. */
export function AvatarPreview({ avatar, scale = 4, walk = true, dir = "down" }: { avatar: AvatarConfig; scale?: number; walk?: boolean; dir?: Dir }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const sheet = buildIllustratedSheet(avatar);
    let raf = 0;
    const start = performance.now();
    const order: Dir[] = ["down", "right", "up", "left"];
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const d = walk ? order[Math.floor(t / 1.6) % 4] : dir;
      const f = walk ? WALK_CYCLE[Math.floor(t * 8) % 4] : 0;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(sheet, f * ILLUSTRATION_W, DIR_ROWS.indexOf(d) * ILLUSTRATION_H, ILLUSTRATION_W, ILLUSTRATION_H, 0, 0, FRAME_W * scale, FRAME_H * scale);
      if (walk) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [avatar, scale, walk, dir]);
  return <canvas ref={ref} width={FRAME_W * scale} height={FRAME_H * scale} aria-hidden />;
}
