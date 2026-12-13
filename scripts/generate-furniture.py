#!/usr/bin/env python3
"""
Generate realistic isometric furniture sprites for mini-office.
Creates high-quality sprites with proper lighting, shadows, and textures.
All sprites are saved as compressed WebP for small file sizes.
"""
import os
import math
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import colorsys

OUT_DIR = "src/assets/furniture"
os.makedirs(OUT_DIR, exist_ok=True)

# Isometric projection helpers
ISO_ANGLE = math.atan(0.5)  # 2:1 isometric
COS_ISO = math.cos(ISO_ANGLE)
SIN_ISO = math.sin(ISO_ANGLE)

def iso_point(x, y, z, scale=1):
    """Convert 3D point to 2D isometric coordinates."""
    ix = (x - y) * scale
    iy = (x + y) * 0.5 * scale - z * scale
    return (ix, iy)

def draw_soft_shadow(draw, points, offset=(5, 3), blur_radius=4, alpha=0.3):
    """Draw a soft shadow under a shape."""
    shadow_points = [(p[0] + offset[0], p[1] + offset[1]) for p in points]
    shadow_color = (0, 0, 0, int(255 * alpha))
    draw.polygon(shadow_points, fill=shadow_color)

def shade_color(color, factor):
    """Lighten (factor > 1) or darken (factor < 1) a color."""
    if isinstance(color, str):
        color = tuple(int(color[i:i+2], 16) for i in (1, 3, 5))
    r, g, b = color[:3]
    r = max(0, min(255, int(r * factor)))
    g = max(0, min(255, int(g * factor)))
    b = max(0, min(255, int(b * factor)))
    return (r, g, b, 255 if len(color) < 4 else color[3])

def create_gradient_fill(draw, points, top_color, bottom_color, bbox):
    """Create a vertical gradient within bounds."""
    min_y = min(p[1] for p in points)
    max_y = max(p[1] for p in points)
    height = max_y - min_y
    if height == 0:
        return top_color
    
    # Return average color for simplicity (PIL doesn't support gradients in polygons easily)
    r = (top_color[0] + bottom_color[0]) // 2
    g = (top_color[1] + bottom_color[1]) // 2
    b = (top_color[2] + bottom_color[2]) // 2
    return (r, g, b, 255)

def draw_iso_box(draw, x, y, z, w, d, h, color, light_dir=(1, -1, 1), scale=2):
    """Draw an isometric box with proper lighting."""
    base_color = color if isinstance(color, tuple) else tuple(int(color[i:i+2], 16) for i in (1, 3, 5))
    
    # Calculate face colors based on light direction
    top_color = shade_color(base_color, 1.2)
    left_color = shade_color(base_color, 0.85)
    right_color = shade_color(base_color, 0.7)
    
    # Calculate corner points
    corners = {
        'ftl': iso_point(x, y, z + h, scale),
        'ftr': iso_point(x + w, y, z + h, scale),
        'fbl': iso_point(x, y, z, scale),
        'fbr': iso_point(x + w, y, z, scale),
        'btl': iso_point(x, y + d, z + h, scale),
        'btr': iso_point(x + w, y + d, z + h, scale),
        'bbl': iso_point(x, y + d, z, scale),
        'bbr': iso_point(x + w, y + d, z, scale),
    }
    
    # Draw faces (back to front)
    # Top face
    top_pts = [corners['btl'], corners['btr'], corners['ftr'], corners['ftl']]
    draw.polygon(top_pts, fill=top_color)
    
    # Left face
    left_pts = [corners['ftl'], corners['fbl'], corners['bbl'], corners['btl']]
    draw.polygon(left_pts, fill=left_color)
    
    # Right face
    right_pts = [corners['ftr'], corners['fbr'], corners['bbr'], corners['btr']]
    draw.polygon(right_pts, fill=right_color)
    
    # Edge highlights
    edge_color = shade_color(base_color, 1.4)
    draw.line([corners['ftl'], corners['ftr']], fill=edge_color, width=1)
    draw.line([corners['ftl'], corners['btl']], fill=edge_color, width=1)

def create_desk(scale=4):
    """Create a realistic desk sprite with monitors."""
    w, h = 256 * scale // 2, 192 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 40 * scale // 2
    s = scale // 2
    
    # Wood colors
    wood_dark = (138, 90, 51)
    wood_mid = (176, 122, 74)
    wood_light = (217, 164, 108)
    metal = (59, 63, 78)
    
    # Desk legs
    for lx in [-45, 45]:
        leg_pts = [
            (cx + lx * s - 4 * s, cy - 30 * s),
            (cx + lx * s + 4 * s, cy - 30 * s),
            (cx + lx * s + 4 * s, cy + 15 * s),
            (cx + lx * s - 4 * s, cy + 15 * s),
        ]
        draw.polygon(leg_pts, fill=metal)
    
    # Desktop
    desk_top = [
        (cx, cy - 50 * s),
        (cx + 60 * s, cy - 35 * s),
        (cx, cy - 20 * s),
        (cx - 60 * s, cy - 35 * s),
    ]
    draw.polygon(desk_top, fill=wood_light)
    
    # Desktop front edge
    desk_front = [
        (cx - 60 * s, cy - 35 * s),
        (cx, cy - 20 * s),
        (cx, cy - 15 * s),
        (cx - 60 * s, cy - 30 * s),
    ]
    draw.polygon(desk_front, fill=wood_mid)
    
    # Desktop right edge
    desk_right = [
        (cx, cy - 20 * s),
        (cx + 60 * s, cy - 35 * s),
        (cx + 60 * s, cy - 30 * s),
        (cx, cy - 15 * s),
    ]
    draw.polygon(desk_right, fill=wood_dark)
    
    # Monitors (2)
    for mx in [-25, 25]:
        # Monitor stand
        stand_pts = [
            (cx + mx * s - 3 * s, cy - 50 * s),
            (cx + mx * s + 3 * s, cy - 50 * s),
            (cx + mx * s + 2 * s, cy - 70 * s),
            (cx + mx * s - 2 * s, cy - 70 * s),
        ]
        draw.polygon(stand_pts, fill=(40, 44, 54))
        
        # Monitor frame
        mon_pts = [
            (cx + mx * s - 18 * s, cy - 70 * s),
            (cx + mx * s + 18 * s, cy - 70 * s),
            (cx + mx * s + 18 * s, cy - 95 * s),
            (cx + mx * s - 18 * s, cy - 95 * s),
        ]
        draw.polygon(mon_pts, fill=(40, 44, 54))
        
        # Screen
        screen_pts = [
            (cx + mx * s - 15 * s, cy - 73 * s),
            (cx + mx * s + 15 * s, cy - 73 * s),
            (cx + mx * s + 15 * s, cy - 92 * s),
            (cx + mx * s - 15 * s, cy - 92 * s),
        ]
        draw.polygon(screen_pts, fill=(126, 200, 255))
        
        # Screen reflection
        refl_pts = [
            (cx + mx * s - 12 * s, cy - 88 * s),
            (cx + mx * s - 5 * s, cy - 88 * s),
            (cx + mx * s - 5 * s, cy - 76 * s),
            (cx + mx * s - 12 * s, cy - 76 * s),
        ]
        draw.polygon(refl_pts, fill=(180, 230, 255, 100))
    
    # Keyboard
    kb_pts = [
        (cx - 15 * s, cy - 35 * s),
        (cx + 15 * s, cy - 35 * s),
        (cx + 15 * s, cy - 30 * s),
        (cx - 15 * s, cy - 30 * s),
    ]
    draw.polygon(kb_pts, fill=(244, 244, 244))
    
    # Mug
    mug_pts = [
        (cx + 35 * s, cy - 42 * s),
        (cx + 42 * s, cy - 42 * s),
        (cx + 42 * s, cy - 50 * s),
        (cx + 35 * s, cy - 50 * s),
    ]
    draw.polygon(mug_pts, fill=(255, 143, 177))
    
    # Apply slight blur for anti-aliasing
    img = img.filter(ImageFilter.SMOOTH)
    
    # Resize to final size
    final = img.resize((256, 192), Image.LANCZOS)
    final.save(f"{OUT_DIR}/desk-realistic.webp", "WEBP", quality=90)
    return final

def create_chair(scale=4):
    """Create a realistic office chair sprite."""
    w, h = 128 * scale // 2, 160 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 30 * scale // 2
    s = scale // 2
    
    fabric = (125, 137, 236)
    fabric_light = (165, 175, 255)
    fabric_dark = (74, 85, 184)
    metal = (59, 63, 78)
    metal_dark = (34, 37, 46)
    
    # Base (5-star)
    base_y = cy + 10 * s
    for angle in range(0, 360, 72):
        rad = math.radians(angle)
        x2 = cx + int(20 * s * math.cos(rad))
        y2 = base_y + int(10 * s * math.sin(rad))
        draw.line([(cx, base_y), (x2, y2)], fill=metal_dark, width=3 * s // 2)
        # Casters
        draw.ellipse([x2 - 4*s, y2 - 2*s, x2 + 4*s, y2 + 2*s], fill=metal)
    
    # Center post
    post_pts = [
        (cx - 4 * s, base_y),
        (cx + 4 * s, base_y),
        (cx + 3 * s, base_y - 25 * s),
        (cx - 3 * s, base_y - 25 * s),
    ]
    draw.polygon(post_pts, fill=metal)
    
    # Seat
    seat_y = base_y - 30 * s
    seat_pts = [
        (cx, seat_y - 12 * s),
        (cx + 25 * s, seat_y),
        (cx, seat_y + 12 * s),
        (cx - 25 * s, seat_y),
    ]
    draw.polygon(seat_pts, fill=fabric)
    
    # Seat cushion highlight
    cushion_pts = [
        (cx, seat_y - 8 * s),
        (cx + 18 * s, seat_y - 2 * s),
        (cx, seat_y + 6 * s),
        (cx - 18 * s, seat_y - 2 * s),
    ]
    draw.polygon(cushion_pts, fill=fabric_light)
    
    # Backrest
    back_y = seat_y - 45 * s
    back_pts = [
        (cx - 20 * s, seat_y - 8 * s),
        (cx + 20 * s, seat_y - 8 * s),
        (cx + 18 * s, back_y),
        (cx - 18 * s, back_y),
    ]
    draw.polygon(back_pts, fill=fabric)
    
    # Backrest highlight
    draw.line([(cx - 15*s, back_y + 5*s), (cx + 15*s, back_y + 5*s)], fill=fabric_light, width=2*s)
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((128, 160), Image.LANCZOS)
    final.save(f"{OUT_DIR}/chair-realistic.webp", "WEBP", quality=90)
    return final

def create_sofa_section(section="middle", scale=4):
    """Create a realistic sofa section sprite."""
    w, h = 128 * scale // 2, 112 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 25 * scale // 2
    s = scale // 2
    
    fabric = (255, 158, 196)
    fabric_light = (255, 193, 218)
    fabric_dark = (233, 115, 159)
    fabric_shadow = (200, 80, 130)
    
    # Seat cushion
    seat_y = cy - 10 * s
    seat_pts = [
        (cx, seat_y - 12 * s),
        (cx + 30 * s, seat_y),
        (cx, seat_y + 12 * s),
        (cx - 30 * s, seat_y),
    ]
    draw.polygon(seat_pts, fill=fabric)
    
    # Seat cushion top highlight
    top_pts = [
        (cx, seat_y - 8 * s),
        (cx + 22 * s, seat_y - 2 * s),
        (cx, seat_y + 6 * s),
        (cx - 22 * s, seat_y - 2 * s),
    ]
    draw.polygon(top_pts, fill=fabric_light)
    
    # Backrest
    back_top = seat_y - 35 * s
    back_pts = [
        (cx - 30 * s, seat_y - 5 * s),
        (cx + 30 * s, seat_y - 5 * s),
        (cx + 30 * s, back_top),
        (cx - 30 * s, back_top),
    ]
    draw.polygon(back_pts, fill=fabric)
    
    # Backrest cushion detail
    back_detail = [
        (cx - 25 * s, seat_y - 8 * s),
        (cx + 25 * s, seat_y - 8 * s),
        (cx + 25 * s, back_top + 5 * s),
        (cx - 25 * s, back_top + 5 * s),
    ]
    draw.polygon(back_detail, fill=fabric_light)
    
    # Armrest
    if section == "left":
        arm_pts = [
            (cx - 32 * s, seat_y + 10 * s),
            (cx - 24 * s, seat_y + 6 * s),
            (cx - 24 * s, back_top + 8 * s),
            (cx - 32 * s, back_top + 4 * s),
        ]
        draw.polygon(arm_pts, fill=fabric_dark)
    elif section == "right":
        arm_pts = [
            (cx + 32 * s, seat_y + 10 * s),
            (cx + 24 * s, seat_y + 6 * s),
            (cx + 24 * s, back_top + 8 * s),
            (cx + 32 * s, back_top + 4 * s),
        ]
        draw.polygon(arm_pts, fill=fabric_dark)
    
    # Buttons on backrest
    for bx in [-10, 10]:
        draw.ellipse([cx + bx*s - 3*s, back_top + 15*s, cx + bx*s + 3*s, back_top + 21*s], fill=fabric_shadow)
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((128, 112), Image.LANCZOS)
    
    suffix = {"left": "-left", "right": "-right", "middle": "-mid"}[section]
    final.save(f"{OUT_DIR}/sofa-realistic{suffix}.webp", "WEBP", quality=90)
    return final

def create_plant(scale=4):
    """Create a realistic potted plant sprite."""
    w, h = 96 * scale // 2, 144 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 25 * scale // 2
    s = scale // 2
    
    pot_base = (233, 138, 91)
    pot_dark = (200, 110, 70)
    pot_rim = (244, 163, 122)
    
    leaf_colors = [
        (67, 162, 79),
        (93, 187, 99),
        (127, 211, 135),
        (60, 140, 70),
        (80, 170, 90),
    ]
    
    # Pot
    pot_y = cy + 5 * s
    pot_pts = [
        (cx, pot_y + 15 * s),
        (cx + 20 * s, pot_y),
        (cx + 18 * s, pot_y - 30 * s),
        (cx - 18 * s, pot_y - 30 * s),
        (cx - 20 * s, pot_y),
    ]
    draw.polygon(pot_pts, fill=pot_base, outline=pot_dark)
    
    # Pot rim
    rim_pts = [
        (cx - 20 * s, pot_y - 30 * s),
        (cx + 20 * s, pot_y - 30 * s),
        (cx + 18 * s, pot_y - 36 * s),
        (cx - 18 * s, pot_y - 36 * s),
    ]
    draw.polygon(rim_pts, fill=pot_rim, outline=pot_dark)
    
    # Soil
    soil_pts = [
        (cx - 15 * s, pot_y - 36 * s),
        (cx + 15 * s, pot_y - 36 * s),
        (cx + 15 * s, pot_y - 40 * s),
        (cx - 15 * s, pot_y - 40 * s),
    ]
    draw.polygon(soil_pts, fill=(80, 50, 30))
    
    # Leaves (overlapping ellipses)
    leaf_base = pot_y - 50 * s
    leaf_positions = [
        (0, 0, 22, 14),
        (-12, 15, 18, 12),
        (12, 15, 18, 12),
        (-8, -15, 16, 10),
        (10, -12, 15, 10),
        (0, -25, 14, 9),
        (-5, -35, 12, 8),
        (8, -30, 11, 7),
    ]
    
    for i, (dx, dy, rw, rh) in enumerate(leaf_positions):
        color = leaf_colors[i % len(leaf_colors)]
        lx = cx + dx * s
        ly = leaf_base + dy * s
        draw.ellipse([lx - rw*s, ly - rh*s, lx + rw*s, ly + rh*s], fill=color)
        # Leaf vein
        draw.line([(lx - rw*s*0.6, ly), (lx + rw*s*0.6, ly)], fill=shade_color(color, 0.7), width=1)
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((96, 144), Image.LANCZOS)
    final.save(f"{OUT_DIR}/plant-realistic.webp", "WEBP", quality=90)
    return final

def create_bookshelf(scale=4):
    """Create a realistic bookshelf sprite."""
    w, h = 256 * scale // 2, 224 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 30 * scale // 2
    s = scale // 2
    
    wood = (176, 122, 74)
    wood_dark = (138, 90, 51)
    wood_light = (217, 164, 108)
    
    book_colors = [
        (233, 79, 79), (79, 134, 198), (255, 210, 94),
        (93, 187, 99), (142, 92, 200), (255, 158, 196),
        (255, 255, 255), (60, 60, 80), (255, 150, 100),
    ]
    
    # Main frame
    frame_w = 90 * s
    frame_h = 140 * s
    
    # Back panel
    back_pts = [
        (cx, cy - frame_h),
        (cx + frame_w, cy - frame_h + 25 * s),
        (cx + frame_w, cy + 20 * s),
        (cx - frame_w, cy + 20 * s - 50 * s),
        (cx - frame_w, cy - frame_h + 25 * s - 50 * s),
    ]
    draw.polygon(back_pts, fill=wood)
    
    # Shelves (4 levels)
    shelf_heights = [0, 35, 70, 105]
    for sh in shelf_heights:
        sy = cy - sh * s
        shelf_pts = [
            (cx - frame_w + 10*s, sy - 25*s),
            (cx + frame_w - 10*s, sy),
            (cx + frame_w - 10*s, sy + 5*s),
            (cx - frame_w + 10*s, sy - 20*s),
        ]
        draw.polygon(shelf_pts, fill=wood_light, outline=wood_dark)
        
        # Books on shelf
        if sh < 105:
            for bx in range(-70, 60, 12):
                book_h = 20 + (bx % 3) * 5
                book_color = book_colors[(sh // 35 * 3 + bx // 12) % len(book_colors)]
                bx_px = cx + bx * s
                by_px = sy - 5 * s
                book_pts = [
                    (bx_px, by_px),
                    (bx_px + 8 * s, by_px + 2 * s),
                    (bx_px + 8 * s, by_px - book_h * s),
                    (bx_px, by_px - book_h * s - 2 * s),
                ]
                draw.polygon(book_pts, fill=book_color)
                # Book spine highlight
                draw.line([(bx_px + 2*s, by_px - book_h*s + 3*s), (bx_px + 2*s, by_px - 3*s)], 
                         fill=shade_color(book_color, 1.3), width=1)
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((256, 224), Image.LANCZOS)
    final.save(f"{OUT_DIR}/bookshelf-realistic.webp", "WEBP", quality=90)
    return final

def create_coffee_table(scale=4):
    """Create a realistic coffee table sprite."""
    w, h = 192 * scale // 2, 96 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 20 * scale // 2
    s = scale // 2
    
    wood = (176, 122, 74)
    wood_dark = (138, 90, 51)
    wood_light = (217, 164, 108)
    
    # Table legs
    for lx, ly in [(-55, -8), (55, -8), (-55, 12), (55, 12)]:
        leg_pts = [
            (cx + lx * s - 4 * s, cy + ly * s),
            (cx + lx * s + 4 * s, cy + ly * s),
            (cx + lx * s + 4 * s, cy + ly * s + 25 * s),
            (cx + lx * s - 4 * s, cy + ly * s + 25 * s),
        ]
        draw.polygon(leg_pts, fill=wood_dark)
    
    # Table top
    top_pts = [
        (cx, cy - 15 * s),
        (cx + 70 * s, cy),
        (cx, cy + 15 * s),
        (cx - 70 * s, cy),
    ]
    draw.polygon(top_pts, fill=wood_light, outline=wood_dark)
    
    # Items on table
    # Cup
    cup_pts = [
        (cx - 30 * s, cy - 2 * s),
        (cx - 22 * s, cy + 2 * s),
        (cx - 22 * s, cy - 8 * s),
        (cx - 30 * s, cy - 12 * s),
    ]
    draw.polygon(cup_pts, fill=(255, 255, 255))
    draw.ellipse([cx - 29*s, cy - 14*s, cx - 23*s, cy - 10*s], fill=(122, 74, 42))
    
    # Plate with snacks
    draw.ellipse([cx + 15*s, cy - 8*s, cx + 45*s, cy + 4*s], fill=(255, 210, 94))
    draw.ellipse([cx + 22*s, cy - 5*s, cx + 32*s, cy], fill=(233, 138, 91))
    draw.ellipse([cx + 30*s, cy - 3*s, cx + 38*s, cy + 2*s], fill=(200, 100, 60))
    
    # Small plant
    draw.ellipse([cx - 5*s, cy - 5*s, cx + 5*s, cy], fill=(233, 138, 91))
    draw.ellipse([cx - 8*s, cy - 20*s, cx + 8*s, cy - 5*s], fill=(93, 187, 99))
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((192, 96), Image.LANCZOS)
    final.save(f"{OUT_DIR}/coffeetable-realistic.webp", "WEBP", quality=90)
    return final

def create_counter(scale=4):
    """Create a realistic kitchen counter sprite."""
    w, h = 192 * scale // 2, 96 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 20 * scale // 2
    s = scale // 2
    
    counter_color = (207, 216, 227)
    counter_dark = (170, 180, 195)
    counter_light = (230, 235, 245)
    top_color = (243, 239, 230)
    
    # Main body
    body_pts = [
        (cx, cy - 50 * s),
        (cx + 70 * s, cy - 35 * s),
        (cx + 70 * s, cy + 10 * s),
        (cx - 70 * s, cy + 10 * s - 30 * s),
        (cx - 70 * s, cy - 50 * s - 15 * s),
    ]
    draw.polygon(body_pts, fill=counter_color)
    
    # Front face
    front_pts = [
        (cx - 70 * s, cy - 20 * s),
        (cx, cy - 5 * s),
        (cx, cy + 10 * s),
        (cx - 70 * s, cy - 5 * s),
    ]
    draw.polygon(front_pts, fill=counter_light)
    
    # Cabinet doors
    for i in range(3):
        door_x = cx - 50*s + i * 35*s
        door_pts = [
            (door_x, cy - 15*s + i*5*s),
            (door_x + 25*s, cy - 10*s + i*5*s),
            (door_x + 25*s, cy + 5*s + i*5*s),
            (door_x, cy + i*5*s),
        ]
        draw.polygon(door_pts, fill=counter_light, outline=counter_dark)
        # Handle
        draw.ellipse([door_x + 18*s, cy - 5*s + i*5*s, door_x + 22*s, cy - 2*s + i*5*s], fill=(138, 151, 168))
    
    # Counter top
    top_pts = [
        (cx, cy - 55 * s),
        (cx + 72 * s, cy - 40 * s),
        (cx, cy - 25 * s),
        (cx - 72 * s, cy - 40 * s),
    ]
    draw.polygon(top_pts, fill=top_color, outline=counter_dark)
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((192, 96), Image.LANCZOS)
    final.save(f"{OUT_DIR}/counter-realistic.webp", "WEBP", quality=90)
    return final

def create_coffee_machine(scale=4):
    """Create a realistic coffee machine sprite."""
    w, h = 64 * scale // 2, 128 * scale // 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    cx, cy = w // 2, h - 15 * scale // 2
    s = scale // 2
    
    body_color = (59, 63, 78)
    body_dark = (40, 44, 54)
    accent = (233, 79, 79)
    
    # Base
    base_pts = [
        (cx - 15 * s, cy),
        (cx + 15 * s, cy),
        (cx + 15 * s, cy - 10 * s),
        (cx - 15 * s, cy - 10 * s),
    ]
    draw.polygon(base_pts, fill=body_dark)
    
    # Main body
    body_pts = [
        (cx - 12 * s, cy - 10 * s),
        (cx + 12 * s, cy - 10 * s),
        (cx + 12 * s, cy - 70 * s),
        (cx - 12 * s, cy - 70 * s),
    ]
    draw.polygon(body_pts, fill=body_color)
    
    # Top
    top_pts = [
        (cx - 14 * s, cy - 70 * s),
        (cx + 14 * s, cy - 70 * s),
        (cx + 12 * s, cy - 80 * s),
        (cx - 12 * s, cy - 80 * s),
    ]
    draw.polygon(top_pts, fill=body_dark)
    
    # Display/controls
    draw.rectangle([cx - 8*s, cy - 60*s, cx + 8*s, cy - 45*s], fill=(34, 37, 46))
    draw.ellipse([cx - 5*s, cy - 40*s, cx + 5*s, cy - 35*s], fill=accent)
    draw.ellipse([cx - 5*s, cy - 32*s, cx + 5*s, cy - 27*s], fill=(255, 210, 94))
    
    # Cup area
    draw.rectangle([cx - 8*s, cy - 20*s, cx + 8*s, cy - 12*s], fill=(34, 37, 46))
    
    # Cup
    cup_pts = [
        (cx - 5 * s, cy - 12 * s),
        (cx + 5 * s, cy - 12 * s),
        (cx + 4 * s, cy - 22 * s),
        (cx - 4 * s, cy - 22 * s),
    ]
    draw.polygon(cup_pts, fill=(255, 255, 255))
    draw.ellipse([cx - 3*s, cy - 24*s, cx + 3*s, cy - 20*s], fill=(122, 74, 42))
    
    img = img.filter(ImageFilter.SMOOTH)
    final = img.resize((64, 128), Image.LANCZOS)
    final.save(f"{OUT_DIR}/coffeemachine-realistic.webp", "WEBP", quality=90)
    return final

def main():
    print("Generating realistic furniture sprites...")
    
    print("  - Desk")
    create_desk()
    
    print("  - Chair")
    create_chair()
    
    print("  - Sofa sections")
    create_sofa_section("left")
    create_sofa_section("middle")
    create_sofa_section("right")
    
    print("  - Plant")
    create_plant()
    
    print("  - Bookshelf")
    create_bookshelf()
    
    print("  - Coffee table")
    create_coffee_table()
    
    print("  - Counter")
    create_counter()
    
    print("  - Coffee machine")
    create_coffee_machine()
    
    # Print sizes
    print("\nAsset sizes:")
    total = 0
    for f in os.listdir(OUT_DIR):
        if f.endswith("-realistic.webp"):
            path = os.path.join(OUT_DIR, f)
            size = os.path.getsize(path)
            total += size
            print(f"  {f}: {size / 1024:.1f} KB")
    print(f"Total realistic furniture: {total / 1024:.1f} KB")

if __name__ == "__main__":
    main()
