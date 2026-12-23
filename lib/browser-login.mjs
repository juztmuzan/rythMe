// Sign in to YouTube Music or Spotify with the PC's real Chrome or Edge. Google refuses sign-in inside
// an app window (also behind Spotify's "Continue with Google") and Windows then keeps asking for a
// passkey, so the user signs in in their own browser, in a temporary profile that belongs to rythMe.
// Nothing watches or controls that window. Once the user closes it, the same browser is started
// once more, hidden, to hand over that site's cookies from the profile; then the profile is deleted.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

export function findBrowser(env = process.env) {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  return ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
    .flatMap(exe => roots.map(r => path.join(r, exe))).find(p => existsSync(p));
}

const flags = profile => [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-mode'];

/** Open a normal browser window and wait until the user closes it. */
export function browse(exe, profile, url) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, [...flags(profile), '--new-window', url], { stdio: 'ignore' });
    p.once('error', reject);
    p.once('exit', () => resolve());
  });
}

/** The cookies a closed profile holds for these domains. */
export function readCookies(exe, profile, domains) {
  return new Promise((resolve, reject) => {
    // The pipe is private to this process; a debugging port would be open to every program on the PC.
    const p = spawn(exe, [...flags(profile), '--headless=new', '--remote-debugging-pipe', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    let result;
    const timer = setTimeout(() => p.kill(), 20_000);
    p.once('error', e => { clearTimeout(timer); reject(e); });
    // Settle on exit, so the profile is no longer in use.
    p.once('exit', () => { clearTimeout(timer); result == null ? reject(new Error(say('Sesi dari browser tidak bisa dibaca.'))) : resolve(result); });
    const send = msg => p.stdio[3].write(JSON.stringify(msg) + '\0');
    p.stdio[3].on('error', () => {}); // the browser went away; 'exit' reports it
    p.stdio[4].on('error', () => {});
    let buf = '';
    p.stdio[4].setEncoding('utf8').on('data', chunk => {
      buf += chunk;
      const parts = buf.split('\0');
      buf = parts.pop();
      for (const m of parts.map(s => JSON.parse(s))) {
        if (m.id !== 1) continue;
        result = (m.result?.cookies ?? []).filter(c => domains.includes(c.domain));
        send({ id: 2, method: 'Browser.close' });
      }
    });
    send({ id: 1, method: 'Storage.getCookies' });
  });
}

const running = new Map(); // profile -> the sign-in going on there
/** Resolves with the site's cookies once the user has signed in and closed the window. */
function signIn(profile, { url, domains, proof, notYet }) {
  if (!running.has(profile)) {
    running.set(profile, (async () => {
      const exe = findBrowser();
      if (!exe) throw new Error(say('Chrome atau Edge tidak ditemukan di PC ini.'));
      const clean = () => rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      await clean(); // left over if the app was closed during a sign-in
      try {
        await browse(exe, profile, url);
        const cookies = await readCookies(exe, profile, domains);
        if (!cookies.some(c => c.name === proof)) throw new Error(notYet);
        return cookies;
      } finally {
        await clean().catch(e => console.error('browser profile not removed', e.message));
      }
    })().finally(() => running.delete(profile)));
  }
  return running.get(profile);
}

/** The YouTube session, as a Cookie header. */
export async function signInToYouTube(profile) {
  const cookies = await signIn(profile, {
    url: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent('https://music.youtube.com/'),
    domains: ['.youtube.com', 'music.youtube.com'], proof: 'SAPISID',
    notYet: say('Kamu belum masuk. Coba lagi, dan tutup jendela browsernya setelah YouTube Music terbuka.'),
  });
  return cookies.map(c => `${c.name}=${c.value}`).join('; ');
}

/** The Spotify session cookies. */
export const signInToSpotify = profile => signIn(profile, {
  url: 'https://accounts.spotify.com/login?continue=' + encodeURIComponent('https://open.spotify.com/'),
  domains: ['.spotify.com'], proof: 'sp_dc',
  notYet: say('Kamu belum masuk. Coba lagi, dan tutup jendela browsernya setelah Spotify terbuka.'),
});
