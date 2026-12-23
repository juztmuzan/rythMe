// Photographs the real app for the film: panels as separate layers, lyrics in motion, share cards, whole pages.
//   node promo/capture.mjs <profile with an invented library> <out folder> [steps]
import { readFileSync, writeFileSync } from 'node:fs';
import { open } from './app.mjs';

const [, , profile, OUT, only] = process.argv;
const wants = s => !only || only.split(',').includes(s);
const score = JSON.parse(readFileSync(new URL('score.json', import.meta.url)));
const stamp = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
const lines = Object.values(Object.groupBy(score.words, w => w.line));
const lrc = lines.map(l => `[${stamp(l[0].beat / 2)}]` + l.map(w => `<${stamp(w.beat / 2)}>${w.text}`).join(' ')).join('\n');

const a = await open(profile);
const { ev, shot, size, rate, sleep } = a;
const go = async (page, ms = 1600) => { await ev(`(await import('/js/views.js')).go(${JSON.stringify(page)})`); await sleep(ms); };
const at = t => ev(`window.__from=${t}; window.__since=performance.now()`);
const set = o => ev(`const {setSetting}=await import('/js/state.js'); for(const [k,v] of Object.entries(${JSON.stringify(o)})) setSetting(k,v)`);
const song = title => ev(`const {player}=await import('/js/player.js'),{state,emit}=await import('/js/state.js');
  const i=player.queue.findIndex(t=>t.title===${JSON.stringify(title)}); if(i<0) throw new Error('no song'); player.index=i; emit('track',player.current(),{}); emit('playing',true)`);
/** Shows only these parts, on black or on nothing. */
const isolate = (show, hide = '', black = false) => ev(`document.querySelector('#iso')?.remove(); if(${JSON.stringify(show)}) document.head.append(Object.assign(document.createElement('style'),{id:'iso',textContent:
  ${JSON.stringify(`html,body{background:${black ? '#000' : 'transparent'}!important} body *{visibility:hidden!important} ${show.split(',').map(s => `${s},${s} *`).join(',')}{visibility:visible!important}
  ${hide ? hide.split(',').map(s => `${s},${s} *`).join(',') + '{visibility:hidden!important}' : ''} #toasts{display:none}`)}}))`);

/** Films `clip` from second `from` to `to` of the song: frames with their time, written as they come. */
async function film(name, clip, from, to, { scale = 1, quality = 90, slow = 12, lead = 1.2 } = {}) {
  await rate(1); await at(from - lead); await sleep((lead - .12) * 1000); await rate(1 / slow);
  const list = [], now = () => ev(`return window.__from+(performance.now()-window.__since)/1000`);
  let t = await now(), box = clip;
  while (t < to) {
    const file = `${name}/${String(list.length).padStart(4, '0')}.jpg`;
    box = await shot(`${OUT}/${file}`, { clip: box, quality, scale }); const after = await now();
    list.push([+((t + after) / 2).toFixed(4), file]); t = after;
  }
  await rate(1); writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ box, frames: list }));
  const gaps = list.slice(1).map((x, i) => x[0] - list[i][0]); console.log(name, list.length, 'frames, longest gap', Math.max(...gaps).toFixed(3));
}

try {
  await ev(`const {player}=await import('/js/player.js'),{state,emit}=await import('/js/state.js');
    for(const t of state.localTracks){state.lyricChoice[t.id]='custom';(state.lyricCustom??={})[t.id]=${JSON.stringify(lrc)};}
    window.__from=8; window.__since=performance.now(); player.time=()=>window.__from+(performance.now()-window.__since)/1000; player.playing=true;
    emit('playing',true); (await import('/js/player.js')).setVolume(.8)`);
  await song('Lantern Weather'); await set({ lyricStyle: 'lines', style: 'normal' });
  await ev(`document.head.append(Object.assign(document.createElement('style'),{textContent:'.lyrics *{pointer-events:none!important}'}))`);       // the real pointer may rest over the window

  if (wants('layers')) {
    await size(1600, 900, 2.5); await go('home'); await at(8); await sleep(900);
    await shot(`${OUT}/full.jpg`, { quality: 92 });
    const boxes = {};
    for (const [n, show, hide] of [['side', '#side'], ['view', '#view'], ['np', '#np', '#lyrics'], ['bar', '#bar']]) {
      await isolate(show, hide); await sleep(250); await at(8); boxes[n] = await shot(`${OUT}/${n}.png`, { alpha: true, clip: show });
    }
    boxes.lyrics = await ev(`const r=document.querySelector('#lyrics').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}`);
    boxes.covers = await ev(`return [...document.querySelectorAll('#view img')].map(i=>{const r=i.getBoundingClientRect();return {src:i.src.split('/').pop(),x:r.x,y:r.y,width:r.width,height:r.height}}).filter(r=>r.width>30&&r.y<900)`);
    writeFileSync(`${OUT}/layers.json`, JSON.stringify(boxes, null, 1)); await isolate('');
    writeFileSync(`${OUT}/songs.json`, JSON.stringify(await ev(`const {state}=await import('/js/state.js');return state.localTracks.map(t=>[t.title,t.thumb.split('/').pop()])`)));
  }
  if (wants('lyrics')) {
    await size(1600, 900, 1); await isolate('#lyrics', '', true);
    await film('lines', '#lyrics', 6, 14.7, { scale: 3 });
  }
  if (wants('looks')) {
    await size(1600, 900, 1); await isolate('#lyrics', '', true);
    for (const look of ['chat', 'story', 'type']) { await set({ lyricStyle: look }); await sleep(500); await film(look, '#lyrics', 10, 14.3, { scale: 2, slow: 9 }); }
    await set({ lyricStyle: 'lines' });
  }
  if (wants('ambient')) {
    await size(1600, 900, 1); await ev(`(await import('/js/ambient.js')).ambient(true)`); await sleep(1500);
    let first = true;
    for (const [title, from, to] of [['Lantern Weather', 15.9, 17.2], ['Tidepool', 16.9, 18.2], ['Marigold', 17.9, 19.2], ['Northbound', 18.9, 20.2], ['Afterglow Street', 19.9, 22.2]]) {
      const n = title.split(' ')[0].toLowerCase(); await isolate(''); await at(from); await song(title); await sleep(2200);
      await shot(`${OUT}/amb-${n}.jpg`, { quality: 92, scale: 1.5 });
      if (first) { writeFileSync(`${OUT}/ambient.json`, JSON.stringify(await ev(`const b=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};return {cover:b('.amb-cover'),player:b('.amb-player'),right:b('.amb-right'),clock:b('.amb-clock')}`))); first = false; }
      await isolate('.amb-meta,.amb-seek,.amb-controls'); await sleep(200); await shot(`${OUT}/player-${n}.png`, { alpha: true, clip: '.amb-player', scale: 2.5 });
      await isolate('.amb-right', '', true); await film(`words-${n}`, '.amb-right', from, to, { scale: 1.6, slow: 10 });
      await isolate('.amb-bg', '', true); await film(`back-${n}`, { x: 0, y: 0, width: 1600, height: 900 }, from, to, { scale: .4, slow: 5, quality: 95 });
    }
    await isolate(''); await ev(`(await import('/js/ambient.js')).ambient(false)`); await sleep(600);
  }
  if (wants('sound')) {
    await song('Lantern Weather'); await size(1600, 1900, 2.5); await go('tone', 1800);
    await ev(`const hit=t=>[...document.querySelectorAll('#view button')].find(b=>b.textContent.startsWith(t)); window.__tile=t=>{const r=hit(t).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}}; window.__hit=t=>hit(t).click()`);
    const tiles = {};
    await isolate('#view', '#view .feel-knob,#view .feel-dot'); await sleep(300); await shot(`${OUT}/pad.png`, { alpha: true, clip: { x: 296, y: 729, width: 850, height: 260 }, scale: 1.2 });
    await isolate('#view'); await sleep(300);
    for (const t of ['Bass boost', 'Clear', 'Hushed', 'Concert', 'Orbit', 'Lo-fi', 'Slowed + reverb', 'Speed up', 'Nightcore']) {
      const n = t.split(' ')[0].toLowerCase(), box = tiles[n] = await ev(`return __tile(${JSON.stringify(t)})`);
      await shot(`${OUT}/tile-${n}.png`, { alpha: true, clip: box, scale: 1.4 });
      if (n === 'slowed' || n === 'orbit') { await ev(`__hit(${JSON.stringify(t)})`); await sleep(1300); await shot(`${OUT}/tile-${n}-on.png`, { alpha: true, clip: box, scale: 1.4 }); await shot(`${OUT}/tone-${n}.png`, { alpha: true, clip: '#view' }); await ev(`__hit('Original')`); await sleep(700); }
    }
    writeFileSync(`${OUT}/sound.json`, JSON.stringify({ tiles, pads: await ev(`return [...document.querySelectorAll('#view *')].filter(n=>/pad|dot|knob/.test(n.className?.baseVal??n.className)).slice(0,30).map(n=>{const r=n.getBoundingClientRect();return [String(n.className?.baseVal??n.className),n.tagName,r.x,r.y,r.width,r.height]})`) }, null, 1));
    await isolate('');
  }
  if (wants('pages')) {
    await isolate(''); await ev(`await import('/js/statistik.js')`);
    await size(1600, 900, 1.5);
    for (const [n, page, wait] of [['home', 'home'], ['library', 'library'], ['you', 'you', 2500], ['stats', 'statistik', 7000], ['liked', 'liked'], ['sound', 'tone']]) { await go(page, wait); await at(12); await sleep(500); await shot(`${OUT}/page-${n}.jpg`, { quality: 90 }); }
    await go('home'); await ev(`(await import('/js/streak.js')).openStreak()`); await sleep(2500); await shot(`${OUT}/page-streak.jpg`, { quality: 90 });
  }
  if (wants('cards')) {
    await isolate(''); await size(1600, 900, 3);
    const press = t => ev(`const b=[...document.querySelectorAll('.overlay button')].find(b=>(b.textContent||b.title).trim()===${JSON.stringify(t)}); if(!b) throw new Error('no button '+${JSON.stringify(t)}); b.click()`);
    const shut = async () => { await press('Close').catch(() => ev(`document.querySelector('.overlay button').click()`)); await sleep(700); };
    let k = 0;
    for (const [title, look] of [['Lantern Weather'], ['Tidepool', 1], ['Afterglow Street', 2], ['Northbound', 3], ['Marigold', 4]]) {
      await song(title); await at(29.4); await sleep(500); await ev(`(await import('/js/share.js')).openShare()`); await sleep(1800);
      await press('Look'); await sleep(500);
      const names = await ev(`return [...document.querySelectorAll('.overlay button')].map(b=>b.textContent.trim()).filter(Boolean).join(' | ')`); if (!k) console.log(names);
      if (look) { await ev(`const g=[...document.querySelectorAll('.overlay .tiles-grid button,.overlay [role=radiogroup] button,.overlay [role=radio]')]; window.__looks=g.length; g[${look}]?.click()`); await sleep(1100); }
      await shot(`${OUT}/card-${k++}.jpg`, { quality: 93, clip: '.ed-canvas' }); if (k === 1) await shot(`${OUT}/page-share.jpg`, { quality: 90, scale: .5 }); await shut();
    }
    await song('Lantern Weather'); await ev(`(await import('/js/poster.js')).openPoster()`); await sleep(4500); await shot(`${OUT}/page-poster.jpg`, { quality: 90, scale: .5 });
    for (const [i, style] of ['Concert', 'Bedroom', 'Rain', 'City', 'Dusk'].entries()) { await press(style); await sleep(2600); await shot(`${OUT}/poster-${i}.jpg`, { quality: 93, clip: '.ed-canvas' }); }
  }
} finally { await a.close(); }
