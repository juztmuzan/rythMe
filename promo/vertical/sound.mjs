/* Make the two videos to share from the rendered film: one with a song, one silent.
     node promo/vertical/sound.mjs <song file> <second of the song where the drums come in> [rendered film]
   The film has 100 beats a minute; the logo lands on the drums at 5.4 s. The song starts when the button is pressed. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const [, , song, drums, film = path.join(root, 'dist/promo/rythMe-tegak-master.mp4')] = process.argv, out = n => path.join(root, 'dist/promo', n);
if (!song || !(+drums >= 4.8)) { console.log('usage: see the top of this file'); process.exit(1); }
const PRESS = .6, DROP = 5.4, END = 19.8, from = +drums - (DROP - PRESS), long = END - PRESS;
const mix = [
  `[1:a]atrim=${from}:${from + long},asetpts=PTS-STARTPTS,aresample=48000,volume=-2.5dB,afade=t=in:d=0.02,afade=t=out:st=${long - 1.7}:d=1.7:curve=qsin,adelay=${PRESS * 1000}:all=1[song]`,
  `[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=-7dB,adelay=${PRESS * 1000 - 12}:all=1[click]`,
  `[song][click]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.84:level=false,apad,atrim=0:${END}[a]`].join(';');
// Standard video range and a bit rate that phones and social apps take without trouble.
const small = ['-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-maxrate', '11M', '-bufsize', '22M',
  '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const ff = (...args) => { if (spawnSync(path.join(root, 'build/ffmpeg/ffmpeg.exe'), ['-v', 'error', '-y', ...args, '-map_metadata', '-1', '-movflags', '+faststart', target], { stdio: 'inherit' }).status) process.exit(1); console.log(target); };
let target = out('rythMe-tegak-tanpa-suara.mp4'); ff('-i', film, '-an', ...small);
const silent = target; target = out('rythMe-tegak.mp4');
ff('-i', silent, '-i', song, '-i', path.join(here, 'click.ogg'), '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k');
