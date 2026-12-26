# Changelog

## Unreleased

- Searching for a song puts the song itself first. Karaoke, sped-up copies, remixes, covers and namesakes hardly anyone plays stand in a list of their own below it, and a song that was only ever put up as a video is found too. When yt-dlp has to stand in for YouTube Music, the most watched match comes first instead of a parody or a trailer. Ask for a version or a singer by name and it stays on top. Artists without a page of their own are no longer missing their name.
- The Dynamic lyrics have a freer layout: up to five rows of a few words, each a different size, with a right edge that steps in and out. Rows are no longer stretched to the same width, which made every line look like a box. The Big words card in Share lyrics follows.
- When the day's free translations are used up, RythMe says so. Before, the service's warning showed up as the translation under every line.

## 1.4.0 (2026-12-26)

Songs can be downloaded and heard without internet, Home makes its own mixes every day, and the lyrics menu, both share editors, video mode, the profile, the look back and most pages are rebuilt.

### Downloads and offline

- Download songs from YouTube Music and hear them without internet. "Download" is in a song's menu and shows how far it is; an album or playlist has a button for all its songs, and the Download card on Home opens the list. Up to three songs come in at a time.
- Downloads are ordinary files in `Music\RythMe`, or in the folder you choose in Settings, Data. They carry title, artist, album, track number, date, genre, label and cover, and for official songs also composer, lyricist, producer and copyright. A song that is only on YouTube gets what YouTube knows about it, with its thumbnail as the cover.
- A downloaded song and its file are one song: it shows up in Music on this PC by itself, plays from the file, and keeps its likes, playlists, history and lyrics. "Remove download" deletes only the file. Every song with a file on this PC says PC in lists.
- Downloading uses yt-dlp, which ships with RythMe. YouTube changes its player often, so RythMe checks GitHub for a newer yt-dlp once a day.
- Without internet RythMe shows only what it can play. Home, Library, playlists, history and Search list the songs on this PC, and pages that need the internet say so and open by themselves once it is back. A Wi-Fi network without a working connection counts as no internet too.
- Without internet, songs on this PC later in the queue play instead of YouTube songs; with none, the song starts once the connection is back. YouTube also works when RythMe was opened offline.

### Home, Search and Library

- New on Home: *Top picks for you*, a shelf of up to twelve mixes that RythMe makes itself from your library and what you play: favourites, genres, artists, decades, new, forgotten and never played songs. Between them stand albums and playlists. The mixes change every day, and one you like can be saved as a playlist. Each mix has a picture made of the covers of its own songs.
- New on Home: *Quick play*, *Recently added*, and *Recommended for you* with songs you don't have yet.
- Everything that scrolls sideways has buttons at both ends. They come out when the pointer is over the row or the keyboard reaches them, and stay away otherwise.
- Select several songs in a list and add them to the queue or a playlist, or download them, in one go. "Select songs" is in a song's menu; Ctrl+click starts it too, and Shift+click takes every song in between.
- The Library page is new: your favourites and all your songs as two large picture cards, each with a play button, music on this PC, history and podcasts beside each other, and playlists as cover cards.
- The Search page is new: past searches are small pills, and the eight moods, each with a picture of its own, are on the page itself instead of behind a tile.
- The large picture on an album, playlist, mix, artist or podcast page has no hard edge any more: towards both sides it blurs and melts into the page.
- A saved podcast can be taken out of the Library again, with the same button that saved it, and with Undo.
- *Reset folders* keeps the folder with RythMe's downloads. It always stays in the Library and has no Remove button. When you choose another folder for downloads, that one takes its place.
- Long song lists open at once and scroll smoothly: only the rows near the screen are drawn, with small covers.
- Rescanning music folders reads only new and changed files. Songs on a drive that is unplugged stay in the list.
- The songs of an album share one cover file, and covers no song uses any more are cleared out. Press "Rescan" once to free the space in an older library.

### Songs and their quality

- New in a song's menu: Song details (from title, composer, ISRC, label and copyright to format, bit depth and where the file lies; what a YouTube song doesn't carry is looked up), View cover (the original picture on black, with its names and a button that saves it where you choose in one capsule below), Go to album and Go to artist, also for songs on this PC.
- "This song's quality" now reads the whole file of a song on this PC: whether it is intact, how many bits are really in use, how far up the sound reaches, traces of MP3, AAC or Vorbis in a lossless file, signs of raised quality, loudness, true peak, dynamic range and clipping, with a spectrogram and the average spectrum. The result can be copied and the spectrogram saved.
- "This song's quality" for songs from YouTube also looks at 30 seconds of the sound while the song plays: spectrogram, how far up it reaches, dynamic range, and how much YouTube turns it down. Nothing of the sound is kept.

### Lyrics

- The lyrics menu is new: a small window beside the song panel with a picture of each style, text size, Latin letters, translation and timing, while the lyrics stay in view. Where the lyrics come from stands at the top, and everything else is one press further.
- Lyrics in Latin letters are read far better. Japanese keeps endings on their word (aitakute, no longer ai taku te), reads words the way they are sung (hitori, not ichi nin) and follows readings given in brackets. Korean is written as it is pronounced (saranghaeyo). Traditional Chinese, Thai and the scripts of India are readable too.
- Dynamic lyrics in ambient mode are exactly as tall as the cover beside them: the top row touches its upper edge, the bottom row its lower edge, and nothing passes either. Two long words, or a single one, stand in between.
- Chat lyrics: the newest bubble has a tail, like in a messenger, and hands it on when the next one arrives. In ambient mode the newest message stands level with the lower edge of the cover instead of at the bottom of the screen.

### Sound

- *Tune by hand* in Sound shape is new: a field that goes from warm to bright in colour, the tone curve behind the point, and six ready-made tones with their names below it.

### Video and full screen

- Video mode: choose the quality from those YouTube has for the video. The card takes the shape of the picture instead of showing black bars, old 4:3 clips are no longer cut, and the video's colours glow around it. The video and the song panel are two cards of the same height, level with each other in a window and in full screen. Suggested videos and YouTube's play button no longer appear, and in full screen the seek bar is longer.
- Video mode in full screen shows the lyrics too: one line above the player bar, words only, filled word by word or shown line by line. The lyrics button in the bar chooses, or turns it off.
- New in the player bar: a button that fills the screen with RythMe, like F11, and goes back again. There the song panel uses the room of the missing window buttons. Ambient mode has an icon of its own now, the sun over water.

### Sharing

- Sharing lyrics is new: two more looks (a turning record and big words), your own photo as the background, a translation or Latin letters under the lines, quick picks for the chorus or the line being sung, a random design, and undo.
- The song poster is new: six more styles and new stickers, songs from a playlist, the queue or the ones you play most, *Fill in*, reordering by dragging or with the arrow keys, ready-made titles, guide lines in the middle, a random design, and undo.
- The button for sharing lyrics is only in the Lyrics tab. Beside the cover it looked as if it shared the song.

### You, streak and statistics

- Your profile page shows who you are as a listener: photo and name in the colours of your song, four numbers, your character, the streak with its flame, minutes for every day of this week, and your artists and songs. The shortcuts to sound shape and YouTube Music are gone from it; both are where they always were, in the sound panel and in Settings.
- *Your character* in Look back now really reads how you listen, from eleven habits instead of three guesses: when, how many artists, what you repeat, what is new to you, how long you sit, on which days, what you keep and what you skip. It shows the numbers behind it, draws your own mark from the hours you listen, and says so when there is too little to go by.
- *Look back* is new, page and story. The story has a layout for every slide: the covers of the period, a wall of covers behind your minutes, a record coming out of its sleeve, the sky of your favourite hour. It can be paused now, with the button, the space bar or by holding the mouse down, and stays on its last slide.
- The Statistics page is new: bars in the colour of the song that plays, the time of each bar under the pointer or with the arrow keys, and lists that show how long you listened to every song and artist.
- The streak flame is drawn anew: it really burns, with tongues, sparks and a look of its own for each of the ten levels. It catches fire when the streak page opens and flares up when you click it.

### Phone remote

- Control from your phone looks like RythMe now: a large cover with its colours behind it, the line being sung with the next one, bigger buttons, and a search page of its own. New there: a heart to like the song, and the queue, where a tap plays a song. It fits small phones and a phone held sideways. Lyrics and buttons follow the PC at once instead of up to a second later. Settings shows whether a phone is connected.

### Look

- The name is now written RythMe, with a capital R: in the app, its logo, the installer and its shortcuts. Your library and your download folder stay where they are. Posters, lyric cards, the streak picture and the phone page now show the same drawn name as the app.
- The logo in the sidebar is clear glass now, without its dark tile, and takes on the colour of the song that plays. The name beside it is drawn with the same round strokes, its M is the logo's, and it is written letter by letter when RythMe opens.
- The cover in the player bar is a record now: it turns while the song plays, stops where it is when you pause, and goes on from there. It stands still when "Moving light and background" is off in Performance.
- Lists to choose from (sorting, translation language and more) have the look of the other menus. The small arrow of every button that opens something turns with it, and what it opens unfolds and folds.
- *Repeat one song* has the 1 in the middle of its icon, where it can be seen.
- The seek bar and the volume show a round handle when the pointer comes near; the volume also shows its number.
- Small grey texts, such as the numbers in a list, are easier to read in both themes.
- The keyboard reaches the artist's name and the small cover in the player, and the space bar presses a button that was reached with the keyboard.
- In a narrow window the settings and the Performance page no longer run out of their cards.
- Many small repairs in the look of pages, menus and windows: empty pages say what to do next, long names and texts end neatly, icons and buttons stand level, and full-screen video has one button to leave it.

### Removed

- YouTube Music and Spotify accounts can no longer be connected: that part broke most easily. The sessions RythMe kept are deleted from your PC the first time this version opens. Everything you had copied into RythMe stays, songs from Spotify still play, and public Spotify playlists can still be imported from their link.

### Lasting longer

- The part that reads YouTube Music renews itself. Once a day RythMe looks for a newer version of it, checks where it comes from, tries it out, and uses it from the next start, major new versions included. When it can do less than the old one, the old one stays, and one that doesn't open makes way for the one RythMe came with.
- When YouTube Music can't be read at all, RythMe asks YouTube another way, through yt-dlp. Search, albums, playlists, artists, radio, podcasts, imports, Home, search suggestions and song details then keep working: slower, with videos in place of the album versions, and with popular playlists on Home.
- A song that is looked up by name (imports, songs from Spotify) is no longer matched with a concert recording when a studio version is among the results.

### Performance

- The Performance page is new: a ring with one part per effect, each mode as a card that shows how many effects it draws, and a live graph during the test. Each effect can be switched at any time; that moves the mode to Custom, with Undo.
- RythMe rests when nothing plays: the sound engine sleeps half a minute after the music stops, and the player bar is only redrawn when something on it changes. The light bending at the edge of the player bar takes about a third less work and looks the same.
- Lighter while music plays: the small movements share one clock, and the page rests between sung words and while the lyrics are out of sight. Nothing looks different.
- RythMe takes much less of the processor while paused, minimised, or showing a list of songs, and its window opens sooner.
- The library is written once when several things change together, not once for each.
- RythMe takes about 120 MB less room on the disk: it carries a build of ffmpeg half the size, which reads the same formats.
- If the window's page crashes, it loads again by itself with the queue.

### Fixed

- Centred lyrics in ambient mode jumped to the left once a line was sung.
- *Prefer a USB DAC* was off for everyone, so a DAC was only used when Windows chose it. It is on now and says which DAC is in use. A device you choose by hand counts until the DAC is connected again; before, that choice did nothing while the switch was on.
- When the sound device was unplugged, RythMe could stay silent until it was restarted, whichever device you chose.
- RythMe started playing by itself when it opened and the file of the last song was gone.
- A click on the artist's name in the song panel did nothing for songs on this PC, from Spotify and downloads.
- Pages with a list of songs stayed in memory after you left them.
- Statistics held a week, month or year that had only begun against the whole one before it, and could count 29 of 28 days.
- What scrolled away on a page was cut off in a straight line below the window's upper edge, and stayed sharp at both sides of the small title.
- In ambient mode the mouse pointer stayed visible over lyrics and buttons; now it hides everywhere after a few seconds without movement.
- Japanese lines with a sign such as … were read in Chinese when shown in Latin letters.
- Covers in the "Add to playlist" window were far too large.
- The phone remote showed no cover for songs on this PC, and Settings forgot that the remote was on, so it could not be turned off there.
- The volume slider on the PC did not follow when the volume was changed from the phone.
- A page's title could stay invisible when the page got shorter while scrolled.
- A server that didn't answer could keep a page loading forever.
- Pressing the button of an open menu again closes the menu instead of opening it anew.
- For some YouTube songs the quality sheet named AAC although the player plays Opus.
- The switches "Show the streak on Home" and "Streak animation" now show their effect at once, also on the Home page behind the window.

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
