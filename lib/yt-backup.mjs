// The second way into YouTube, for when youtubei.js can't read it any more: yt-dlp, which other people keep up to
// date and which renews itself (ytdlp.mjs). It reads YouTube's ordinary pages, so songs come as their videos: slower,
// without album names, but playable. The shapes are those of youtube.mjs, which decides when this is asked.
import { say } from './i18n.mjs';
import { fetch } from './net.mjs';
import { fits, heard, LONGEST } from './originals.mjs';

const PAGE = 'https://www.youtube.com/', only = { playlist: 'EgIQAw==', artist: 'EgIQAg==' }; // the filters of its search page

const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const related = (a, b) => !!a && !!b && (a.includes(b) || b.includes(a));
// A list's largest cover is an address yt-dlp guessed (no signature after a "?"), where often only YouTube's grey picture is.
const thumbOf = e => (e.thumbnails ?? []).filter(t => !/\/s_p\/[^?]*$/.test(t.url)).at(-1)?.url ?? '';
const plainName = s => (s ?? '').replace(/\s+-\s+Topic$|\s*VEVO$|\s+Official(\s+(Artist\s+)?Channel)?$/i, '');
const EXTRAS = /\s*[([](?:the\s+)?(?:official|lyrics?|audio|video|music video|visuali[sz]er|m\/?v|hd|hq|4k)\b[^)\]]*[)\]]/gi;

/** One entry as a song. "Queen – Bohemian Rhapsody (Official Video)" on Queen's own channel is Bohemian Rhapsody by Queen. */
export function track(e, { kind = 'song', ...more } = {}) {
  if (!/^[\w-]{11}$/.test(e?.id) || !e.title || /^\[(private|deleted) video\]$/i.test(e.title)) return null;
  const channel = plainName(e.channel ?? e.uploader), [, before, after] = /^(.+?)\s+[-–—]\s+(.+)$/.exec(e.title) ?? [];
  const split = before && related(letters(before), letters(channel)), title = split ? after : e.title;
  return {
    type: 'track', kind, id: e.id, title: title.replace(EXTRAS, '').trim() || title, artist: split ? before : channel, artistId: e.channel_id ?? '',
    album: '', albumId: '', duration: Math.round(e.duration ?? 0), thumb: thumbOf(e), ...more,
  };
}
const tracks = (list, more) => (list.entries ?? []).map(e => { const t = track(e, more); if (t) heard.set(t, e.view_count ?? null); return t; }).filter(Boolean);
/** YouTube mixes parodies and trailers in with the song: the most watched one with all the words, no longer than a song, goes first. */
const songFirst = (query, list) => {
  const best = list.filter(t => t.duration < LONGEST && fits(query, t)).reduce((b, t) => ((heard.get(t) ?? 0) > (heard.get(b) ?? 0) ? t : b), list[0]);
  return best ? [best, ...list.filter(t => t !== best)] : list;
};

/** `read` is the one of ytdlp.mjs. */
export function createBackup(read) {
  const listPage = id => `${PAGE}playlist?list=${encodeURIComponent(id.replace(/^VL/, ''))}`;
  const found = async (words, filter) => (await read(`${PAGE}results?search_query=${encodeURIComponent(words)}&sp=${encodeURIComponent(filter)}`, 20)).entries ?? [];
  const lists = async (words, type = 'playlist') => (await found(words, only.playlist)).filter(e => e.id && e.title)
    .map(e => ({ type, id: e.id, title: e.title, artist: e.channel ?? '', thumb: thumbOf(e) }));
  const albumTitle = a => (a.title ?? '').replace(/^Album - /, '');
  /** YouTube Music's search gives yt-dlp only the ids of albums: each is opened for its name and cover, in two runs. */
  async function albums(query) {
    const pages = ((await read(`https://music.youtube.com/search?q=${encodeURIComponent(query)}#albums`, 10)).entries ?? []).map(e => e.url).filter(u => /\/browse\/MPRE/.test(u));
    const half = Math.ceil(pages.length / 2), parts = [pages.slice(0, half), pages.slice(half)].filter(p => p.length);
    return (await Promise.all(parts.map(p => read(p, 1).catch(() => [])))).flat().filter(a => a.title).map(a => ({
      type: 'album', id: /MPRE[\w-]+/.exec(a.original_url)?.[0] ?? a.id, title: albumTitle(a), artist: plainName(a.entries?.[0]?.channel), year: '', thumb: thumbOf(a) || thumbOf(a.entries?.[0] ?? {}),
    }));
  }
  let last = null; // the sound and the text of one song are asked for one after the other
  const details = id => (last?.id === id ? last : (last = { id, answer: read(`${PAGE}watch?v=${encodeURIComponent(id)}`, 1, { song: true }).catch(e => { last = null; throw e; }) })).answer;
  return {
    async search(query, type = 'song') {
      if (type === 'song' || type === 'video') return songFirst(query, tracks(await read(`ytsearch20:${query}`, 20), { kind: type }));
      if (type === 'artist') {
        return (await found(query, only.artist)).filter(e => /^UC/.test(e.id) && e.title && !/ - Topic$/.test(e.title)) // those have no page to open
          .map(e => ({ type: 'artist', id: e.id, title: plainName(e.title), subtitle: '', thumb: thumbOf(e).replace(/^\/\//, 'https://') }));
      }
      if (type === 'album') {
        const official = await albums(query).catch(() => []);
        return official.length ? official : lists(`${query} album`);
      }
      return type === 'podcast' ? lists(/podcast/i.test(query) ? query : `${query} podcast`, 'podcast') : lists(query);
    },
    /** What YouTube's own search box suggests; Google answers this one without yt-dlp. */
    async suggestions(query) {
      const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(query)}`);
      if (!r.ok) throw new Error(`suggestions ${r.status}`);
      return (await r.json())[1].filter(s => typeof s === 'string').slice(0, 8);
    },
    /** Not the user's own recommendations: playlists of a few kinds, those by YouTube Music itself first. */
    async home() {
      const rows = [[say('Sedang hits'), say('lagu hits saat ini')], [say('Rilis baru'), say('lagu baru rilis')], [say('Bersantai'), say('lagu santai akustik')], [say('Kenangan'), say('lagu nostalgia')]];
      return (await Promise.all(rows.map(async ([title, words]) => ({ title, items: await lists(words).catch(() => []) }))))
        .map(s => ({ ...s, items: s.items.sort((a, b) => (b.artist === 'YouTube Music') - (a.artist === 'YouTube Music')) })).filter(s => s.items.length);
    },
    /** The stream YouTube's player picks is an Opus one: when yt-dlp doesn't get to see any, better no answer than another's numbers. */
    async quality(id) {
      const [best] = ((await details(id)).formats ?? []).filter(f => f.acodec === 'opus' && f.vcodec === 'none' && f.asr && !/drc/.test(f.format_id)).sort((a, b) => (b.abr ?? 0) - (a.abr ?? 0));
      return best ? { codec: `audio/${best.ext}; codecs="opus"`, bitrate: Math.round((best.abr ?? 0) * 1000), sampleRate: best.asr, channels: best.audio_channels ?? 0, loudness: null } : null;
    },
    async description(id) { return (await details(id)).description ?? ''; },
    async radio(id) {
      return tracks(await read(`https://music.youtube.com/watch?v=${encodeURIComponent(id)}&list=RDAMVM${encodeURIComponent(id)}`, 50)).filter(t => t.id !== id);
    },
    async uploads({ title, artist }) {
      return tracks(await read(`ytsearch10:${title} ${String(artist).split(',')[0]}`, 10));
    },
    async playlist(id, max = 500) {
      const p = await read(listPage(id), max);
      return { type: 'playlist', id, title: p.title ?? '', artist: p.channel ?? '', thumb: thumbOf(p), tracks: tracks(p) };
    },
    async album(id) {
      const a = await read(/^MPRE/.test(id) ? `https://music.youtube.com/browse/${encodeURIComponent(id)}` : listPage(id), 200);
      const title = albumTitle(a), songs = tracks(a, { album: title, albumId: id });
      return { type: 'album', id, title, artist: songs[0]?.artist ?? '', thumb: thumbOf(a) || songs[0]?.thumb || '', subtitle: '', tracks: songs };
    },
    async artist(id) {
      const nothing = () => ({}), channel = encodeURIComponent(id);
      // UULP and the rest of the channel's id: the playlist of its most played videos.
      const [popular, releases] = await Promise.all([read(listPage(id.replace(/^UC/, 'UULP')), 20).catch(nothing), read(`${PAGE}channel/${channel}/releases`, 50).catch(nothing)]);
      const title = plainName(releases.channel ?? popular.channel);
      const albums = (releases.entries ?? []).filter(e => e.id && e.title).map(e => ({ type: 'album', id: e.id, title: e.title, artist: title, year: '', thumb: thumbOf(e) }));
      return {
        type: 'artist', id, title, description: (releases.description ?? popular.description ?? '').slice(0, 600), thumb: thumbOf(releases) || thumbOf(popular),
        sections: [{ title: 'Top songs', items: tracks(popular) }, { title: 'Albums', items: albums }].filter(s => s.items.length),
      };
    },
  };
}
