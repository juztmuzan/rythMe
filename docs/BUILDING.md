# Building

How to run RythMe from source, build the installer and make a release. Needs 64-bit Windows and [Node.js](https://nodejs.org) 22.12 or newer.

## Run from source

```bash
npm install
npm start      # run from source
npm test       # tests; they need no network
```

If Lumewave's library is still in `%APPDATA%\Lumewave`, a run from source uses it in place; only the installed app moves it. To try things without touching your own library, give it a folder of its own:

```powershell
npx electron . --user-data-dir=C:\somewhere\else
```

## ffmpeg

`ffmpeg.exe` is not in the repository, because it is larger than GitHub allows.

- **To run from source,** any ffmpeg on `PATH` works: `winget install Gyan.FFmpeg`. Without it, formats Chromium cannot play stay silent.
- **To build the installer,** copy a static `ffmpeg.exe` to `build/ffmpeg/ffmpeg.exe`. The `ffmpeg-LICENSE.txt` and `ffmpeg-README.txt` next to it belong to gyan.dev's 9.1 "essentials" build, which has every decoder RythMe needs. When you use another build, replace them with that build's own files.

## yt-dlp

`yt-dlp.exe` downloads the audio of a YouTube song. It is not in the repository either; download it from the project's releases:

```powershell
curl.exe -L -o build/ytdlp/yt-dlp.exe https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe
```

- **To run from source,** keep `yt-dlp.exe` in `build/ytdlp/` (as above) or install it on `PATH` (`winget install yt-dlp`). Without it, a download ends in *yt-dlp not found*.
- **To build the installer,** the same `build/ytdlp/yt-dlp.exe` is bundled automatically. YouTube keeps changing its player, so refresh the file before a release.
- **While it runs,** the app keeps a copy of its own in `%APPDATA%\RythMe\ytdlp` and lets yt-dlp update that one once a day. The bundled file is what it falls back on.
- yt-dlp needs a JavaScript runtime, and RythMe lends it its own (`ELECTRON_RUN_AS_NODE` in `lib/ytdlp.mjs`). So never switch off Electron's `RunAsNode` fuse: YouTube then refuses many songs.

## youtubei.js

This module reads YouTube Music and is an ordinary npm package, bundled with the app. The app also renews it by itself (`lib/yt-module.mjs`). Once a day it looks on npm for newer releases that are at least a week old and were built from the project's own repository. The newest of every major version gets its turn, newest first, so a new major that doesn't fit never stands in the way of a repair to the current one.

Each runs through `lib/yt-trial.mjs`, and is used from the next start only when it can do everything the current one can. One that failed is tried again after a week. The trial is slow on purpose: YouTube turns a connection away for a while when it asks a lot at once.

The trial can't see everything. So before a release still run `npm outdated youtubei.js`, read its changelog and try the new version in the app. When you use another part of the module in `lib/youtube.mjs`, add it to the trial.

A copy that the app fetched counts only beside the shipped version it was tried with. Raising the version in `package.json` therefore starts afresh.

When the module fails, `lib/youtube.mjs` asks yt-dlp instead (`lib/yt-backup.mjs`). The trial never does, or a broken version would pass. Not covered: loudness, which yt-dlp doesn't tell. To see the app on its backup, put a file named `youtubei-99.0.0-over-<version in package.json>.mjs` in the `youtubei` folder of a test `--user-data-dir`:

```js
export const Parser = { setParserErrorHandler() {} };
export const Innertube = { create: async () => { throw new Error('broken on purpose'); } };
```

## Installer

```bash
npm run dist
```

The result is `dist/RythMe Setup <version>.exe`, roughly 205 MB with the "essentials" build of ffmpeg and yt-dlp.

- The first dialog asks for the language. The choice is written to `resources/language.txt` (`build/installer.nsh`) and used at first start.
- A silent install, `"RythMe Setup <version>.exe" /S`, uses English.
- The installer is not code-signed, so SmartScreen warns about it, and Smart App Control blocks it. The `author` in `package.json` is only text and does not help, and neither does a self-signed certificate: signing needs a certificate from an authority Windows trusts, for every `.exe` and `.dll`.
- `appId` stays `app.senandung.desktop`, the app's first name. Windows knows an installed copy by it: with another id, RythMe would be installed next to Lumewave instead of replacing it. `build/installer.nsh` moves the folder from `Lumewave` to `RythMe`, and `lib/home.mjs` moves the library at first start.

## Releasing

1. Raise `version` in `package.json` and `package-lock.json`, and add it to `CHANGELOG.md`.
2. Refresh `build/ytdlp/yt-dlp.exe` (see [yt-dlp](#yt-dlp)) and `youtubei.js` (see [youtubei.js](#youtubeijs)). `npm test`, then `npm run dist`.
3. Install the result, play one file, one online song and one format that needs ffmpeg, and download one song.
4. When the interface has changed, retake the pictures in `docs/images` (1440 × 900, English, dark theme) with an invented library, so no real covers or names end up in them.
5. Copy the `.exe` to `RythMe-Setup.exe` and attach that to a GitHub release tagged `v<version>`, with its SHA-256 code in the notes. The download links in the READMEs point to that exact name in the latest release. Do not commit the file.

## Icons

`python build/make_icons.py` draws `build/icon.png` and everything in `assets/app-icons`. It needs Pillow. If you change the drawings, give that folder a new name (also in `main.mjs` and `package.json`): Windows remembers icons by their path and would keep showing the old ones.
