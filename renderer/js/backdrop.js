// The living background of ambient mode: the cover, blurred until only its colours are left, turning
// and swirling. One small WebGL shader; without WebGL the plain gradient behind the canvas stays visible.
import { loadImage } from './ui.js';
import { moves } from './motion.js';
import { fx } from './perf.mjs';

const SIZE = 128, FADE = 1400, FRAME = 1000 / 31;
const SPEED = { flow: 1, calm: 0.35, still: 0 };

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
// The way Apple Music does it: copies of the cover lie over each other, each turning at its own pace, and the
// whole picture is wrung around points that wander. The copies are blurred beforehand (soften), so one pass will do.
const FRAGMENT = `precision highp float;
uniform sampler2D from, to; uniform vec3 tintFrom, tintTo; uniform vec2 size; uniform float mixed, t;
vec2 turn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec2 wring(vec2 p, vec2 at, float reach, float by) { p -= at; float k = max(0., 1. - length(p) / reach); return turn(p, by * k * k) + at; }
vec3 art(vec2 u) { return mix(texture2D(from, u).rgb, texture2D(to, u).rgb, mixed); }
void copy(inout vec3 x, vec2 p, vec2 at, float wide, float a) {
  vec2 u = turn(p - at, a) / wide, e = smoothstep(.5, .3, abs(u));
  x = mix(x, art(u + .5), e.x * e.y * .92);
}
void main() {
  vec2 s = gl_FragCoord.xy / max(size.x, size.y) - .5 * size / max(size.x, size.y), p = s;
  p = wring(p, vec2(.30 * sin(t * .43), .17 * cos(t * .37)), .62, 2.6 * sin(t * .23));
  p = wring(p, vec2(-.34 * cos(t * .31), .20 * sin(t * .47)), .55, -2.3 * cos(t * .19 + 1.));
  vec3 x = art(turn(p, t * .16) * .8 + .5);
  copy(x, p, vec2(-.30, .12) + .12 * vec2(sin(t * .41), cos(t * .33)), .86, -t * .30);
  copy(x, p, vec2(.32, -.10) + .13 * vec2(cos(t * .29), sin(t * .39)), .74, t * .37 + 2.);
  copy(x, p, .24 * vec2(cos(t * .24), .7 * sin(t * .24)), .50, -t * .48 + 4.);
  float l = dot(x, vec3(.2126, .7152, .0722));
  x += mix(tintFrom, tintTo, mixed) * .34 * (1. - smoothstep(0., .22, l)) * (.55 + .45 * sin(p.x * 5. + p.y * 3. + t * .5)); // a black cover still glows
  l = dot(x, vec3(.2126, .7152, .0722));
  x *= .45 * (1. - exp(-l / .45)) / max(l, .001); // never brighter than white text can stand on
  x *= .87 + .13 * sin(p.x * 4. - p.y * 3.4 + t * .6); // light and shade, also for a cover of one colour
  x *= 1. - .55 * dot(s, s);
  x += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.; // hides the steps in dark gradients
  gl_FragColor = vec4(x, 1.);
}`;

/** The colours of a cover as a small soft picture. Without one: a gradient of its two colours. */
function soften(img, [a, b]) {
  const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), g = c.getContext('2d');
  if (img) {
    const cut = Math.min(img.width, img.height), over = SIZE * 0.16;
    g.filter = `blur(${SIZE * 0.06}px) saturate(1.95)`;
    g.drawImage(img, (img.width - cut) / 2, (img.height - cut) / 2, cut, cut, -over, -over, SIZE + 2 * over, SIZE + 2 * over);
  } else {
    const fill = g.createLinearGradient(0, 0, SIZE, SIZE);
    fill.addColorStop(0, a); fill.addColorStop(0.5, '#10131f'); fill.addColorStop(1, b);
    g.fillStyle = fill; g.fillRect(0, 0, SIZE, SIZE);
  }
  return c;
}
/** The glow for dark parts: the cover's colour, never too dark to see. */
const glow = css => { const c = css.match(/\d+/g).slice(0, 3).map(v => v / 255), top = Math.max(...c); return top < .1 ? [.6, .62, .7] : c.map(v => v * Math.max(1, .65 / top)); };

export function backdrop(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) { canvas.hidden = true; return { show() {}, motion() {}, playing() {}, visible() {}, stop() {} }; }
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  const at = name => gl.getUniformLocation(program, name), where = Object.fromEntries(['from', 'to', 'tintFrom', 'tintTo', 'size', 'mixed', 't'].map(n => [n, at(n)]));
  const black = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
  const upload = (tex, source) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  let looks = [0, 1].map(() => { const tex = gl.createTexture(); upload(tex, black); return { tex, tint: [0, 0, 0] }; });
  let raf = 0, pause = 0, last = 0, began = 0, fading = false, t = Math.random() * 60, rate = 0, kind = 'flow', on = true, shown = true, wanted = 0, over = false;

  const goal = () => (moves() && fx.moving && shown ? SPEED[kind] * (on ? 1 : 0.3) : 0);
  const frame = now => {
    raf = 0;
    if (over) return;
    if (now - last < FRAME - 4) { ask(); return; }
    const dt = Math.min(0.1, (now - last) / 1000), mixed = fading ? Math.min(1, (now - began) / FADE) : 1;
    last = now;
    rate += (goal() - rate) * Math.min(1, dt * 1.6); // speeds up and settles down, never jumps
    if (rate < 0.002 && !goal()) rate = 0;
    t += rate * dt;
    // Soft colours need few pixels: half of the screen's own is plenty.
    const w = Math.round(canvas.clientWidth / 2), h = Math.round(canvas.clientHeight / 2);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    looks.forEach((l, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, l.tex); });
    gl.uniform1i(where.from, 0); gl.uniform1i(where.to, 1);
    gl.uniform3fv(where.tintFrom, looks[0].tint); gl.uniform3fv(where.tintTo, looks[1].tint);
    gl.uniform2f(where.size, w, h); gl.uniform1f(where.t, t);
    gl.uniform1f(where.mixed, mixed * mixed * (3 - 2 * mixed));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (mixed === 1) fading = false;
    if (fading || rate || goal()) pause = setTimeout(() => { pause = 0; ask(); }, FRAME - 11); // a still background costs nothing, and between two pictures the page rests
  };
  const ask = () => { if (!raf && !pause && !over) raf = requestAnimationFrame(frame); };
  const again = new ResizeObserver(ask);
  again.observe(canvas);
  canvas.addEventListener('webglcontextlost', () => { over = true; canvas.hidden = true; });

  return {
    /** Moves over to the colours of another cover. */
    async show(url, colors) {
      const turn = ++wanted, img = url ? await loadImage(url).catch(() => null) : null;
      if (over || turn !== wanted) return;
      looks = [looks[1], looks[0]];
      upload(looks[1].tex, soften(img, colors));
      looks[1].tint = glow(colors[0]);
      began = performance.now(); fading = true;
      ask();
    },
    motion(k) { kind = k; ask(); },
    playing(p) { on = p; ask(); },
    /** Hidden, it costs nothing. */
    visible(v) { shown = v; ask(); },
    stop() { over = true; cancelAnimationFrame(raf); clearTimeout(pause); again.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
