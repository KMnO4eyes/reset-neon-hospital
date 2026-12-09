from PIL import Image
import os, sys

sys.path.insert(0, r'D:\RESET\v2\art_src\couple')
import extract as ex

A = r'C:\Users\28688\Documents\Qoder\2026-11-27\afa006f8\vibe_images\reset-chibi-sheet-b_1795790634365_ecfc9dba.png'
B = r'C:\Users\28688\Documents\Qoder\2026-11-27\afa006f8\vibe_images\reset-chibi-sheet-c_1795790671315_025ef064.png'

sheet = Image.open(A).convert('RGB')
cells = [(0, 380, 'sprite-admin-m'), (380, 760, 'sprite-admin-f'), (760, 1150, 'sprite-lin'), (1150, 1536, 'sprite-wei')]
for x1, x2, name in cells:
    im = sheet.crop((x1, 0, x2, sheet.height))
    im = ex.flood_alpha(im, tol=30)
    im = ex.key_pure_white(im)
    im = ex.largest_component(im)
    ex.save(im, f'{name}.webp', 420)

sheet = Image.open(B).convert('RGB')
cells = [(0, 540, 'sprite-shao'), (540, 1020, 'sprite-zhou'), (1020, 1536, 'sprite-teacher')]
for x1, x2, name in cells:
    im = sheet.crop((x1, 0, x2, sheet.height))
    im = ex.flood_alpha(im, tol=30)
    im = ex.key_pure_white(im)
    im = ex.largest_component(im)
    ex.save(im, f'{name}.webp', 420)
