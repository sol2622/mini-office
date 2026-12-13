#!/usr/bin/env python3
"""
Prepare photorealistic assets for mini-office:
1. Convert textures to WebP
2. Create isometric floor tile from wood texture
3. Create isometric wall textures
4. Create isometric furniture sprites
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import math

OUT_DIR = "public/assets/textures"
FURN_DIR = "public/assets/furniture"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(FURN_DIR, exist_ok=True)

def create_isometric_floor_tile(wood_path, size=128):
    """Create an isometric floor tile from a flat wood texture."""
    wood = Image.open(wood_path).convert("RGBA")
    wood = wood.resize((size * 2, size), Image.LANCZOS)
    
    # Create isometric rhombus (2:1 ratio)
    tile_w = size * 2
    tile_h = size
    
    # Create the isometric tile with transparency
    iso_tile = Image.new("RGBA", (tile_w, tile_h), (0, 0, 0, 0))
    
    # Create mask for rhombus shape
    mask = Image.new("L", (tile_w, tile_h), 0)
    mask_draw = ImageDraw.Draw(mask)
    # Diamond shape: left, top, right, bottom
    points = [(0, tile_h // 2), (tile_w // 2, 0), (tile_w, tile_h // 2), (tile_w // 2, tile_h)]
    mask_draw.polygon(points, fill=255)
    
    # Apply perspective transform to make it look like a floor
    # We need to skew the texture to fit the isometric view
    transformed = wood.transform(
        (tile_w, tile_h),
        Image.AFFINE,
        (1, 0.5, 0, 0, 1, 0),  # Skew for isometric
        Image.BICUBIC
    )
    
    # Actually, let's create it differently - sample the texture into the rhombus
    result = Image.new("RGBA", (tile_w, tile_h), (0, 0, 0, 0))
    wood_px = wood.load()
    result_px = result.load()
    
    for y in range(tile_h):
        for x in range(tile_w):
            # Check if point is inside rhombus
            # Using barycentric or simple distance check
            cx, cy = tile_w // 2, tile_h // 2
            # Normalize to rhombus coordinates
            dx = abs(x - cx) / (tile_w / 2)
            dy = abs(y - cy) / (tile_h / 2)
            if dx + dy <= 1.0:
                # Map to texture coordinates
                tx = x % wood.width
                ty = y % wood.height
                result_px[x, y] = wood_px[tx, ty]
    
    return result

def create_seamless_wood_tile(wood_path, out_path, tile_size=256):
    """Create a seamless tileable wood texture for the floor."""
    wood = Image.open(wood_path).convert("RGB")
    wood = wood.resize((tile_size, tile_size), Image.LANCZOS)
    
    # Enhance slightly for better look
    enhancer = ImageEnhance.Contrast(wood)
    wood = enhancer.enhance(1.1)
    
    # Save as WebP
    wood.save(out_path, "WEBP", quality=85)
    return wood

def create_wall_texture(plaster_path, out_path, size=512, tint=(253, 227, 234)):
    """Create a tinted wall texture."""
    plaster = Image.open(plaster_path).convert("RGB")
    plaster = plaster.resize((size, size), Image.LANCZOS)
    
    # Tint with pink/rose color
    r, g, b = plaster.split()
    tint_r, tint_g, tint_b = tint
    
    # Blend with tint
    result = Image.merge("RGB", (
        Image.blend(r, Image.new("L", r.size, tint_r), 0.4),
        Image.blend(g, Image.new("L", g.size, tint_g), 0.4),
        Image.blend(b, Image.new("L", b.size, tint_b), 0.4),
    ))
    
    result.save(out_path, "WEBP", quality=85)
    return result

def create_rug_texture(fabric_path, out_path, size=256, tint=(183, 227, 228)):
    """Create a rug texture from fabric."""
    fabric = Image.open(fabric_path).convert("RGB")
    fabric = fabric.resize((size, size), Image.LANCZOS)
    
    # Tint with teal/pink
    r, g, b = fabric.split()
    tint_r, tint_g, tint_b = tint
    
    result = Image.merge("RGB", (
        Image.blend(r, Image.new("L", r.size, tint_r), 0.5),
        Image.blend(g, Image.new("L", g.size, tint_g), 0.5),
        Image.blend(b, Image.new("L", b.size, tint_b), 0.5),
    ))
    
    result.save(out_path, "WEBP", quality=85)
    return result

def create_isometric_desk_sprite(out_path, scale=2):
    """Create a realistic isometric desk sprite."""
    w, h = 128 * scale, 96 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Desk colors
    wood_dark = (138, 90, 51)
    wood_mid = (176, 122, 74)
    wood_light = (217, 164, 108)
    metal = (59, 63, 78)
    screen_frame = (40, 44, 54)
    screen = (126, 200, 255)
    
    # Desk top (isometric rectangle)
    desk_top = [
        (w // 2, 20 * scale),  # top
        (w - 10 * scale, 40 * scale),  # right
        (w // 2, 60 * scale),  # bottom
        (10 * scale, 40 * scale),  # left
    ]
    draw.polygon(desk_top, fill=wood_light, outline=wood_dark)
    
    # Front edge of desk
    front_edge = [
        (10 * scale, 40 * scale),
        (w // 2, 60 * scale),
        (w // 2, 65 * scale),
        (10 * scale, 45 * scale),
    ]
    draw.polygon(front_edge, fill=wood_mid, outline=wood_dark)
    
    # Right edge
    right_edge = [
        (w // 2, 60 * scale),
        (w - 10 * scale, 40 * scale),
        (w - 10 * scale, 45 * scale),
        (w // 2, 65 * scale),
    ]
    draw.polygon(right_edge, fill=wood_dark, outline=wood_dark)
    
    # Legs
    for lx, ly in [(20 * scale, 42 * scale), (w - 20 * scale, 42 * scale)]:
        leg = [
            (lx - 3 * scale, ly),
            (lx + 3 * scale, ly),
            (lx + 3 * scale, ly + 30 * scale),
            (lx - 3 * scale, ly + 30 * scale),
        ]
        draw.polygon(leg, fill=metal)
    
    # Monitor
    monitor_base = [
        (w // 2, 15 * scale),
        (w // 2 + 15 * scale, 22 * scale),
        (w // 2 + 15 * scale, 8 * scale),
        (w // 2, 1 * scale),
        (w // 2 - 15 * scale, 8 * scale),
        (w // 2 - 15 * scale, 22 * scale),
    ]
    draw.polygon(monitor_base, fill=screen_frame, outline=(30, 34, 44))
    
    # Screen
    screen_pts = [
        (w // 2, 14 * scale),
        (w // 2 + 12 * scale, 20 * scale),
        (w // 2 + 12 * scale, 9 * scale),
        (w // 2, 3 * scale),
        (w // 2 - 12 * scale, 9 * scale),
        (w // 2 - 12 * scale, 20 * scale),
    ]
    draw.polygon(screen_pts, fill=screen)
    
    img.save(out_path, "WEBP", quality=90)
    return img

def create_isometric_chair_sprite(out_path, scale=2):
    """Create a realistic isometric office chair sprite."""
    w, h = 64 * scale, 80 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    fabric = (125, 137, 236)  # Blue fabric
    fabric_dark = (74, 85, 184)
    metal = (59, 63, 78)
    metal_dark = (34, 37, 46)
    
    # Base (5-star)
    base_y = h - 10 * scale
    for angle in range(0, 360, 72):
        rad = math.radians(angle)
        x1 = w // 2
        y1 = base_y
        x2 = w // 2 + int(12 * scale * math.cos(rad))
        y2 = base_y + int(6 * scale * math.sin(rad))
        draw.line([(x1, y1), (x2, y2)], fill=metal_dark, width=2 * scale)
        draw.ellipse([x2 - 2 * scale, y2 - 1 * scale, x2 + 2 * scale, y2 + 1 * scale], fill=metal)
    
    # Center post
    draw.rectangle([w // 2 - 2 * scale, base_y - 20 * scale, w // 2 + 2 * scale, base_y], fill=metal)
    
    # Seat (isometric rhombus)
    seat_y = base_y - 25 * scale
    seat = [
        (w // 2, seat_y - 8 * scale),
        (w // 2 + 15 * scale, seat_y),
        (w // 2, seat_y + 8 * scale),
        (w // 2 - 15 * scale, seat_y),
    ]
    draw.polygon(seat, fill=fabric, outline=fabric_dark)
    
    # Backrest
    back_y = seat_y - 25 * scale
    backrest = [
        (w // 2 - 12 * scale, seat_y - 5 * scale),
        (w // 2 + 12 * scale, seat_y - 5 * scale),
        (w // 2 + 10 * scale, back_y),
        (w // 2 - 10 * scale, back_y),
    ]
    draw.polygon(backrest, fill=fabric, outline=fabric_dark)
    
    img.save(out_path, "WEBP", quality=90)
    return img

def create_isometric_plant_sprite(out_path, scale=2):
    """Create a realistic isometric plant sprite."""
    w, h = 48 * scale, 72 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    pot = (233, 138, 91)
    pot_dark = (200, 110, 70)
    pot_rim = (244, 163, 122)
    leaf_dark = (67, 162, 79)
    leaf_mid = (93, 187, 99)
    leaf_light = (127, 211, 135)
    
    # Pot base
    pot_y = h - 20 * scale
    pot_shape = [
        (w // 2, pot_y + 10 * scale),
        (w // 2 + 12 * scale, pot_y),
        (w // 2 + 10 * scale, pot_y - 20 * scale),
        (w // 2 - 10 * scale, pot_y - 20 * scale),
        (w // 2 - 12 * scale, pot_y),
    ]
    draw.polygon(pot_shape, fill=pot, outline=pot_dark)
    
    # Pot rim
    rim = [
        (w // 2 - 12 * scale, pot_y - 20 * scale),
        (w // 2 + 12 * scale, pot_y - 20 * scale),
        (w // 2 + 10 * scale, pot_y - 24 * scale),
        (w // 2 - 10 * scale, pot_y - 24 * scale),
    ]
    draw.polygon(rim, fill=pot_rim, outline=pot_dark)
    
    # Leaves (overlapping ellipses)
    leaf_base_y = pot_y - 30 * scale
    for i, (dx, dy, r, color) in enumerate([
        (0, 0, 14, leaf_mid),
        (-8, 10, 12, leaf_dark),
        (8, 10, 12, leaf_dark),
        (-5, -10, 11, leaf_light),
        (6, -8, 10, leaf_mid),
        (0, -18, 9, leaf_light),
    ]):
        cx = w // 2 + dx * scale
        cy = leaf_base_y + dy * scale
        draw.ellipse([cx - r * scale, cy - r * scale * 0.6, cx + r * scale, cy + r * scale * 0.6], fill=color)
    
    img.save(out_path, "WEBP", quality=90)
    return img

def create_isometric_sofa_sprite(out_path, section="middle", scale=2):
    """Create a realistic isometric sofa section sprite."""
    w, h = 64 * scale, 56 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    fabric = (255, 158, 196)
    fabric_light = (255, 193, 218)
    fabric_dark = (233, 115, 159)
    
    # Seat cushion (isometric)
    seat_y = h - 20 * scale
    seat = [
        (w // 2, seat_y - 8 * scale),
        (w - 5 * scale, seat_y),
        (w // 2, seat_y + 8 * scale),
        (5 * scale, seat_y),
    ]
    draw.polygon(seat, fill=fabric, outline=fabric_dark)
    
    # Cushion highlight
    highlight = [
        (w // 2, seat_y - 6 * scale),
        (w - 10 * scale, seat_y - 1 * scale),
        (w // 2, seat_y + 4 * scale),
        (10 * scale, seat_y - 1 * scale),
    ]
    draw.polygon(highlight, fill=fabric_light)
    
    # Back cushion
    back_top = seat_y - 25 * scale
    backrest = [
        (5 * scale, seat_y - 5 * scale),
        (w - 5 * scale, seat_y - 5 * scale),
        (w - 5 * scale, back_top),
        (5 * scale, back_top),
    ]
    draw.polygon(backrest, fill=fabric, outline=fabric_dark)
    
    # Armrest for end sections
    if section == "left":
        arm = [
            (2 * scale, seat_y),
            (10 * scale, seat_y - 2 * scale),
            (10 * scale, back_top + 5 * scale),
            (2 * scale, back_top + 3 * scale),
        ]
        draw.polygon(arm, fill=fabric_dark)
    elif section == "right":
        arm = [
            (w - 2 * scale, seat_y),
            (w - 10 * scale, seat_y - 2 * scale),
            (w - 10 * scale, back_top + 5 * scale),
            (w - 2 * scale, back_top + 3 * scale),
        ]
        draw.polygon(arm, fill=fabric_dark)
    
    img.save(out_path, "WEBP", quality=90)
    return img

def create_isometric_bookshelf_sprite(out_path, scale=2):
    """Create a realistic isometric bookshelf sprite."""
    w, h = 128 * scale, 112 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    wood = (176, 122, 74)
    wood_dark = (138, 90, 51)
    wood_light = (217, 164, 108)
    
    book_colors = [
        (233, 79, 79), (79, 134, 198), (255, 210, 94),
        (93, 187, 99), (142, 92, 200), (255, 158, 196)
    ]
    
    # Main frame (isometric box)
    shelf_w = 100 * scale
    shelf_h = 100 * scale
    offset_x = (w - shelf_w) // 2
    
    # Back panel
    back = [
        (offset_x + shelf_w // 2, 5 * scale),
        (offset_x + shelf_w, 30 * scale),
        (offset_x + shelf_w, h - 10 * scale),
        (offset_x, h - 10 * scale - 25 * scale),
        (offset_x, 30 * scale),
    ]
    draw.polygon(back, fill=wood, outline=wood_dark)
    
    # Shelves (3 levels)
    for i, shelf_y in enumerate([30, 55, 80]):
        sy = shelf_y * scale
        shelf = [
            (offset_x, sy),
            (offset_x + shelf_w // 2, sy - 10 * scale),
            (offset_x + shelf_w, sy),
            (offset_x + shelf_w // 2, sy + 10 * scale),
        ]
        draw.polygon(shelf, fill=wood_light, outline=wood_dark)
        
        # Books on shelf
        for j, bx in enumerate(range(10, 90, 12)):
            book_h = 15 + (j % 3) * 3
            book_color = book_colors[(i * 3 + j) % len(book_colors)]
            bx_px = offset_x + bx * scale
            by_px = sy - book_h * scale
            book = [
                (bx_px, sy - 2 * scale),
                (bx_px + 8 * scale, sy - 2 * scale),
                (bx_px + 8 * scale, by_px),
                (bx_px, by_px),
            ]
            draw.polygon(book, fill=book_color, outline=(min(255, book_color[0] + 30), min(255, book_color[1] + 30), min(255, book_color[2] + 30)))
    
    img.save(out_path, "WEBP", quality=90)
    return img

def main():
    # Process wood floor texture
    print("Creating wood floor texture...")
    create_seamless_wood_tile(
        "/tmp/WoodFloor051_1K-JPG_Color.jpg",
        f"{OUT_DIR}/wood-floor.webp",
        256
    )
    
    # Create wood normal map (scaled down)
    wood_normal = Image.open("/tmp/WoodFloor051_1K-JPG_NormalGL.jpg").convert("RGB")
    wood_normal = wood_normal.resize((256, 256), Image.LANCZOS)
    wood_normal.save(f"{OUT_DIR}/wood-floor-normal.webp", "WEBP", quality=80)
    
    # Create wood AO map
    wood_ao = Image.open("/tmp/WoodFloor051_1K-JPG_AmbientOcclusion.jpg").convert("L")
    wood_ao = wood_ao.resize((256, 256), Image.LANCZOS)
    wood_ao.save(f"{OUT_DIR}/wood-floor-ao.webp", "WEBP", quality=75)
    
    # Process wall texture
    print("Creating wall texture...")
    create_wall_texture(
        "/tmp/Plaster001_1K-JPG_Color.jpg",
        f"{OUT_DIR}/wall-plaster.webp",
        512,
        (253, 227, 234)  # Pink tint
    )
    
    # Process rug texture
    print("Creating rug texture...")
    create_rug_texture(
        "/tmp/Fabric051_1K-JPG_Color.jpg",
        f"{OUT_DIR}/rug-fabric.webp",
        256,
        (183, 227, 228)  # Teal tint
    )
    
    # Create pink rug center
    create_rug_texture(
        "/tmp/Fabric051_1K-JPG_Color.jpg",
        f"{OUT_DIR}/rug-fabric-pink.webp",
        256,
        (255, 209, 224)  # Pink tint for center
    )
    
    # Create furniture sprites
    print("Creating furniture sprites...")
    create_isometric_desk_sprite(f"{FURN_DIR}/desk.webp", scale=2)
    create_isometric_chair_sprite(f"{FURN_DIR}/chair.webp", scale=2)
    create_isometric_plant_sprite(f"{FURN_DIR}/plant.webp", scale=2)
    create_isometric_sofa_sprite(f"{FURN_DIR}/sofa-left.webp", section="left", scale=2)
    create_isometric_sofa_sprite(f"{FURN_DIR}/sofa-mid.webp", section="middle", scale=2)
    create_isometric_sofa_sprite(f"{FURN_DIR}/sofa-right.webp", section="right", scale=2)
    create_isometric_bookshelf_sprite(f"{FURN_DIR}/bookshelf.webp", scale=2)
    
    # Print sizes
    print("\nAsset sizes:")
    total = 0
    for root, dirs, files in os.walk("public/assets"):
        for f in files:
            path = os.path.join(root, f)
            size = os.path.getsize(path)
            total += size
            print(f"  {path}: {size / 1024:.1f} KB")
    print(f"Total: {total / 1024:.1f} KB ({total / 1024 / 1024:.2f} MB)")

if __name__ == "__main__":
    main()
