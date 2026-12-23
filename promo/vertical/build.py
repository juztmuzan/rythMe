"""Put the film, its fonts and the pictures of the app into one HTML file.
usage: python promo/vertical/build.py [pictures, default dist/promo/ui] [output, default dist/promo/vertical.html]"""
import base64, glob, io, json, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
UI = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'dist/promo/ui')
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else ROOT / 'dist/promo/vertical.html')
b64 = lambda data, kind: f'data:{kind};base64,' + base64.b64encode(data).decode()


def picture(name, width, crop=None):
    im = Image.open(UI / name)
    if crop: im = im.crop(crop(im))
    if im.width > width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    out = io.BytesIO()
    if im.mode == 'RGBA': im.save(out, 'PNG'); return b64(out.getvalue(), 'image/png')
    im.convert('RGB').save(out, 'JPEG', quality=92, subsampling=0); return b64(out.getvalue(), 'image/jpeg')


songs = dict(json.loads((UI / 'songs.json').read_text('utf-8')))
assets = {}
for key, title in {'lantern': 'Lantern Weather', 'tidepool': 'Tidepool', 'northbound': 'Northbound', 'afterglow': 'Afterglow Street'}.items():
    assets['cover-' + key] = picture('covers/' + songs[title], 900)
    assets['player-' + key] = picture(f'player-{key}.png', 1000, lambda im: (0, 1385, im.width, im.height))
    backs = sorted(glob.glob(str(UI / f'back-{key}' / '*')))
    assets['back-' + key] = [picture(Path(backs[i]).relative_to(UI), 640) for i in (0, 60)]
for key in ('nightcore', 'bass', 'orbit', 'orbit-on', 'lo-fi'): assets['tile-' + key] = picture(f'tile-{key}.png', 1000)
for key in ('card-0', 'card-1', 'card-2', 'poster-1', 'poster-3'): assets[key] = picture(f'{key}.jpg', 800)

face = lambda name, file, weights: f"@font-face{{font-family:{name};font-weight:{weights};src:url({b64((ROOT / 'renderer/fonts' / file).read_bytes(), 'font/ttf')})}}"
OUT.write_text(f"""<!doctype html><meta charset="utf-8"><title>rythMe, vertical</title>
<style>{face('Jakarta', 'PlusJakartaSans.ttf', '200 800')}{face('Mono', 'red_hat_mono.ttf', '300 700')}
html,body{{margin:0;background:#0A0910;overflow:hidden}}canvas{{display:block}}#bar{{display:none}}
.preview{{height:100vh;display:grid;place-items:center;align-content:center;gap:12px}}.preview canvas{{height:92vh}}.preview #bar{{display:block;width:52vh}}</style>
<canvas id="stage" width="1080" height="1920"></canvas><input id="bar" type="range" min="0" step="0.01" value="0" aria-label="Time">
<script>const ASSETS = {json.dumps(assets)};
{(HERE / 'film.js').read_text('utf-8')}</script>
""", 'utf-8')
print(OUT, f'{OUT.stat().st_size / 1e6:.1f} MB')
