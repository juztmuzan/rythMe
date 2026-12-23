// The Spotify session: no developer app, no Client ID. The user signs in in their own browser
// (browser-login.mjs) and the session cookie (sp_dc) is kept with the other secrets, encrypted. Chromium would
// write it to disk as plain text, so it only gets it in memory. A hidden window
// opens the real web player there; Spotify's own page asks open.spotify.com/api/token for a web access
// token, and that response is read over the DevTools protocol, together with the client headers the page
// sends with its own queries. spotify.mjs asks with the same ones.
import { BrowserWindow, session } from 'electron';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';
import { signInToSpotify } from './browser-login.mjs';

const PARTITION = 'spotify'; // without "persist:" it is never written to disk
const SESSION = ['sp_dc', 'sp_key'];
// Look like desktop Chrome, not Electron: the web player refuses unknown clients.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const TOKEN_RE = /\/(api\/token|get_access_token)\b/;

/** `vault` keeps the session cookies between starts: get() gives the saved list or undefined, set(list) saves it. */
export function createSpotifyAuth(home, vault) {
  const profile = path.join(home, 'spotify-browser');
  const part = () => session.fromPartition(PARTITION);
  const read = async from => (await from.cookies.get({ domain: 'spotify.com' })).filter(c => SESSION.includes(c.name))
    .map(({ name, value, domain, path: p, httpOnly, expirationDate }) => ({ name, value, domain, path: p, httpOnly, expirationDate }));
  /** Save the session as it is now; Spotify may have renewed it. */
  const keep = async () => {
    const now = await read(part());
    if (JSON.stringify(now) !== JSON.stringify(vault.get())) await vault.set(now);
  };

  // Up to 1.2.0 the session was in a partition on disk, as plain text. It moves into the vault once; the folder,
  // in use until the app closes, goes at the next start.
  async function moveOld() {
    const folder = path.join(home, 'Partitions', 'spotify');
    if (!existsSync(folder)) return;
    if (vault.get()) { await rm(folder, { recursive: true, force: true }).catch(e => console.error('old Spotify session not removed', e.message)); return; }
    const old = session.fromPartition('persist:spotify');
    await vault.set(await read(old));
    await old.clearStorageData();
    await old.cookies.flushStore();
  }
  let started = null;
  const start = () => (started ??= (async () => {
    await moveOld();
    for (const c of vault.get() ?? []) {
      if (c.expirationDate > Date.now() / 1000) await part().cookies.set({ ...c, url: 'https://open.spotify.com/', secure: true, sameSite: 'no_restriction' });
    }
  })().catch(e => { started = null; throw e; }));

  let cached = null; // { headers, until, anon }
  let refreshing = null;

  // Open the web player out of sight, let its own JS fetch a token, and read the response body and client headers.
  function capture() {
    return new Promise((resolve, reject) => {
      part().setUserAgent(UA);
      const win = new BrowserWindow({
        show: false,
        webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, backgroundThrottling: false },
      });
      win.webContents.setUserAgent(UA);

      let settled = false;
      let tok = null, client = null, grace = null;
      const ready = () => { cached = { ...tok, headers: { Authorization: `Bearer ${tok.token}`, 'User-Agent': UA, ...client } }; finish(null, cached); };
      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(grace);
        try { dbg.detach(); } catch {}
        if (!win.isDestroyed()) win.destroy();
        err ? reject(err) : resolve(val);
      };

      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.on('closed', () => finish(new Error(say('Tidak bisa menyegarkan sesi Spotify.'))));

      const dbg = win.webContents.debugger;
      try { dbg.attach('1.3'); } catch (e) { finish(e); return; }
      const want = new Set(); // requestIds of token calls awaiting their body
      dbg.on('message', async (_e, method, params) => {
        try {
          if (method === 'Network.requestWillBeSent' && params.request.method === 'POST' && params.request.url.startsWith('https://api-partner.spotify.com/pathfinder/')) {
            const sent = new Map(Object.entries(params.request.headers).map(([k, v]) => [k.toLowerCase(), v]));
            client = Object.fromEntries(['client-token', 'spotify-app-version'].filter(k => sent.get(k)).map(k => [k, sent.get(k)]));
            if (tok) ready();
          } else if (method === 'Network.responseReceived' && TOKEN_RE.test(params.response.url)) want.add(params.requestId);
          else if (method === 'Network.loadingFinished' && want.has(params.requestId)) {
            want.delete(params.requestId);
            const r = await dbg.sendCommand('Network.getResponseBody', { requestId: params.requestId });
            const text = r.base64Encoded ? Buffer.from(r.body, 'base64').toString('utf8') : r.body;
            const j = JSON.parse(text);
            if (!j.accessToken) return;
            tok = {
              token: j.accessToken, anon: !!j.isAnonymous,
              until: (Number(j.accessTokenExpirationTimestampMs) || Date.now() + 3_000_000) - 60_000,
            };
            // The page's first query follows within a second or so; without it the token alone still works.
            if (client || tok.anon) ready(); else grace ??= setTimeout(ready, 6000);
          }
        } catch { /* ignore a body we couldn't read; another token call will come */ }
      });
      // Navigate first: the debugger's Network domain only enables once a navigation is under way
      // (enabling it before any load never resolves). The token request comes later, from the page's script.
      win.loadURL('https://open.spotify.com/').catch(e => finish(e));
      dbg.sendCommand('Network.enable').catch(e => finish(e));

      const timer = setTimeout(() => finish(new Error(say('Tidak bisa menyegarkan sesi Spotify.'))), 30_000);
    });
  }

  return {
    /** Bring back the saved session. Everything below waits for it. */
    start,
    /** True once the user has a Spotify web session (sp_dc cookie) in our partition. */
    async connected() {
      await start();
      const c = await part().cookies.get({ domain: '.spotify.com', name: 'sp_dc' }).catch(() => []);
      return c.length > 0;
    },
    /** Let the user sign in in their browser, then take that session over and check that it works. */
    async login() {
      await start();
      const cookies = await signInToSpotify(profile);
      cached = null;
      await part().clearStorageData();
      for (const c of cookies.filter(c => SESSION.includes(c.name))) {
        await part().cookies.set({
          url: 'https://open.spotify.com/', domain: c.domain, path: c.path, name: c.name, value: c.value,
          secure: true, httpOnly: c.httpOnly, sameSite: 'no_restriction', expirationDate: c.expires > 0 ? c.expires : Date.now() / 1000 + 30 * 86400,
        });
      }
      try { await this.headers(); await keep(); } catch (e) { await this.logout(); throw e; }
    },
    /** The headers that carry the session: a valid web access token, refreshed silently when it expires. */
    async headers() {
      if (cached && !cached.anon && Date.now() < cached.until) return cached.headers;
      await start();
      refreshing ??= capture().then(async t => { await keep().catch(e => console.error('Spotify session not saved', e.message)); return t; }).finally(() => { refreshing = null; });
      const tok = await refreshing;
      if (tok.anon) { cached = null; throw new Error(say('Sesi Spotify berakhir. Hubungkan akunmu lagi.')); }
      return tok.headers;
    },
    /** Drop the cached token so the next call refreshes it (after a 401). */
    invalidate() { cached = null; },
    /** Forget the account: clear cookies and cached token for the partition. */
    async logout() {
      cached = null;
      await start().catch(() => {});
      await part().clearStorageData().catch(() => {});
      await vault.set([]);
    },
  };
}
