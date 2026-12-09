from PIL import Image, ImageDraw, ImageFilter
import os

SRC = r'C:\Users\28688\Pictures\RESET'
OUT = r'D:\RESET\v2\src\assets\soup'
TMP = r'D:\RESET\v2\art_src\couple\out'
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)


def flood_alpha(im: Image.Image, tol=38) -> Image.Image:
    im = im.convert('RGB')
    work = im.copy()
    w, h = work.size
    seeds = []
    for x in range(0, w, 12):
        seeds += [(x, 0), (x, h - 1)]
    for y in range(0, h, 12):
        seeds += [(0, y), (w - 1, y)]
    for s in seeds:
        if work.getpixel(s) == (255, 0, 255):
            continue
        try:
            ImageDraw.floodfill(work, s, (255, 0, 255), thresh=tol)
        except Exception:
            pass
    rgba = im.convert('RGBA')
    px = rgba.load()
    wp = work.load()
    for y in range(h):
        for x in range(w):
            if wp[x, y] == (255, 0, 255):
                px[x, y] = (0, 0, 0, 0)
    return rgba


def key_pure_white(im: Image.Image) -> Image.Image:
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and r > 250 and g > 250 and b > 250 and max(r, g, b) - min(r, g, b) < 5:
                px[x, y] = (0, 0, 0, 0)
    return im


def trim(im: Image.Image, pad=4) -> Image.Image:
    box = im.getbbox()
    if not box:
        return im
    x1, y1, x2, y2 = box
    x1 = max(0, x1 - pad)
    y1 = max(0, y1 - pad)
    x2 = min(im.width, x2 + pad)
    y2 = min(im.height, y2 + pad)
    return im.crop((x1, y1, x2, y2))


def largest_component(im: Image.Image, min_ratio=0.0002) -> Image.Image:
    """Keep connected opaque components that are plausibly the character."""
    w, h = im.size
    alpha = im.getchannel('A')
    mask = alpha.point(lambda v: 255 if v > 24 else 0)
    # label components with a flood fill on a downscaled mask for speed
    small = mask.resize((w // 3, h // 3), Image.NEAREST)
    sw, sh = small.size
    sp = small.load()
    seen = bytearray(sw * sh)
    comps = []
    for sy in range(sh):
        for sx in range(sw):
            i = sy * sw + sx
            if seen[i] or not sp[sx, sy]:
                continue
            stack = [(sx, sy)]
            seen[i] = 1
            pts = []
            while stack:
                x, y = stack.pop()
                pts.append((x * 3, y * 3))
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < sw and 0 <= ny < sh:
                        j = ny * sw + nx
                        if not seen[j] and sp[nx, ny]:
                            seen[j] = 1
                            stack.append((nx, ny))
            if len(pts) > sw * sh * min_ratio:
                comps.append(pts)
    comps.sort(key=len, reverse=True)
    if not comps:
        return im
    keep = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(keep)
    for pts in comps[:1]:
        for x, y in pts:
            d.rectangle((x, y, x + 2, y + 2), fill=255)
    keep = keep.filter(ImageFilter.MaxFilter(3))
    out = im.copy()
    a = out.getchannel('A')
    a = Image.composite(a, Image.new('L', (w, h), 0), keep)
    out.putalpha(a)
    return out


def save(im: Image.Image, name: str, target_h: int, quality=92):
    im = trim(im)
    ratio = im.width / im.height
    size = (max(1, int(target_h * ratio)), target_h)
    im = im.resize(size, Image.LANCZOS)
    path = os.path.join(OUT, name)
    im.save(path, 'WEBP', quality=quality, method=6)
    prev = im.copy()
    bg = Image.new('RGBA', prev.size, (18, 24, 32, 255))
    bg.alpha_composite(prev)
    bg.convert('RGB').save(os.path.join(TMP, name.replace('.webp', '.png')))
    print(name, im.size, os.path.getsize(path))


# --- husband: full body (transparent sheet) ---
hus = Image.open(os.path.join(SRC, '抱着笔记本的忧郁男子.png')).convert('RGBA')
hus = trim(hus)
save(hus, 'portrait-chen.webp', 1100)

# --- husband: Q sprite (transparent sheet) ---
husq = Image.open(os.path.join(SRC, '抱着笔记本的慵懒少年.png')).convert('RGBA')
husq = trim(husq)
save(husq, 'sprite-chen.webp', 420)

# --- wife: realistic full body from white sheet ---
wif = Image.open(os.path.join(SRC, '柔和复古风女性角色设定表.png')).convert('RGB')
wif = wif.crop((30, 0, 500, 1536))
wif = flood_alpha(wif, tol=34)
wif = key_pure_white(wif)
wif = largest_component(wif)
save(wif, 'portrait-xu.webp', 1100)

# --- wife: Q sprite front view from transparent sheet ---
wifq = Image.open(os.path.join(SRC, '温柔职场女性角色设定表.png')).convert('RGBA')
wifq = wifq.crop((412, 62, 532, 485))
wifq = largest_component(wifq)
wifq = trim(wifq)
save(wifq, 'sprite-xu.webp', 420)

# --- child: realistic full body from white sheet ---
kid = Image.open(os.path.join(SRC, '倔强小女孩角色设定图.png')).convert('RGB')
kid = kid.crop((55, 20, 445, 1312))
kid = flood_alpha(kid, tol=34)
kid = key_pure_white(kid)
kid = largest_component(kid)
save(kid, 'portrait-young.webp', 1100)

# --- child: Q sprite front view from transparent sheet ---
kidq = Image.open(os.path.join(SRC, '雨天小学生角色设定表.png')).convert('RGBA')
kidq = kidq.crop((385, 60, 525, 500))
kidq = largest_component(kidq)
kidq = trim(kidq)
save(kidq, 'sprite-young.webp', 420)

# copy originals for reference
for f in os.listdir(SRC):
    if f.lower().endswith('.png'):
        pass
