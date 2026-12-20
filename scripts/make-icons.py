"""Builds the game's icons, menu logo and README banner from the artwork in art/.

Usage: python3 scripts/make-icons.py
Reads art/logo-main.png, art/logo-simple.png and art/banner.jpg (the logos as
transparent PNGs, the banner 21:9) and writes:
  public/icons/  favicon.ico, favicon-32.png, icon-192.png, icon-512.png,
                 icon-maskable-512.png, apple-touch-icon.png (simple logo)
  public/logo.webp   the main logo shown above the level menu
  docs/banner.jpg    the README banner
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART, ICONS = ROOT / 'art', ROOT / 'public' / 'icons'
SKY = (0x58, 0xB6, 0xF0, 255)  # theme_color and background_color in the manifest


def load_logo(name: str) -> Image.Image:
    """The logo cropped to its drawing, on a square transparent canvas."""
    im = Image.open(ART / name).convert('RGBA')
    # The generated PNGs carry faint alpha noise at the edges: drop it.
    a = im.getchannel('A').point(lambda v: 0 if v < 24 else v)
    im.putalpha(a)
    im = im.crop(a.getbbox())
    side = max(im.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return sq


def fit(logo: Image.Image, size: int, scale: float, bg=None) -> Image.Image:
    """The logo scaled to `scale` of a `size` square, centred, over `bg`."""
    canvas = Image.new('RGBA', (size, size), bg or (0, 0, 0, 0))
    s = round(size * scale)
    small = logo.resize((s, s), Image.LANCZOS)
    canvas.alpha_composite(small, ((size - s) // 2, (size - s) // 2))
    return canvas


simple = load_logo('logo-simple.png')
fit(simple, 192, 1.0).save(ICONS / 'icon-192.png', optimize=True)
fit(simple, 512, 1.0).save(ICONS / 'icon-512.png', optimize=True)
# Maskable: the launcher may cut the icon to a circle of 80% of its width.
fit(simple, 512, 0.78, SKY).save(ICONS / 'icon-maskable-512.png', optimize=True)
# iOS paints transparency black, so the touch icon gets an opaque sky.
fit(simple, 180, 0.88, SKY).convert('RGB').save(ICONS / 'apple-touch-icon.png', optimize=True)
fit(simple, 32, 1.0).save(ICONS / 'favicon-32.png', optimize=True)
fit(simple, 256, 1.0).save(ICONS / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])

main = load_logo('logo-main.png')
main.resize((480, 480), Image.LANCZOS).save(ROOT / 'public' / 'logo.webp', quality=88, method=6)

banner = Image.open(ART / 'banner.jpg').convert('RGB')
banner.resize((1680, round(1680 * banner.height / banner.width)), Image.LANCZOS).save(
    ROOT / 'docs' / 'banner.jpg', quality=86, optimize=True, progressive=True)
