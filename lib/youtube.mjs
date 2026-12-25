// YouTube Music catalog access: search, browse pages, radio and fallbacks.
// Playback itself happens in the official embedded player (renderer).
import { say } from './i18n.mjs';
import { fetch } from './net.mjs';

// The library takes about a second to load: the window doesn't wait for it.
let library;
const Innertube = () => (library ??= import('youtubei.js').then(({ Innertube, Parser }) => {
  // It skips what it doesn't know in YouTube's answers and reports it with a link from its package.json. The
  // installer is built without that link, and looking it up broke whole searches: a line of our own instead.
  Parser.setParserErrorHandler(({ error_type, classname, error }) => console.warn('YouTube answer:', error_type, classname, error?.message ?? ''));
  return Innertube;
}));
const create = async options => (await Innertube()).create({ generate_session_locally: true, fetch, ...options });
export const warmUp = () => Innertube().catch(e => { library = undefined; console.error('YouTube library', e); });

let ytPromise;
let cookie = '';
export function setCookie(value) { cookie = value || ''; ytPromise = undefined; }
const yt = () => (ytPromise ??= create({ retrieve_player: false, ...(cookie ? { cookie } : {}) })
  .catch(e => { ytPromise = undefined; throw e; }));

// YouTube tells about a single song only when asked with the number of its current player script. The library reads
// that whole script for it, which takes some 240 MB for a while; the number is all we need, as we never open streams.
export const stampIn = script => Number(/\bsignatureTimestamp:(\d{5})\b/.exec(script)?.[1]) || null;
async function findPlayer() {
  const get = async path => { const r = await fetch('https://www.youtube.com' + path); if (!r.ok) throw new Error(`YouTube ${r.status}`); return r.text(); };
  try {
    const id = /player\\?\/([0-9a-f]{8})\b/.exec(await get('/iframe_api'))[1];
    const stamp = stampIn(await get(`/s/player/${id}/player_es6.vflset/en_US/base.js`));
    if (stamp) return { signature_timestamp: stamp };
  } catch { /* the script looks different now */ }
  return (await create()).session.player; // the library's own, thorough way
}
let playerPromise;
async function songInfo(videoId) {
  const client = await yt();
  client.session.player ??= await (playerPromise ??= findPlayer().catch(e => { playerPromise = undefined; throw e; }));
  return client.getInfo(videoId);
}
// The catalog client picks a light Player (only the signatureTimestamp) so it starts fast; a
// stream URL still has to be deciphered, which needs the full Player. The download service
// gets its own client that keeps one.
let downloadYtPromise;
const downloadYt = () => (downloadYtPromise ??= create().catch(e => { downloadYtPromise = undefined; throw e; }));
/** A getInfo whose Player can decipher stream URLs. The IOS client's audio formats come with a
 *  plain `url` (no po_token needed), which the WEB client stopped giving in late 2026. */
export async function getInfo(videoId) {
  return (await downloadYt()).getInfo(videoId, { client: 'IOS' });
}

const text = v => (v == null ? '' : typeof v === 'string' ? v : v.toString?.() ?? String(v.text ?? ''));
export const bestThumb = t => {
  const list = t?.contents ?? t?.thumbnails ?? t ?? [];
  if (!Array.isArray(list) || !list.length) return '';
  const url = [...list].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0].url ?? '';
  // Ask Google's image CDN for a larger square cover where the URL allows it.
  return url.replace(/=w\d+-h\d+/, '=w544-h544');
};
const names = arr => (arr ?? []).map(a => a?.name ?? text(a)).filter(Boolean).join(', ');
const secs = d => (typeof d === 'number' ? d : d?.seconds ?? 0);

/** Normalize any list/card node into one of our plain item shapes. */
export function normalize(n, fallback = {}) {
  if (!n) return null;
  const kind = n.item_type ?? (n.video_id ? 'song' : undefined);
  const id = n.id ?? n.video_id ?? n.endpoint?.payload?.browseId ?? n.endpoint?.payload?.videoId;
  const title = text(n.title ?? n.name);
  const thumb = bestThumb(n.thumbnail ?? n.thumbnails) || fallback.thumb || '';
  if (!id || !title) return null;
  switch (kind) {
    case 'song': case 'video': case 'episode': case 'non_music_track':
      return {
        type: 'track', kind: kind === 'episode' ? 'episode' : kind === 'video' ? 'video' : 'song',
        id, title,
        artist: names(n.artists) || names(n.authors) || text(n.author?.name ?? n.author) || fallback.artist || text(n.subtitle).split(' • ')[0],
        artistId: n.artists?.[0]?.channel_id ?? n.authors?.[0]?.channel_id ?? '',
        album: n.album?.name ?? fallback.album ?? '',
        albumId: n.album?.id ?? fallback.albumId ?? '',
        duration: secs(n.duration),
        thumb,
      };
    case 'album':
      return { type: 'album', id, title, artist: names(n.artists) || text(n.author?.name) || text(n.subtitle), year: n.year ?? '', thumb };
    case 'artist':
    case 'library_artist':
      return { type: 'artist', id, title, subtitle: text(n.subtitle ?? n.subscribers), thumb };
    case 'playlist':
    case 'podcast':
    case 'podcast_show':
      return { type: kind === 'playlist' ? 'playlist' : 'podcast', id, title, artist: text(n.author?.name ?? n.author) || text(n.subtitle) || names(n.authors), thumb };
    default:
      return null;
  }
}
const list = (arr, fb) => (arr ?? []).map(n => normalize(n, fb)).filter(Boolean);

export async function search(query, type = 'song') {
  if (type === 'podcast') {
    // Typed podcast search isn't exposed; the general search mixes shows and episodes in.
    const res = await (await yt()).music.search(query);
    return list((res.contents ?? []).flatMap(s => s.contents ?? []))
      .filter(i => i.type === 'podcast' || i.kind === 'episode');
  }
  const res = await (await yt()).music.search(query, { type });
  const shelf = { song: res.songs, video: res.videos, album: res.albums, artist: res.artists, playlist: res.playlists, podcast: res.podcasts, episode: res.episodes }[type];
  const items = list(shelf?.contents ?? res.contents?.flatMap(s => s.contents ?? []) ?? []);
  // MusicResponsiveListItem from a typed search may lack item_type; trust the filter.
  if (!items.length && shelf?.contents?.length) {
    return shelf.contents.map(n => normalize({ ...n, item_type: type === 'podcast' ? 'podcast' : type }, {})).filter(Boolean);
  }
  return items;
}

export async function suggestions(query) {
  const res = await (await yt()).music.getSearchSuggestions(query);
  return res.flatMap(section => section.contents ?? [])
    .map(s => text(s.suggestion ?? s.title)).filter(Boolean).slice(0, 8);
}

/** Audio-stream quality for a YouTube song, read from YouTube's own adaptive formats
 *  (shown as "Menurut YouTube"): codec, bitrate, sample rate, channels.
 *  Returns the stream its player picks here: Opus whenever there is one, even if the AAC one has a few more
 *  bits per second; of those the best. Null if there is none. */
export async function quality(videoId) {
  const info = await songInfo(videoId);
  const opus = f => /opus/.test(f.mime_type), plain = f => !f.is_drc; // drc: a copy with levelled loudness
  const audio = (info.streaming_data?.adaptive_formats ?? [])
    .filter(f => f.has_audio && f.audio_sample_rate)
    .sort((a, b) => opus(b) - opus(a) || plain(b) - plain(a) || (b.average_bitrate ?? b.bitrate ?? 0) - (a.average_bitrate ?? a.bitrate ?? 0))[0];
  if (!audio) return null;
  return {
    codec: audio.mime_type ?? '',                       // e.g. 'audio/webm; codecs="opus"'
    bitrate: audio.average_bitrate ?? audio.bitrate ?? 0, // bits per second
    sampleRate: audio.audio_sample_rate ?? 0,            // Hz
    channels: audio.audio_channels ?? 0,
    loudness: info.player_config?.audio_config?.loudness_db ?? null, // dB above the -14 LUFS YouTube plays at
  };
}

/** How loud YouTube's player plays this song, in LUFS: it turns loud songs down to -14 and leaves quiet ones. */
export async function loudness(videoId) {
  const db = (await songInfo(videoId)).player_config?.audio_config?.loudness_db;
  return Number.isFinite(db) ? { lufs: -14 + Math.min(0, db) } : null;
}

/** The words under the video: for official songs, who made it and who owns it. */
export const description = async videoId => (await songInfo(videoId)).basic_info?.short_description ?? '';

export async function radio(videoId) {
  const panel = await (await yt()).music.getUpNext(videoId, true);
  return (panel.contents ?? [])
    .filter(v => v.video_id && v.video_id !== videoId)
    .map(v => normalize({ ...v, item_type: 'song' })).filter(Boolean);
}

/** Other uploads of the same song (music video, lyric video), for when embedding is blocked.
 *  Only uploads about as long as the song: a cover, a compilation or a long live set is not the song. */
export async function alternatives({ id, title, artist, duration }) {
  const res = await (await yt()).search(`${title} ${String(artist).split(',')[0]}`, { type: 'video' });
  const close = v => {
    const s = v.duration?.seconds;
    if (!duration || !s) return true;
    return Math.abs(s - duration) <= Math.max(20, duration * 0.12);
  };
  return (res.videos ?? []).filter(close).map(v => v.video_id ?? v.id).filter(v => v && v !== id).slice(0, 5);
}

export async function album(id) {
  const a = await (await yt()).music.getAlbum(id);
  const thumb = bestThumb(a.header?.thumbnail);
  const artist = names(a.header?.author ? [a.header.author] : a.header?.artists) || text(a.header?.strapline_text_one) || text(a.header?.subtitle);
  return {
    type: 'album', id, title: text(a.header?.title), artist, thumb,
    subtitle: text(a.header?.subtitle),
    tracks: list(a.contents, { thumb, artist, album: text(a.header?.title), albumId: id }).map(t => ({ ...t, thumb: t.thumb || thumb })),
  };
}

export async function playlist(id, max = 500) {
  const client = await yt();
  let p = await client.music.getPlaylist(id);
  const items = [...(p.items ?? p.contents ?? [])];
  while (items.length < max && p.has_continuation) {
    try { p = await p.getContinuation(); items.push(...(p.items ?? p.contents ?? [])); } catch { break; }
  }
  const header = p.header ?? {};
  return {
    type: 'playlist', id,
    title: text(header.title), artist: text(header.author?.name ?? header.subtitle),
    thumb: bestThumb(header.thumbnail),
    tracks: items.map(n => normalize({ ...n, item_type: n.item_type ?? 'song' })).filter(t => t?.type === 'track'),
  };
}

export async function artist(id) {
  const a = await (await yt()).music.getArtist(id);
  const sections = [];
  for (const s of a.sections ?? []) {
    const title = text(s.header?.title ?? s.title);
    const items = list(s.contents);
    if (items.length) sections.push({ title, items });
  }
  return {
    type: 'artist', id, title: text(a.header?.title),
    description: text(a.header?.description).slice(0, 600),
    thumb: bestThumb(a.header?.thumbnail ?? a.header?.foreground_thumbnail),
    sections,
  };
}

export async function home() {
  const h = await (await yt()).music.getHomeFeed();
  return (h.sections ?? [])
    .map(s => ({ title: text(s.header?.title ?? s.title), items: list(s.contents) }))
    .filter(s => s.title && s.items.length);
}

export async function lyricsYT(videoId) {
  try {
    const l = await (await yt()).music.getLyrics(videoId);
    return { plain: text(l?.description), source: text(l?.footer) || 'YouTube Music' };
  } catch {
    return null;
  }
}

/** Find the best YouTube Music song for a title/artist (used by importers). */
export async function match(title, artistName, duration = 0) {
  const res = await search(`${title} ${artistName}`, 'song');
  if (!res.length) return null;
  const norm = s => s.toLowerCase().replace(/\(.*?\)|\[.*?\]|feat\..*|[^\p{L}\p{N} ]/gu, '').trim();
  const t = norm(title);
  const firstArtist = String(artistName ?? '').split(',')[0].toLowerCase().trim();
  const scored = res.slice(0, 6).map(r => {
    const rt = norm(r.title);
    const titleOk = rt === t ? 3 : rt && (rt.includes(t) || t.includes(rt)) ? 2 : 0;
    const artistOk = firstArtist && r.artist.toLowerCase().includes(firstArtist);
    const lengthOk = duration && r.duration && Math.abs(r.duration - duration) < 6;
    // The title has to fit, plus the artist or the length (when we know them): no "closest" wrong song.
    const ok = titleOk && (artistOk || lengthOk || (!firstArtist && !duration));
    return { r, ok, score: titleOk + (artistOk ? 2 : 0) + (lengthOk ? 1 : 0) };
  }).filter(x => x.ok).sort((a, b) => b.score - a.score);
  return scored[0]?.r ?? null;
}

// ---- The user's own account (signed in through lib/browser-login.mjs) --------------------------
/** Ask YouTube itself whether this session is signed in; it answers a dead one with an empty library, not an error. */
async function signedIn(client) {
  const res = await client.actions.execute('/browse', { browseId: 'FEmusic_library_landing', client: 'YTMUSIC' });
  return (res.data?.responseContext?.serviceTrackingParams ?? [])
    .some(s => s.params?.some(p => p.key === 'logged_in' && p.value === '1'));
}
export const cookieWorks = async value =>
  signedIn(await create({ retrieve_player: false, cookie: value }));

export async function libraryFromAccount() {
  const client = await yt();
  if (!cookie) throw new Error(say('Belum masuk ke akun YouTube Music.'));
  const out = { expired: false, liked: [], playlists: [] };
  if (!(await signedIn(client))) return { ...out, expired: true };
  try { out.liked = (await playlist('LM', 1000)).tracks; } catch { /* account may have none */ }
  try {
    const lib = await client.music.getLibrary();
    const pls = lib.contents?.flatMap(s => s.contents ?? []) ?? [];
    out.playlists = list(pls).filter(p => p.type === 'playlist' && p.id !== 'VLLM' && p.id !== 'LM');
  } catch { /* ignore */ }
  return out;
}
