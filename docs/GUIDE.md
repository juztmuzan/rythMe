# User guide

**English** · [Bahasa Indonesia](GUIDE.id.md)

How to do things in rythMe. For a complete list of what it can do, see [Features](FEATURES.md).

- [Finding your way](#finding-your-way)
- [Bring your music](#bring-your-music)
- [Lyrics](#lyrics)
- [Sound](#sound)
- [Video and ambient mode](#video-and-ambient-mode)
- [On a slow laptop](#on-a-slow-laptop)
- [Music by itself](#music-by-itself)
- [Sharing](#sharing)
- [Your phone as a remote](#your-phone-as-a-remote)
- [Your data](#your-data)
- [When something doesn't work](#when-something-doesnt-work)

## Finding your way

![The Library page, with the song panel on the right and the player bar below](images/library.jpg)

- **On the left:** Home, Search, Library and You. **Settings** opens from the gear on the You page. The search box at the top of Settings finds a setting by name.
- **On Home:** the coloured cards are mixes rythMe makes for you every day. Click one to see its songs, or its play button to hear it. The **+** on its page keeps it as a playlist. Move the pointer over a row to get the arrows that scroll it.
- **On the right:** the song panel, with the tabs **Cover**, **Lyrics** and **Queue**.
- **Below:** the player bar. The coloured round button opens the **Control panel** (sound, sleep timer, video mode); the one with the sun over water opens **Ambient mode**, and the one with the arrows fills the screen with rythMe, or goes back.
- **On any song:** the ⋯ button or a right-click opens its menu, to queue it, add it to a playlist, start a radio, download it, see its details and cover, or go to its album or artist. The same button closes the menu again.
- **Several songs:** pick **Select songs** in that menu, or hold Ctrl and click a song. Click more songs, or hold Shift to take everything in between, then use the bar at the bottom: **Queue**, **Playlist** or **Download**. Escape ends it.

The keyboard shortcuts are in [Features](FEATURES.md#keys).

## Bring your music

### Files on this PC

1. Open **Library → Music on this PC**.
2. Choose **Add folder**. Folders inside it are read too.
3. After you add or change files, choose **Rescan**.

Removing a folder from the list, or **Reset folders**, never deletes files. The folder where rythMe keeps downloads always stays in the list.

### Your YouTube Music library

You can search and play YouTube Music without an account. Connecting one adds your own playlists and liked songs.

1. Open **Library → YouTube Music** and choose **Connect YouTube Music**.
2. A Chrome or Edge window opens. Sign in there.
3. **Close that window** once YouTube Music has opened. Only then does rythMe pick up the session.

To copy your liked songs and playlists into rythMe's own library, go to **Settings → YouTube Music** and choose **Get library**.

### Listen without internet

1. Open the ⋯ menu of a song from YouTube Music and choose **Download**. The row shows how far it is; click it again to stop. For a whole album or playlist, use the download button at its top.
2. The song now says **PC** in every list, and plays from the file from then on.
3. The **Download** card on Home opens all downloads, with their folder.

The files land in `Music\rythMe`. To use another folder, choose **Settings → Data → Download folder → Change…**; downloaded songs move along, and the folder takes the place of the old one in your Library. The old one stays in the list only while other songs are in it. **Remove download** in the song's menu deletes only the file: the song stays in your likes and playlists.

Download only what you have the right to keep. YouTube's terms do not allow every download.

### Your Spotify library

The steps are the same, from **Library → Spotify**. The songs themselves play from YouTube Music, so a free Spotify account is enough.

### Playlists from elsewhere

Choose **Library → Import**, then paste a link or pick a file.

| From | What works |
|---|---|
| Spotify link | public playlists, albums and songs |
| Apple Music link | playlists and albums |
| CSV file | a column for the title and one for the artist; a duration column makes the match more reliable |
| M3U file | files that are on this PC play directly, the rest is looked up on YouTube Music |

rythMe tells you how many songs it could not find.

## Lyrics

Open the **Lyrics** tab of the song panel. The **Aa** button above it opens a small menu with what you change while reading: style, text size, Latin letters, translation and timing. **All lyrics settings** at its end holds the rest.

| You want to | Go to |
|---|---|
| change the style or the text size | **Aa** |
| change the typeface, glow and more | **Aa → All lyrics settings → Appearance** |
| choose another version, or turn a source off | **Aa**, then the name of the source at the top |
| shift lyrics that run ahead or behind | **Aa → Lyrics timing** |
| translate them, or read them in Latin letters | **Aa → Translation** or **Latin letters** |
| choose the language of the translation | **Aa → All lyrics settings → Language** |
| write or paste your own | **Aa → All lyrics settings → Versions → Write lyrics** |
| time your own by tapping along | **Aa → All lyrics settings → Timing → Sync lyrics** |

A shift in time, a chosen version and lyrics you wrote are kept for that song. If lyrics are late on every song, for example over Bluetooth, change **Settings → Lyrics → Audio delay** instead.

## Sound

- **For now:** the **Control panel** changes the style, speed, pitch and room while a song plays. **Reset** puts it back.
- **To your taste:** **Sound shape**, at the bottom of the Control panel, has the styles, a *Feel* pad where you drag a point or pick a ready-made tone, bass and treble, and a ten-band *Tone curve*. Hold **Hold: hear original** to compare. **Save** keeps the sound under a name.
- **For your headphones:** in Sound shape, open the row under **Listening on**, then search for your model. rythMe remembers the correction for that output device.
- **Between songs:** **Settings → Playback → Between songs** keeps gaps, removes silence, or blends songs into each other. **Song loudness** in the same place evens out loud and quiet songs.

## Video and ambient mode

**Video mode** is in the Control panel while a song from YouTube Music plays. Click the video to pause it and double-click it for full screen. *Esc* goes back one step. The button with the quality, **1080p** for example, is at the top right of the video: choose a lower one if your internet is slow. In full screen one line of the lyrics stands above the player bar; the lyrics button in the bar sets it **By word**, **By line** or **Off**.

**Ambient mode** opens from the player bar. Its look (layout, cover, background, clock) can also be changed in **Settings → Appearance → Ambient mode**. Under **Cover** the song controls can be hidden; the space bar and the arrow keys still work then.

## On a slow laptop

**Settings → Performance** decides how many effects rythMe draws. **Automatic** picks a mode from the memory and processor of the PC, and turns to **Light** when the battery is low. **Start test** measures for three seconds how smoothly rythMe runs; Automatic follows the result from then on. Each effect also has a switch of its own: changing one moves the mode to **Custom**, and **Undo** takes that back.

## Music by itself

| | What it does | Where |
|---|---|---|
| **Sleep timer** | stops the music once, after a time or at the end of the song | Control panel |
| **Bedtime** | starts the sleep timer by itself at night | Settings → Playback |
| **Morning music** | wakes you with a playlist that grows louder over 30 seconds | Control panel, or Settings → Playback |
| **Routines** | play, stop or change the volume at a time, when a headset connects or when charging starts | Settings → Playback |

A routine can be written as a sentence, such as *every day at 10 pm play calm songs, stop after 30 minutes*. rythMe shows what it understood before you save it.

> [!IMPORTANT]
> Morning music and routines need a PC that is on and awake, with rythMe running. It may be hidden in the tray. If the PC was asleep at that moment, anything more than five minutes late is skipped.

## Sharing

- **Lyrics:** in the Lyrics tab, choose the share button. Pick up to eight lines, or let rythMe take the chorus, change the look, then save a picture or a video. A video needs synced lyrics.
- **Poster:** open the ⋯ menu of the song that is playing and choose **Make a poster**. It holds up to eight songs; drag the small covers to change their order. The background can be your own photo or video.

Videos are recorded while the song plays, so leave it playing until the video is done.

## Your phone as a remote

1. Connect your phone and PC to the same network.
2. Open **Settings → Control from your phone → Show QR code**.
3. If Windows asks about the firewall, choose **Allow**. Windows treats most Wi-Fi networks as public, so allowing only private ones is often not enough.
4. Scan the code with the phone's camera.

The page in **Settings** says when a phone is connected. You can play, skip, change the volume and read along. The heart likes the song, the list button shows the queue (tap a song to play it), and the magnifying glass opens the search. The code is new each time you turn the remote on, and stops working when you choose **Turn off** or quit rythMe. Anyone who has the link and is on your network can use it, so don't share it.

## Your data

Everything is in `%APPDATA%\rythMe`. Paste that into the address bar of File Explorer to open it.

**Back up:** **Settings → Data → Save backup** writes one file; **Restore…** replaces what is there now with that file. Backups made when the app was called Lumewave work too.

| In the backup | Not in the backup |
|---|---|
| liked songs, playlists, podcasts | the music files, downloads too |
| history and statistics | covers read from your files: rescan to get them back |
| settings, saved sounds, your profile | sign-ins: connect your accounts again |
| your own lyrics and timing | |
| morning music and routines | |

**Sign-ins:** you sign in on the site itself, in your own browser, so rythMe never sees your password. It only keeps the session, encrypted with Windows so that it can be read on this PC, from your Windows account. Up to version 1.2.0 the Spotify session was not encrypted; a newer version encrypts it the first time it opens. If you gave someone a copy of your `rythMe` folder before that, sign out everywhere on Spotify's account page.

**Start over:** **Settings → Data** can clear your listening history, or put all preferences back to default without touching your library. Uninstalling rythMe leaves your library folder in place.

## When something doesn't work

### Installing and closing

| What happens | What to do |
|---|---|
| *Windows protected your PC* | Choose **More info → Run anyway**. The installer isn't signed. |
| Windows blocks it without that button | Smart App Control is on. It allows no exceptions for a single app; [your options](INSTALL.md#windows-blocks-it-and-there-is-no-run-anyway). |
| The window closes but rythMe keeps running | It hides in the tray while music plays or an alarm is waiting. Quit from the tray icon. To stop music on closing, change **Settings → Playback → When the app is closed**. |

### Playing

| What happens | What to do |
|---|---|
| *can't be played here (code …)* | YouTube won't play that upload in other players, and no other upload worked. Search for another version of the song. |
| *can't be read* | The file is damaged, open in another program, or in an unknown format. |
| When running from source, some formats stay silent | ffmpeg is missing: see [Building](BUILDING.md#ffmpeg). |
| *YouTube doesn't allow this song to be downloaded*, or *Download failed* | Choose **Try again** in the song's menu. If it keeps failing, try the next day: rythMe renews its download program once a day. |
| *The download folder can't be used* | The folder is gone, or on a drive that isn't connected. Connect it, or choose another folder in **Settings → Data**. |
| Styles, pitch or Sound shape do nothing | If it says the audio engine isn't running, quit rythMe from the tray and open it again. |
| Songs sound thin or wrong | Open **Sound shape** and choose **All original**. Then check whether a headphone correction is on. |

### Lyrics

| What happens | What to do |
|---|---|
| No lyrics, or the wrong ones | **Aa → All lyrics settings → Versions**: pick another version, or search with other words. |
| They don't move with the song | That version has no timing. Pick one marked *synced*, or use **Sync lyrics**. |
| No translation | The free translation service has a limit. Try again later. |

### Accounts and imports

| What happens | What to do |
|---|---|
| Signed in, but rythMe doesn't notice | Close the browser window that rythMe opened. |
| *You haven't signed in yet* | The window was closed too early. Try again, and wait until YouTube Music or Spotify has opened. |
| *Chrome or Edge wasn't found* | Signing in needs one of the two. |
| The session has ended | Connect the account again. |
| A Spotify link won't import | The playlist must be public. For private ones, connect your account. |

### Phone remote

| What happens | What to do |
|---|---|
| The page doesn't open | Check that both are on the same network, not a guest network, and that the firewall allows rythMe. |
| It worked yesterday | The link changes each time. Show the QR code and scan it again. |

### The library

If the library file is damaged, rythMe uses its automatic copy from the last good start, tells you so, and keeps the damaged file next to it.

Still stuck? [Report it](../CONTRIBUTING.md#report-a-bug), with your rythMe and Windows versions.
