// Smooth illustrated character sheet, matching the soft chibi look of the office reference.
// 4 directions × (idle, walk-left, walk-right, seated), rendered at 4× source resolution.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAME_W, FRAME_H, SIT_FRAME, shade } from "./draw";

export const ILLUSTRATION_RES = 4;
export const ILLUSTRATION_W = FRAME_W * ILLUSTRATION_RES;
export const ILLUSTRATION_H = FRAME_H * ILLUSTRATION_RES;

export function buildIllustratedSheet(a: AvatarConfig): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = ILLUSTRATION_W * (SIT_FRAME + 1);
  sheet.height = ILLUSTRATION_H * DIR_ROWS.length;
  const c = sheet.getContext("2d")!;
  const outline = "#65463e";
  const skin = SKIN_TONES[a.skin];
  const gradient = (y: number, h: number, color: string) => {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, shade(color, 0.25));
    g.addColorStop(1, shade(color, -0.12));
    return g;
  };
  const ellipse = (x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, line = outline) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (line) {
      c.strokeStyle = line;
      c.lineWidth = 0.48;
      c.stroke();
    }
  };
  const rounded = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = outline;
    c.lineWidth = 0.48;
    c.stroke();
  };

  for (const [row, dir] of DIR_ROWS.entries()) {
    for (let frame = 0; frame <= SIT_FRAME; frame++) {
      c.save();
      c.translate(frame * ILLUSTRATION_W, row * ILLUSTRATION_H);
      c.scale(ILLUSTRATION_RES, ILLUSTRATION_RES);
      c.beginPath();
      c.rect(0, 0, FRAME_W, FRAME_H);
      c.clip();
      const seated = frame === SIT_FRAME;
      const back = dir === "up" || dir === "left";
      const turn = dir === "left" || dir === "down" ? -1 : 1;
      const shift = seated ? 4 : 0;
      const headY = 9.5 + shift;
      const torsoY = 17 + shift;
      const leftStep = frame === 1 ? 1.5 : 0;
      const rightStep = frame === 2 ? 1.5 : 0;
      const hair = a.hairColor;
      const skirt = a.top === "dress" || a.bottom === "skirt";
      if (a.hair === "long" || a.hair === "bob") {
        rounded(3.5, headY - 4, 17, a.hair === "long" ? 23 : 16, 7, gradient(headY - 6, 24, hair));
      }

      // Lower body is first so table and chair layers can naturally cover it.
      for (const [x, lift] of [[8, leftStep], [12.5, rightStep]]) {
        const legY = seated ? 24 : 24 - lift;
        const shoeY = seated ? 28 : 28.8 - lift;
        rounded(x, legY, 3.8, seated ? 4.8 : 5.8, 1.4, gradient(24, 6, a.bottom === "pants" && !skirt ? a.bottomColor : skin));
        if (a.bottom === "shorts" && !skirt) rounded(x, legY, 3.8, 2.5, 1, a.bottomColor);
        const boot = a.shoes === "boots" ? 2 : 0;
        rounded(x - 0.6, shoeY - boot, 4.8, 2.4 + boot, 1.1, gradient(26, 5, a.shoeColor));
      }
      rounded(6.7, torsoY, 10.6, seated ? 6.8 : 9, 2.8, gradient(torsoY, 9, a.topColor));
      if (skirt) {
        c.beginPath();
        c.moveTo(7.5, torsoY + 5);
        c.lineTo(16.5, torsoY + 5);
        c.lineTo(19, Math.min(29, torsoY + 10));
        c.quadraticCurveTo(12, Math.min(30, torsoY + 11), 5, Math.min(29, torsoY + 10));
        c.closePath();
        c.fillStyle = gradient(torsoY + 5, 5, a.top === "dress" ? a.topColor : a.bottomColor);
        c.fill();
        c.strokeStyle = outline;
        c.lineWidth = 0.48;
        c.stroke();
      }
      for (const x of [5.4, 16.3]) {
        rounded(x, torsoY + 0.5, 2.8, 5.2, 1.2, gradient(torsoY, 5, a.topColor));
        ellipse(x + 1.4, torsoY + 5.8, 1.3, 1.4, skin);
      }
      if (!back) {
        c.strokeStyle = "#fff1df";
        c.lineWidth = 0.65;
        c.beginPath();
        c.moveTo(10, torsoY + 0.7);
        c.lineTo(12, torsoY + 2);
        c.lineTo(14, torsoY + 0.7);
        c.stroke();
        if (a.top === "hoodie") rounded(9.5, torsoY + 4, 5, 2, 1, shade(a.topColor, -0.12));
        if (a.top === "suit") rounded(11.4, torsoY + 2, 1.2, 3.5, 0.5, "#b66b71");
      }

      // Face and hair silhouette.
      if (a.hair === "bun") ellipse(8, headY - 6, 3.4, 3, hair);
      ellipse(12, headY - 1, 9.2, 8.8, gradient(headY - 9, 18, hair));
      if (a.hair === "spiky") {
        c.beginPath();
        c.moveTo(5, headY - 4);
        c.lineTo(6, Math.max(0.5, headY - 9));
        c.lineTo(10, headY - 7);
        c.lineTo(13, Math.max(0.5, headY - 9.5));
        c.lineTo(16, headY - 7);
        c.lineTo(19, headY - 8);
        c.lineTo(19, headY - 4);
        c.closePath();
        c.fillStyle = hair;
        c.fill();
      }
      if (back) {
        ellipse(12, headY + 1, 8.6, 7.6, gradient(headY - 6, 15, hair));
        ellipse(12 + turn * 7.6, headY + 3, 1.2, 1.5, skin);
      } else {
        const cx = 12 + turn * 0.8;
        ellipse(cx - 7.3, headY + 2, 1.6, 2, skin);
        ellipse(cx + 7.3, headY + 2, 1.6, 2, skin);
        ellipse(cx, headY + 1.1, 7.8, 7.1, gradient(headY - 6, 14, skin));
        c.beginPath();
        c.moveTo(3.6, headY - 1.1);
        c.bezierCurveTo(2.3, headY - 11, 20.4, headY - 11, 20.7, headY - 1.3);
        c.quadraticCurveTo(17.5, headY - 2, 16.7, headY - 4.3);
        c.quadraticCurveTo(14.8, headY - 0.8, 12, headY - 2.8);
        c.quadraticCurveTo(9.1, headY - 0.2, 7.8, headY - 2.9);
        c.quadraticCurveTo(5.6, headY + 0.2, 3.6, headY - 1.1);
        c.fillStyle = gradient(headY - 9, 9, hair);
        c.fill();
        c.strokeStyle = outline;
        c.lineWidth = 0.45;
        c.stroke();
        for (const x of [cx - 3, cx + 3]) {
          if (a.eyes === "smile" || a.eyes === "sleepy") {
            c.beginPath();
            c.moveTo(x - 1.5, headY + 1);
            c.quadraticCurveTo(x, headY + (a.eyes === "smile" ? -1 : 2), x + 1.5, headY + 1);
            c.strokeStyle = outline;
            c.lineWidth = 0.65;
            c.stroke();
          } else {
            ellipse(x, headY + 1, 1.25, 1.8, "#51342e", "");
            ellipse(x - 0.35, headY + 0.45, 0.42, 0.5, "#fffaf0", "");
            if (a.eyes === "sparkle") ellipse(x + 0.45, headY + 1.65, 0.3, 0.35, "#fffaf0", "");
          }
        }
        ellipse(cx - 5, headY + 3.7, 1.3, 0.63, "rgba(235,131,135,.48)", "");
        ellipse(cx + 5, headY + 3.7, 1.3, 0.63, "rgba(235,131,135,.48)", "");
        c.strokeStyle = "#a66b61";
        c.lineWidth = 0.45;
        c.beginPath();
        c.arc(cx, headY + 3.8, 1.02, 0.15, Math.PI - 0.15);
        c.stroke();
      }
      c.strokeStyle = shade(hair, 0.38);
      c.lineWidth = 0.7;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(6.8, headY - 5.9);
      c.quadraticCurveTo(10.4, headY - 8, 15.4, headY - 6.6);
      c.stroke();
      if (a.accessory === "headphones") {
        c.strokeStyle = "#6e535a";
        c.lineWidth = 1.2;
        c.beginPath();
        c.arc(12, headY, 9, Math.PI, Math.PI * 2);
        c.stroke();
        rounded(2, headY - 0.5, 2.7, 5, 1, "#f3e6ee");
        rounded(19.3, headY - 0.5, 2.7, 5, 1, "#f3e6ee");
      }
      if (a.accessory === "glasses" && !back) {
        const cx = 12 + turn * 0.8;
        for (const x of [cx - 3, cx + 3]) rounded(x - 2.4, headY - 0.8, 4.7, 3.6, 1.2, "rgba(242,252,255,.32)");
      }
      if (a.accessory === "hat") rounded(3, headY - 10, 18, 4, 2, a.topColor);
      c.restore();
    }
  }
  return sheet;
}
