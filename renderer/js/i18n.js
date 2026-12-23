// The language of this window. It is chosen before the page loads; changing it reloads the page.
import { translator } from './i18n-core.mjs';
import { EN } from './en.mjs';

export const lang = globalThis.window?.api?.lang ?? 'id';
export const say = translator(lang);
/** British English keeps the 24-hour clock and day-month order that the rest of the app uses. */
export const locale = lang === 'en' ? 'en-GB' : 'id-ID';
export const point = lang === 'en' ? '.' : ','; // decimal sign
export const colon = lang === 'en' ? ':' : '.'; // between hours and minutes

/** A text that was saved in the other language ("Playing from ..."), in this one. */
export const relabel = text => (lang === 'en' ? say(text) : Object.keys(EN).find(k => EN[k] === text)?.split('##')[0] ?? text);
