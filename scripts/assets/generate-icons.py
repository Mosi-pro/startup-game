"""Erzeugt das Programmsymbol (PNG + mehrstufiges ICO) für den Desktop-Client.
Aufruf: python3 scripts/assets/generate-icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
root = Path(__file__).resolve().parents[2]
out = root / "desktop" / "build-resources"
out.mkdir(parents=True, exist_ok=True)

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
# Hintergrund mit abgerundeten Ecken
bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(bg).rounded_rectangle([0, 0, S - 1, S - 1], radius=224, fill=(11, 18, 32, 255))
img.alpha_composite(bg)

# Diagonaler Farbverlauf Türkis -> Blau als Maske für die Kurslinie
grad = Image.new("RGBA", (S, S))
gp = grad.load()
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        gp[x, y] = (int(45 + (59 - 45) * t), int(212 + (130 - 212) * t), int(191 + (246 - 191) * t), 255)
mask = Image.new("L", (S, S), 0)
md = ImageDraw.Draw(mask)
pts = [(224, 736), (416, 512), (544, 608), (800, 288)]
md.line(pts, fill=255, width=96, joint="curve")
for p in pts:
    md.ellipse([p[0] - 48, p[1] - 48, p[0] + 48, p[1] + 48], fill=255)
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)
d.ellipse([800 - 80, 288 - 80, 800 + 80, 288 + 80], fill=(45, 212, 191, 255))

img.resize((512, 512), Image.LANCZOS).save(out / "icon.png")
img.save(out / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("Icons erzeugt in", out)
