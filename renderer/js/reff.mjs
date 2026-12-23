// Finds the chorus in synced lyrics: the block of 3 to 6 lines that comes back
// word for word and covers the most lines. Returns [{ start, end }] in lyric time.
const BRACKETS = /^\s*[(\[（][^()[\]（）]*[)\]）]\s*$/; // a whole line in brackets is a backing vocal
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim();

export function reffSpans(lines) {
  const sung = lines.filter(l => l.text?.trim() && !BRACKETS.test(l.text)), words = sung.map(l => norm(l.text));
  let best = [], size = 0;
  for (let n = 6; n >= 3; n--) {
    const seen = new Map();
    for (let i = 0; i + n <= words.length; i++) {
      const block = words.slice(i, i + n);
      if (block.includes('') || new Set(block).size < 2) continue;
      const key = block.join('\n'), at = seen.get(key) ?? [];
      if (!at.length || i - at.at(-1) >= n) at.push(i);
      seen.set(key, at);
    }
    for (const at of seen.values()) if (at.length > 1 && at.length * n > best.length * size) { best = at; size = n; }
  }
  return best.map(i => {
    const last = sung[i + size - 1], next = sung[i + size]?.time ?? Infinity;
    const end = last.words?.length > 1 ? last.words.at(-1).time + 1.5 : last.time + (next < Infinity ? 8 : 6);
    return { start: sung[i].time, end: Math.min(end, next) };
  });
}
