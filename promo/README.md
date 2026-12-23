# The rythMe films

Two promos made by the code in this folder: the wide one below, 45 seconds at 1920×1080, and
[a vertical one](#the-vertical-film) of 20 seconds at 1080×1920. Both run at 60 frames a second.

**The idea:** the ad is a song, and rythMe plays it. Five sung lines tell what the app does, and they appear in the
app's own lyric view. The three glowing rings of the logo are the play button at the start, become the app's three glass
panels, and close into the logo again at the end.

| Time | Line | Picture |
| --- | --- | --- |
| 0–6 s | Press play and the dark lights up | The ring, the press, the logo |
| 6–10 s | (the drop) | The logo opens into the app |
| 10–16 s | Every word lands right on time | Lyrics up close, then their four looks |
| 16–22 s | The room turns the colour of the song | Ambient mode, a new cover on every bell |
| 22–28 s | Bend it, slow it, make it mine | The sound page; the music really slows down |
| 28–34 s | Then send a little light along | Lyric cards and song posters |
| 34–45 s | (the last chorus) | The other pages, folding back into the logo |

## What is real and what is made up

- The interface is photographed from the running app: panels, lyrics, ambient backgrounds, cards, posters and pages.
  Their arrangement in space, the lights and the waves are the film's own.
- The songs, artists, covers, listening numbers and the name "Alex" are invented. No real library is shown.
- The music is written and synthesised by `music.py`. The singing voice is a vocoder fed by the Windows voice
  Microsoft Zira.

## Files

| File | What it does |
| --- | --- |
| `score.json` | The words, with their beats and notes. Voice, music, lyrics and picture all follow it |
| `voice.ps1` | Speaks each word to a WAV file |
| `music.py` | Composes and mixes the song (Python with NumPy) |
| `app.mjs`, `capture.mjs` | Open the app on a separate profile, slow its clock down and photograph it |
| `film/scenes.js` | The film itself: every scene, camera move and light |
| `film/engine.js` | The WebGL renderer: glass, rings, depth of field, motion blur, bloom |
| `render.cjs` | Renders single frames or the whole film |

Everything produced goes to `dist/promo/`, which stays out of Git.

## Making it again

Needs Windows, the project's `npm install`, `build/ffmpeg/ffmpeg.exe` and Python with NumPy. Run from the project folder.

1. Voice and music:

   ```powershell
   powershell -File promo/voice.ps1 -Out dist/promo/voice
   ```

   ```powershell
   python promo/music.py dist/promo/voice dist/promo/song.wav
   ```

2. Pictures of the app. The profile must be a **copy with an invented library**, never your own. The scenes look for its
   songs by title, so other songs mean changing the titles in `capture.mjs` and `scenes.js`.

   ```powershell
   node promo/capture.mjs <profile folder> dist/promo/ui
   ```

   One part only, for example ambient mode: add `ambient` at the end.

3. Look at a few frames before rendering everything:

   ```powershell
   npx electron promo/render.cjs stills dist/promo/stills 6.8,24.9,40.6
   ```

4. The film (width, samples per frame, frames a second), then the sound:

   ```powershell
   npx electron promo/render.cjs film dist/promo/picture.mp4 0 45 1920 48 60
   ```

   ```powershell
   build/ffmpeg/ffmpeg.exe -i dist/promo/picture.mp4 -i dist/promo/song.wav -c:v copy -c:a aac -b:a 320k -movflags +faststart dist/promo/rythMe-promo.mp4
   ```

More samples give smoother motion blur and take longer. For a quick look at the movement, use `960 8 30`.

## The vertical film

For Reels, TikTok and WhatsApp Status. One ball carries it: the play button, the ball that hops along the lyrics, the sun
on a cover, the finger on a sound style, and at last the middle ring of the logo. The full beat sheet is at the top of
`vertical/film.js`.

It is cut to a song of **100 beats a minute** that starts quietly and brings in its drums after two bars: the logo lands
on them at 5.4 s. **No song is included.** Only publish the film with music you may use in an advert, or post the silent
film and add a song from the app you post it in.

| File | What it does |
| --- | --- |
| `vertical/film.js` | The film: `seek(t)` draws any moment |
| `vertical/build.py` | Puts the film, the fonts and the pictures of the app into one page, `dist/promo/vertical.html` |
| `vertical/render.mjs` | Renders stills or the silent film |
| `vertical/sound.mjs` | Makes the two videos to share: one with a song and one click, one silent |
| `vertical/click.ogg` | "Classic Click" by adh.dreaming, [Freesound 671105](https://freesound.org/people/adh.dreaming/sounds/671105/), CC0 |

The lyric page and the logo are drawn again in code, with the app's font. The covers, player, backgrounds, sound styles,
cards and posters are pictures of the running app (step 2 above), with the same invented songs.

Once, install the browser that draws the frames (about 330 MB, all inside `dist/promo/tools`):

```powershell
npm install --prefix dist/promo/tools playwright
```

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\dist\promo\tools\browsers"; npx --prefix dist/promo/tools playwright install --only-shell chromium
```

Then build the page, look at a few moments, render, and add the song. The number after the song is the second at which its
drums come in. This writes `rythMe-tegak.mp4` and `rythMe-tegak-tanpa-suara.mp4` in `dist/promo`.

```powershell
python promo/vertical/build.py
```

```powershell
node promo/vertical/render.mjs stills dist/promo/stills.png 0.5,5.7,8.4,12.1,18.9
```

```powershell
node promo/vertical/render.mjs film dist/promo/rythMe-tegak-master.mp4 60 14 8
```

```powershell
node promo/vertical/sound.mjs "path\to\song.flac" 43.5
```

`render.mjs` is adapted from the renderer in [Barty-Bart/motion-graphics](https://github.com/Barty-Bart/motion-graphics)
(MIT, © its authors).
