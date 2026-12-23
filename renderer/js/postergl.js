// The song poster on the graphics card: tilted glass cards that bend and blur what is behind
// them, shadows that fall away from the light, a person standing in front, and a film finish.
// Everything is in scene units (the short side is 1080); y runs down.
const HEAD = `#version 300 es
precision highp float; precision highp int;
`;
const FULL = HEAD + `out vec2 uv; uniform float flip;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p.x * 2. - 1., (p.y * 2. - 1.) * flip, 0., 1.); }`;
// A plate in space: turned by R, seen from distance f, z0 behind or before its own middle.
const PLATE = HEAD + `uniform mat3 R; uniform vec2 center, halfSize, res; uniform float f, z0, grow; out vec2 q;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  q = c * (halfSize + grow);
  vec3 P = R * vec3(q, z0);
  float w = (f - P.z) / f;
  gl_Position = vec4(((center + P.xy / w) / res * 2. - 1.) * w, 0., w);
}`;
const BOX = `float box(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - r; }
`;
const FRAG = {
  copy: `in vec2 uv; out vec4 o; uniform sampler2D tex; uniform float alpha; void main() { o = texture(tex, uv) * alpha; }`,
  blur: `in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 dir; uniform float sigma;
void main() {
  vec4 c = textureLod(tex, uv, 0.); float n = 1.;
  for (int i = 1; i < 24; i += 2) {
    float a = float(i), b = a + 1., wa = exp(-a * a / (2. * sigma * sigma)), wb = exp(-b * b / (2. * sigma * sigma)), w = wa + wb;
    if (w < .002) break;
    vec2 d = dir * (a * wa + b * wb) / w;
    c += (textureLod(tex, uv + d, 0.) + textureLod(tex, uv - d, 0.)) * w; n += 2. * w;
  }
  o = c / n;
}`,
  bright: `in vec2 uv; out vec4 o; uniform sampler2D tex; void main() { vec3 c = texture(tex, uv).rgb; float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(.62, 1., l), 1.); }`,
  // light the lamp throws on the wall behind each card
  pool: `in vec2 uv; out vec4 o; uniform vec2 res; uniform vec4 spots[8]; uniform int count; uniform vec3 color; uniform float amount;
void main() {
  float s = 0.; vec2 p = uv * res;
  for (int i = 0; i < count; i++) { float d = length(p - spots[i].xy) / spots[i].z; s = 1. - (1. - s) * (1. - spots[i].w * exp(-d * d * 2.6)); }
  o = vec4(color * s * amount, 0.);
}`,
  shadow: BOX + `in vec2 q; out vec4 o; uniform vec2 halfSize; uniform float radius, soft, amount; uniform vec3 color;
void main() {
  float d = box(q, halfSize, min(radius + soft * .5, halfSize.x));
  float a = 1. - smoothstep(-soft, soft, d);
  a = a * a * (1.5 - .5 * a) * amount;
  o = vec4(color * a, a);
}`,
  glass: BOX + `in vec2 q; out vec4 o; uniform sampler2D behind; uniform vec2 vp, res, halfSize, light; uniform mat3 R; uniform vec3 tintColor, lamp;
uniform float radius, edge, shade, gloss, tint, milk, rimAmount, px, back;
void main() {
  float d = box(q, halfSize, radius), aa = max(fwidth(d), .0001);
  float cover = 1. - smoothstep(-aa, 0., d);
  if (cover <= 0.) discard;
  vec2 e = vec2(.75, 0.);
  vec2 n = normalize(vec2(box(q + e.xy, halfSize, radius) - box(q - e.xy, halfSize, radius), box(q + e.yx, halfSize, radius) - box(q - e.yx, halfSize, radius)) + 1e-5);
  float band = edge * 1.5 + 8. * px, s = clamp(1. + d / band, 0., 1.), curve = s * s;
  vec2 nS = (R * vec3(n, 0.)).xy;
  // the edge is a lens: it shows what lies further out, colours parted a little
  vec2 at = gl_FragCoord.xy / vp, bend = nS * curve * (edge * 1.5 + 6. * px) / res;
  vec3 c = vec3(textureLod(behind, at + bend * .94, 0.).r, textureLod(behind, at + bend, 0.).g, textureLod(behind, at + bend * 1.06, 0.).b);
  float y = dot(c, vec3(.2126, .7152, .0722));
  c = max(mix(vec3(y), c, 1.25), 0.);
  c = mix(c, tintColor * (.35 + .9 * y), tint * (1. - .55 * curve));
  c *= mix(1., .3, smoothstep(.45, 1., shade));
  float ceiling = mix(.4, .06, shade); // keep white text readable on any ground
  float k = ceiling * (1. - exp(-y / ceiling)) / max(y, .001);
  c *= mix(mix(1., k, .9), 1., curve * .45);
  vec2 L = length(light) > .001 ? normalize(light) : vec2(0., -1.);
  float facing = dot(nS, L), tilt = dot(R[2].xy, light);
  // sheen from the lamp's side, moving with the tilt of the card
  float along = dot(q / halfSize, L) * .5 + .5;
  c = mix(c, vec3(.62, .66, .72), milk);
  c += lamp * gloss * (.17 * smoothstep(.35, 1.25, along + tilt * .9) + .035);
  float streak = dot(q / halfSize.y, normalize(vec2(1., -.55))) - .18 - tilt * 1.6;
  c += lamp * gloss * .07 * smoothstep(.17, .13, abs(streak)) * smoothstep(-.9, .9, along);
  // light caught in the thick edge
  float lit = pow(max(facing, 0.), 1.6) + .42 * pow(max(-facing, 0.), 2.2);
  c += lamp * curve * s * (.1 + .5 * lit) * gloss;
  float line = smoothstep(-2.6 * px - aa, -.6 * px, d);
  c = mix(c, mix(vec3(1.), lamp, .35), line * clamp(.2 + rimAmount * lit * 1.1, 0., .95));
  if (back > 0.) c = mix(c * .82, lamp, .16 + .3 * lit);
  o = vec4(c, 1.) * cover;
}`,
  face: BOX + `in vec2 q; out vec4 o; uniform sampler2D tex; uniform vec2 halfSize; void main() { o = texture(tex, q / halfSize * .5 + .5); }`,
  glint: `in vec2 q; out vec4 o; uniform vec2 halfSize; uniform vec3 color; uniform float amount;
void main() {
  vec2 p = q / halfSize.x; float r = length(p), s = 0.;
  for (int i = 0; i < 3; i++) { float a = float(i) * 1.0471976 + .5235988, len = i == 1 ? 1. : .62; vec2 d = vec2(cos(a), sin(a)); float u = abs(dot(p, d)) / len, v = abs(dot(p, vec2(-d.y, d.x))); s += pow(max(1. - u, 0.), 3.) * .0035 / (.0035 + v * v * 9.) ; }
  s += exp(-r * r * 90.) * 1.6 + exp(-r * r * 12.) * .16;
  o = vec4(color * s * amount * smoothstep(1., .7, r), 0.);
}`,
  film: `in vec2 uv; out vec4 o; uniform sampler2D tex, glow; uniform vec2 res, light; uniform vec3 temp, lamp; uniform float key, vignette, contrast, lift, gain, sat, bloom, flare, grain, seed;
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float hash(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
void main() {
  vec2 p = uv * 2. - 1.; float shortSide = min(res.x, res.y);
  vec3 c = lin(texture(tex, uv).rgb);
  c *= temp * exp2(key * dot(p, light) * .8 + key * .1 - 1.7 * vignette * dot(p, p) * .5);
  c += lin(texture(glow, uv).rgb) * lamp * bloom * 1.5;
  if (flare > 0.) {
    vec2 lp = light * .92, m = vec2(res.x / shortSide, res.y / shortSide); vec3 f = vec3(0.);
    vec2 d = (p - lp) * m; float r = length(d);
    f += lamp * (.26 * exp(-r * r * 1.7) + .4 * exp(-r * r * 20.) + .2 * exp(-abs(d.y) * 26.) * exp(-abs(d.x) * 1.1));
    for (int i = 0; i < 5; i++) {
      float k = float(i), at = -.35 - k * .42, size = .06 + .05 * mod(k * 2.7, 2.3);
      float g = length((p - lp * at) * m) / size;
      vec3 hue = .5 + .5 * cos(vec3(0., 2.1, 4.2) + k * 1.7);
      f += mix(lamp, hue, .55) * .06 * smoothstep(1., .86, g) * (.35 + .65 * smoothstep(.2, 1., g));
    }
    c += f * flare;
  }
  c = pow(max(c, 0.), vec3(1. / 2.2));
  c = min(c, 1.); vec3 a = pow(c, vec3(contrast)), b = pow(1. - c, vec3(contrast)); c = a / max(a + b, 1e-4);
  c = lift + c * (gain - lift);
  float y = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(y), c, sat);
  vec2 g = floor(uv * res / max(1., shortSide / 1080.));
  float n = hash(g + seed) + hash(g + seed + 71.7) - 1.;
  c += n * (grain * .2 * (1. - .6 * abs(2. * y - 1.)) + 1. / 255.);
  o = vec4(clamp(c, 0., 1.), 1.);
}`,
};

const rad = d => d * Math.PI / 180;
/** Turned first in its own plane, then tipped, then swung. Column order, for the shaders. */
export function turn(roll, pitch, yaw) {
  const [a, b, c] = [rad(roll), rad(pitch), rad(yaw)], [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  // Ry(yaw) * Rx(pitch) * Rz(roll)
  return [cc * ca + sc * sb * sa, cb * sa, -sc * ca + cc * sb * sa, -cc * sa + sc * sb * ca, cb * ca, sc * sa + cc * sb * ca, sc * cb, -sb, cc * cb];
}
export const CARD = { w: 480, h: 720, r: 50.6 };
export const FAR = 2546; // a 50 mm lens over a 1080 x 1920 picture
/** Where a point of a card (from its middle, in scene units) lands on the picture. */
export function project(card, x, y, z = 0, R = turn(card.roll, card.pitch, card.yaw)) {
  const X = R[0] * x + R[3] * y + R[6] * z, Y = R[1] * x + R[4] * y + R[7] * z, Z = R[2] * x + R[5] * y + R[8] * z, w = (FAR - Z) / FAR;
  return [card.x + X / w, card.y + Y / w];
}
export const corners = c => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => project(c, a * c.w / 2, b * c.w * .75));

/** One picture or preview. render(scene) draws it; see poster.js for what a scene holds. */
export class PosterGL {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL');
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.programs = {}; this.targets = new Map(); this.textures = new Map();
    for (const [name, frag] of Object.entries(FRAG)) this.programs[name] = this.#program(/\bin vec2 q\b/.test(frag) ? PLATE : FULL, HEAD + frag);
  }
  get lost() { return this.gl.isContextLost(); }
  #program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u[name] = [gl.getUniformLocation(p, a.name), a.type]; }
    return { p, u };
  }
  #texture(w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  /** A picture to draw into, kept until its size changes. */
  #target(name, w, h) {
    const gl = this.gl; w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    let t = this.targets.get(name);
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    t = { w, h, tex: this.#texture(w, h), fb: gl.createFramebuffer() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    this.targets.set(name, t);
    return t;
  }
  /** Upload a canvas; again only when `version` changed. Smaller copies keep tilted cards smooth. */
  #image(name, source, version, mips = false) {
    const gl = this.gl;
    let t = this.textures.get(name);
    if (!t) { t = { tex: this.#texture(), version: null }; this.textures.set(name, t); }
    if (t.version !== version || t.source !== source) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (mips) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
      t.version = version; t.source = source;
    }
    return t.tex;
  }
  #draw(name, target, uniforms, plate = false) {
    const gl = this.gl, { p, u } = this.programs[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fb ?? null);
    gl.viewport(0, 0, target?.w ?? this.canvas.width, target?.h ?? this.canvas.height);
    let unit = 0;
    for (const [k, v] of Object.entries(plate ? uniforms : { flip: target ? 1 : -1, ...uniforms })) {
      const at = u[k]; if (!at) continue;
      const [loc, type] = at;
      if (type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(loc, unit++); }
      else if (type === gl.FLOAT) gl.uniform1f(loc, v); else if (type === gl.INT) gl.uniform1i(loc, v);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(loc, v);
      else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(loc, false, v);
    }
    gl.activeTexture(gl.TEXTURE0);
    if (plate) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); else gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  #blend(mode) { const gl = this.gl; if (!mode) { gl.disable(gl.BLEND); return; } gl.enable(gl.BLEND); if (mode === 'screen') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  /** Soft copy of a picture; sigma in its own pixels. */
  #soft(from, sigma, name, first = 'copy') {
    this.#blend(null);
    let level = 1, cur = from, w = from.w, h = from.h;
    while (sigma / 2 ** level > 3.2 && level < 5) level++;
    for (let i = 1; i <= level; i++) { const t = this.#target(`${name}${i}`, w / 2 ** i, h / 2 ** i); this.#draw(i === 1 ? first : 'copy', t, { tex: cur.tex, alpha: 1 }); cur = t; }
    const s = Math.max(.35, sigma / 2 ** level), other = this.#target(`${name}${level}b`, cur.w, cur.h);
    this.#draw('blur', other, { tex: cur.tex, dir: [1 / cur.w, 0], sigma: s });
    this.#draw('blur', cur, { tex: other.tex, dir: [0, 1 / cur.h], sigma: s });
    return cur;
  }

  /** scene: { W, H (scene units), scale, ground, person, over (canvases with a version), cards, light, glass, film, glints, seed } */
  render(sc) {
    const gl = this.gl, { W, H, scale } = sc, cw = Math.round(W * scale), ch = Math.round(H * scale);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    const res = [W, H], scene = this.#target('scene', cw, ch), L = sc.light, G = sc.glass, f3 = c => c.map(v => v / 255);
    const lamp = f3(L.lamp), dir = [L.x, L.y];
    this.#blend(null);
    this.#draw('copy', scene, { tex: this.#image('ground', sc.ground.canvas, sc.ground.version), alpha: 1 });
    if (L.pool > 0 && sc.cards.length) {
      const spots = new Float32Array(32);
      sc.cards.forEach((c, i) => spots.set([c.x, c.y, c.elev * 2 + Math.hypot(c.w, c.w * 1.5) / 2 * 1.35, .5], i * 4));
      this.#blend('screen'); this.#draw('pool', scene, { res, spots, count: sc.cards.length, color: lamp, amount: L.pool });
    }
    const lift = rad(90 - Math.min(1, Math.hypot(L.x, L.y)) * 75), az = Math.atan2(L.y, L.x), wide = Math.tan(rad(113.2 ** L.spread * .53 / 2) );
    const card = c => {
      const half = [c.w / 2, c.w * .75], k = c.w / CARD.w, R = turn(c.roll, c.pitch, c.yaw), plate = { R, halfSize: half, res, f: FAR, z0: 0, grow: 0, center: [c.x, c.y] }, radius = CARD.r * k;
      const away = Math.min(c.elev / Math.tan(lift), c.elev * 1.15), off = [-Math.cos(az) * away, -Math.sin(az) * away], soft = c.elev * wide * 2.4 + 22 * k;
      const behind = this.#soft(scene, (2 + G.haze * 46) * scale, 'g'); // before its own shadow, so the glass stays clear
      this.#blend('over');
      this.#draw('shadow', scene, { ...plate, center: [c.x + off[0], c.y + off[1]], grow: soft + 4, radius, soft, amount: Math.min(.85, L.depth * 1.1), color: f3(c.shadow) }, true);
      this.#draw('shadow', scene, { ...plate, center: [c.x + off[0] * .18, c.y + off[1] * .18 + 4], grow: 40, radius, soft: 26, amount: L.depth * .5, color: f3(c.shadow) }, true);
      const look = { behind: behind.tex, vp: [cw, ch], light: dir, tintColor: f3(c.tint), lamp, radius, edge: G.edge * k * 1.35, shade: G.shade, gloss: G.gloss, tint: G.tint, milk: G.milk ?? 0, rimAmount: .35 + L.rim * .65, px: Math.max(1 / scale, k), back: 0 };
      this.#blend('over');
      this.#draw('glass', scene, { ...plate, ...look, z0: -Math.max(6, G.edge * 1.1) * k, back: 1 }, true);
      this.#draw('glass', scene, { ...plate, ...look }, true);
      this.#draw('face', scene, { ...plate, tex: this.#image('face' + c.key, c.face.canvas, c.face.version, true) }, true);
    };
    const order = [...sc.cards].sort((a, b) => a.elev - b.elev), front = sc.person ? order.filter(c => c.over) : [];
    order.filter(c => !front.includes(c)).forEach(card);
    if (sc.person) { this.#blend('over'); this.#draw('copy', scene, { tex: this.#image('person', sc.person.canvas, sc.person.version), alpha: 1 }); }
    front.forEach(card);
    this.#blend('over');
    if (sc.over) this.#draw('copy', scene, { tex: this.#image('over', sc.over.canvas, sc.over.version), alpha: 1 });
    this.#blend('screen');
    for (const s of sc.glints) this.#draw('glint', scene, { R: turn(s.roll ?? 0, 0, 0), center: [s.x, s.y], halfSize: [s.size, s.size], res, f: FAR, z0: 0, grow: 0, color: lamp.map(v => .55 + v * .45), amount: s.amount }, true);
    const F = sc.film, glow = this.#soft(scene, 26 * scale, 'b', 'bright');
    this.#blend(null);
    this.#draw('film', null, { tex: scene.tex, glow: glow.tex, res: [cw, ch], light: dir, temp: F.temp, lamp, key: L.key, vignette: F.vignette, contrast: F.contrast, lift: F.lift, gain: F.gain, sat: F.sat, bloom: F.bloom, flare: F.flare, grain: F.grain, seed: sc.seed ?? 0 });
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
