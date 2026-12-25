"""Generate legacy launcher PNG icons (neon rainy-night vinyl style) for API 23-25 devices."""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android-app", "app", "src", "main", "res")
S = 1024
C = S / 2


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(len(a)))


def ring_color(t):
    # cyan -> magenta -> warm gold
    cyan = (0, 229, 255)
    magenta = (255, 59, 154)
    gold = (246, 208, 77)
    if t < 0.62:
        return lerp(cyan, magenta, t / 0.62)
    return lerp(magenta, gold, (t - 0.62) / 0.38)


def draw_icon():
    # Base background gradient
    bg = Image.new("RGBA", (S, S), (7, 12, 24, 255))
    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        t = y / (S - 1)
        col = lerp((16, 30, 66), (7, 12, 24), min(1.0, t * 1.25))
        gd.line([(0, y), (S, y)], fill=col + (255,))
    bg = grad

    # Neon glow blobs
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-S * 0.22, -S * 0.18, S * 0.46, S * 0.50], fill=(0, 229, 255, 150))
    gd.ellipse([S * 0.56, S * 0.52, S * 1.24, S * 1.20], fill=(255, 59, 154, 150))
    gd.ellipse([S * 0.62, -S * 0.12, S * 1.1, S * 0.36], fill=(246, 208, 77, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.11))
    bg = Image.alpha_composite(bg, glow)

    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # Outer glow ring
    rgba = ring_color(0.2)
    d.ellipse([C - S * 0.415, C - S * 0.415, C + S * 0.415, C + S * 0.415], outline=rgba + (90,), width=int(S * 0.05))
    layer = layer.filter(ImageFilter.GaussianBlur(S * 0.02))
    d = ImageDraw.Draw(layer)

    # Vinyl disc
    r_disc = S * 0.365
    d.ellipse([C - r_disc, C - r_disc, C + r_disc, C + r_disc], fill=(10, 17, 34, 255), outline=(255, 255, 255, 42), width=int(S * 0.008))
    # subtle disc sheen
    sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.ellipse([C - r_disc * 0.92, C - r_disc * 0.96, C + r_disc * 0.15, C + r_disc * 0.05], fill=(0, 229, 255, 26))
    sd.ellipse([C - r_disc * 0.1, C + r_disc * 0.18, C + r_disc * 0.95, C + r_disc * 0.96], fill=(255, 59, 154, 26))
    sheen = sheen.filter(ImageFilter.GaussianBlur(S * 0.03))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).ellipse([C - r_disc, C - r_disc, C + r_disc, C + r_disc], fill=255)
    layer.paste(sheen, (0, 0), Image.composite(sheen.split()[3], Image.new("L", (S, S), 0), mask))
    d = ImageDraw.Draw(layer)

    # Grooves
    for k in range(1, 7):
        rr = r_disc * (0.42 + k * 0.075)
        d.ellipse([C - rr, C - rr, C + rr, C + rr], outline=(255, 255, 255, 30), width=max(2, int(S * 0.004)))

    # Progress ring (gradient arc, starting top, clockwise ~78%)
    r_ring = S * 0.405
    stroke = S * 0.052
    steps = 160
    sweep = 0.80 * 2 * math.pi
    start = -math.pi / 2
    for i in range(steps):
        t0 = i / steps
        t1 = (i + 1.3) / steps
        if t1 > 1.0:
            t1 = 1.0
        a0 = start + t0 * sweep
        a1 = start + t1 * sweep
        p0 = (C + r_ring * math.cos(a0), C + r_ring * math.sin(a0))
        p1 = (C + r_ring * math.cos(a1), C + r_ring * math.sin(a1))
        col = ring_color(t0)
        d.line([p0, p1], fill=col + (255,), width=int(stroke))
        for p in (p0, p1):
            r = stroke / 2
            d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=col + (255,))
    # dim remainder ring
    rem_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rem_layer)
    a0 = start + sweep
    a1 = start + 2 * math.pi
    for i in range(60):
        t0 = a0 + (a1 - a0) * i / 60
        t1 = a0 + (a1 - a0) * (i + 1.3) / 60
        p0 = (C + r_ring * math.cos(t0), C + r_ring * math.sin(t0))
        p1 = (C + r_ring * math.cos(t1), C + r_ring * math.sin(t1))
        rd.line([p0, p1], fill=(255, 255, 255, 38), width=int(stroke))
        for p in (p0, p1):
            r = stroke / 2
            rd.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 38))
    # keep remainder ring underneath the gradient ring: paste only where transparent
    layer = Image.alpha_composite(rem_layer, layer)
    d = ImageDraw.Draw(layer)

    # Label: cyan + magenta halves
    r_lab = S * 0.14
    d.pieslice([C - r_lab, C - r_lab, C + r_lab, C + r_lab], start=-90, end=90, fill=(0, 229, 255, 255))
    d.pieslice([C - r_lab, C - r_lab, C + r_lab, C + r_lab], start=90, end=270, fill=(255, 59, 154, 255))
    # Label ring dark separator
    d.ellipse([C - r_lab - S * 0.012, C - r_lab - S * 0.012, C + r_lab + S * 0.012, C + r_lab + S * 0.012], outline=(7, 12, 24, 255), width=int(S * 0.02))
    d.pieslice([C - r_lab, C - r_lab, C + r_lab, C + r_lab], start=-90, end=90, fill=(0, 229, 255, 255))
    d.pieslice([C - r_lab, C - r_lab, C + r_lab, C + r_lab], start=90, end=270, fill=(255, 59, 154, 255))

    # Spindle gold
    r_sp = S * 0.062
    d.ellipse([C - r_sp, C - r_sp, C + r_sp, C + r_sp], fill=(246, 208, 77, 255))
    r_hole = S * 0.026
    d.ellipse([C - r_hole, C - r_hole, C + r_hole, C + r_hole], fill=(7, 12, 24, 255))

    img = Image.alpha_composite(bg, layer)

    # Rounded-square mask (launcher icon shape)
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    rad = int(S * 0.225)
    md.rounded_rectangle([0, 0, S - 1, S - 1], radius=rad, fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main():
    base = draw_icon()
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for dpi, px in densities.items():
        folder = os.path.join(RES, f"mipmap-{dpi}")
        os.makedirs(folder, exist_ok=True)
        icon = base.resize((px, px), Image.LANCZOS)
        icon.save(os.path.join(folder, "ic_launcher.png"), "PNG")
        print("wrote", os.path.join(folder, "ic_launcher.png"), icon.size)
    # Preview
    preview = os.path.join(ROOT, "scripts", "shots", "icon_preview.png")
    os.makedirs(os.path.dirname(preview), exist_ok=True)
    base.resize((256, 256), Image.LANCZOS).save(preview, "PNG")


if __name__ == "__main__":
    main()
