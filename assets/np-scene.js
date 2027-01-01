/* Name pendant: the 3D scene. Owns everything inside the stage element: canvas, background and neckline photo. */
import * as THREE from './three.module.min.js';
import opentype from './opentype.module.js';
import { buildName, cutPlanes, cutGeometry, accentSetting, linkGeometry, catenary, merge, rod, CHAIN, CUTS, FRONT } from './np-geometry.js';
export { CUTS };

export const FONTS = [
  { id: 'classic', label: 'Classic', family: 'NP Classic', file: 'GreatVibes-Regular.ttf' },
  { id: 'flowing', label: 'Flowing', family: 'NP Flowing', file: 'AlexBrush-Regular.ttf' },
  { id: 'bold', label: 'Bold', family: 'NP Bold', file: 'Pacifico-Regular.ttf', grow: 0.003 },
];
/* color: reflectance of the metal (linear). White, yellow and rose gold tones. */
const s2l = (c) => c.map((v) => (v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4));
export const METALS = [
  { id: 'yellow', label: 'Yellow gold', color: s2l([255, 202, 128]), swatch: 'linear-gradient(135deg,#fffaec 0%,#f2d294 28%,#d1a86a 58%,#9a7140 100%)' },
  { id: 'white', label: 'White gold', color: [.93, .94, .968], tone: [1, .80, .62, 1.36], swatch: 'linear-gradient(135deg,#ffffff 0%,#eef0f3 30%,#dee0e4 60%,#a0a3a8 100%)' },
  { id: 'rose', label: 'Rose gold', color: s2l([255, 194, 166]), swatch: 'linear-gradient(135deg,#fff7f0 0%,#f3c4a8 28%,#dba28a 58%,#a36e58 100%)' },
];

const PHOTO = { file: 'np-neckline.jpg', w: 1344, h: 1800, mm: 6.1, neckX: 675, neckY: 566, half: 62.4, focus: 1075 }; // px per mm and neck position in the photo
const LIGHT = { a: '#fdfdfd', b: '#e7e7e6' }, DARK = { a: '#2b2a29', b: '#0e0e0e' };
const ACCENT = { Round: .082, Radiant: .073, Princess: .08 }; // half width of the accent stone, in em
const FIT = { Round: 1, Radiant: .89, Princess: .98 }, MAX = 1500; // small stones: how each cut fills its place
const FOV = 24, TAN = Math.tan(FOV * Math.PI / 360), clamp = THREE.MathUtils.clamp, V3 = THREE.Vector3;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

/* ---------- diamonds: light is traced through the real facets (refraction 2.42, total internal reflection, slight color split) ---------- */
const GEM_V = `
varying vec3 vL; flat varying vec3 vN; flat varying vec3 vC; flat varying mat3 vR;
void main(){
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
    M = M * instanceMatrix;
  #endif
  float s = length(M[0].xyz); vR = mat3(M) / s; vL = position; vN = normal;
  vC = transpose(vR) * (cameraPosition - M[3].xyz) / s;
  gl_Position = projectionMatrix * viewMatrix * M * vec4(position, 1.);
}`;
const GEM_F = `
uniform sampler2D uLight; uniform vec4 uP[80]; uniform int uN; uniform float uGain; uniform bool uMask;
flat varying mat3 vR;
#ifdef SHEET
  varying vec2 vU; mat3 RR; uniform mat3 uRot[16]; uniform vec3 uDir, uRight, uUp;
  #define ROT RR
#else
  varying vec3 vL; flat varying vec3 vN; flat varying vec3 vC;
  #define ROT vR
#endif
const float N = 2.4175;
vec2 sky(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); }
float env(vec3 d){ return texture2D(uLight, sky(ROT * d)).g; }
float fres(float ci, float n){ float s2 = n*n*(1.-ci*ci); if (s2 >= 1.) return 1.; float ct = sqrt(1.-s2); float a = (n*ci-ct)/(n*ci+ct), b = (n*ct-ci)/(n*ct+ci); return .5*(a*a+b*b); }
vec3 trace(vec3 x, vec3 d, vec3 n){
  float ci = clamp(-dot(d, n), 1e-3, 1.), F = fres(ci, 1./N); vec3 r = d + 2.*ci*n;
  vec3 L = vec3(F * texture2D(uLight, sky(ROT * r)).r); float W = 1. - F;
  d = normalize(refract(d, n, 1./N));
  for (int b = 0; b < BOUNCES; b++) {
    float t = 1e3; vec3 m = vec3(0.,0.,1.);
    for (int i = 0; i < 80; i++) { if (i >= uN) break; vec4 p = uP[i]; float dn = dot(d, p.xyz); if (dn > 1e-5) { float h = p.w - dot(p.xyz, x); float q = max(h, 0.) / dn; if (q < t && h > 1e-5) { t = q; m = p.xyz; } } }
    if (t > 900.) break;
    x += d * t;
    ci = clamp(dot(d, m), 1e-4, 1.); F = fres(ci, N);
    if (F < 1.) {
      vec3 ior = vec3(2.4138, N, 2.4280), ct = sqrt(max(1. - ior*ior*(1.-ci*ci), 0.)), e;
      for (int k = 0; k < 3; k++) { vec3 o = d * ior[k] + (ct[k] - ior[k]*ci) * m; e[k] = env(normalize(o)); }
      L += W * (1.-F) * e;
    }
    W *= F; d = reflect(d, m); if (W < .01) break;
  }
  return L + W * .8;
}
vec3 tone(vec3 c){ // the ring's own finish: crisp black and white, tints muted, never grey
  c *= .96 * uGain; float m = dot(c, vec3(1./3.)); vec3 d = c - m; float a = max(max(abs(d.r), abs(d.g)), abs(d.b)) / max(m, 1e-4); d *= clamp((a-.10)/max(a,1e-5), 0., 1.) * 1.1; if (d.b < 0.) d *= .2;
  c = max(m + d, 0.); c *= 1. - .70*exp(-(m/.5)*(m/.5)); float l = max(max(c.r, c.g), c.b); if (l > .72) c *= (.72 + .28*tanh((l-.72)/.55)) / l;
  l = clamp(dot(c, vec3(1./3.)), 0., 1.); c *= 1. - vec3(.055,.028,0.) * pow(4.*l*(1.-l), .7);
  return mix(12.92*c, 1.055*pow(max(c, 1e-7), vec3(1./2.4)) - .055, step(.0031308, c));
}
#define V(p) normalize((p) - vC)
void main(){
  vec3 c = vec3(0.);
  #ifdef SHEET // 16 stones, each at its own angle, seen from the camera
    vec2 g = vU * 4., f = fract(g); int k = int(floor(g.y)) * 4 + int(floor(g.x)); for (int i = 0; i < 16; i++) if (i == k) RR = uRot[i];
    f = (f * 2. - 1.) * 1.55; vec3 o = uRight * f.x + uUp * f.y, d = uDir * RR, x = o * RR - d * 6., m = vec3(0.,0.,1.); float t = -1e3;
    for (int i = 0; i < 80; i++) { if (i >= uN) break; float dn = dot(d, uP[i].xyz); if (dn < -1e-5) { float q = (uP[i].w - dot(uP[i].xyz, x)) / dn; if (q > t) { t = q; m = uP[i].xyz; } } }
    gl_FragColor = vec4(tone(trace(x + d * t, d, m)), 1.); return;
  #elif SS == 4
    vec3 a = dFdx(vL), b = dFdy(vL); c = (tone(trace(vL + .125*a + .375*b, V(vL + .125*a + .375*b), vN)) + tone(trace(vL - .125*a - .375*b, V(vL - .125*a - .375*b), vN)) + tone(trace(vL + .375*a - .125*b, V(vL + .375*a - .125*b), vN)) + tone(trace(vL - .375*a + .125*b, V(vL - .375*a + .125*b), vN))) * .25;
  #else
    c = tone(trace(vL, V(vL), vN));
  #endif
  if (uMask) c = vec3(smoothstep(.93, 1., dot(c, vec3(1./3.))));
  gl_FragColor = vec4(c, 1.);
}`;
/* Pave stones: every stone shows one of the 16 traced views, so hundreds of real diamonds cost as much as a few. */
const PAVE_V = `
attribute float aTile; varying vec2 vS; flat varying float vT; uniform vec3 uRight, uUp; uniform mat3 uRot[16];
void main(){ vec3 o = uRot[int(aTile + .5)] * position; vS = vec2(dot(o, uRight), dot(o, uUp)); vT = aTile; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }`;
const PAVE_F = `
uniform sampler2D t; uniform bool uMask; varying vec2 vS; flat varying float vT;
void main(){ vec2 u = (clamp(vS / 1.55, -.97, .97) * .5 + .5 + vec2(mod(vT, 4.), floor(vT / 4.))) * .25; vec3 c = pow(texture2D(t, u).rgb, vec3(.68)); if (uMask) c = vec3(smoothstep(.93, 1., dot(c, vec3(1./3.)))); gl_FragColor = vec4(c, 1.); }`;
const QUAD_V = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const BLUR_F = `uniform sampler2D t; uniform vec2 d; varying vec2 vU; void main(){ vec4 c = texture2D(t, vU) * .1964; c += (texture2D(t, vU+d*1.411)+texture2D(t, vU-d*1.411))*.2969; c += (texture2D(t, vU+d*3.294)+texture2D(t, vU-d*3.294))*.0945; c += (texture2D(t, vU+d*5.176)+texture2D(t, vU-d*5.176))*.0104; gl_FragColor = c; }`;
const GLOW_F = 'uniform sampler2D t; uniform float k; varying vec2 vU; void main(){ gl_FragColor = vec4(texture2D(t, vU).rgb * k, 0.); }';
const SHADE_F = 'uniform sampler2D t; uniform vec2 o; uniform float k; varying vec2 vU; void main(){ gl_FragColor = vec4(vec3(.10,.035,.015), 1.) * texture2D(t, vU + o).a * k; }';

export class PendantScene {
  constructor(stage, { assets = new URL('./', import.meta.url).href, reducedMotion = false } = {}) {
    this.stage = stage; this.base = assets.endsWith('/') || assets.includes('?') ? assets : assets + '/'; this.still = reducedMotion;
    this.fonts = {}; this.glyphs = new Map(); this.state = {}; this.yaw = -.32; this.pitch = .1; this.zoom = this.zoomTo = 1; this.t = 0; this.idle = 9; this.overview = 0; this.tone = 0;
    this.touch = matchMedia('(pointer: coarse)').matches; this.maxRatio = Math.min(devicePixelRatio || 1, this.touch ? 1.75 : 2); this.off = [];
    this.stats = { builds: 0, buildMs: 0, frameMs: 0 };
  }
  url(f) { return this.base.includes('?') ? this.base.replace(/[^/]*\?/, f + '?') : this.base + f; }

  async load() {
    const st = this.stage; if (getComputedStyle(st).position === 'static') st.style.position = 'relative'; st.style.overflow = 'hidden';
    this.bg = st.appendChild(document.createElement('div')); this.bg.style.cssText = 'position:absolute;inset:0;transition:opacity .5s';
    this.photo = st.appendChild(new Image()); this.photo.alt = ''; this.photo.decoding = 'async'; this.photo.style.cssText = 'position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;opacity:0;transition:opacity .5s;pointer-events:none';
    const cv = this.canvas = st.appendChild(document.createElement('canvas')); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:pan-y;outline-offset:-3px'; cv.tabIndex = 0; cv.setAttribute('role', 'img');
    const r = this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.setClearColor(0, 0); r.autoClear = false; r.info.autoReset = false;
    const [light] = await Promise.all([this.loadLight(), this.font('classic')]);
    this.light = light; const pm = new THREE.PMREMGenerator(r); this.env = pm.fromEquirectangular(this.metalLight).texture; pm.dispose(); this.metalLight.dispose();
    this.setup(); this.listen(); this.ready = true;
    ['flowing', 'bold'].forEach((f) => this.font(f)); this.photo.src = this.url(PHOTO.file);
    if (this.state.name) this.rebuild();
    return this;
  }
  async font(id) {
    const f = FONTS.find((q) => q.id === id) || FONTS[0]; if (this.fonts[f.id]) return this.fonts[f.id];
    return this.fonts[f.id] = fetch(this.url(f.file)).then((q) => { if (!q.ok) throw new Error('font ' + q.status); return q.arrayBuffer(); }).then(async (b) => { const face = new FontFace(f.family, b.slice(0)); document.fonts.add(await face.load()); const o = opentype.parse(b); o.id = f.id; this.fonts[f.id] = Promise.resolve(o); this.fonts['_' + f.id] = o; return o; });
  }
  /* The ring's studio: red channel lights the metal, green channel lights the inside of the stones. */
  async loadLight() {
    const i = new Image(); i.src = this.url('np-light.png'); i.crossOrigin = 'anonymous'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); g.drawImage(i, 0, 0);
    const p = g.getImageData(0, 0, i.width, i.height).data, n = i.width * i.height, one = THREE.DataUtils.toHalfFloat(1), T = new Uint16Array(256), a = new Uint16Array(n * 4), b = new Uint16Array(n * 4);
    for (let k = 0; k < 256; k++) T[k] = THREE.DataUtils.toHalfFloat(6 * (k / 255) ** 2);
    for (let k = 0; k < n; k++) { const q = k * 4; a[q] = T[p[q]]; a[q + 1] = T[p[q + 1]]; a[q + 3] = b[q + 3] = one; b[q] = b[q + 1] = b[q + 2] = T[p[q]]; }
    const mk = (d) => { const t = new THREE.DataTexture(d, i.width, i.height, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.metalLight = mk(b); this.metalLight.mapping = THREE.EquirectangularReflectionMapping; return mk(a);
  }

  setup() {
    const S = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(FOV, 1, 10, 2000); this.turn = new THREE.Group(); this.name = new THREE.Group(); this.turn.add(this.name); S.add(this.turn);
    // the ring's finish on every gold part: deep, narrow darks between bright polished areas, then ACES
    const GRADE = `{ vec3 q = gl_FragColor.rgb; float m = dot(q, vec3(1./3.)) * uTone.x; q *= (1. - uTone.y * exp(-(m*m)/(uTone.z*uTone.z))) * uTone.w; gl_FragColor.rgb = q; }\n#include <tonemapping_fragment>`;
    this.U = { uNor: { value: null }, uBox: { value: new THREE.Vector4() }, uTone: { value: new THREE.Vector4(1, .72, .55, 1.12) } };
    const grade = (s) => { s.uniforms.uTone = this.U.uTone; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uTone;').replace('#include <tonemapping_fragment>', GRADE); };
    const metal = (o = {}) => new THREE.MeshStandardMaterial({ metalness: 1, roughness: .09, envMap: this.env, envMapIntensity: 1, ...o });
    this.mLetters = metal(); this.mMetal = metal(); this.mChain = metal({ roughness: .1 }); this.metals = [this.mLetters, this.mMetal, this.mChain];
    this.mMetal.onBeforeCompile = this.mChain.onBeforeCompile = grade;
    this.mLetters.onBeforeCompile = (s) => { grade(s); // rounded, polished surface over the extruded letters
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON; uniform sampler2D uNor; uniform vec4 uBox; uniform mat3 normalMatrix;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 q = texture2D(uNor, (vOP.xy - uBox.xy) / uBox.zw).xy; vec3 o = vec3(q, sqrt(max(1. - dot(q, q), .0004)) * sign(vON.z)); float k = smoothstep(.06, .5, abs(normalize(vON).z)); normal = normalize(mix(normal, normalize(normalMatrix * o), k)); }`);
    };
    const gem = (ss, bounces) => new THREE.ShaderMaterial({ vertexShader: GEM_V, fragmentShader: GEM_F, defines: { SS: ss, BOUNCES: bounces }, uniforms: { uLight: { value: this.light }, uP: { value: Array.from({ length: 80 }, () => new THREE.Vector4()) }, uN: { value: 0 }, uGain: { value: 1 }, uMask: { value: false } }, toneMapped: false });
    // one kit per cut: large stones are traced directly; small ones show one of 16 views that are traced once per frame
    const axes = this.axes = { uRight: { value: new V3(1, 0, 0) }, uUp: { value: new V3(0, 1, 0) }, uDir: { value: new V3(0, 0, -1) } }, px = this.touch ? 288 : 400, rnd = (k) => { const q = Math.sin(k * 127.1 + 3.1) * 43758.5453; return q - Math.floor(q) - .5; };
    const kit = (name) => {
      const cut = cutPlanes(name), k = { name, cut, geo: cutGeometry(cut), big: gem(4, this.touch ? 9 : 12), trace: gem(1, this.touch ? 7 : 9) }; [k.big, k.trace].forEach((m) => { cut.planes.forEach((p, i) => m.uniforms.uP.value[i].set(...p)); m.uniforms.uN.value = cut.planes.length; });
      k.period = name === 'Princess' ? Math.PI / 2 : name === 'Radiant' ? Math.PI : Math.PI * 2; const rot = { value: Array.from({ length: 16 }, () => new THREE.Matrix3()) };
      k.trace.defines.SHEET = 1; k.trace.vertexShader = 'varying vec2 vU; flat varying mat3 vR; void main(){ vU = uv; vR = mat3(1.); gl_Position = vec4(position.xy, 0., 1.); }'; k.trace.depthTest = k.trace.depthWrite = false; Object.assign(k.trace.uniforms, axes, { uRot: rot });
      k.sheet = new THREE.WebGLRenderTarget(px, px, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      k.small = new THREE.ShaderMaterial({ vertexShader: PAVE_V, fragmentShader: PAVE_F, uniforms: { t: { value: k.sheet.texture }, uMask: { value: false }, uRot: rot, ...axes }, toneMapped: false });
      k.lean = Array.from({ length: 16 }, (_, i) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(i + 1) * .24, rnd(i + 41) * .24, 0))); k.view = k.lean.map((q, i) => q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), (i & 3) * k.period / 4)));
      return k;
    };
    this.kits = Object.fromEntries(CUTS.map((c) => [c, kit(c)])); const kits = Object.values(this.kits); this.gems = kits.flatMap((k) => [k.big, k.small]);
    const inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); q.count = 0; q.frustumCulled = false; this.name.add(q); return q; };
    const cup = new THREE.LatheGeometry([[.5, -1.05], [.62, -1.05], [.98, -.3], [1.1, -.06], [1.1, .05], [1.03, .07], [.99, .02]].map((q) => new THREE.Vector2(...q)), 20); cup.rotateX(Math.PI / 2);
    const box = new THREE.LatheGeometry([[.6, -1], [1.06, -.25], [1.06, .04], [.97, .05]].map(([a, z]) => new THREE.Vector2(a * Math.SQRT2 * .95, z)), 4, Math.PI / 4); box.rotateX(Math.PI / 2); const boxy = box.toNonIndexed(); boxy.computeVertexNormals(); box.dispose();
    for (const k of kits) { const g = k.geo.clone(); g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1)); k.iSmall = inst(g, k.small, MAX); k.iBig = inst(k.geo, k.big, 14); }
    this.iCup = inst(cup, this.mMetal, MAX); this.iBox = inst(boxy, this.mMetal, MAX); this.iBead = inst(new THREE.IcosahedronGeometry(1, 1), this.mMetal, 3200);
    this.mark = new THREE.Mesh(new THREE.TorusGeometry(1, .045, 8, 56), new THREE.MeshBasicMaterial({ color: '#111', toneMapped: false })); this.mark.visible = false; this.name.add(this.mark);
    { const g = this.iBead.geometry, p = g.attributes.position.array.slice(); g.setAttribute('normal', new THREE.BufferAttribute(p, 3)); }
    this.letters = new THREE.Mesh(new THREE.BufferGeometry(), this.mLetters); this.parts = new THREE.Mesh(new THREE.BufferGeometry(), this.mMetal); this.name.add(this.letters, this.parts); this.letters.visible = this.parts.visible = false;
    this.chain = new THREE.InstancedMesh(linkGeometry(), this.mChain, 460); this.chain.count = 0; this.chain.frustumCulled = false; this.turn.add(this.chain);
    // soft contact shadow
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.25, .72], [.55, .26], [.8, .06], [1, 0]].forEach(([a, b]) => gr.addColorStop(a, `rgba(0,0,0,${b})`)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); this.floor.renderOrder = -1; S.add(this.floor);
    // small blurred passes: sparkle around the diamonds only, and the shadow on skin
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: true }); this.rt = [rt(), rt()]; this.black = new THREE.MeshBasicMaterial({ color: 0, toneMapped: false });
    const q = (f, u, o) => new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, ...o }), mix = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor };
    this.qBlur = q(BLUR_F, { t: { value: null }, d: { value: new THREE.Vector2() } }); this.qGlow = q(GLOW_F, { t: { value: null }, k: { value: .5 } }, { ...mix, blendDst: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }); this.qShade = q(SHADE_F, { t: { value: null }, o: { value: new THREE.Vector2() }, k: { value: .62 } }, { ...mix, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.qBlur); this.quad.frustumCulled = false; this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.cur = { L: new V3(-18, 0, 0), R: new V3(18, 0, 0), len: 18 }; this.goal = { L: new V3(-18, 0, 0), R: new V3(18, 0, 0) }; this.size = { w: 36, h: 14, cx: 0, cy: 0, bottom: -7 };
  }

  missing(name, id) { const f = this.fonts['_' + id]; return f ? [...new Set([...name].filter((c) => c !== ' ' && f.charToGlyphIndex(c) === 0))] : []; }

  /* Called on every change. Color changes are immediate; the shape is rebuilt at most every 120 ms while typing. */
  set(s) {
    const o = this.state; this.state = { ...o, ...s }; if (!this.ready) return; const n = this.state;
    if (n.metal !== o.metal || n.dark !== o.dark || n.view !== o.view) this.look();
    if (n.view !== o.view) { this.zoomTo = 1; this.snap = true; }
    if (n.chain !== o.chain && o.chain) { this.overview = 2.6; this.idle = 0; }
    this.canvas.setAttribute('aria-label', `${n.name || ''} name pendant, 3D preview`);
    if (this.b && ['name', 'font', 'diamonds', 'shape', 'pave'].every((k) => n[k] === o[k]) && (n.stone !== o.stone || n.custom !== o.custom)) this.dress();
    if (['name', 'font', 'diamonds', 'shape', 'pave'].some((k) => n[k] !== o[k])) {
      clearTimeout(this.wait); const since = performance.now() - (this.last || 0);
      if (since > 260) this.rebuild(); else this.wait = setTimeout(() => { this.wait = 0; this.rebuild(); }, 120);
    }
  }
  look() {
    const n = this.state, m = METALS.find((q) => q.id === n.metal) || METALS[0], model = n.view === 'model'; this.U.uTone.value.set(...(m.tone || [1, .72, .55, 1.16])); this.metals.forEach((q) => { q.color.setRGB(...m.color); q.envMapIntensity = model ? .92 : 1; }); this.fresh = true;
    const c = n.dark ? DARK : LIGHT; this.bg.style.background = `radial-gradient(ellipse 90% 80% at 50% 42%, ${c.a}, ${c.b})`; this.photo.style.opacity = model ? 1 : 0; this.floor.visible = !model; this.floor.material.opacity = n.dark ? .6 : .2;
    Object.values(this.kits).forEach((k) => { k.big.uniforms.uGain.value = k.trace.uniforms.uGain.value = model ? .97 : 1; }); this.mark.material.color.set(n.dark && !model ? '#fff' : '#111');
  }

  async rebuild() {
    this.last = performance.now(); const n = { ...this.state }; if (!n.name || !n.name.trim()) return; let font = this.fonts['_' + n.font]; if (!font) { font = await this.font(n.font); if (n.font !== this.state.font || n.name !== this.state.name) return this.rebuild(); }
    const t0 = performance.now(); if (this.glyphFont !== n.font) { this.glyphs.clear(); this.glyphFont = n.font; }
    const { cut } = this.kits[n.shape] || this.kits.Round, rad = ACCENT[n.shape] || ACCENT.Round, b = buildName(font, this.glyphs, n.name, { diamonds: n.diamonds, pave: n.pave, accentRadius: rad * 1.12, accentHeight: rad * cut.hh * 1.08, paveRadius: .0285, grow: FONTS.find((q) => q.id === n.font)?.grow, maxRes: this.touch ? 260 : 340 }); if (!b) return;
    const B = b.bounds, em = Math.min(25, 54 / (b.letters.max.x - b.letters.min.x)); this.em = em; const cx = (b.letters.min.x + b.letters.max.x) / 2, cy = (B.min.y + B.max.y) / 2; this.name.scale.setScalar(em); this.name.userData.c = [cx, cy];
    // letters: the previous geometry and map are released right away
    this.letters.geometry.dispose(); const g = this.letters.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.N, 3)); g.boundingSphere = new THREE.Sphere(new V3(), 99); this.letters.visible = true;
    this.U.uNor.value?.dispose(); const t = this.U.uNor.value = new THREE.DataTexture(b.normals, b.W, b.H, THREE.RGFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.U.uBox.value.set(b.box.x0, b.box.y0, b.box.x1 - b.box.x0, b.box.y1 - b.box.y0);
    this.b = b; this.rad = rad; this.select(null); this.dress();
    this.size = { w: (B.max.x - B.min.x) * em, h: (B.max.y - B.min.y) * em, cx: ((B.min.x + B.max.x) / 2 - cx) * em, bottom: (B.min.y - cy) * em };
    const ends = this.ends; this.goal.L.set((ends[0].x - cx) * em, (ends[0].y - cy) * em, 0); this.goal.R.set((ends[1].x - cx) * em, (ends[1].y - cy) * em, 0); if (!this.shown) { this.cur.L.copy(this.goal.L); this.cur.R.copy(this.goal.R); this.cur.len = n.chain; this.look(); this.snap = this.shown = true; }
    this.info = { stones: this.slots.filter((q) => !q.accent).length, accents: this.slots.filter((q) => q.accent).length, mm: this.size.w, tris: b.P.length / 9, ms: b.ms }; this.stats.builds++; this.stats.buildMs = performance.now() - t0; this.last = performance.now();
    this.stage.dispatchEvent(new CustomEvent('np:built', { detail: this.info }));
  }

  /* Gold settings and diamonds for the current letters. Runs alone when only the cut of the stones changes. */
  dress() {
    const n = this.state, b = this.b, em = this.em, own = n.custom || {}, list = [], mm = 1 / em, z = FRONT + .012, cutOf = (id, d) => this.kits[own[id]] || this.kits[d] || this.kits.Round; this.slots = [];
    for (const [p, q] of b.rods) list.push(rod(new V3(p[0], p[1], -.006), new V3(q[0], q[1], -.006), .019, 10));
    this.ends = [b.left, b.right].map((p, i) => { const d = new V3(i ? .62 : -.62, .78, 0), o = new V3(p.x, p.y, 0).addScaledVector(d, .62 * mm), a = new THREE.TorusGeometry(1.02 * mm, .27 * mm, 10, 28); a.translate(o.x, o.y, o.z); list.push(a); return o.addScaledVector(d, .55 * mm); });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), P = new V3(), K = new V3(), Z = new V3(0, 0, 1), kits = Object.values(this.kits); kits.forEach((k) => { k.iSmall.count = k.iBig.count = 0; });
    if (n.diamonds) b.accents.forEach((a, i) => { const id = 'a:' + i, k = cutOf(id, n.shape), f = this.rad * (ACCENT[k.name] / ACCENT[n.shape] || 1), s = accentSetting(k.name, k.cut); s.scale(f, f, f); s.translate(a.x, a.y, z); list.push(s); k.iBig.setMatrixAt(k.iBig.count++, M.compose(P.set(a.x, a.y, z), Q.identity(), K.setScalar(f))); this.slots.push({ id, accent: true, letter: '', shape: k.name, x: a.x, y: a.y, z, r: f * k.cut.hh }); });
    this.parts.geometry.dispose(); this.parts.geometry = merge(list); this.parts.visible = true;
    const S = b.stones.slice(0, MAX), claws = S.length * 4 > 3200 ? 2 : 4; let w = 0, cu = 0, bo = 0;
    S.forEach((s, i) => {
      const k = cutOf(s.id, n.stone), g = k.iSmall, zz = s.under ? FRONT - s.r * .3 : FRONT + s.r * .05, f = s.r * FIT[k.name], round = k.name === 'Round', a = round ? i * 2.4 : s.a - Math.PI / 2, turn = ((a % k.period) + k.period) % k.period, tile = (Math.round(turn / k.period * 4) & 3) + 4 * ((i * 7 + (i >> 2)) & 3);
      R.setFromAxisAngle(Z, a); g.geometry.attributes.aTile.array[g.count] = tile; g.setMatrixAt(g.count++, M.compose(P.set(s.x, s.y, zz), Q.copy(k.lean[tile]).multiply(R), K.setScalar(f)));
      R.setFromAxisAngle(Z, s.a - Math.PI / 2); if (round) this.iCup.setMatrixAt(cu++, M.compose(P.set(s.x, s.y, zz), R, K.setScalar(f))); else this.iBox.setMatrixAt(bo++, M.compose(P.set(s.x, s.y, zz), R, K.set(f * k.cut.hw, f * k.cut.hh, f)));
      const cx = round ? .72 : k.cut.hw * .93, cy = round ? .72 : k.cut.hh * .93, c = Math.cos(s.a - Math.PI / 2), e = Math.sin(s.a - Math.PI / 2);
      for (let j = 0; j < claws; j++) { const u = (claws === 2 ? 1 : j & 1 ? 1 : -1) * cx * f, v = (j & (claws === 2 ? 1 : 2) ? 1 : -1) * cy * f; this.iBead.setMatrixAt(w++, M.compose(P.set(s.x + u * c - v * e, s.y + u * e + v * c, zz + s.r * .1), Q.identity(), K.setScalar(s.r * .19))); }
      this.slots.push({ id: s.id, accent: false, letter: b.chars[s.letter], shape: k.name, x: s.x, y: s.y, z: zz, r: s.r });
    });
    this.fresh = true; this.iCup.count = cu; this.iBox.count = bo; this.iBead.count = w; kits.forEach((k) => { k.iSmall.geometry.attributes.aTile.needsUpdate = true; }); for (const q of [this.iCup, this.iBox, this.iBead, ...kits.flatMap((k) => [k.iSmall, k.iBig])]) q.instanceMatrix.needsUpdate = true;
  }

  /* Single stones: a tap reports the nearest diamond ('np:pick'); select() draws a fine ring around it and holds the pendant still. */
  pick(cx, cy) {
    const b = this.canvas.getBoundingClientRect(), v = new V3(), px = b.height / (2 * TAN * this.D) * this.em; let best = null, bd = 1e9; this.scene.updateMatrixWorld();
    for (const s of this.slots || []) { v.set(s.x, s.y, s.z).applyMatrix4(this.name.matrixWorld).project(this.cam); const x = (v.x + 1) / 2 * b.width, y = (1 - v.y) / 2 * b.height, d = Math.hypot(x - (cx - b.left), y - (cy - b.top)); if (d < Math.max(s.r * px * 1.15, this.touch ? 18 : 9) && d < bd) { bd = d; best = { id: s.id, letter: s.letter, accent: s.accent, shape: s.shape, x, y }; } }
    this.stage.dispatchEvent(new CustomEvent('np:pick', { detail: best }));
  }
  select(id) { const s = id && this.slots?.find((q) => q.id === id); this.picked = s ? id : null; this.mark.visible = !!s; if (s) { this.mark.position.set(s.x, s.y, s.z + s.r * .4); this.mark.scale.setScalar(s.r * 1.4); } }

  /* Neck to pendant to neck, solved again whenever the name or the length changes. Lengths are real: 16, 18 or 20 inches in total. */
  hang() {
    const model = this.state.view === 'model', c = this.cur, half = model ? PHOTO.half : 60, zn = model ? -1 : -34, rz = 58, back = model ? 150 : Math.PI * (3 * (half + rz) - Math.sqrt((3 * half + rz) * (half + 3 * rz))) / 2, span = Math.hypot(c.R.x - c.L.x, c.R.y - c.L.y), side = (c.len * 25.4 - back - span) / 2;
    const h = (half - (c.R.x - c.L.x) / 2), my = (c.L.y + c.R.y) / 2, chord = side * .985; this.neckY = my + Math.sqrt(Math.max(chord * chord - h * h - zn * zn, 400));
    this.name.updateMatrix(); const at = (p) => p.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(this.name.rotation));
    const a = at(c.L), b = at(c.R), NL = new V3(-half, this.neckY, zn), NR = new V3(half, this.neckY, zn), lenOf = (p, q) => Math.max(side + (q.y - my) * -1 * .0, p.distanceTo(q) * 1.012);
    const L = catenary(a, NL, lenOf(NL, a), 40), R = catenary(NR, b, lenOf(NR, b), 40), pts = [...L]; if (!model) for (let i = 1; i < 32; i++) { const t = Math.PI * i / 32; pts.push(new V3(-half * Math.cos(t), this.neckY + 30 * Math.sin(t), zn - rz * Math.sin(t))); } else pts.gap = pts.length; pts.push(...R);
    const M = new THREE.Matrix4(), T = new V3(), B = new V3(), N = new V3(), X = new V3(), Zv = new V3(), p = new V3(), F = new V3(0, 0, 1); let i = 0, d = .35, acc = 0;
    for (let k = 1; k < pts.length; k++) {
      const u = pts[k - 1], v = pts[k], l = u.distanceTo(v); if (pts.gap === k) { acc += 0; d = acc + .3; continue; }
      T.subVectors(v, u).divideScalar(l || 1); F.set(0, 0, 1); if (!model) { const f = clamp((-(u.z + v.z) / 2 - 20) / 60, 0, 1); F.set((u.x + v.x) / 2 * f / 40, 0, 1 - 2 * f); } B.crossVectors(T, F).normalize(); N.crossVectors(B, T);
      while (d <= acc + l && i < 460) { p.copy(u).addScaledVector(T, d - acc); const g = i * Math.PI / 2 + .42 * Math.sin(i * .19) + .16 * Math.sin(i * 2.3); X.copy(B).multiplyScalar(Math.cos(g)).addScaledVector(N, Math.sin(g)); Zv.crossVectors(X, T); M.makeBasis(X, T, Zv).setPosition(p); this.chain.setMatrixAt(i++, M); d += CHAIN.pitch; }
      acc += l;
    }
    this.chain.count = i; this.chain.instanceMatrix.needsUpdate = true;
  }

  /* Camera: frames the pendant whatever the name length, or lines it up with the photo at real scale. */
  frame(w, h, dt, snap) {
    const n = this.state, s = this.size, model = n.view === 'model', c = this.cam; c.aspect = w / h; let D, x, y; const k = snap ? 1e9 : 5;
    this.zoom = damp(this.zoom, this.zoomTo, snap ? 1e9 : 9, dt);
    if (model) {
      const f = Math.max(w / PHOTO.w, h / PHOTO.h) * this.zoom, pend = PHOTO.neckY + (this.neckY) * PHOTO.mm, fy = PHOTO.focus + (pend - PHOTO.focus) * clamp((this.zoom - 1) * 1.2, 0, 1), ox = clamp(w / 2 - PHOTO.neckX * f, w - PHOTO.w * f, 0), oy = clamp(h / 2 - fy * f, h - PHOTO.h * f, 0);
      this.place = { f, ox, oy }; D = h / (f * PHOTO.mm) / 2 / TAN; x = ((w / 2 - ox) / f - PHOTO.neckX) / PHOTO.mm; y = this.neckY - ((h / 2 - oy) / f - PHOTO.neckY) / PHOTO.mm; this.D = D; this.x = x; this.y = y;
    } else {
      const wide = Math.max(s.w / .70, 30), tall = Math.max(s.h / .45, 30); let vh = Math.max(tall, wide / c.aspect); const near = vh; if (this.overview > 0) vh = Math.max(vh, this.neckY * 1.3 + 44, 150 / c.aspect);
      const vz = vh / this.zoom; D = vz / 2 / TAN; y = this.overview > 0 ? vh * .5 + s.bottom - 14 : vz * .085 + (n.chain - 18) * near * .022 / this.zoom; x = s.cx * clamp(this.zoom - .6, 0, 1) * 0 + s.cx;
      this.D = damp(this.D || D, D, k, dt); this.x = damp(this.x || 0, x, k, dt); this.y = damp(this.y || 0, y, k, dt);
    }
    c.position.set(this.x, this.y, this.D); c.near = Math.max(this.D - 220, 5); c.far = this.D + 260; c.updateProjectionMatrix();
    const fl = this.floor; fl.position.set(s.cx, s.bottom - 7.5, 0); fl.scale.set(s.w * 1.25, 7, 1);
    if (model) this.photo.style.transform = `translate(${this.place.ox}px,${this.place.oy}px) scale(${this.place.f})`;
  }

  step(dt) {
    const c = this.cur, g = this.goal, k = this.snap ? 1e9 : 11; for (const e of ['L', 'R']) c[e].lerp(g[e], 1 - Math.exp(-k * dt)); c.len = damp(c.len, this.state.chain || 18, this.snap ? 1e9 : 6, dt);
    const model = this.state.view === 'model'; this.idle += dt; this.overview = Math.max(0, this.overview - dt);
    const ly = model ? .22 : 1.15, lp = model ? .12 : .5; this.yaw = clamp(this.yaw, -ly, ly); this.pitch = clamp(this.pitch, -lp * .6, lp);
    let y = this.yaw, p = this.pitch;
    if (!this.still && !this.drag && !this.picked && this.idle > 1.6) { this.t += dt; const amp = model ? .1 : .62, w = 1 - Math.exp(-(this.idle - 1.6) * .9), sway = Math.sin(this.t * .42) * amp; this.yaw += (sway - this.yaw) * Math.min(1, w * dt * 1.6); this.pitch += ((model ? .02 : .07 + .05 * Math.sin(this.t * .27)) - this.pitch) * Math.min(1, w * dt); y = this.yaw; p = this.pitch; }
    this.turn.rotation.set(model ? 0 : p, model ? 0 : y, 0); this.name.rotation.set(model ? p : 0, model ? y : 0, 0);
    const [cx, cy] = this.name.userData.c || [0, 0], v = new V3(-cx * (this.em || 1), -cy * (this.em || 1), 0).applyEuler(this.name.rotation); this.name.position.copy(v); this.hang();
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.quad, this.flat); }
  blur(n, spread) { const [a, b] = this.rt, u = this.qBlur.uniforms; for (let i = 0; i < n; i++) { u.t.value = a.texture; u.d.value.set(spread * (i + 1) / a.width, 0); this.pass(this.qBlur, b); u.t.value = b.texture; u.d.value.set(0, spread * (i + 1) / a.height); this.pass(this.qBlur, a); } }
  draw(w, h, all = true) {
    const r = this.r, [a, b] = this.rt, W = Math.max(2, Math.round(w / 3)), H = Math.max(2, Math.round(h / 3)), model = this.state.view === 'model'; if (a.width !== W || a.height !== H) { a.setSize(W, H); b.setSize(W, H); }
    r.info.reset(); const fl = this.floor.visible, kits = Object.values(this.kits), stones = kits.flatMap((k) => [k.iSmall, k.iBig]), mark = this.mark.visible, swap = (on) => { this.floor.visible = on ? false : fl; this.mark.visible = on ? false : mark; for (const q of [this.letters, this.parts, this.chain, this.iCup, this.iBox, this.iBead]) { if (on) { q.userData.m = q.material; q.material = this.black; } else q.material = q.userData.m; } }, gems = stones.some((q) => q.count);
    if (kits.some((k) => k.iSmall.count)) { // refresh the 16 views for this moment's angle
      this.scene.updateMatrixWorld(); const { uDir: { value: d }, uRight: { value: x }, uUp: { value: y } } = this.axes, m = new THREE.Matrix4(), q = new THREE.Quaternion(), w = this.name.getWorldQuaternion(new THREE.Quaternion()); d.copy(this.name.getWorldPosition(new V3())).sub(this.cam.position).normalize(); x.set(0, 1, 0).cross(d).negate().normalize(); y.copy(d).cross(x).negate().normalize();
      const busy = kits.filter((k) => k.iSmall.count), full = all || this.fresh, beat = this.beat = (this.beat || 0) + 1, now = full ? busy : [busy[(beat >> 1) % busy.length]]; this.fresh = false; // half a sheet per frame is enough while it turns
      for (const k of now) { k.view.forEach((t, i) => k.trace.uniforms.uRot.value[i].setFromMatrix4(m.makeRotationFromQuaternion(q.multiplyQuaternions(w, t)))); const n = k.sheet.width, half = Math.round(n / 8) * 4; k.sheet.scissorTest = !full; k.sheet.scissor.set(0, full || beat & 1 ? 0 : half, n, half); this.pass(k.trace, k.sheet); }
    }
    r.setRenderTarget(null); r.clear();
    if (model) { swap(true); stones.forEach((q) => { q.visible = false; }); r.setRenderTarget(a); r.clear(); r.render(this.scene, this.cam); swap(false); stones.forEach((q) => { q.visible = true; }); const mm = H / (2 * TAN * this.D); this.blur(2, clamp(mm * .45, .4, 3)); this.qShade.uniforms.t.value = a.texture; this.qShade.uniforms.o.value.set(-.9 * mm / W, 1.7 * mm / H); this.pass(this.qShade, null); }
    if (gems) { swap(true); this.gems.forEach((q) => { q.uniforms.uMask.value = true; }); r.setRenderTarget(a); r.clear(); r.render(this.scene, this.cam); this.gems.forEach((q) => { q.uniforms.uMask.value = false; }); swap(false); this.blur(2, 1.1); }
    r.setRenderTarget(null); r.render(this.scene, this.cam);
    if (gems) { this.qGlow.uniforms.t.value = a.texture; this.qGlow.uniforms.k.value = model ? .2 : this.state.dark ? .3 : .22; this.pass(this.qGlow, null); }
  }
  tick(now) {
    if (this.dead) return; this.raf = requestAnimationFrame((q) => this.tick(q)); if (!this.visible || document.hidden || !this.shown) { this.prev = now; return; }
    const ms = now - (this.prev || now), dt = Math.min(.05, ms / 1000); this.prev = now; const w = this.stage.clientWidth, h = this.stage.clientHeight; if (!w || !h) return;
    // steady speed: lower the pixel ratio a little when frames take too long
    if (ms > 0 && ms < 200) { this.avg = (this.avg || 16) * .95 + ms * .05; this.stats.frameMs = this.avg; this.slow = this.avg > 21 ? (this.slow || 0) + 1 : 0; if (this.slow > 50 && this.maxRatio > 1) { this.maxRatio = Math.max(1, this.maxRatio * .85); this.slow = 0; this.avg = 16; } }
    if (this.w !== w || this.h !== h || this.ratio !== this.maxRatio) { this.w = w; this.h = h; this.ratio = this.maxRatio; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.snap = true; }
    this.step(dt); this.frame(w, h, dt, this.snap); this.snap = false; this.draw(w * this.ratio, h * this.ratio, false);
  }

  listen() {
    const c = this.canvas, on = (e, t, f, o) => { e.addEventListener(t, f, o); this.off.push(() => e.removeEventListener(t, f, o)); }, P = new Map(); let gap = 0, tap = null;
    on(c, 'pointerdown', (e) => { P.set(e.pointerId, [e.clientX, e.clientY]); try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } this.drag = true; this.idle = 0; this.overview = 0; tap = P.size === 1 ? [e.clientX, e.clientY, performance.now()] : null; c.style.cursor = 'grabbing'; if (P.size === 2) { const [a, b] = [...P.values()]; gap = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    on(c, 'pointermove', (e) => { const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 6) return; tap = null; P.set(e.pointerId, [e.clientX, e.clientY]); this.idle = 0; if (P.size === 1) { this.yaw += dx * .0062; this.pitch += dy * .0045; } else { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoomBy(g / gap); gap = g; } });
    const up = (e) => { P.delete(e.pointerId); gap = 0; this.drag = P.size > 0; if (!P.size) c.style.cursor = 'grab'; }; on(c, 'pointerup', (e) => { const t = tap; tap = null; up(e); if (t && performance.now() - t[2] < 500) this.pick(e.clientX, e.clientY); }); on(c, 'pointercancel', up); on(c, 'lostpointercapture', up);
    on(c, 'wheel', (e) => { const z = this.zoomTo; this.zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * .0016)); if (Math.abs(z - this.zoomTo) > 1e-4) e.preventDefault(); }, { passive: false });
    on(c, 'keydown', (e) => { const k = { ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] }[e.key]; if (k) { this.yaw += k[0]; this.pitch += k[1]; this.idle = 0; e.preventDefault(); } else if (e.key === '+' || e.key === '=') this.zoomBy(1.15); else if (e.key === '-') this.zoomBy(1 / 1.15); });
    on(c, 'webglcontextlost', (e) => e.preventDefault()); on(c, 'webglcontextrestored', () => { this.rebuild(); });
    this.visible = true; if ('IntersectionObserver' in window) { const io = new IntersectionObserver((q) => { this.visible = q[q.length - 1].isIntersecting; }); io.observe(this.stage); this.off.push(() => io.disconnect()); }
    this.raf = requestAnimationFrame((q) => this.tick(q));
  }
  zoomBy(f) { const m = this.state.view === 'model'; this.zoomTo = clamp(this.zoomTo * f, m ? 1 : .55, m ? 2.4 : 2.8); this.idle = 0; this.overview = 0; }

  /* PNG of exactly what is on the stage, at any size. */
  async snapshot({ width = 1600, height = 2000 } = {}) {
    const keep = [this.D, this.x, this.y, this.zoom, this.overview]; clearTimeout(this.wait); if (this.wait) await this.rebuild(); this.wait = 0; this.overview = 0; const mark = this.mark.visible; this.mark.visible = false;
    this.r.setPixelRatio(1); this.r.setSize(width, height, false); this.D = 0; this.step(0); this.frame(width, height, 0, true); this.draw(width, height);
    const o = document.createElement('canvas'); o.width = width; o.height = height; const g = o.getContext('2d'), c = this.state.dark ? DARK : LIGHT;
    if (this.state.view === 'model') { await this.photo.decode().catch(() => 0); const p = this.place; this.r.setRenderTarget(null); this.draw(width, height); g.drawImage(this.photo, p.ox, p.oy, PHOTO.w * p.f, PHOTO.h * p.f); }
    else { g.save(); g.translate(width * .5, height * .42); g.scale(width * .9, height * .8); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, c.a); q.addColorStop(1, c.b); g.fillStyle = q; g.fillRect(-2, -2, 4, 4); g.restore(); }
    g.drawImage(this.canvas, 0, 0, width, height); [this.D, this.x, this.y, this.zoom, this.overview] = keep; this.ratio = 0; this.snap = false; this.mark.visible = mark;
    return new Promise((ok, no) => o.toBlob((b) => b ? ok(b) : no(new Error('image')), 'image/png'));
  }
  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); clearTimeout(this.wait); this.off.forEach((f) => f()); this.scene?.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); }); const kits = Object.values(this.kits || {}); kits.forEach((k) => { k.geo.dispose(); k.sheet.dispose(); k.trace.dispose(); });
    [...(this.metals || []), ...(this.gems || []), this.black, this.mark?.material, this.qBlur, this.qGlow, this.qShade, this.floor?.material].forEach((m) => m?.dispose()); [this.env, this.light, this.U?.uNor.value, this.floor?.material.map, ...(this.rt || [])].forEach((t) => t?.dispose()); this.r?.dispose(); this.stage.replaceChildren();
  }
}
