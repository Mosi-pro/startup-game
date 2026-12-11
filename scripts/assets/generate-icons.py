"""Erzeugt das Programmsymbol (PNG + mehrstufiges ICO) für den Desktop-Client.
Bildmarke: blaues Quadrat mit drei aufsteigenden weißen Balken.
Aufruf: python3 scripts/assets/generate-icons.py   (benötigt Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
k = S / 32  # Raster der SVG-Vorlage (32 x 32)
BRAND = (26, 86, 219, 255)
root = Path(__file__).resolve().parents[2]
out = root / "desktop" / "build-resources"
out.mkdir(parents=True, exist_ok=True)

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(7 * k), fill=BRAND)
for x, y, h in [(8, 17, 7), (14, 12, 12), (20, 7, 17)]:
    d.rounded_rectangle([x * k, y * k, (x + 4) * k, (y + h) * k], radius=int(1 * k), fill=(255, 255, 255, 255))

img.resize((512, 512), Image.LANCZOS).save(out / "icon.png")
img.save(out / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("Icons erzeugt in", out)
