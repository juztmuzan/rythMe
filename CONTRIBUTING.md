# Contributing

Bug reports and pull requests are welcome, in English or Indonesian.

## Report a bug

First look in [When something doesn't work](docs/GUIDE.md#when-something-doesnt-work). Then tell us:

- what you did, what you expected and what happened
- your RythMe version and your Windows version
- for lyrics or playback: the song's title and artist, and whether it is a file or from YouTube Music

Don't attach `library.json`: it holds your listening history. Older versions also kept sign-ins in `secrets.bin`; never share that one.

## Send a change

1. Set up the project: [Building](docs/BUILDING.md).
2. Find the right place: [Where to change what](docs/ARCHITECTURE.md#where-to-change-what).
3. Run `npm test`.
4. Start the app with `npm start` and try what you changed, in the dark and the light theme.
5. Keep the pull request to one subject, and say how you tried it.

## House rules

- The renderer is plain JavaScript modules and CSS: no framework, no build step. Please keep it that way.
- Interface texts go through `say('…')` and are written in Indonesian. Add the English text to `renderer/js/en.mjs`. A test fails when one is missing.
- A new saved key needs its default in `renderer/js/state.js` and its shape in `lib/store.mjs`.
- Pass the class to `el('div.name', …)` without spaces.
- The renderer never touches files or Node. Anything that needs them goes through `preload.cjs` and a handler in `main.mjs` that checks its input.
- Never commit cookies, tokens or `library.json`.

## Documentation

| When you change | Update |
|---|---|
| what a user sees or can do | `CHANGELOG.md` and `docs/FEATURES.md` |
| where something is found, or a message in the app | `docs/GUIDE.md` |
| a service RythMe contacts, or what it sends | the table in `docs/FEATURES.md` |
| files, processes or saved data | `docs/ARCHITECTURE.md` |

`README`, `INSTALL`, `FEATURES` and `GUIDE` exist in English and Indonesian (`.id.md`). Change both, and call things what the interface calls them in that language.
