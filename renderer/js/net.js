// Whether the internet can be reached. Windows also says "connected" for a router that has lost its line, so YouTube is asked too:
// at the start, when Windows reports a change, and whenever something from the internet failed. 'net' is emitted when the answer changes.
import { emit } from './state.js';

let reached = navigator.onLine, asking = null, again;
export const offline = () => !reached;

/** Asks now. While there is no internet it keeps asking. */
export function checkNet() {
  return (asking ??= (navigator.onLine ? window.api.app.online() : Promise.resolve(false)).catch(() => false).then(ok => {
    asking = null;
    clearTimeout(again);
    if (!ok) again = setTimeout(checkNet, 10e3);
    if (ok === reached) return;
    reached = ok;
    emit('net', ok);
  }));
}
addEventListener('online', checkNet);
addEventListener('offline', () => setTimeout(checkNet, 1500)); // a moment without a network, while Wi-Fi changes, is not worth a new page
