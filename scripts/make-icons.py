#!/usr/bin/env python3
"""홈 화면 아이콘(PNG)을 코드로 그려요. 외부 그림 없음. 사용: python3 scripts/make-icons.py (Pillow 필요)
결과: public/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png"""
from PIL import Image, ImageDraw

INK = (42, 31, 46)
PINK = (255, 143, 177)
SKIN = (255, 220, 190)
FLOOR = (233, 196, 143)
WALL = (253, 227, 234)
HAIR = (70, 52, 64)
SHIRT = (143, 211, 255)

def art(n=32):
    """32x32 픽셀 그림: 분홍 방 안의 미니미"""
    im = Image.new("RGB", (n, n), PINK)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, n - 1, 19], fill=WALL)
    d.rectangle([0, 20, n - 1, n - 1], fill=FLOOR)
    for x in range(-8, n + 8, 8):  # 마룻바닥 줄
        d.line([x, n - 1, x + 6, 20], fill=(214, 170, 118))
    d.rectangle([20, 5, 28, 12], fill=(255, 255, 255), outline=INK)  # 창문/액자
    d.line([24, 5, 24, 12], fill=INK)
    # 미니미
    d.rectangle([10, 8, 17, 9], fill=HAIR)
    d.rectangle([9, 9, 18, 16], fill=SKIN, outline=INK)
    d.rectangle([9, 8, 18, 10], fill=HAIR)
    d.rectangle([11, 13, 12, 14], fill=INK)  # 눈
    d.rectangle([15, 13, 16, 14], fill=INK)
    d.rectangle([13, 15, 14, 15], fill=(233, 115, 159))  # 입
    d.rectangle([10, 17, 17, 24], fill=SHIRT, outline=INK)
    d.rectangle([11, 25, 12, 27], fill=INK)
    d.rectangle([15, 25, 16, 27], fill=INK)
    return im

def save(size, name, margin=0.0):
    base = art().resize((size, size), Image.NEAREST)
    if margin:
        canvas = Image.new("RGB", (size, size), PINK)
        inner = int(size * (1 - 2 * margin))
        canvas.paste(art().resize((inner, inner), Image.NEAREST), (int(size * margin),) * 2)
        base = canvas
    base.save(f"public/{name}")

save(192, "icon-192.png")
save(512, "icon-512.png")
save(512, "icon-maskable-512.png", margin=0.12)  # 마스크로 잘려도 그림이 남도록 안쪽 여백
save(180, "apple-touch-icon.png")
