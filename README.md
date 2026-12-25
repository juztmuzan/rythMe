<div align="center">
  <img src="docs/images/icon.png" width="112" alt="rythMe logo">
  <h1>rythMe</h1>
  <p>A music player for Windows with lyrics that follow the song.<br>
  Plays the files on your PC and songs from YouTube Music, in one library.</p>
  <h3><a href="https://github.com/juztmuzan/rythMe/releases/latest/download/rythMe-Setup.exe">⬇ Download for Windows</a></h3>
  <p>
    <a href="docs/INSTALL.md">Warning from Windows?</a> ·
    <a href="docs/GUIDE.md">User guide</a> ·
    <a href="docs/FEATURES.md">All features</a> ·
    <a href="CHANGELOG.md">What's new</a>
  </p>
  <p><b>English</b> · <a href="README.id.md">Bahasa Indonesia</a></p>
</div>

![The Home page of rythMe, with a song playing and its lyrics on the right](docs/images/home.jpg)

## What it does

### Lyrics, word by word

rythMe asks ten lyric sources, picks the version that fits the song, and lights up each word as it is sung. It can add a translation or Latin letters under each line. Read them as a list, a chat, dynamic type or a typewriter, or write and time your own.

### Your files and YouTube Music together

MP3, FLAC, M4A, Opus, WMA, APE, DSD, Dolby and more play from your own folders, without internet. YouTube Music adds search, albums, artists, podcasts and radio, and you can download its songs to hear them offline. You can also open your YouTube Music and Spotify libraries, or import playlists from Spotify, Apple Music, CSV and M3U.

| Your library | A song from YouTube Music, with its video |
|---|---|
| ![The Library page with favourites, music folders and accounts](docs/images/library.jpg) | ![A music video on a card with the lyrics on the right](docs/images/video.jpg) |

### Music that fills the screen

Watch the whole music video on a card or in full screen, or open ambient mode: cover, clock and lyrics over a moving background made of the cover.

| Ambient mode | Video, full screen |
|---|---|
| ![Ambient mode with a large cover, a clock and lyrics](docs/images/ambient.jpg) | ![A music video over the whole screen with the player bar below](docs/images/video-full.jpg) |

### Your kind of sound

Ten sound styles from Bass boost to Nightcore, a ten-band tone curve, headphone corrections from AutoEq, room, speed and pitch. Songs can be evened out in loudness and blend into each other.

### Something to share

Turn a few lines into a lyric card, or your favourite songs into a glass poster. Save either as an image, or as a video with sound.

| Share lyrics | Song poster |
|---|---|
| ![The lyric card editor with two chosen lines](docs/images/share-lyrics.jpg) | ![The poster editor with five glass song cards](docs/images/poster.jpg) |

### See how you listen

Statistics by day, week, month and year, a look back you can play like a story, and a streak whose flame grows with every day of music.

| Statistics | Streak |
|---|---|
| ![Minutes heard this week as a bar chart](docs/images/statistics.jpg) | ![A streak of 32 days with its flame](docs/images/streak.jpg) |

### And the small things

Morning music, routines, bedtime and a sleep timer · a phone remote by QR code · light and dark themes · 20 app icons · English and Indonesian.

<sub>The songs, artists, covers and the video in these pictures are made up.</sub>

## Install

For 64-bit Windows 10 and 11; tested on Windows 11.

1. **[Download rythMe-Setup.exe](https://github.com/juztmuzan/rythMe/releases/latest/download/rythMe-Setup.exe)** (about 216 MB). Older versions are on the [Releases page](https://github.com/juztmuzan/rythMe/releases).
2. Run it and choose a language. You can change it later in **Settings → Appearance**.
3. Open **Library → Music on this PC** and add a folder, or search for a song and press play.

> [!NOTE]
> The installer is not signed, so Windows may say *Windows protected your PC*: choose **More info → Run anyway**. If your browser holds the file back, or Windows blocks it without that button, see [Installing rythMe](docs/INSTALL.md#why-windows-warns-you).

**Coming from Lumewave?** That was this app's earlier name. Installing rythMe replaces it and takes your library along. To be safe, save a backup first in **Settings → Data**.

The [user guide](docs/GUIDE.md) covers the rest, with a section for [when something doesn't work](docs/GUIDE.md#when-something-doesnt-work).

## Your data

rythMe has no server, account or tracking of its own. Your library, history and settings stay in `%APPDATA%\rythMe` on your PC.

Some features need other services. To find lyrics, for example, the title, artist, album and length of a song go to the lyric sources; lines you want translated go to MyMemory. [Services it talks to](docs/FEATURES.md#services-it-talks-to) lists them all, and [Your data](docs/GUIDE.md#your-data) says how sign-ins are kept.

## Good to know

rythMe is an independent project. It is not made or approved by YouTube, Google, Spotify or Apple. It reaches YouTube Music and Spotify in unofficial ways: these can stop working at any time and may go against those services' terms. Use it with your own account, at your own risk, and download only what you have the right to keep.

## Run from source

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm start
npm test
```

| To | Read |
|---|---|
| build the installer or make a release | [Building](docs/BUILDING.md) |
| find your way in the code | [Architecture](docs/ARCHITECTURE.md) |
| report a bug or send a change | [Contributing](CONTRIBUTING.md) |

## Made by

[juztmuzan](https://github.com/juztmuzan), with help from [Claude Code](https://claude.com/claude-code).

## Licence

[MIT](LICENSE). Third-party parts keep their own licences, listed in [THIRD-PARTY.md](THIRD-PARTY.md); ffmpeg and yt-dlp, which ship with the installer, are GPL v3.
