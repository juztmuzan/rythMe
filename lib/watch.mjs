// Tells whether another app is making sound, and whether another app fills the screen. Windows only
// answers that through its own interfaces, so a small hidden helper asks, and only while it is needed.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// PowerShell can't look inside the installed app's package, so the script lies next to it (asarUnpack).
const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'watch.ps1').replace('app.asar', 'app.asar.unpacked');
const LOUD = 0.004;       // peak level that counts as sound
const HEAR = 1200, HUSH = 4000, SCREEN = 600; // ms a change must last: a ping is not a video, a pause in speech not its end

export function createWatch({ ownPids, onChange, now = Date.now }) {
  let child = null, want = {}, rest = '';
  const seen = { sound: [false, 0], screen: [false, 0] }; // told value, when the opposite was first seen
  const settle = (key, value, wait) => {
    const s = seen[key];
    if (value === s[0]) { s[1] = 0; return false; }
    if (!s[1]) s[1] = now();
    if (now() - s[1] < wait) return false;
    s[0] = value; s[1] = 0;
    return true;
  };
  /** One line from the helper: "<foreground pid> <1 when it fills the screen> <pid:peak> <pid:peak> ..." */
  function line(text) {
    const [front, full, ...peaks] = text.trim().split(/\s+/), own = new Set(ownPids().map(String));
    const sound = !!want.sound && peaks.some(p => { const [pid, v] = p.split(':'); return pid !== '0' && !own.has(pid) && Number(v) > LOUD; });
    const screen = !!want.screen && full === '1' && !own.has(front);
    const a = settle('sound', sound, sound ? HEAR : HUSH), b = settle('screen', screen, SCREEN);
    if (a || b) onChange({ sound: seen.sound[0], screen: seen.screen[0] });
  }
  function start() {
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const me = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); lines.forEach(line); });
    child.on('error', e => console.error('watch', e.message));
    child.on('exit', () => { if (child === me) child = null; });
  }
  return {
    line,
    set(next) {
      want = next;
      if ((want.sound || want.screen) && !child && process.platform === 'win32') start();
      if (!want.sound && !want.screen && child) { child.kill(); child = null; rest = ''; }
      const drop = ['sound', 'screen'].filter(k => !want[k] && seen[k][0]);
      for (const k of drop) seen[k] = [false, 0];
      if (drop.length) onChange({ sound: seen.sound[0], screen: seen.screen[0] });
    },
  };
}
