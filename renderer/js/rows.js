// Rows of the settings pages: an icon tile, a label with a hint, and a control.
import { el, icon, sheet } from './ui.js';

export const group = (caption, ...rows) => [caption ? el('p.set-caption', { textContent: caption }) : null, el('section.surface.settings-group', {}, ...rows)];
export const tileIcon = ic => el('span.set-ic', {}, icon(ic, { size: 18 }));
const words = (label, hint) => el('span', {}, el('strong', { textContent: label }), hint ? el('small', { textContent: hint }) : null);
/** One setting: icon tile, then its control (a toggle or slider already carries its own label). */
export const item = (ic, node) => el('div.set-item', {}, tileIcon(ic), node);
export const rowEl = (ic, label, hint, control) => item(ic, el('div.setting-row', {}, words(label, hint), control));
/** A row that opens something else. */
export function linkRow(ic, label, hint, run, value = '') {
  const val = el('span.set-value', { textContent: value });
  const row = el('button.set-item.set-link', { on: { click: run } }, tileIcon(ic),
    el('span.setting-row', {}, words(label, hint), el('span.set-end', {}, val, icon('chevron-right', { size: 18 }))));
  row.setValue = v => { val.textContent = v; };
  return row;
}
/** Choices with an explanation each: [[value, label, hint]]. The picked one carries a check mark. */
export function choices(options, value, onPick) {
  const list = el('div.list', { attrs: { role: 'radiogroup' } });
  const draw = () => list.replaceChildren(...options.map(([v, label, hint]) => el('button.choice' + (v === value ? '.on' : ''), {
    attrs: { role: 'radio', 'aria-checked': String(v === value) },
    on: { click: () => { value = v; draw(); onPick(v); } },
  }, el('div.choice-main', {}, el('strong', { textContent: label }), hint ? el('small', { textContent: hint }) : null), v === value ? icon('check', { size: 18 }) : null)));
  draw();
  return list;
}
/** A row showing the current choice, which opens a sheet with all of them. `extra` goes below the choices. */
export function pickRow(ic, label, hint, options, value, onPick, extra) {
  const name = v => options.find(o => o[0] === v)?.[1] ?? '';
  const row = linkRow(ic, label, hint, () => {
    const more = el('div'), draw = () => more.replaceChildren(...[extra?.(value, row)].filter(Boolean));
    draw();
    sheet(label, el('div.stack', {}, choices(options, value, v => { value = v; row.setValue(name(v)); onPick(v, row); draw(); }), more));
  }, name(value));
  return row;
}
