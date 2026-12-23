// The language of the main process: tray, dialogs and error texts.
import { translator } from '../renderer/js/i18n-core.mjs';

export let lang = 'id';
let translate = translator(lang);
export const say = (...a) => translate(...a);
export function setLang(value) {
  lang = value === 'en' ? 'en' : 'id';
  translate = translator(lang);
}

/**
 * Which language to start in. `installed` is what the installer wrote ({ lang, stamp }): it counts once per install.
 * A library from before languages existed stays Indonesian; a new one starts in English.
 */
export function startLang({ saved, stamp, installed, hasLibrary }) {
  if (installed && installed.stamp !== stamp) return installed.lang;
  return saved ?? (hasLibrary ? 'id' : 'en');
}
