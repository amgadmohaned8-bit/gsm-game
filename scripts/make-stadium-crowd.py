"""Generate the original GSM crowd tile. Requires Pillow, no external images."""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw

rng = Random(20261218)
size = 2
w, h = 512 * size, 256 * size
base = Image.new('RGB', (w * 3, h * 3), (21, 16, 20))
d = ImageDraw.Draw(base)

def person(x, y, width, light, coat, skin, pose, hair):
    # RGB stores shirt, skin and neutral light separately for live club recoloring.
    ratio = width / 13
    xy = lambda a,b: (x + a*ratio, y + b*ratio)
    draw = lambda points, color: d.polygon([xy(*p) for p in points], fill=color)
    if pose > .78:
        draw([(-5,6),(-10,-2),(-11,-8),(-8,-8),(-5,0),(-2,2)], (coat//2,skin//5,18))
    draw([(-3,2),(-7,5),(-8,12),(-4,15),(-1,14),(5,15),(8,12),(7,5),(3,2)], (coat,6,light//5))
    draw([(-4,5),(-3,3),(0,5),(4,3),(6,5),(3,8),(0,7),(-1,8)], (coat//2,3,light if pose > .6 else light//4))
    draw([(-5,8),(-4,12),(3,13),(5,7),(4,15),(-4,15)], (int(coat*.65),5,light//8))
    d.ellipse((*xy(-3.7,-4.6),*xy(3.4,4.1)),fill=(8,skin,light//7))
    draw([(-3.7,0),(-4,-3),(-2,-5),(2,-5),(4,-2),(3,-1),(1,-3),(-2,-2),(-2,1)], (5,8,hair))
    if pose < .12:
        draw([(-10,1),(-8,-2),(9,1),(9,4)], (coat,10,light))

people = []
for row in range(21):
    for j in range(64):
        x = (j*w/64 + (row % 2)*7 + rng.uniform(-6,6)) % w
        y = (row*h/21 + rng.uniform(-5,5)) % h
        q = rng.random()
        width = rng.uniform(11,21)
        skin = rng.randint(46,167)
        light = rng.randint(20,108) + (100 if q > .89 else 0)
        coat = rng.randint(20,90) if q < .29 else rng.randint(91,230)
        people.append((x,y,width,light,coat,skin,rng.random(),rng.randint(12,52)))
# Render periodic overscan so filtering and edge blending don't show seams.
for ytile in range(3):
    for x,y,*args in sorted(people, key=lambda p:p[1]):
        for xtile in range(3):
            person(xtile*w+x, ytile*h+y, *args)
image = base.crop((w,h,2*w,2*h)).resize((512,256), Image.Resampling.LANCZOS)
image.save(Path(__file__).resolve().parents[1] / 'public/stadium-display/crowd-v1.webp', quality=90, method=6)
