// What runs inside YouTube's player frame for video mode. The function is sent there as text, so it can use nothing from outside itself.

export const QUALITY = /^(auto|tiny|small|medium|large|highres|hd\d{3,4})$/;

/** Looks at the video `id` ('' is whichever this frame holds) and, when `want` is given, asks for that quality first.
 *  Returns null when this frame does not play it, otherwise
 *  { levels: [{ q, label }] best first, now: label, live: whether the picture moves, ratio: width / height,
 *    edge: black at { x, y } of the picture's sides as a share, null while all is dark, light: the colours of its four corners } */
export function look(id, want, light) {
  const p = document.querySelector('#movie_player'), v = document.querySelector('video');
  // Other videos that YouTube offers (at the end, while paused, in full screen) and its round play button; RythMe has its own.
  if (!document.adoptedStyleSheets.length) {
    const s = new CSSStyleSheet();
    s.replaceSync(`creator-endscreen, player-middle-controls, player-fullscreen-controls, ytm-endscreen-video-renderer, .player-controls-background,
      .ytp-ce-element, .html5-endscreen, .ytp-endscreen-content, .ytp-pause-overlay-container, .ytp-pause-overlay, .ytp-cards-teaser, .ytp-cards-button { display: none !important; }`);
    document.adoptedStyleSheets = [s];
  }
  if (!v || !p?.getVideoData || (id && p.getVideoData().video_id !== id)) return null;
  if (want) {
    p.setPlaybackQualityRange?.(want, want);
    setTimeout(() => localStorage.removeItem('yt-player-quality'), 400); // YouTube would keep it for songs whose video nobody sees
  }
  const free = p.getAvailableQualityData?.().filter(d => d.isPlayable !== false && !d.paygatedQualityDetails);
  const out = {
    levels: (free ?? []).filter((d, i, all) => d.quality !== 'auto' && all.findIndex(o => o.quality === d.quality) === i).map(d => ({ q: String(d.quality), label: String(d.qualityLabel) })),
    now: String(p.getPlaybackQualityLabel?.() ?? ''), live: !v.paused && v.readyState > 2, ratio: v.videoWidth / v.videoHeight || 0, edge: null, light: null,
  };
  if (!out.ratio || v.readyState < 2) return out;
  const draw = (w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(v, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  /** How many lines are black from both sides, as a share of all: rows of a tall narrow copy, columns of a flat wide one. */
  const black = (w, h, rows) => {
    const d = draw(w, h), n = rows ? h : w, m = rows ? w : h;
    const dark = i => { for (let j = 0; j < m; j++) { const at = (rows ? i * w + j : j * w + i) * 4; if (d[at] > 14 || d[at + 1] > 14 || d[at + 2] > 14) return false; } return true; };
    let a = 0, b = 0;
    while (a < n && dark(a)) a++;
    if (a === n) return null;
    while (dark(n - 1 - b)) b++;
    return Math.min(a, b) / n; // the bars of a film are equally wide
  };
  try {
    const y = black(96, Math.min(540, v.videoHeight), true), x = y == null ? null : black(Math.min(960, v.videoWidth), 54, false);
    if (y != null) out.edge = { x, y };
    if (light && out.edge) {
      const d = draw(16, 8), sum = new Array(12).fill(0);
      for (let i = 0; i < 128; i++) for (let k = 0; k < 3; k++) sum[((i >> 6) * 2 + (i % 16 >> 3)) * 3 + k] += d[i * 4 + k] / 32;
      out.light = sum;
    }
  } catch { /* a protected video can't be read: it keeps its own shape */ }
  return out;
}
