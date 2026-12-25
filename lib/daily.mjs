// Work that is due once a day, such as looking for a newer version of a part that YouTube's changes would break.

const HOUR = 3600e3, DAY = 24 * HOUR;

/** `work` returns what to write in the log. When it fails (no internet) the day isn't written down, so the next hour tries again. */
export function daily(key, name, work) {
  let busy = false;
  async function ifDue(store, options) {
    const since = Date.now() - (store.get(key) ?? 0);
    if (busy || (since >= 0 && since < DAY)) return;
    busy = true;
    try {
      const result = await work(options);
      await store.set(key, Date.now());
      console.log(name, result);
    } catch (e) {
      console.warn(`${name} not updated:`, e.message);
    } finally { busy = false; }
  }
  /** The app can stay in the tray for days, so it keeps looking; the first time only once the window is settled. */
  function keep(store) {
    setTimeout(ifDue, 20e3, store);
    setInterval(ifDue, HOUR, store);
  }
  return { ifDue, keep };
}
