// Spotify library: with the session from spotify-auth.mjs, read the account's playlists, albums, liked
// songs and search the way Spotify's own web player does: named queries on
// api-partner.spotify.com. The public api.spotify.com answers 429 to web player sessions.
// Spotify only supplies titles, artists and covers: songs themselves play from YouTube Music.
import { say } from './i18n.mjs';
import { fetch } from './net.mjs';
const QUERY = 'https://api-partner.spotify.com/pathfinder/v2/query';
const PLAYER = 'https://open.spotify.com/';
const SCRIPTS = 'https://open.spotifycdn.com/cdn/build/web-player/';
export const isSpotifyId = id => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id);

// Spotify only answers queries whose key it knows. These are the web player's keys of 2026-12-23;
// when one is retired, the current ones are read from the player's own script.
const KEYS = {
  libraryV3: '83c39c86ce0bd2f045ba068154ef1bf7a75483951fa1c7f1bf28a77b9540f38c',
  fetchLibraryTracks: '087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240',
  fetchPlaylist: '5c94045b048151be305a86df3e5c339309cbe07082e2f7975dbf14b055b06e6b',
  getAlbum: '0b6ce3511e1b02e4a40fa95440f992acbe85080eb308af9194322d708fc1914f',
  profileAttributes: '08ffb4730af3746e04a8301396f20875dbbce10c75243803091a9274eacc8ac0',
  searchDesktop: 'dd4baf2c2759133c5422531bda654eadd8363589991778e0496abb8b9d9a40bc',
};
const KEY_RE = /"([A-Za-z]\w*)","query","([0-9a-f]{64})"/g;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const pickImage = images => (images ?? []).find(i => (i.width ?? 0) <= 640 && (i.width ?? 0) >= 200)?.url ?? images?.[0]?.url ?? '';
const idOf = (uri, type) => { const m = /^spotify:(\w+):([A-Za-z0-9]{22})$/.exec(uri ?? ''); return m?.[1] === type ? m[2] : null; };
const names = artists => (artists?.items ?? []).map(a => a.profile?.name).filter(Boolean).join(', ');

/** The keys the web player uses right now: its main script, plus the search page's. Unknown clients get a page without them. */
async function currentKeys(userAgent) {
  const text = async url => { const r = await fetch(url, { headers: { 'User-Agent': userAgent } }); if (!r.ok) throw new Error(say`Spotify sedang bermasalah (${r.status}). Coba lagi nanti.`); return r.text(); };
  const file = (await text(PLAYER)).match(/build\/web-player\/(web-player\.\w+\.js)"/)?.[1];
  const main = file ? await text(SCRIPTS + file) : '';
  const found = {};
  const read = script => { for (const [, name, key] of script.matchAll(KEY_RE)) if (name in KEYS) found[name] ??= key; };
  read(main);
  // Pages load their own scripts, named "<name>.<hash>.js" through two number → text tables.
  const number = main.match(/(\d+):"xpui-routes-search"/)?.[1];
  const hash = number && [...main.matchAll(new RegExp(`[{,]${number}:"([0-9a-f]{8})"`, 'g'))][0]?.[1];
  if (hash) read(await text(`${SCRIPTS}xpui-routes-search.${hash}.js`));
  return found;
}

export function createSpotify(auth) {
  let me = null;
  let keys = { ...KEYS };
  let renewing = null;

  async function query(operationName, variables, { tries = 3, renewed = false } = {}) {
    const key = keys[operationName];
    const session = await auth.headers();
    const r = await fetch(QUERY, {
      method: 'POST',
      headers: { ...session, 'App-Platform': 'WebPlayer', Accept: 'application/json', 'Content-Type': 'application/json;charset=UTF-8', Origin: 'https://open.spotify.com', Referer: PLAYER },
      body: JSON.stringify({ operationName, variables, extensions: { persistedQuery: { version: 1, sha256Hash: key } } }),
    });
    if (r.status === 401 && tries > 1) { auth.invalidate(); return query(operationName, variables, { tries: tries - 1, renewed }); }
    if (r.status === 429 && tries > 1) { await sleep(Math.min(10, Number(r.headers.get('retry-after')) || 2) * 1000); return query(operationName, variables, { tries: tries - 1, renewed }); }
    const body = await r.text();
    if (!renewed && /Invalid query hash|PersistedQueryNotFound/i.test(body.slice(0, 2000))) {
      if (keys[operationName] === key) await (renewing ??= currentKeys(session['User-Agent']).then(found => { keys = { ...keys, ...found }; }).finally(() => { renewing = null; }));
      return query(operationName, variables, { tries, renewed: true });
    }
    if (r.status === 403) throw new Error(say('Spotify menolak akses (403). Coba putuskan lalu hubungkan ulang akunmu.'));
    if (!r.ok) throw new Error(say`Spotify sedang bermasalah (${r.status}). Coba lagi nanti.`);
    const { data } = JSON.parse(body);
    if (data && 'me' in data && !data.me) throw new Error(say('Sesi Spotify berakhir. Hubungkan akunmu lagi.'));
    return data;
  }

  /** Every page of a list: `pageOf` finds { items, totalCount } in an answer, `pick` keeps or drops an item. */
  async function pages(name, variables, limit, pageOf, pick, first = null, max = 2000) {
    const out = [];
    for (let offset = 0; offset < max;) {
      const page = pageOf(first ?? await query(name, { ...variables, offset, limit }));
      first = null;
      const items = page?.items ?? [];
      out.push(...items.map(pick).filter(Boolean));
      offset += items.length;
      if (!items.length || offset >= (page.totalCount ?? 0)) break;
    }
    return out;
  }

  // Podcast episodes, local files and removed songs have no track address and drop out here.
  const track = (t, { uri = t?.uri, album = t?.albumOfTrack } = {}) => {
    const id = idOf(uri, 'track');
    return id && t?.name ? {
      kind: 'spotify', id: 'sp:' + id, title: t.name, artist: names(t.artists), album: album?.name ?? '',
      duration: Math.round((t.duration ?? t.trackDuration)?.totalMilliseconds / 1000) || 0, thumb: pickImage(album?.coverArt?.sources),
    } : null;
  };
  const listCard = p => {
    const id = idOf(p?.uri, 'playlist');
    return id && p.name ? { type: 'spotify-playlist', id, title: p.name, thumb: pickImage(p.images?.items?.[0]?.sources), artist: p.ownerV2?.data?.name ?? '' } : null;
  };
  const albumCard = a => {
    const id = idOf(a?.uri, 'album');
    return id && a.name ? { type: 'spotify-album', id, title: a.name, thumb: pickImage(a.coverArt?.sources), artist: names(a.artists) } : null;
  };

  const LIKED = d => d.me.library?.tracks;
  const likedTrack = i => track(i.track?.data, { uri: i.track?.data?.uri ?? i.track?._uri });

  async function status() {
    if (!(await auth.connected())) return { connected: false };
    try {
      me ??= (await query('profileAttributes', {})).me.profile;
      return { connected: true, name: me?.name || me?.username || '', image: pickImage(me?.avatar?.sources) };
    } catch (e) {
      return { connected: true, name: '', image: '', error: e.message };
    }
  }

  return {
    status,
    async connect() { await auth.login(); me = null; return status(); },
    async disconnect() { await auth.logout(); me = null; },
    async library() {
      // Each part on its own: one refused section shouldn't hide the rest.
      const part = p => p.then(v => ({ v }), e => ({ v: null, error: e.message }));
      const [saved, liked] = await Promise.all([
        part(pages('libraryV3', {
          filters: [], order: null, textFilter: null, features: ['LIKED_SONGS', 'YOUR_EPISODES_V2'],
          flatten: true, folderUri: null, includeFoldersWhenFlattening: true,
        }, 50, d => d.me.libraryV3, i => i.item?.data)),
        part(query('fetchLibraryTracks', { offset: 0, limit: 1 }).then(d => LIKED(d)?.totalCount ?? 0)),
      ]);
      const once = cards => [...new Map(cards.filter(Boolean).map(c => [c.id, c])).values()]; // a pinned item can come twice
      return {
        playlists: once((saved.v ?? []).map(listCard)), albums: once((saved.v ?? []).map(albumCard)), likedCount: liked.v, // null: not known
        errors: [...new Set([saved.error, liked.error].filter(Boolean))],
      };
    },
    liked: () => pages('fetchLibraryTracks', {}, 50, LIKED, likedTrack),
    async playlist(id) {
      if (!isSpotifyId(id)) throw new Error(say('Playlist Spotify tidak dikenal.'));
      const vars = { uri: `spotify:playlist:${id}`, enableWatchFeedEntrypoint: false, includeEpisodeContentRatingsV2: false };
      const first = await query('fetchPlaylist', { ...vars, offset: 0, limit: 100 });
      const p = first.playlistV2;
      if (p?.__typename !== 'Playlist') throw new Error(say('Tidak ditemukan di Spotify.'));
      const tracks = await pages('fetchPlaylist', vars, 100, d => d.playlistV2?.content, i => track(i.itemV2?.data), first);
      return { title: p.name, thumb: pickImage(p.images?.items?.[0]?.sources), artist: p.ownerV2?.data?.name ?? '', tracks };
    },
    async album(id) {
      if (!isSpotifyId(id)) throw new Error(say('Album Spotify tidak dikenal.'));
      const vars = { uri: `spotify:album:${id}`, locale: '' };
      const first = await query('getAlbum', { ...vars, offset: 0, limit: 50 });
      const a = first.albumUnion;
      if (a?.__typename !== 'Album') throw new Error(say('Tidak ditemukan di Spotify.'));
      const tracks = await pages('getAlbum', vars, 50, d => d.albumUnion?.tracksV2, i => track(i.track, { album: a }), first);
      return { title: a.name, thumb: pickImage(a.coverArt?.sources), artist: names(a.artists), tracks };
    },
    async search(q) {
      q = String(q ?? '').trim().slice(0, 200);
      if (!q) return { tracks: [], albums: [], playlists: [] };
      const r = (await query('searchDesktop', {
        searchTerm: q, offset: 0, limit: 10, numberOfTopResults: 5, includeAudiobooks: false, includeArtistHasConcertsField: false,
        includePreReleases: false, includeAuthors: false, includeEpisodeContentRatingsV2: false,
      })).searchV2;
      const list = (page, pick) => (page?.items ?? []).map(pick).filter(Boolean);
      return { tracks: list(r?.tracksV2, i => track(i.item?.data)), albums: list(r?.albumsV2, i => albumCard(i.data)), playlists: list(r?.playlists, i => listCard(i.data)) };
    },
  };
}
