# Changelog

## Unreleased

- Downloaded songs carry their title, artist, album, track number, date, genre, label and cover inside the file, and for official songs also the composer, lyricist, producer and copyright. A song that is only on YouTube gets what YouTube knows about it, with its thumbnail as the cover. Opus songs are now saved as .opus instead of .webm.
- The download folder is part of Music on this PC by itself, and songs show up there as soon as they are downloaded.
- Every YouTube song downloads, popular ones too. yt-dlp keeps up with YouTube's player, and rythMe checks GitHub for a newer yt-dlp once a day so a song that stops downloading one week keeps working the next. It borrows rythMe's own JavaScript engine, without which YouTube refused about every other download.
- "This song's quality" now reads the whole file of a song on this PC: whether it is intact, how many bits are really in use, how far up the sound reaches, traces of MP3, AAC or Vorbis in a lossless file, signs of raised quality, loudness, true peak, dynamic range and clipping, with a spectrogram and the average spectrum. The result can be copied and the spectrogram saved.
- "This song's quality" for songs from YouTube also looks at 30 seconds of the sound while the song plays: spectrogram, how far up it reaches, dynamic range, and how much YouTube turns it down. Nothing of the sound is kept.
- New in a song's menu: Song details (from title, composer, ISRC, label and copyright to format, bit depth and where the file lies; what a YouTube song doesn't carry is looked up), View cover (the original picture alone on black, with a button that saves it where you choose), Go to album and Go to artist, also for songs on this PC.
- Chat lyrics: the newest bubble has a tail, like in a messenger, and hands it on when the next one arrives. In ambient mode the newest message stands level with the lower edge of the cover instead of at the bottom of the screen.
- Fixed: a downloaded song was in the library twice, once from YouTube and once as a file. It is one song now, also in libraries that already had both: likes, playlists, history, plays and lyric choices are joined. Removing a download deletes only the file, the song stays liked and in its playlists.
- Fixed: pressing the button of an open menu again closes the menu instead of opening it anew.
- Fixed: for some YouTube songs the quality sheet named AAC although the player plays Opus.
- Long song lists open at once and scroll smoothly: only the rows near the screen are drawn, with small covers.
- rythMe takes much less of the processor while paused, minimised, or showing a list of songs, and its window opens sooner.
- Rescanning music folders reads only new and changed files. Songs on a drive that is unplugged stay in the list.
- The songs of an album share one cover file, and covers no song uses any more are cleared out. Press "Rescan" once to free the space in an older library.
- Without internet, songs on this PC later in the queue play instead of YouTube songs; with none, the song starts once the connection is back. YouTube also works when rythMe was opened offline.
- If the window's page crashes, it loads again by itself with the queue.
- Fixed: the switches "Show the streak on Home" and "Streak animation" now show their effect at once, also on the Home page behind the window, and the flame moves clearly instead of barely.

## 1.3.1 (2026-12-24)

- rythMe needs less memory, most of all in the first half minute after opening it and after Japanese lyrics were shown in the Latin alphabet.
- Ambient mode: with "Lines already sung" set to "Disappear", the line being sung now stands level with the middle of the cover instead of at the top. The dots of an instrumental break and the words of the Dynamic style stand there too.
- The three dots of an instrumental break no longer pulse. They light up one after the other and stay lit; when all three are lit, the next line is near.
- Ambient mode with the cover in the centre: the cover and the lyrics stand lower and the letters are larger. Typewriter always stays on one row and picks a letter size that fits. Only Lines and Typewriter can be chosen there; Chat and Dynamic come back with the other cover positions.
- Ambient mode can hide the song's controls (Ambient look, Cover): only the cover, the title and the lyrics stay. The space bar and the arrow keys still work.
- Ambient mode has a font size of its own for the lyrics (Ambient look, Lyrics), in every lyric style. The size in the song panel no longer changes it.
- Performance modes (Settings, Performance): Automatic, Light, Balanced, Maximum or Custom, with eight effects to switch one by one and a 3-second test that finds the mode for this PC.
- The light around the player bar takes far less of the processor and graphics card, and rests while ambient mode covers it.
- Fixed: liking a song in the player, in ambient mode or with the keyboard now also changes its heart in the search results and other lists.
- Fixed: in the installed app, some searches and the audio quality of songs from YouTube failed with an error.

## 1.3.0 (2026-12-24)

- Video mode is part of the app now: the whole video, no longer cropped, on a card in the colours of the cover, with the lyrics or the queue beside it. It grows out of the cover and back into it.
- Full screen for videos (button or double-click). The controls leave when nothing moves; Esc goes back.
- While the next video loads, its cover stands in out of focus instead of a black screen.
- Your Spotify sign-in is now encrypted with Windows, as the YouTube Music one already was. Before, it was kept as plain text. A sign-in you already have moves along.

## 1.2.0 (2026-12-24)

**Lumewave is now called rythMe.** Your library, settings and sign-ins move along, and backups made with Lumewave still open. The new logo is an M of three dark capsules with glowing edges, in 20 colours.

### Look

- Liquid glass closer to iOS and macOS: the player bar bends what scrolls under it, capsules are truly round, and every pane has one thin bright rim. The marker in tabs lifts into clear glass while you press it, and can be dragged to another tab.
- The song panel takes its colour from the cover and has three tabs: Cover, with the line being sung and the next song, Lyrics, and Queue.
- The control panel opens from its round button in the player bar and holds the sound of the song in one place: style, speed and pitch on sliding rulers, and room, with the sleep timer, video and morning music above it, each showing its state.
- Song menus open with the cover and links to the artist and album, and three quick buttons.
- The player bar no longer repeats the heart, Lyrics and Queue buttons while the song panel shows them.

### Lyrics

- Two new styles. Dynamic sets a few words at a time in different sizes, on at most three rows, as they are sung. Typewriter types each line letter by letter with the singer, with a blinking cursor and three typing speeds.
- The Chat style is rebuilt: capsule bubbles that slide up as they are sung, typing dots before the next line, three small bars that fill with each line, and the second singer and backing vocals on the other side.
- Five typefaces, two weights, an optional glow with adjustable strength, and lines already sung either leave a fading trail or disappear.
- The chorus shows as a brighter stretch of the progress bar, from its first line to its last, and is found more reliably. Hold the Next button to jump to the next one.

### Ambient mode

- A living background: turning and swirling copies of the cover, or plain dark.
- Layouts: plain, one frame around player and lyrics, two cards, or Split, where the cover fills its side from top to bottom and melts into the background.
- The cover can stand left, in the middle or right, in five sizes, with sharp or round corners or an edge of liquid glass of adjustable strength.
- The clock sits quietly over the lyrics and grows into their place when the lyrics are off. It can be hidden, made smaller, moved and set in eight typefaces.
- The whole look can be reset, with undo.

### Sharing

- Share lyrics is a new editor with a moving preview: four looks, five backgrounds, 30 fonts, colours, shapes, and the exact clip for the video, where the words light up as they are sung.
- Song poster is a new editor: tilted glass cards with real bends, shadows and light, six ready-made styles, nine layouts, five kinds of glass, your own photo or video with you in front of the cards, texts and stickers, undo and redo, and images up to 4K.

### Sound

- Ten sound styles instead of seven, with new Clear, Hushed and Bass boost settings, a real hall, cassette and 8D effect, and exact speeds on YouTube songs. Three have new names: Slowed + reverb, Speed up and Nightcore. A style is about as loud as the original and no longer distorts.
- Sound shape is a new page: the styles on top, sounds you saved with their style, "All original" with undo, sliders for bass and treble, and a tone curve you can drag. "Hold: hear original" now leaves out the style too.
- Pitch runs on a new engine that keeps voices natural and drums sharp.

### Fixed

- Quitting from the tray while music plays no longer shows an error.
- Videos with sound were empty on PCs whose sound card runs at 96 kHz or more. A failed recording is now reported instead of saved.
- Going back to the start of a song scrolls the lyrics back up.
- Lyrics no longer pick up thin lines meant for the search history.
- Long labels and album names stay inside the song menu.
- The value of a settings row no longer jumps to the left while the row is pressed.
- Liking a song shows its burst in English too.

## 1.1.3 (2026-12-23)

- Music on this PC lists its folders: remove one, or reset them all, with undo. Files are never deleted.
- A song inside two chosen folders is listed once.

## 1.1.2 (2026-12-23)

- The Spotify library, playlists, albums and search load again. Spotify's public address answered "429" to every request, so Lumewave now asks the way Spotify's own web player does.

## 1.1.1 (2026-12-23)

- Spotify sign-in opens your own Chrome or Edge. Inside the app, "Continue with Google" was refused and Windows kept asking for a passkey.
- Running from source no longer gives the installed app Electron's name and icon.

## 1.1.0 (2026-12-23)

- English and Indonesian. The installer asks; Settings → Appearance changes it.
- More lyric sources: BetterLyrics, Zarz-LRC, LyricsPlus, BiniLyrics, lrc.red, KuGou, Unison, Paxsenix and YouTube Music, next to LRCLIB.
- Nearly every audio format plays, with ffmpeg included in the installer.
- New playback settings: blending between songs, even loudness, sound shaping, headphone correction, morning music, routines and bedtime.
- YouTube Music sign-in through your own Chrome or Edge; Spotify without a developer app.
- New look for Home, Search and Library, a statistics page, the look back, streaks and ambient mode.
- The library is repaired from its backup when the file is damaged.
