# Architecture

RythMe is an Electron app in plain JavaScript modules. There is no bundler and no framework: what is in the repository is what runs.

- [Processes](#processes)
- [What happens when a song plays](#what-happens-when-a-song-plays)
- [Where to change what](#where-to-change-what)
- [Main process](#main-process-lib) and [renderer](#renderer-rendererjs), file by file
- [Texts](#texts) and [saved data](#saved-data)

## Folders

```
main.mjs            app start, windows, tray, local web server, every request from the renderer
preload.cjs         the only bridge between renderer and main (window.api)
lib/                main-process modules
renderer/           index.html (main window), engine.html (sound), remote.html (phone)
renderer/js/        the interface
renderer/css/       glass.css, all styles
renderer/vendor/    third-party code, see THIRD-PARTY.md
test/               node --test
build/              icon, installer script, ffmpeg, yt-dlp
```

## Processes

```mermaid
flowchart LR
  subgraph app [RythMe]
    ui["Main window<br>renderer/js"] <-->|"window.api<br>(preload.cjs)"| main["main.mjs"]
    main --- lib["lib/*"]
    ui -->|"its sound, captured"| engine["Hidden sound window<br>engine.js"]
  end
  lib --> net(["Files and network"])
  lib <-->|"remote.mjs"| phone(["Phone on the same Wi-Fi"])
  engine --> out(["Speakers"])
```

- **Local server.** The windows load from `http://localhost:<random port>`, not from `file://`, because YouTube's embedded player needs a real origin. It has to be the name `localhost`: on a page from `127.0.0.1` YouTube refuses most songs. The server listens on this PC only, and serves the renderer, covers and indexed songs. A song can only be asked for by its id, never by path.
- **Isolation.** Windows run with `contextIsolation` and `sandbox`. Handlers in `main.mjs` only answer RythMe's own pages, and check what they receive.
- **Sound.** YouTube's player gives no access to its audio. So the main window is captured and muted, and `engine.js` in a hidden window plays the sound through the effects. When the engine can't start, the main window stays audible, without effects. Half a minute after the music stops the engine sleeps; the player wakes it before the next song sounds.
- **Video.** The YouTube player always runs behind the cover in the side panel; video mode only moves and enlarges that same element with CSS, so playback never restarts. The player is 120 px taller than its frame at the top and the bottom: YouTube's title and logo fall outside it, and the video stays whole. A layer over it takes every click.

## What happens when a song plays

1. **A page asks for it.** `playList()` in `player.js` fills the queue and gives the song to a deck. There are two decks, so that songs can blend.
2. **The deck finds the sound.** A song that is downloaded plays from its file, also when it is asked for as a YouTube Music song. Any other YouTube Music song goes to YouTube's player. If YouTube refuses it, `player.js` tries other uploads of the same song. A file is read from the local server; if Chromium can't play it, `decode.mjs` makes a FLAC copy with ffmpeg.
3. **The engine plays it.** `engine.js` captures the main window and sends the sound through pitch, headphone correction, tone curve and effects to the chosen output.
4. **Lyrics are looked up.** `lyrics.mjs` starts with lyrics inside the file, then asks the sources in rounds until a version fits the song. `lyric-match.mjs` decides whether it is the same song. Timing made for a different version is dropped, and only its words are shown.
5. **Everyone is told.** The main window sends what is playing to `main.mjs`, which passes it to the engine (Windows media controls) and the phone remote. Buttons there come back as commands from a fixed list.

## Where to change what

| To add or change | Look in |
|---|---|
| a text in the interface | the page itself with `say('…')`, and its English in `en.mjs` |
| a setting | `DEFAULT_SETTINGS` in `state.js`, and its row in `settings.js` or `playback.js` |
| another kind of saved data | `PERSIST` in `state.js` and `SHAPES` in `lib/store.mjs` |
| something that needs files or the network | a handler in `main.mjs`, its name in `preload.cjs`, the work in `lib/` |
| a lyric source | `lib/lyric-sources.mjs`, and `LYRIC_SOURCES` in `lyrics.js` so it can be turned off |
| a sound style | `EFFECTS` in `styles.mjs`, and `STYLES` in `controls.js` |
| a page | `registerPage()` in its own file, imported by `main.js` |
| an app icon | `build/make_icons.py`, and `APP_ICONS` in `settings.js` |
| colours, glass, spacing | `renderer/css/glass.css` |

## Main process (`lib/`)

| File | Does |
|---|---|
| `home.mjs` | finds the library folder, moves it along when the app's name has changed, and removes the sign-ins that versions up to 1.3.1 kept there |
| `store.mjs` | the library: one JSON file, written atomically, with a backup and a check of each key's shape |
| `youtube.mjs` | YouTube Music catalogue |
| `lyrics.mjs`, `lyric-sources.mjs`, `lyric-match.mjs` | choosing lyrics, the sources, and whether a lyric belongs to a song |
| `latin.mjs`, `scripts.mjs` | lyrics in Latin letters: cuts a line by script and reads Korean, Chinese, Thai, Indian scripts, Arabic, Cyrillic and Greek |
| `japanese.mjs` | Japanese in Latin letters: which endings belong to a word, and readings that differ in songs |
| `romaji.mjs`, `romaji-worker.mjs` | Japanese lyrics in the Latin alphabet, in a process of its own that closes after use because its dictionary is large |
| `image-cache.mjs`, `covers.mjs` | covers kept in memory, up to a fixed size; small copies for lists, and clearing out unused ones |
| `local.mjs`, `decode.mjs`, `facts.mjs` | scanning files, decoding with ffmpeg, loudness and silence of a song |
| `inspect.mjs`, `inspect-worker.mjs` | reads a whole file for *This song's quality*, on a thread of its own; the sums are in `renderer/js/sound-check.mjs` |
| `downloads.mjs`, `ytdlp.mjs` | the queue and folder of downloads; running yt-dlp and keeping it up to date |
| `yt-module.mjs`, `yt-trial.mjs` | keeping youtubei.js up to date from npm, and trying a new version on a thread of its own before it is used |
| `yt-backup.mjs` | the same answers through yt-dlp, asked by `youtube.mjs` when youtubei.js fails or suddenly finds nothing. |
| `daily.mjs` | looks once a day for newer versions of yt-dlp and youtubei.js |
| `song-tags.mjs` | data and cover of a downloaded song, from Deezer or else YouTube, written into the file |
| `song-file.mjs` | a song's file: where it is, and its details |
| `importers.mjs`, `autoeq.mjs` | playlist import, headphone corrections |
| `watch.mjs`, `watch.ps1` | whether another app makes sound or fills the screen |
| `remote.mjs` | phone remote; every request needs the token from the QR code, and phones hear of changes over one open connection |
| `yt-frame.mjs` | runs inside YouTube's embedded player: the video's quality, its shape and colours, and hiding suggested videos |
| `net.mjs` | `fetch` with a time limit, for every request that has none of its own |
| `i18n.mjs` | language of the main process |

## Renderer (`renderer/js/`)

| File | Does |
|---|---|
| `main.js`, `views.js`, `ui.js`, `rows.js` | start, navigation, shared pieces |
| `state.js` | saved state, defaults, event bus (`on`, `emit`, `save`) |
| `player.js`, `timing.js`, `automation.js` | queue and two decks, playback rules, music that starts and stops by itself |
| `engine.js`, `styles.mjs`, `tone.js`, `tone-page.js` | sound chain, sound styles and sound shape |
| `pitch.mjs`, `fx.mjs`, and `pitch-worklet.js`, `fx-worklet.js` | pitch shifter, and room, lo-fi, 8D, loudness match and limiter, in the audio thread |
| `nowplaying.js`, `controls.js`, `lyrics.js`, `reff.mjs` | player bar, side panel and video mode, control panel, lyrics, finding the chorus |
| `lyric-stage.js`, `verse.mjs` | the Dynamic and Typewriter lyric styles, and the arithmetic behind them |
| `video-picture.js`, `video-shape.mjs`, `video-line.js` | video mode: quality, a frame without black bars and its glow, and the line of lyrics in full screen |
| `ambient.js`, `backdrop.js` | ambient mode and its layouts, and the WebGL background made of the cover |
| `home.js`, `search.js`, `library.js`, `groups.js`, `profile.js`, `settings.js`, `playback.js` | pages |
| `picks.js`, `mixes.mjs`, `mix-art.js` | the recommendations on Home: the shelves and their pages, how the day's mixes are made, and the pictures on their cards |
| `folders.js`, `imports.js`, `routine-text.js` | music folders, playlist import, routines from a sentence |
| `quality.js`, `inspect.js`, `sound-check.mjs`, `tap-worklet.js` | *This song's quality*: the sheet, its checks and pictures, the arithmetic, and the sound of what plays |
| `net.js` | whether the internet can be reached; pages list what `playable()` in `player.js` lets through |
| `select.js` | picking several songs in a list, and the bar for them |
| `downloads.js`, `download-ui.js` | the Downloads page and its folder; the download row and button, and their states |
| `twins.js` | makes a downloaded song and its file one song in the library |
| `song.js` | what a song's menu opens: details, cover, its album and artist |
| `statistik.js` (its periods in `spans.mjs`), `recap.js` (its habits in `character.mjs`), `streak.js`, `flame.js` | statistics, look back with the listener's character, streak and its burning flame |
| `beat.js` | the one clock, 20 times a second, for everything small that moves without end |
| `studio.js` | shared by both share editors: window, fonts, colours, saving images and video |
| `share.js`, `lyriccard.js` | lyric card editor, and the card's drawing |
| `poster.js`, `posterparts.js`, `postergl.js` | song poster editor, its ingredients, and its WebGL drawing |
| `capture.js`, `videofile.js` | the window's own sound for recordings, and turning a recording into a standard MP4 |
| `motion.js`, `glasstabs.js`, `liquid.js` | press and page motion, the sliding glass tab, glass that bends what is behind it |
| `perf.mjs`, `perf-page.js` | performance modes: which effects are on (`fx`), the test, and the page |
| `i18n.js`, `i18n-core.mjs`, `en.mjs` | texts |

`chords.js` (guitar chords) is switched off and has no way to open it.

## Texts

The key of a text is its Indonesian wording: `say('Putar')`, or ``say`${n} lagu` `` with values. `renderer/js/en.mjs` holds the English. `test/i18n.test.mjs` reads the source and fails when a text has no translation.

## Saved data

`%APPDATA%\RythMe`:

| File | Holds |
|---|---|
| `library.json`, `library.bak.json` | everything you saved, and the last good copy |
| `covers/`, `decoded/`, `sound-facts.json`, `autoeq-index.md` | covers, decoded copies, measurements and the list of headphones; made again when missing |
| `downloads/`, `ytdlp/` | downloads that are not finished, and the app's own copy of yt-dlp. Finished songs are in `Music\RythMe` or the chosen folder |
| `youtubei/` | a newer youtubei.js than the shipped one, when there is one |
| `library.rusak-<time>.json` | a library file that could not be read, kept aside |

The other folders there belong to Chromium.

For a second, separate library while developing: `npx electron . --user-data-dir=C:\somewhere\else`.
