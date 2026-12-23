// A small film renderer on WebGL2. Every frame is the sum of many samples, each with its own moment inside the shutter,
// its own point on the lens and its own place inside the pixel: motion blur, depth of field and clean edges all come
// from that one sum. Layers are composited the way the app's CSS does it; the sum, the bloom and the exposure are linear.
const fs = require('fs'), path = require('path');

const V = `#version 300 es
precision highp float; layout(location=0) in vec2 a; uniform mat4 uVP, uM; uniform vec2 uHalf; uniform float uPad;
out vec2 vP; out vec4 vC; void main(){ vP = a*(uHalf+uPad); vC = uVP*uM*vec4(vP,0,1); gl_Position = vC; }`;
const HEAD = `#version 300 es
precision highp float; in vec2 vP; in vec4 vC; out vec4 o; uniform vec2 uHalf, uRes; uniform vec3 uLens; uniform float uRad, uAlpha; uniform vec4 uWipe;
// How far, in pixels, one lens sample must be smeared so that the samples join up; and in the units of the plane.
float smear(){ return uLens.x*abs(1./uLens.y-1./max(vC.w,.01))*uLens.z; }
float box(vec2 p, vec2 h, float r){ vec2 q=abs(p)-h+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }
float wipe(){ if(uWipe.z<0.) return 1.; vec2 p=vC.xy/vC.w*vec2(uRes.x/uRes.y,1.); return smoothstep(uWipe.z+uWipe.w, uWipe.z-uWipe.w, length(p-uWipe.xy)); }
`;
const QUAD = HEAD + `uniform sampler2D uTex, uBack; uniform float uHas, uGain, uFill, uLum, uGlass, uSheen, uEdge; uniform vec4 uUV, uColor, uRim; 
void main(){
  float s=smear(); vec2 px=vec2(length(vec2(dFdx(vP.x),dFdy(vP.x))),length(vec2(dFdx(vP.y),dFdy(vP.y)))); float px1=max(px.x,px.y);
  float d=box(vP,uHalf,uRad), w=px1*(.75+s), m=smoothstep(w,-w,d);
  vec2 n=vP/uHalf*vec2(.5,-.5)+.5, uv=mix(uUV.xy,uUV.zw,n);
  vec4 c=uColor;
  if(uHas>.5){ vec2 T=vec2(textureSize(uTex,0)), gx=dFdx(uv)*T, gy=dFdy(uv)*T; float l=max(0.,.5*log2(max(dot(gx,gx),dot(gy,gy)))-.35);
    vec4 x=textureLod(uTex,uv,l+log2(1.+s*1.1)); if(uLum>.5) x=vec4(x.rgb,max(x.r,max(x.g,x.b))); c=x*vec4(uColor.rgb,1.)*uColor.a; }
  if(uFill>=0.){ float f=smoothstep(uFill+.05,uFill-.05,n.x*1.1-.05); c*=mix(.2,1.,f); c.rgb*=1.+.9*exp(-pow((n.x*1.1-.05-uFill)*9.,2.))*step(.001,uFill)*step(uFill,.999); }
  c.rgb*=uGain;
  if(uGlass>0.){ vec2 q=vC.xy/vC.w*.5+.5; float e=smoothstep(-.34,0.,d); vec2 dir=normalize(vP/uHalf+1e-4); 
    vec3 b=textureLod(uBack,q-dir*e*e*.035,2.6+s*.1).rgb*.55+textureLod(uBack,q-dir*e*e*.02,4.2).rgb*.55; float a=uGlass*(1.-c.a); c.rgb+=b*a*(1.+.35*e); c.a+=a; }
  if(uRim.a>0.){ float r=exp(-pow((d+uEdge)/(uEdge+px1*(.6+s)),2.)*1.4); float lit=.45+.55*smoothstep(-1.,1.,vP.y/uHalf.y*.8+vP.x/uHalf.x*.35); c.rgb+=uRim.rgb*uRim.a*r*lit; }
  if(uSheen>-1.){ float k=(n.x*.8+n.y*.35)-uSheen; c.rgb+=vec3(1.,.97,.95)*(exp(-k*k*260.)*.16+exp(-k*k*28.)*.07)*max(c.a,.25); }
  o=c*m*uAlpha*wipe();
}`;
const RING = HEAD + `uniform vec4 uS[4]; uniform vec4 uAt; uniform vec4 uFillC; uniform float uW, uGlow, uGain, uHead, uHeadW, uArc, uBase; 
void main(){
  float s=smear(), d=box(vP,uHalf,uRad); vec2 px=vec2(length(vec2(dFdx(vP.x),dFdy(vP.x))),length(vec2(dFdx(vP.y),dFdy(vP.y)))); float p1=max(px.x,px.y), aa=p1*(.75+s);
  float y=clamp(.5-vP.y/uHalf.y*.5,0.,1.); vec4 c=y<uAt.y?mix(uS[0],uS[1],y/uAt.y):y<uAt.z?mix(uS[1],uS[2],(y-uAt.y)/(uAt.z-uAt.y)):mix(uS[2],uS[3],(y-uAt.z)/(1.-uAt.z));
  // Where along the outline this is: 0 at the top, going round to 1.
  vec2 q=vP; q.y-=clamp(q.y,-(uHalf.y-min(uHalf.x,uHalf.y)),uHalf.y-min(uHalf.x,uHalf.y))*.85; q.x-=clamp(q.x,-(uHalf.x-min(uHalf.x,uHalf.y)),uHalf.x-min(uHalf.x,uHalf.y))*.85;
  float a=fract(atan(q.x,q.y)/6.2831853+1.), far=abs(a-.5)*2.; // far: 1 at the top, 0 at the bottom
  float on=smoothstep(1.-uArc-.03,1.-uArc+.03,far+(uArc>=1.?1.:0.)); 
  float h=abs(fract(a-uHead+.5)-.5), head=exp(-pow(h/uHeadW,2.)); float e=(uBase+head*1.5)*on;
  float core=smoothstep(aa,-aa,abs(d+uW*.5)-uW*.5), g=exp(-abs(d+uW*.5)/(uGlow*.32))*.30+exp(-abs(d+uW*.5)/uGlow)*.12; float edge=smoothstep(uGlow*4.2,uGlow*2.,d);
  float in0=smoothstep(aa,-aa,d); vec4 f=uFillC*in0; vec3 L=c.rgb*c.a*uGain*e;
  vec3 hot=mix(L,vec3(max(L.r,max(L.g,L.b))),clamp(head*.35,0.,.4));
  o=vec4(f.rgb*(1.-core)+hot*(core*1.15+g*edge), max(f.a,core*min(1.,e)))*uAlpha*wipe();
}`;
const LINE_V = `#version 300 es
precision highp float; layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec4 col; layout(location=3) in float side; uniform mat4 uVP; uniform float uWide; uniform vec2 uRes;
out vec4 vK; out float vS; void main(){ vec4 p=uVP*vec4(a,1), q=uVP*vec4(b,1); vec2 A=vec2(uRes.x/uRes.y,1.); vec2 d=normalize((q.xy/q.w-p.xy/p.w)*A+1e-6); p.xy+=vec2(-d.y,d.x)*side*uWide/A; gl_Position=p; vK=col; vS=side; }`;
const LINE_F = `#version 300 es
precision highp float; in vec4 vK; in float vS; uniform float uCore; out vec4 o; void main(){ float x=abs(vS); float g=exp(-x*x*9.)*.22+exp(-x*5.)*.12*(1.-x); o=vec4(vK.rgb*vK.a*(smoothstep(uCore*1.6,uCore*.4,x)*1.2+g),0.); }`;
const DUST_V = `#version 300 es
precision highp float; layout(location=0) in vec3 a; layout(location=1) in float r; uniform mat4 uVP; uniform vec3 uLens; uniform vec2 uRes; uniform float uSize; out float vA; void main(){ vec4 p=uVP*vec4(a,1); gl_Position=p; float s=uSize*(.4+r)*uRes.y*.02/max(p.w,.1), c=uLens.x*abs(1./uLens.y-1./max(p.w,.1))*uLens.z*1.6; gl_PointSize=clamp(s+c,1.,90.); vA=(s*s)/((s+c)*(s+c))*smoothstep(.2,1.5,p.w)*(.3+.7*r); }`;
const DUST_F = `#version 300 es
precision highp float; in float vA; uniform vec4 uColor; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(uColor.rgb*uColor.a*vA*smoothstep(1.,.3,d),0.); }`;
const FULL = `#version 300 es
precision highp float; layout(location=0) in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0,1); }`;
const BACK = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform vec3 uA,uB,uC,uBase; uniform vec2 uRes,uShift; uniform float uT,uPower,uBeat; uniform vec4 uWipe;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
void main(){ vec2 p=(uv*2.-1.)*vec2(uRes.x/uRes.y,1.)+uShift; vec2 w=vec2(n(p*.7+uT*.11),n(p*.7+7.-uT*.09))*1.5-.75; p+=w*.8;
  float a=exp(-dot(p-vec2(-1.25,.35+.2*sin(uT*.4)),p-vec2(-1.25,.35))*.75), b=exp(-dot(p-vec2(1.3,-.2),p-vec2(1.3,-.2+.2*cos(uT*.35)))*.7), c=exp(-dot(p-vec2(.1*sin(uT*.3),-1.1),p-vec2(0.,-1.1))*.9);
  vec3 k=uBase+(uA*a+uB*b+uC*c)*uPower*(1.+.25*uBeat)*(.72+.4*n(p*1.6-uT*.07));
  float m=1.; if(uWipe.z>=0.){ vec2 q=(uv*2.-1.)*vec2(uRes.x/uRes.y,1.); m=smoothstep(uWipe.z+uWipe.w,uWipe.z-uWipe.w,length(q-uWipe.xy)); } o=vec4(k,1.)*m; }`;
const ADD = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform float uK; out vec4 o; void main(){ o=vec4(pow(max(texture(uTex,uv).rgb,0.),vec3(2.2))*uK,1.); }`;
const DOWN = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uPx; uniform float uKnee; out vec4 o; vec3 g(vec2 d){ return texture(uTex,uv+d*uPx).rgb; }
void main(){ vec3 c=g(vec2(0))*.25+(g(vec2(1,1))+g(vec2(-1,1))+g(vec2(1,-1))+g(vec2(-1,-1)))*.125+(g(vec2(2,0))+g(vec2(-2,0))+g(vec2(0,2))+g(vec2(0,-2)))*.0625;
  if(uKnee>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uKnee*.55,uKnee*1.7,l); c=min(c,vec3(14.)); } o=vec4(c,1.); }`;
const UP = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uPx; uniform float uK; out vec4 o; void main(){ vec3 c=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; c+=texture(uTex,uv+vec2(x,y)*uPx).rgb*w; } o=vec4(c*uK,1.); }`;
const STREAK = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex; uniform vec2 uPx; out vec4 o; void main(){ vec3 c=vec3(0); float s=0.; for(int i=-28;i<=28;i++){ float w=exp(-abs(float(i))/7.); for(int j=-1;j<=1;j++){ float q=w*(j==0?.5:.25); c+=texture(uTex,uv+vec2(float(i)*uPx.x*2.2,float(j)*uPx.y*.9)).rgb*q; s+=q; } } o=vec4(c/s,1.); }`;
const FINAL = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uTex,uBloom,uStreak; uniform float uBloomK,uStreakK,uFade,uFlash,uSeed,uVig,uCA; uniform vec2 uRes; out vec4 o;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031+uSeed); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec2 v=vec2(uv.x,1.-uv.y), c=v-.5; float r=dot(c,c); vec2 k=c*r*uCA;
  vec3 x=vec3(texture(uTex,v+k).r,texture(uTex,v).g,texture(uTex,v-k).b); x+=texture(uBloom,v).rgb*uBloomK+texture(uStreak,v).rgb*vec3(.75,.85,1.2)*uStreakK; x+=uFlash;
  x*=mix(1.,smoothstep(.62,.08,r),uVig); x*=uFade;
  vec3 s=vec3(.62); x=mix(x,s+(1.-s)*(1.-exp(-(x-s)/(1.-s))),step(s,x));  // straight below .62, a shoulder above: the app keeps its own colours
  x=pow(max(x,0.),vec3(1./2.2)); float g=h(gl_FragCoord.xy)+h(gl_FragCoord.xy+91.7)-1.; x+=g*.012*(1.-.5*x); o=vec4(x,1.); }`;

const M = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  /** Place, turn (x, then y, then z, in radians) and scale. */
  at(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
    const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
    return new Float32Array([s * c * e, s * (b * d * e + a * f), s * (b * f - a * d * e), 0, -s * c * f, s * (a * e - b * d * f), s * (a * d * f + b * e), 0, s * d, -s * b * c, s * a * c, 0, x, y, z, 1]);
  },
};
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

class Film {
  constructor(canvas, W, H) {
    this.W = W; this.H = H; canvas.width = W; canvas.height = H;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets'); gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.p = Object.fromEntries(Object.entries({ quad: [V, QUAD], ring: [V, RING], line: [LINE_V, LINE_F], dust: [DUST_V, DUST_F], back: [FULL, BACK], add: [FULL, ADD], down: [FULL, DOWN], up: [FULL, UP], streak: [FULL, STREAK], final: [FULL, FINAL] }).map(([k, s]) => [k, this.program(...s)]));
    this.square = gl.createVertexArray(); gl.bindVertexArray(this.square); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.lineVao = gl.createVertexArray(); this.lineBuf = gl.createBuffer(); gl.bindVertexArray(this.lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    for (const [i, n, o] of [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 1, 40]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, o); }
    this.dustVao = gl.createVertexArray(); this.dustBuf = gl.createBuffer(); gl.bindVertexArray(this.dustVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.dustBuf);
    for (const [i, n, o] of [[0, 3, 0], [1, 1, 12]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 16, o); }
    this.sample = this.target(W, H, true); this.back = this.target(W >> 1, H >> 1, true, true); this.sum = this.target(W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.fb);
    this.levels = []; for (let i = 1; i <= 7; i++) this.levels.push(this.target(Math.max(2, W >> i), Math.max(2, H >> i), true));
    this.wide = this.target(W >> 3, H >> 3, true);
    this.tex = new Map(); this.seqs = new Map(); this.waiting = []; this.dry = false; this.dt = 0;
    gl.disable(gl.DEPTH_TEST);
  }
  program(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) + s.slice(0, 200)); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i), n = a.name.replace('[0]', ''); u[n] = [gl.getUniformLocation(p, a.name), a.type, a.size]; }
    return { p, u };
  }
  use(name, vals) {
    const gl = this.gl, { p, u } = this.p[name]; gl.useProgram(p); let unit = 0;
    for (const k in u) {
      const [loc, type] = u[k], v = vals[k]; if (v === undefined) throw new Error(`${name}: ${k} is not set`);
      if (type === gl.FLOAT) gl.uniform1f(loc, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, v);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(loc, v); else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(loc, false, v);
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(loc, unit++); }
    }
  }
  target(w, h, half = false, mips = false) {
    const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? 7 : 1, half ? gl.RGBA16F : gl.RGBA32F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb, w, h };
  }
  upload(source, into, mips = true) {
    const gl = this.gl, t = into?.tex ?? gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, source instanceof HTMLCanvasElement);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { tex: t, w: source.width, h: source.height };
  }
  async picture(file) { return createImageBitmap(new Blob([await fs.promises.readFile(file)]), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }); }
  /** A still from disk; the first, dry pass over a frame loads what is missing. */
  image(file) {
    const t = this.tex.get(file); if (t) return t;
    if (!this.dry) throw new Error('not loaded: ' + file);
    this.waiting.push(this.picture(file).then(b => { this.tex.set(file, this.upload(b)); b.close(); })); return { w: 1, h: 1 };
  }
  /** The frame of a filmed sequence nearest to `time`; the same one for all samples of a frame.
   *  A sequence that shows two moments at once needs a `place` for each. */
  seq(dir, name, time, place = '') {
    const key = dir + name + place; let s = this.seqs.get(key);
    if (!s) this.seqs.set(key, s = { ...JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8')), at: -1, to: null });
    const x = time - this.dt; let i = 0, j = s.frames.length - 1; while (i < j) { const m = (i + j) >> 1; if (s.frames[m][0] < x) i = m + 1; else j = m; }
    if (i && x - s.frames[i - 1][0] < s.frames[i][0] - x) i--;
    if (this.dry && i !== s.at) { s.at = i; this.waiting.push(this.picture(path.join(dir, s.frames[i][1])).then(b => { s.to = this.upload(b, s.to); b.close(); })); }
    return s.to ?? { w: 1, h: 1 };
  }
  /** A line of text as a picture, `px` high letters. */
  text(str, { px = 200, weight = 700, font = 'Jakarta', color = '#fff', track = -.022 } = {}) {
    const key = [str, px, weight, font, color, track].join('|'); let t = this.tex.get(key); if (t) return t;
    const c = document.createElement('canvas'), x = c.getContext('2d'), f = `${weight} ${px}px ${font}`; x.font = f; x.letterSpacing = track * px + 'px';
    const w = Math.ceil(x.measureText(str).width + px * .24); c.width = w; c.height = Math.ceil(px * 1.36); x.font = f; x.letterSpacing = track * px + 'px'; x.fillStyle = color; x.textBaseline = 'alphabetic'; x.fillText(str, px * .12, px * 1.0);
    t = { ...this.upload(c), em: px }; this.tex.set(key, t); return t;
  }

  // ---- What a scene draws with -----------------------------------------------------------------------------
  camera({ eye, to, fov = 35, roll = 0, blur = 0, focus }) {
    const { W, H } = this, [ox, oy, lx, ly] = this.jitter, f = unit(sub(to, eye)); let r = unit(cross(f, [Math.sin(roll), Math.cos(roll), 0])), u = cross(r, f);
    const sy = 1 / Math.tan(fov * Math.PI / 360), sx = sy * H / W, dist = focus ?? Math.hypot(...sub(to, eye)); const dx = lx * blur, dy = ly * blur;
    const e = eye.map((v, i) => v + r[i] * dx + u[i] * dy), n = .05, z = 400;
    const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1]);
    const proj = new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, -sx * dx / dist - ox * 2 / W, -sy * dy / dist - oy * 2 / H, -(z + n) / (z - n), -1, 0, 0, -2 * z * n / (z - n), 0]);
    this.vp = M.mul(proj, view); this.lens = [blur, dist, sy * H / 2 * 2.1 / Math.sqrt(this.count)];
    this.common = { uVP: this.vp, uRes: [W, H], uLens: this.lens }; this.eye = eye; this.wipe = [0, 0, -1, 0];
  }
  project(p) { const v = this.vp, x = [0, 1, 3].map(i => v[i] * p[0] + v[4 + i] * p[1] + v[8 + i] * p[2] + v[12 + i]); return [x[0] / x[2] * this.W / this.H, x[1] / x[2]]; }
  backdrop(o) { if (this.dry) return; this.use('back', { uRes: [this.W, this.H], uShift: [0, 0], uBase: [.026, .024, .038], uBeat: 0, uPower: 1, uWipe: this.wipe, ...o }); this.gl.bindVertexArray(this.square); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }
  quad(m, w, h, o = {}) {
    if (this.dry || (o.alpha ?? 1) <= .001) return; const g = this.gl, t = o.tex;
    this.use('quad', { ...this.common, uM: m, uHalf: [w / 2, h / 2], uPad: .02, uRad: Math.min(o.radius ?? 0, w / 2, h / 2), uAlpha: o.alpha ?? 1, uWipe: this.wipe, uTex: t?.tex ?? this.blank(), uBack: this.back.tex, uHas: t ? 1 : 0, uGain: o.gain ?? 1,
      uFill: o.fill ?? -1, uLum: o.lum ? 1 : 0, uGlass: o.glass ?? 0, uSheen: o.sheen ?? -2, uEdge: o.edge ?? .012, uUV: o.uv ?? [0, 0, 1, 1], uColor: o.color ?? (t ? [1, 1, 1, 1] : [0, 0, 0, 0]), uRim: o.rim ?? [0, 0, 0, 0] });
    g.bindVertexArray(this.square); if (o.add) g.blendFunc(g.ONE, g.ONE); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); if (o.add) g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  }
  blank() { return (this._blank ??= this.upload(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }))).tex; }
  ring(m, w, h, o) {
    if (this.dry || (o.alpha ?? 1) <= .001) return; const glow = o.glow ?? .5;
    this.use('ring', { ...this.common, uM: m, uHalf: [w / 2, h / 2], uPad: glow * 4.2, uRad: Math.min(o.radius ?? 99, w / 2, h / 2), uAlpha: o.alpha ?? 1, uWipe: this.wipe, uS: o.stops.flat(), uAt: o.at ?? [0, .22, .62, 1], uFillC: o.fill ?? [0, 0, 0, 0],
      uW: o.width ?? .2, uGlow: glow, uGain: o.gain ?? 1, uHead: o.head ?? 0, uHeadW: o.headW ?? .08, uArc: o.arc ?? 1, uBase: o.base ?? 1 });
    this.gl.bindVertexArray(this.square); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }
  /** A line of light through `pts` [x,y,z,(brightness)]. */
  line(pts, color, { wide = .03, core = .1, gain = 1 } = {}) {
    if (this.dry || gain <= .001) return; const g = this.gl, n = pts.length, d = new Float32Array(n * 22);
    for (let i = 0; i < n; i++) { const p = pts[i], a = i < n - 1 ? p : pts[i - 1], b = i < n - 1 ? pts[i + 1] : p, q = [p[0] + b[0] - a[0], p[1] + b[1] - a[1], p[2] + b[2] - a[2]], k = (p[3] ?? 1) * gain, c = typeof color === 'function' ? color(i / (n - 1)) : color;
      for (const s of [0, 1]) d.set([p[0], p[1], p[2], ...q, c[0], c[1], c[2], k, s * 2 - 1], i * 22 + s * 11); }
    this.use('line', { uVP: this.vp, uWide: wide, uRes: [this.W, this.H], uCore: core }); g.bindVertexArray(this.lineVao); g.bindBuffer(g.ARRAY_BUFFER, this.lineBuf); g.bufferData(g.ARRAY_BUFFER, d, g.STREAM_DRAW); g.drawArrays(g.TRIANGLE_STRIP, 0, n * 2);
  }
  dust(data, color, size = 1) {
    if (this.dry || color[3] <= .001) return; const g = this.gl;
    this.use('dust', { ...this.common, uColor: color, uSize: size }); g.bindVertexArray(this.dustVao); g.bindBuffer(g.ARRAY_BUFFER, this.dustBuf); g.bufferData(g.ARRAY_BUFFER, data, g.STREAM_DRAW); g.drawArrays(g.POINTS, 0, data.length / 4);
  }
  /** What is drawn so far becomes what glass shows, out of focus. */
  grab() {
    if (this.dry) return; const g = this.gl; g.bindFramebuffer(g.READ_FRAMEBUFFER, this.sample.fb); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, this.back.fb);
    g.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.back.w, this.back.h, g.COLOR_BUFFER_BIT, g.LINEAR); g.bindTexture(g.TEXTURE_2D, this.back.tex); g.generateMipmap(g.TEXTURE_2D); g.bindFramebuffer(g.FRAMEBUFFER, this.sample.fb);
  }

  pass(name, to, vals, w = to?.w ?? this.W, h = to?.h ?? this.H) { const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, to?.fb ?? null); g.viewport(0, 0, w, h); this.use(name, vals); g.bindVertexArray(this.square); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
  /** One finished frame at `t` seconds. `scene(film, t)` draws and returns the look of the whole frame. */
  async frame(scene, t, { samples = 24, shutter = .5, fps = 60 } = {}) {
    const g = this.gl; this.count = samples; this.jitter = [0, 0, 0, 0]; this.dry = true; for (const d of [0, -.5, .5]) { this.dt = d * shutter / fps; scene(this, Math.max(0, t + this.dt)); } this.dry = false;
    await Promise.all(this.waiting); this.waiting = [];
    g.bindFramebuffer(g.FRAMEBUFFER, this.sum.fb); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); let look = {};
    const R = (i, b) => { let f = 1, r = 0; for (i++; i; i = Math.floor(i / b)) r += (f /= b) * (i % b); return r; }, turn = (t * 60 * .618) % 1;
    for (let i = 0; i < samples; i++) {
      const a = (R(i, 3) + turn) * 6.28318, r = Math.sqrt((i + .5) / samples); this.dt = ((R(i, 2) - .5) * shutter) / fps; this.jitter = [R(i, 5) - .5, R(i, 7) - .5, Math.cos(a) * r, Math.sin(a) * r];
      g.bindFramebuffer(g.FRAMEBUFFER, this.sample.fb); g.viewport(0, 0, this.W, this.H); g.clear(g.COLOR_BUFFER_BIT); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      look = scene(this, Math.max(0, t + this.dt)) ?? {};
      g.blendFunc(g.ONE, g.ONE); this.pass('add', this.sum, { uTex: this.sample.tex, uK: 1 / samples });
    }
    g.disable(g.BLEND); let from = this.sum;
    for (const [i, l] of this.levels.entries()) { this.pass('down', l, { uTex: from.tex, uPx: [1 / from.w, 1 / from.h], uKnee: i ? 0 : .55 }); from = l; }
    this.pass('streak', this.wide, { uTex: this.levels[2].tex, uPx: [1 / this.levels[2].w, 1 / this.levels[2].h] });
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); for (let i = this.levels.length - 1; i > 0; i--) this.pass('up', this.levels[i - 1], { uTex: this.levels[i].tex, uPx: [1 / this.levels[i].w, 1 / this.levels[i].h], uK: .82 }); g.disable(g.BLEND);
    this.pass('final', null, { uTex: this.sum.tex, uBloom: this.levels[0].tex, uStreak: this.wide.tex, uBloomK: look.bloom ?? .16, uStreakK: look.streak ?? .05, uFade: look.fade ?? 1, uFlash: look.flash ?? 0, uSeed: (t * 7.13) % 1, uVig: look.vignette ?? .55, uCA: look.split ?? .0015, uRes: [this.W, this.H] });
  }
}
module.exports = { Film, M };
