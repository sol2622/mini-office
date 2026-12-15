#!/usr/bin/env python3
"""고퀄리티 아이소메트릭 가구 — 솔리드 박스 + 디테일 + AA."""
from __future__ import annotations
import math, os
from typing import Sequence, Tuple
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

OUT_DIR = "src/assets/furniture"
os.makedirs(OUT_DIR, exist_ok=True)
Color = Tuple[int, int, int, int]
Point = Tuple[float, float]

def rgba(r, g, b, a=255) -> Color:
    return (int(r), int(g), int(b), int(a))

def shade(c: Color, f: float) -> Color:
    r, g, b, a = c
    if f >= 1:
        t = f - 1
        return (min(255, int(r + (255 - r) * t)), min(255, int(g + (255 - g) * t)), min(255, int(b + (255 - b) * t)), a)
    return (max(0, int(r * f)), max(0, int(g * f)), max(0, int(b * f)), a)

class Iso:
    def __init__(self, size=1400, px=100.0):
        self.size, self.px = size, px
        self.origin = (size / 2, size * 0.8)
        self.img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img, "RGBA")

    def p(self, x, y, z=0.0) -> Point:
        ox, oy = self.origin
        return (ox + (x - y) * self.px, oy + (x + y) * self.px * 0.5 - z * self.px)

    def poly(self, pts: Sequence[Point], fill: Color):
        if len(pts) >= 3:
            self.d.polygon([(round(x), round(y)) for x, y in pts], fill=fill)

    def line(self, a, b, color, w=2):
        self.d.line([a, b], fill=color, width=max(1, w))

    def ellipse(self, c, rx, ry, fill):
        x, y = c
        self.d.ellipse([x - rx, y - ry, x + rx, y + ry], fill=fill)

    def shadow(self, x, y, rx, ry, a=0.42):
        for i, aa in enumerate((a, a * 0.5, a * 0.22)):
            k = 1 + i * 0.45
            self.ellipse(self.p(x, y, 0), rx * self.px * k, ry * self.px * k * 0.52, rgba(12, 6, 16, int(255 * aa)))

    def box(self, x0, y0, x1, y1, z0, z1, color: Color, edge=True):
        top, left, right = shade(color, 1.32), shade(color, 0.9), shade(color, 0.66)
        # near +y face (front in our iso)
        near = shade(color, 0.78)
        ftl, ftr = self.p(x0, y0, z1), self.p(x1, y0, z1)
        fbl, fbr = self.p(x0, y0, z0), self.p(x1, y0, z0)
        btl, btr = self.p(x0, y1, z1), self.p(x1, y1, z1)
        bbl, bbr = self.p(x0, y1, z0), self.p(x1, y1, z0)
        # draw far sides first, then near
        self.poly([ftl, fbl, bbl, btl], left)          # x = x0
        self.poly([ftr, fbr, bbr, btr], right)         # x = x1
        self.poly([btl, btr, bbr, bbl], near)          # y = y1 (near)
        self.poly([btl, btr, ftr, ftl], top)           # top
        if edge:
            self.line(ftl, ftr, shade(color, 1.55), 2)
            self.line(ftl, btl, shade(color, 1.4), 2)
            self.line(btl, btr, shade(color, 0.45), 2)
            self.line(ftr, btr, shade(color, 0.4), 2)

    def finish(self, name, out_w, out_h, pad=20):
        img = self.img.filter(ImageFilter.GaussianBlur(0.55))
        img = ImageEnhance.Sharpness(img).enhance(1.4)
        bbox = img.getbbox()
        if not bbox:
            raise RuntimeError(name)
        x0, y0, x1, y1 = bbox
        x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
        x1, y1 = min(img.width, x1 + pad), min(img.height, y1 + pad)
        cropped = img.crop((x0, y0, x1, y1))
        cw, ch = cropped.size
        scale = min(out_w / cw, out_h / ch)
        nw, nh = max(1, int(cw * scale)), max(1, int(ch * scale))
        resized = cropped.resize((nw, nh), Image.LANCZOS)
        canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
        canvas.paste(resized, ((out_w - nw) // 2, out_h - nh), resized)
        canvas = ImageEnhance.Contrast(canvas).enhance(1.1)
        path = f"{OUT_DIR}/{name}"
        canvas.save(path, "WEBP", quality=94, method=6)
        print(f"  {name} {out_w}x{out_h} {os.path.getsize(path)/1024:.1f}KB")

WOOD, WOOD_L, WOOD_D = rgba(214, 160, 104), rgba(244, 206, 152), rgba(170, 110, 62)
METAL, METAL_L, BLACK = rgba(128, 94, 72), rgba(178, 144, 114), rgba(20, 22, 30)
WHITE, SCREEN = rgba(250, 250, 253), rgba(70, 205, 255)
PINK, PINK_L, PINK_D = rgba(255, 155, 195), rgba(255, 205, 228), rgba(198, 88, 132)
BLUE, BLUE_L = rgba(158, 208, 152), rgba(208, 238, 202)

def desk():
    i = Iso()
    i.shadow(0, 0.8, 3.0, 1.8)
    for x in (-2.0, 1.65):
        i.box(x, 0.2, x + 0.35, 1.15, 0, 1.4, METAL, edge=False)
    i.box(-2.15, 0.0, 2.15, 0.38, 0.2, 1.4, WOOD_D)
    i.box(-2.3, -0.05, 2.3, 1.4, 1.4, 1.7, WOOD_L)
    for n in range(12):
        y = 0.1 + n * 0.11
        i.line(i.p(-2.15, y, 1.705), i.p(2.15, y, 1.705), rgba(115, 70, 32, 48), 2)
    i.line(i.p(-2.3, 1.4, 1.7), i.p(2.3, 1.4, 1.7), rgba(255, 242, 215, 130), 3)
    for mx in (-1.25, 0.25):
        i.box(mx + 0.3, 0.45, mx + 0.8, 0.95, 1.7, 1.88, METAL)
        i.box(mx + 0.45, 0.58, mx + 0.65, 0.78, 1.88, 2.45, METAL_L)
        i.box(mx - 0.1, 0.4, mx + 1.15, 0.65, 2.45, 4.0, BLACK)
        i.box(mx + 0.02, 0.45, mx + 1.03, 0.6, 2.58, 3.85, SCREEN)
        i.box(mx + 0.12, 0.47, mx + 0.55, 0.58, 3.45, 3.7, rgba(28, 50, 95), edge=False)
        i.box(mx + 0.12, 0.47, mx + 0.85, 0.58, 3.05, 3.28, rgba(48, 180, 140), edge=False)
        i.box(mx + 0.12, 0.47, mx + 0.65, 0.58, 2.7, 2.9, rgba(255, 160, 90), edge=False)
        i.box(mx + 0.6, 0.47, mx + 0.95, 0.58, 2.7, 3.7, rgba(22, 35, 65), edge=False)
        i.box(mx + 0.1, 0.47, mx + 0.32, 0.55, 2.65, 3.75, rgba(255, 255, 255, 75), edge=False)
    i.box(-0.9, 0.85, 0.9, 1.25, 1.7, 1.86, WHITE)
    for r in range(4):
        for c in range(14):
            i.box(-0.8 + c * 0.11, 0.92 + r * 0.07, -0.73 + c * 0.11, 0.97 + r * 0.07, 1.86, 1.94, rgba(200, 204, 214), edge=False)
    i.box(1.35, 0.9, 1.7, 1.2, 1.7, 2.35, PINK)
    i.box(1.4, 0.95, 1.65, 1.15, 2.35, 2.45, rgba(255, 238, 244), edge=False)
    i.box(0.95, 0.95, 1.22, 1.18, 1.7, 1.88, METAL_L)
    i.finish("desk-realistic.webp", 480, 360)

def chair():
    # 책상 남쪽(y+1)에 두는 의자: 등받이는 카메라쪽(+y), 앉는 면은 책상쪽(-y)
    i = Iso(1200, 95)
    i.shadow(0, 0.2, 1.6, 1.1)
    for ang in range(0, 360, 72):
        rad = math.radians(ang - 18)
        x2, y2 = math.cos(rad) * 1.35, math.sin(rad) * 0.95
        i.line(i.p(0, 0, 0.2), i.p(x2, y2, 0.1), shade(METAL, 0.55), 8)
        i.ellipse(i.p(x2, y2, 0.05), 10, 6, METAL)
    i.box(-0.18, -0.18, 0.18, 0.18, 0.1, 1.65, METAL)
    i.box(-1.1, -1.0, 1.1, 0.95, 1.65, 2.0, BLUE)
    i.box(-0.9, -0.75, 0.9, 0.7, 2.0, 2.12, BLUE_L, edge=False)
    # 등받이: +y(화면 앞/카메라) — 절차적 의자와 같은 방향
    i.box(-1.05, 0.55, 1.05, 1.05, 2.0, 3.95, BLUE)
    i.box(-0.85, 0.62, 0.85, 0.98, 2.25, 3.7, BLUE_L, edge=False)
    i.box(-0.6, 0.65, 0.6, 0.95, 2.7, 3.0, rgba(228, 246, 222), edge=False)
    for x0, x1 in ((-1.22, -0.9), (0.9, 1.22)):
        # 팔걸이 기둥은 등받이 쪽, 막대는 책상(-y) 쪽으로
        i.box(x0, -0.6, x1, 0.5, 2.0, 2.18, METAL_L)
        i.box(x0, 0.5, x1, 0.78, 2.18, 2.7, METAL)
    i.finish("chair-realistic.webp", 240, 320)

def sofa(kind):
    i = Iso(1000, 105)
    i.shadow(0.5, 0.55, 1.2, 0.9)
    i.box(0.0, 0.0, 1.0, 1.05, 0.0, 0.4, PINK_D)
    i.box(0.04, 0.06, 0.96, 0.78, 0.4, 1.05, PINK)
    i.box(0.12, 0.14, 0.88, 0.7, 1.05, 1.2, PINK_L)
    i.line(i.p(0.5, 0.18, 1.2), i.p(0.5, 0.66, 1.2), rgba(160, 60, 100, 120), 3)
    i.box(0.04, 0.7, 0.96, 1.08, 1.05, 2.15, PINK_D)
    i.box(0.12, 0.78, 0.88, 1.02, 1.25, 2.0, PINK, edge=False)
    i.ellipse(i.p(0.5, 0.92, 1.55), 7, 5, rgba(140, 50, 90))
    if kind == "left":
        i.box(-0.05, 0.02, 0.24, 1.08, 1.05, 2.25, PINK_D)
        i.box(0.0, 0.1, 0.2, 0.98, 1.3, 2.1, PINK, edge=False)
    if kind == "right":
        i.box(0.76, 0.02, 1.05, 1.08, 1.05, 2.25, PINK_D)
        i.box(0.8, 0.1, 1.0, 0.98, 1.3, 2.1, PINK, edge=False)
    i.line(i.p(0.1, 1.08, 2.1), i.p(0.9, 1.08, 2.1), rgba(255, 255, 255, 110), 2)
    name = {"left": "sofa-realistic-left.webp", "mid": "sofa-realistic-mid.webp", "right": "sofa-realistic-right.webp"}[kind]
    i.finish(name, 220, 200)

def coffee_table():
    i = Iso(1100, 90)
    i.shadow(1.05, 0.7, 2.0, 1.25)
    for x, y in ((0.1, 0.1), (1.9, 0.1), (0.1, 1.15), (1.9, 1.15)):
        i.box(x, y, x + 0.2, y + 0.2, 0, 1.15, WOOD_D)
    i.box(0.0, 0.0, 2.15, 1.4, 1.15, 1.42, WOOD_L)
    for n in range(7):
        yy = 0.15 + n * 0.17
        i.line(i.p(0.1, yy, 1.43), i.p(2.05, yy, 1.43), rgba(115, 70, 32, 50), 2)
    i.box(0.45, 0.4, 0.85, 0.8, 1.42, 1.95, WHITE)
    i.box(0.52, 0.47, 0.78, 0.73, 1.95, 2.05, rgba(75, 45, 25))
    i.box(1.25, 0.35, 1.8, 0.9, 1.42, 1.55, rgba(255, 222, 150))
    i.ellipse(i.p(1.52, 0.62, 1.7), 14, 8, rgba(235, 120, 80))
    i.box(1.0, 0.55, 1.28, 0.85, 1.42, 1.7, rgba(185, 95, 60))
    i.ellipse(i.p(1.14, 0.7, 2.15), 16, 13, rgba(55, 170, 95))
    i.ellipse(i.p(1.02, 0.62, 1.95), 10, 9, rgba(40, 140, 70))
    i.finish("coffeetable-realistic.webp", 300, 210)

def counter():
    i = Iso(1100, 90)
    i.shadow(1.15, 0.6, 2.3, 1.2)
    body = rgba(240, 218, 196)
    i.box(0.0, 0.0, 2.4, 1.15, 0, 1.7, body)
    i.box(0.0, 0.0, 2.4, 1.15, 1.7, 1.95, WHITE)
    i.box(0.12, 0.15, 1.15, 1.05, 0.2, 1.6, rgba(252, 238, 222), edge=False)
    i.box(1.25, 0.15, 2.28, 1.05, 0.2, 1.6, rgba(252, 238, 222), edge=False)
    i.box(1.0, 0.52, 1.12, 0.68, 0.85, 1.25, METAL_L, edge=False)
    i.box(1.28, 0.52, 1.4, 0.68, 0.85, 1.25, METAL_L, edge=False)
    i.line(i.p(0, 1.15, 1.95), i.p(2.4, 1.15, 1.95), rgba(255, 255, 255, 160), 3)
    i.finish("counter-realistic.webp", 300, 210)

def coffee_machine():
    i = Iso(1000, 88)
    i.shadow(0.6, 0.5, 1.05, 0.7)
    body, body_l = rgba(34, 38, 48), rgba(68, 74, 90)
    chrome, chrome_d = rgba(210, 215, 225), rgba(145, 152, 165)
    i.box(0.0, 0.0, 1.2, 1.05, 0, 0.35, chrome_d)
    i.box(0.08, 0.08, 1.12, 0.98, 0.35, 0.5, METAL)
    i.box(0.05, 0.05, 1.15, 1.0, 0.5, 3.45, body)
    i.box(0.15, 0.15, 1.05, 0.9, 0.65, 3.25, body_l, edge=False)
    i.box(0.92, 0.12, 1.22, 0.98, 0.9, 3.0, rgba(140, 190, 235, 200), edge=False)
    i.box(0.98, 0.25, 1.16, 0.85, 1.5, 1.8, rgba(255, 255, 255, 110), edge=False)
    i.box(0.35, 0.68, 0.85, 1.1, 1.65, 2.1, chrome)
    i.box(0.48, 0.9, 0.72, 1.15, 1.15, 1.65, chrome_d)
    i.box(0.42, 0.62, 0.78, 0.98, 0.5, 1.15, WHITE)
    i.box(0.48, 0.68, 0.72, 0.92, 1.15, 1.28, rgba(55, 32, 18))
    i.box(0.08, 0.5, 0.4, 0.68, 1.65, 1.9, BLACK)
    i.box(-0.08, 0.45, 0.15, 0.75, 1.55, 2.0, rgba(24, 24, 30))
    i.box(0.12, 0.1, 1.08, 0.95, 3.45, 3.7, chrome)
    for idx, col in enumerate((rgba(60, 220, 130), rgba(255, 215, 70), rgba(255, 85, 85))):
        i.ellipse(i.p(0.32 + idx * 0.28, 0.4, 3.75), 9, 7, col)
    i.box(1.02, 0.45, 1.18, 0.6, 1.85, 2.65, chrome)
    i.box(1.02, 0.55, 1.35, 0.75, 1.65, 1.85, chrome_d)
    i.box(0.38, 0.9, 0.82, 1.0, 2.4, 2.9, rgba(255, 255, 255, 50), edge=False)
    i.finish("coffeemachine-realistic.webp", 190, 340)

def plant():
    i = Iso(1000, 78)
    i.shadow(0, 0.15, 1.0, 0.65)
    i.box(-0.65, -0.5, 0.65, 0.6, 0, 1.15, rgba(220, 120, 82))
    i.box(-0.55, -0.4, 0.55, 0.5, 1.15, 1.32, rgba(240, 150, 108))
    i.box(-0.48, -0.35, 0.48, 0.45, 1.32, 1.48, rgba(58, 40, 26))
    leaves = [
        (0.0, 0.0, 1.7, 30, 23, rgba(50, 170, 92)),
        (-0.5, -0.2, 2.15, 23, 18, rgba(36, 140, 70)),
        (0.5, -0.15, 2.05, 25, 19, rgba(70, 190, 102)),
        (-0.25, 0.3, 2.55, 26, 20, rgba(42, 155, 80)),
        (0.3, 0.25, 2.4, 22, 17, rgba(62, 180, 98)),
        (0.05, -0.35, 2.95, 19, 15, rgba(30, 125, 62)),
        (-0.4, 0.05, 3.15, 18, 14, rgba(55, 165, 90)),
        (0.22, -0.08, 3.3, 16, 13, rgba(45, 150, 80)),
    ]
    for x, y, z, rx, ry, col in leaves:
        i.ellipse(i.p(x, y, z), rx, ry, col)
        i.ellipse(i.p(x - 0.08, y - 0.06, z + 0.14), rx * 0.42, ry * 0.42, shade(col, 1.35))
    i.finish("plant-realistic.webp", 190, 290)

def bookshelf():
    i = Iso(1100, 75)
    i.shadow(0.75, 0.5, 1.5, 0.95)
    i.box(0.0, 0.0, 1.55, 1.05, 0, 4.8, WOOD)
    i.box(0.1, 0.1, 1.45, 0.95, 0.2, 4.55, WOOD_D, edge=False)
    for z in (1.2, 2.45, 3.7):
        i.box(0.05, 0.05, 1.5, 1.0, z, z + 0.18, WOOD_L)
    palette = [rgba(222, 78, 92), rgba(60, 120, 222), rgba(242, 190, 72), rgba(80, 182, 122),
               rgba(158, 95, 208), rgba(242, 138, 78), rgba(70, 80, 118), rgba(252, 252, 255)]
    for shelf, z0 in enumerate((0.3, 1.42, 2.68, 3.92)):
        x = 0.18
        for n in range(10):
            w = 0.1 + ((shelf * 3 + n) % 3) * 0.03
            h = 0.7 + ((n * 5 + shelf) % 4) * 0.12
            col = palette[(shelf * 10 + n) % len(palette)]
            i.box(x, 0.18, x + w, 0.88, z0, z0 + h, col, edge=False)
            i.box(x, 0.18, x + 0.03, 0.88, z0, z0 + h, shade(col, 1.4), edge=False)
            x += w + 0.03
            if x > 1.38: break
    i.box(0.5, 0.3, 0.85, 0.6, 4.7, 5.15, rgba(95, 75, 55))
    i.ellipse(i.p(0.68, 0.45, 5.5), 14, 11, rgba(60, 165, 95))
    i.finish("bookshelf-realistic.webp", 260, 380)

def main():
    print("Generating HQ furniture...")
    desk(); chair(); sofa("left"); sofa("mid"); sofa("right")
    coffee_table(); counter(); coffee_machine(); plant(); bookshelf()
    total = sum(os.path.getsize(f"{OUT_DIR}/{f}") for f in os.listdir(OUT_DIR) if f.endswith(".webp"))
    print(f"Total: {total/1024:.1f} KB")

if __name__ == "__main__":
    main()
