import sys
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
FONT = '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'
BLUE, ORANGE = (0x58, 0xb6, 0xf0, 255), (0xf0, 0x64, 0x2d, 255)
def icon(size, maskable=False, full=False):
    S = size * 4
    im = Image.new('RGBA', (S, S), BLUE if (maskable or full) else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if not (maskable or full):
        m = S * 2 // 64
        d.ellipse([m, m, S - m, S - m], fill=BLUE)
    scale = 0.72 if maskable else 0.78  # maskable keeps the H inside the safe zone
    f = ImageFont.truetype(FONT, int(S * scale * 36 / 60))
    d.text((S / 2, S / 2), 'H', font=f, fill=ORANGE, anchor='mm')
    return im.resize((size, size), Image.LANCZOS)
icon(192).save(f'{out}/icon-192.png')
icon(512).save(f'{out}/icon-512.png')
icon(512, maskable=True).save(f'{out}/icon-maskable-512.png')
icon(180, full=True).convert('RGB').save(f'{out}/apple-touch-icon.png')
