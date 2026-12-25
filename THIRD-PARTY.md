# Third-party software

## Copied into this repository

| What | Where | Licence |
|---|---|---|
| [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.7 | `renderer/vendor/mediabunny.min.mjs` | [MPL-2.0](licenses/mediabunny-MPL-2.0.txt) |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) and its selfie segmenter model | `renderer/vendor/mediapipe/` | [Apache-2.0](licenses/mediapipe-Apache-2.0.txt), [notice](licenses/mediapipe-NOTICE.txt) |
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) | `renderer/fonts/PlusJakartaSans.ttf` | [OFL-1.1](licenses/PlusJakartaSans-OFL-1.1.txt) |
| Fonts of the lyric cards and posters: Atkinson Hyperlegible Next, Bebas Neue, Caveat, Comfortaa, Crimson Pro, Dancing Script, DM Sans, Figtree, Fraunces, Hanken Grotesk, Inter, Josefin Sans, Lexend, Lora, Manrope, Montserrat, Nunito, Onest, Outfit, Pacifico, Playfair Display, Poppins, Quicksand, Red Hat Mono, Rubik, Sora, Space Grotesk, Urbanist, Work Sans | `renderer/fonts/` | [OFL-1.1, with each copyright notice](licenses/share-fonts-OFL-1.1.txt) |

## Installed by npm

| Package | Used for | Licence |
|---|---|---|
| [Electron](https://github.com/electron/electron) | the app itself | MIT (Chromium's own notices come with each build) |
| [electron-builder](https://github.com/electron-userland/electron-builder) | the installer | MIT |
| [youtubei.js](https://github.com/LuanRT/YouTube.js) | YouTube Music; the app fetches newer versions from npm by itself | MIT |
| [music-metadata](https://github.com/Borewit/music-metadata) | tags and covers of files | MIT |
| [kuromoji](https://github.com/takuyaa/kuromoji.js) | cuts Japanese lyrics into words | Apache-2.0 (see `NOTICE.md` in that package for its dictionary) |
| [pinyin-pro](https://github.com/zh-lx/pinyin-pro) | Chinese in Latin letters | MIT |
| [any-ascii](https://github.com/anyascii/anyascii) | other scripts in Latin letters | ISC |
| [qrcode](https://github.com/soldair/node-qrcode) | the phone remote's QR code | MIT |

## Shipped with the installer only

**[FFmpeg](https://ffmpeg.org)**, the Windows build by [gyan.dev](https://www.gyan.dev/ffmpeg/builds/), under the **GNU GPL v3**. RythMe runs it as a separate program. Its licence is in [build/ffmpeg/ffmpeg-LICENSE.txt](build/ffmpeg/ffmpeg-LICENSE.txt); the exact version and a link to its source code are in [build/ffmpeg/ffmpeg-README.txt](build/ffmpeg/ffmpeg-README.txt).

**[yt-dlp](https://github.com/yt-dlp/yt-dlp)**, the Windows build from the project's own [GitHub releases](https://github.com/yt-dlp/yt-dlp/releases), where the source code of each version is too. yt-dlp's own code is under The Unlicense, but the `.exe` contains GPL parts, so as a whole it is under the **GNU GPL v3 or later**; [its licences](https://github.com/yt-dlp/yt-dlp/blob/master/THIRD_PARTY_LICENSES.txt) are listed there, and the text of the GPL v3 is in the ffmpeg licence above. RythMe runs it as a separate program to download the audio of a YouTube song, and lets it update itself.

## Data

Headphone corrections are read from [AutoEq](https://github.com/jaakkopasanen/AutoEq) (MIT) when you look for a model.

The data and cover of a song you download, and part of its details, come from Deezer's public API when its catalogue has the song, else from YouTube. Deezer's [terms](https://developers.deezer.com/termsofuse) allow personal, non-commercial use only.

## Trademarks

The Spotify, Apple Music and YouTube Music names and logos belong to their owners. RythMe shows them only to say where a list or a song comes from, and is not made or endorsed by any of them.
