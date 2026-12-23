// Turns the Indonesian texts in the code into the chosen language. Shared by the window, the main process and the tests.
import { EN } from './en.mjs';

export const LANGS = [['en', 'English'], ['id', 'Indonesia']];

/** say('Teks'), say('{0} lagu', 3) or say`${n} lagu`. In Indonesian the text itself is used. */
export function translator(lang) {
  return (text, ...values) => {
    const key = typeof text === 'string' ? text : text.reduce((s, part, i) => `${s}{${i - 1}}${part}`);
    let out = (lang === 'en' && EN[key]) || key.split('##')[0];
    if (!values.length) return out;
    const forms = out.split('|');
    if (forms.length === 2) out = forms[Number(values.find(v => /^\d+$/.test(v))) === 1 ? 0 : 1];
    return out.replace(/\{(\d)\}/g, (_, i) => values[i] ?? '');
  };
}
