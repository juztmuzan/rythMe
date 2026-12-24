/** Pictures kept in memory, up to `limit` bytes; the ones not asked for longest go first. */
export function createImageCache(limit) {
  const kept = new Map(); // url -> { type, body }, least recently used first
  let size = 0;
  const drop = url => { size -= kept.get(url)?.body.length ?? 0; kept.delete(url); };
  return {
    get(url) {
      const hit = kept.get(url);
      if (hit) { kept.delete(url); kept.set(url, hit); }
      return hit;
    },
    set(url, picture) {
      drop(url);
      kept.set(url, picture);
      size += picture.body.length;
      while (size > limit) drop(kept.keys().next().value);
    },
    size: () => size,
  };
}
