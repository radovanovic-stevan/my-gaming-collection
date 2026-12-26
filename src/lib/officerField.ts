import * as THREE from 'three';
import type { Faction, Officer } from './officerRoster';
import { FACTIONS, honour, portrait } from './officers';

/*
 * The field: a war banner for everyone, planted in ranks on a hillside. Everything in it is drawn by the shaders
 * below, except the officer who steps out beside an opened banner: that's a picture. Colours are display values throughout, so the renderer must not
 * convert them. Light never pulses: all the movement comes from wind.
 */

export type Hour = 'dawn' | 'day' | 'dusk' | 'night';
export interface FieldBanner {
  officer: Officer;
  /** Earns the gold. */
  total: number;
  /** The number on the cloth, which also sets the height: the total or the average. */
  level: number;
  /** Standing in the ranks, or sunk out of sight. */
  shown: boolean;
}
export interface Field {
  /** Everyone, best first: the order they fill the ranks in, front to back. */
  setBanners(list: FieldBanner[]): void;
  focus(id: string | null): void;
  setHour(hour: Hour): void;
  home(): void;
  dispose(): void;
}
interface Callbacks {
  onHover(id: string | null, x: number, y: number): void;
  onPick(id: string | null): void;
}

const rgb = (hex: string) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]);

const PALETTES: Record<Hour, { top: string; mid: string; low: string; ink: string; fog: string; sun: string; grassA: string; grassB: string; light: number; sunY: number; sunX: number; sunR: number }> = {
  dawn: { top: '#3a5468', mid: '#a18e93', low: '#d9b09a', ink: '#2c4152', fog: '#bd9f97', sun: '#f3dcc0', grassA: '#2f3c2c', grassB: '#7f8558', light: 0.95, sunX: -0.12, sunY: 0.14, sunR: 0.055 },
  day: { top: '#617f8d', mid: '#9db0ae', low: '#c6c6b2', ink: '#3a5158', fog: '#a9b1a4', sun: '#efe8d2', grassA: '#33472a', grassB: '#84935a', light: 1, sunX: 0.36, sunY: 0.2, sunR: 0.04 },
  dusk: { top: '#1f1b33', mid: '#6f363f', low: '#cd7a48', ink: '#1d1828', fog: '#7b433f', sun: '#eda05c', grassA: '#1f1c1a', grassB: '#6e5130', light: 0.86, sunX: 0.24, sunY: 0.15, sunR: 0.1 },
  night: { top: '#060a16', mid: '#101d34', low: '#294159', ink: '#0a1322', fog: '#182a3e', sun: '#dbe3ea', grassA: '#0c1718', grassB: '#2b4440', light: 0.68, sunX: 0.3, sunY: 0.19, sunR: 0.05 },
};
const DYES: Record<Faction, [string, string]> = {
  wei: ['#33609f', '#152a50'],
  wu: ['#b1382d', '#551713'],
  shu: ['#33875a', '#123f27'],
  jin: ['#2e8f9b', '#10434a'],
  han: ['#7d7193', '#352e44'],
  sengoku: ['#b8721f', '#572f0a'],
  myth: ['#7a4096', '#341748'],
};

// The cloth, in metres, and its texture. The texture's shape has to match the cloth's.
const W = 1.25;
const H = 3.2;
const TW = 288;
const TH = 736;
const FRONT = 13;
const ROW = 2.5;
const FILE = 1.9;

const NOISE = /* glsl */ `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a*noise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
`;
const FOG = /* glsl */ `
  uniform vec3 uFog;
  vec3 mist(vec3 c, vec3 w){ float d = distance(w, cameraPosition); return mix(c, uFog, 1. - exp(-pow(d * .0135, 1.8))); }
`;

/** The lie of the land: flat by the camera, climbing away from it so the back ranks see over the front. */
function ground(x: number, z: number) {
  const r = Math.hypot(x, z);
  const t = Math.min(1, Math.max(0, (-z + 2) / 12));
  const climb = 0.34 * Math.max(0, Math.min(r, 52) - 12) * t * t * (3 - 2 * t);
  return climb + 0.22 * Math.sin(x * 0.31 + z * 0.17) + 0.16 * Math.sin(x * 0.13 - z * 0.37);
}

/** Paints one banner's ink: seal, name in kanji, name in English, level. White on black; the shader does the colour. */
function paint(ctx: CanvasRenderingContext2D, o: Officer, level: number, scale: number) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, TW, TH);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const brush = "'Yuji Boku Officers', 'Hiragino Mincho ProN', 'Yu Mincho', 'Songti SC', serif";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(TW / 2, 62, 25, 0, 7);
  ctx.stroke();
  ctx.font = "27px 'Hiragino Mincho ProN', 'Yu Mincho', serif";
  ctx.fillText(FACTIONS.find((f) => f.id === o.faction)!.kanji, TW / 2, 63);

  const chars = [...o.kanji];
  const size = Math.min(172, 412 / chars.length);
  ctx.font = `${size}px ${brush}`;
  chars.forEach((c, i) => {
    const y = 308 + (i - (chars.length - 1) / 2) * size * 1.02;
    if (c !== 'ー') return ctx.fillText(c, TW / 2, y);
    // The long-vowel mark stands upright in a column.
    ctx.save();
    ctx.translate(TW / 2, y);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(c, 0, 0);
    ctx.restore();
  });

  const words = o.name.split(' ');
  const lines = o.name.length > 11 && words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [o.name];
  ctx.font = "650 28px Inter, system-ui, sans-serif";
  lines.forEach((l, i) => ctx.fillText(l, TW / 2, 562 + (i - (lines.length - 1) / 2) * 31, 230));
  if (level) {
    ctx.font = "800 50px Inter, system-ui, sans-serif";
    ctx.fillText(String(level), TW / 2, 628);
  }
}

interface Stand {
  id: string;
  layer: number;
  seed: number;
  total: number;
  level: number;
  shown: boolean;
  delay: number;
  // Where it is and where it's going: distance and angle from the middle, pole height, how far it's sunk.
  r: number; a: number; h: number; s: number;
  tr: number; ta: number; th: number; ts: number;
  lit: number;
  x: number; y: number; z: number;
}

export async function createField(canvas: HTMLCanvasElement, officers: Officer[], cb: Callbacks): Promise<Field> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  // The ink is painted once, so the brush font has to be in first.
  await document.fonts.load("80px 'Yuji Boku Officers'", officers.map((o) => o.kanji).join('')).catch(() => {});

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 700);
  const count = officers.length;

  const v3 = () => ({ value: new THREE.Vector3() });
  const U = {
    uTime: { value: 20 }, uTop: v3(), uMid: v3(), uLow: v3(), uInk: v3(), uFog: v3(), uSun: v3(), uGrassA: v3(), uGrassB: v3(),
    uLight: { value: 1 }, uSunDir: v3(), uSunR: { value: 0.05 },
  };
  const shader = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}, uniforms = {}) =>
    new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: `precision highp float;\nprecision highp sampler2DArray;\nout vec4 outColor;\n${fragmentShader}`, uniforms: { ...U, ...uniforms }, ...more });
  const add = <T extends THREE.Object3D>(o: T, order = 0) => ((o.frustumCulled = false), (o.renderOrder = order), scene.add(o), o);

  // --- Sky -------------------------------------------------------------------
  add(new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), shader(
    `out vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }`,
    `in vec3 vDir; uniform vec3 uTop, uMid, uLow, uSun, uSunDir, uFog; uniform float uTime, uSunR; ${NOISE}
     void main(){
       vec3 d = normalize(vDir);
       vec3 c = mix(uLow, uMid, smoothstep(.02, .24, d.y));
       c = mix(c, uTop, smoothstep(.16, .62, d.y));
       float ang = acos(clamp(dot(d, uSunDir), -1., 1.));
       c = mix(c, uSun, .34 * exp(-ang * 5.));
       float disc = 1. - smoothstep(uSunR, uSunR + .0025, ang);
       c = mix(c, uSun, disc * .94);
       // Washes of cloud, brushed sideways.
       vec2 p = vec2(atan(d.x, -d.z) * 2.2, d.y * 11.);
       float w = fbm(p + vec2(uTime * .006, 0.) + fbm(p * 1.7) * .8);
       float cloud = smoothstep(.5, .82, w) * smoothstep(.02, .12, d.y) * (1. - smoothstep(.4, .75, d.y));
       c = mix(c, mix(uFog, uSun, .3), cloud * .5);
       // Stars, only against a dark sky, and they don't twinkle.
       vec2 sp = vec2(atan(d.x, -d.z), d.y) * 90.;
       float sh = hash(floor(sp));
       float star = step(.972, sh) * (1. - smoothstep(.0, .05 + .09 * fract(sh * 91.), length(fract(sp) - .5)));
       c += star * (1. - smoothstep(.05, .2, uTop.b)) * (1. - cloud) * smoothstep(.06, .25, d.y) * (1. - step(ang, uSunR + .01)) * .75;
       c = mix(uFog, c, smoothstep(-.03, .07, d.y));
       outColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 128., 1.);
     }`, { side: THREE.BackSide, depthWrite: false, depthTest: false })), -20);

  // --- Mountains, one wash of ink behind another -------------------------------
  [[330, 74, 0.16, 3.1], [250, 54, 0.32, 9.7], [180, 37, 0.52, 21.3], [120, 21, 0.76, 40.9]].forEach(([radius, height, depth, seed], i) => {
    const g = new THREE.CylinderGeometry(radius, radius, height * 1.5, 160, 1, true, Math.PI - 2.1, 4.2);
    const m = add(new THREE.Mesh(g, shader(
      `out vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      `in vec2 vUv; uniform vec3 uInk, uFog, uMid; uniform float uTime, uDepth, uSeed; ${NOISE}
       void main(){
         float x = vUv.x * 9. + uSeed;
         float n = fbm(vec2(x, uSeed));
         float ridge = .16 + .5 * pow(n, 1.25) + .22 * pow(1. - abs(2. * noise(vec2(x * 1.6, uSeed + 4.)) - 1.), 2.) + .035 * fbm(vec2(x * 14., 1.));
         float under = ridge - vUv.y;
         float a = smoothstep(0., .007, under);
         // Dark at the crest and thinning into mist, with dry-brush streaks running down the slope.
         float wash = exp(-under * 4.2);
         float dry = fbm(vec2(x * 7. + under * 5., under * 22.));
         vec3 c = mix(mix(uFog, uMid, .25), uInk, uDepth * (wash * .82 + .12) * (.72 + .5 * dry));
         float drift = fbm(vec2(vUv.x * 7. - uTime * .008, vUv.y * 5. + uSeed));
         a *= smoothstep(.02, .2 + .25 * drift, vUv.y);
         outColor = vec4(c, a);
       }`, { transparent: true, depthWrite: false, side: THREE.BackSide }, { uDepth: { value: depth }, uSeed: { value: seed } })), -19 + i);
    m.position.y = height * 0.75 - 6 + i * 1.5;
  });

  // --- Ground ------------------------------------------------------------------
  const land = new THREE.PlaneGeometry(240, 170, 120, 90).rotateX(-Math.PI / 2).translate(0, 0, -38);
  const lp = land.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lp.count; i++) lp.setY(i, ground(lp.getX(i), lp.getZ(i)));
  add(new THREE.Mesh(land, shader(
    `out vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    `in vec3 vW; uniform vec3 uGrassA, uGrassB; uniform float uLight; ${NOISE} ${FOG}
     void main(){
       float n = fbm(vW.xz * .22), f = fbm(vW.xz * 1.9);
       vec3 c = mix(uGrassA * .72, uGrassB * .62, n * .55 + f * .3);
       c = mist(c, vW);
       c = mix(c, uFog, smoothstep(44., 68., length(vW.xz)));
       outColor = vec4(c, 1.);
     }`)));

  // --- Grass -------------------------------------------------------------------
  const rand = ((n) => () => ((n = Math.imul(n ^ (n >>> 15), 2246822519) + 0x9e3779b9), ((n ^ (n >>> 13)) >>> 0) / 2 ** 32))(7);
  const blades = Math.min(innerWidth, innerHeight) < 600 ? 18000 : 52000;
  const grass = new THREE.InstancedBufferGeometry();
  grass.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.62, 0.5, 0, 0.62, 0.5, 0, 0, 1, 0], 3));
  grass.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const gp = new Float32Array(blades * 4);
  for (let i = 0; i < blades; i++) {
    const z = 16 - Math.pow(rand(), 0.8) * 66;
    const x = (rand() * 2 - 1) * (22 + Math.max(0, 14 - z) * 0.62);
    gp.set([x, ground(x, z) - 0.03, z, rand()], i * 4);
  }
  grass.setAttribute('aAt', new THREE.InstancedBufferAttribute(gp, 4));
  add(new THREE.Mesh(grass, shader(
    `in vec4 aAt; uniform float uTime; out float vT; out float vR; out vec3 vW;
     void main(){
       float t = position.y, s = aAt.w * 6.28;
       float tall = (.28 + .5 * fract(aAt.w * 7.3)) * (1. + .7 * smoothstep(2., 16., aAt.z));
       float gust = sin(aAt.x * .22 - uTime * 1.1 + aAt.z * .12) * .5 + .5;
       float bend = (.06 + .2 * gust + .05 * sin(uTime * 2.3 + s)) * t * t * tall;
       vec3 p = vec3(aAt.x + position.x * .05 * cos(s * .3) + bend, aAt.y + t * tall - bend * .3, aAt.z + sin(s) * t * .12);
       vT = t; vR = fract(aAt.w * 31.7) * .7 + gust * .3; vW = p;
       gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
     }`,
    `in float vT; in float vR; in vec3 vW; uniform vec3 uGrassA, uGrassB; ${FOG}
     void main(){ outColor = vec4(mist(mix(uGrassA * .8, mix(uGrassA, uGrassB, .16 + .42 * vR), vT), vW), 1.); }`, { side: THREE.DoubleSide })));

  // --- Banners -----------------------------------------------------------------
  const ink = new Uint8Array(TW * TH * count);
  const inkTex = new THREE.DataArrayTexture(ink, TW, TH, count);
  inkTex.format = THREE.RedFormat;
  inkTex.minFilter = THREE.LinearMipmapLinearFilter;
  inkTex.magFilter = THREE.LinearFilter;
  inkTex.generateMipmaps = true;
  inkTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const small = new OffscreenCanvas(TW, TH).getContext('2d', { willReadFrequently: true }) as unknown as CanvasRenderingContext2D;
  const drawLayer = (i: number, level: number) => {
    paint(small, officers[i], level, 1);
    const px = small.getImageData(0, 0, TW, TH).data;
    for (let k = 0, o = i * TW * TH; k < TW * TH; k++) ink[o + k] = px[k * 4];
  };
  // The banner being looked at gets a sharper copy of its own.
  const heroCanvas = document.createElement('canvas');
  heroCanvas.width = TW * 3;
  heroCanvas.height = TH * 3;
  const heroCtx = heroCanvas.getContext('2d')!;
  const heroTex = new THREE.CanvasTexture(heroCanvas);
  heroTex.flipY = false;
  heroTex.anisotropy = inkTex.anisotropy;
  const uHero = { value: -1 };
  const sharpen = (s: Stand) => { paint(heroCtx, officers[s.layer], s.level, 3); heroTex.needsUpdate = true; };

  // aAt: base of the pole and its angle. aLook: pole height, honours, seed, how lit. aWho: layer, faction.
  const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const who = new THREE.InstancedBufferAttribute(new Float32Array(officers.flatMap((o, i) => [i, FACTIONS.findIndex((f) => f.id === o.faction)])), 2);
  const planted = (g: THREE.BufferGeometry) => {
    const inst = new THREE.InstancedBufferGeometry();
    inst.index = g.index;
    for (const k of ['position', 'normal', 'uv']) inst.setAttribute(k, g.attributes[k]);
    inst.instanceCount = count;
    inst.setAttribute('aAt', at);
    inst.setAttribute('aLook', look);
    inst.setAttribute('aWho', who);
    return inst;
  };
  const PLACE = /* glsl */ `
    in vec4 aAt, aLook; in vec2 aWho;
    vec3 place(vec3 p){ return aAt.xyz + vec3(cos(aAt.w), 0., sin(aAt.w)) * p.x + vec3(0., p.y, 0.) + vec3(-sin(aAt.w), 0., cos(aAt.w)) * p.z; }`;

  const cloth = add(new THREE.Mesh(planted(new THREE.PlaneGeometry(1, 1, 16, 34)), shader(
    `${PLACE}
     uniform float uTime; out vec2 vUv; out vec3 vN, vW; flat out vec4 vLook; flat out vec2 vWho;
     vec3 hang(vec2 q){
       float s = aLook.z * 6.28, v = q.y;
       float gust = .62 + .38 * sin(aAt.x * .22 - uTime * 1.1 + aAt.z * .12);
       // Tied along the pole and the crossbar; free at the far bottom corner.
       float free = smoothstep(0., .5, v) * (.22 + .78 * q.x);
       float w = sin(q.x * 3.6 + v * 3.1 - uTime * 2.1 + s) * .17 + sin(q.x * 7.5 - v * 4.4 - uTime * 3.3 + s * 2.) * .05;
       float sag = sin(q.x * 9.4 + s) * .018 * (1. - v);
       return vec3((q.x - .5) * ${W.toFixed(2)} - free * gust * .05, aLook.x - .16 - v * ${H.toFixed(2)} + free * gust * .05, (w + .1) * free * gust + sag + .04);
     }
     void main(){
       vUv = vec2(uv.x, 1. - uv.y);
       vec3 p = hang(vUv), px = hang(vUv + vec2(.02, 0.)), py = hang(vUv + vec2(0., .02));
       vec3 n = normalize(cross(px - p, p - py));
       vN = n; vLook = aLook; vWho = aWho; vW = place(p);
       gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
     }`,
    `in vec2 vUv; in vec3 vN, vW; flat in vec4 vLook; flat in vec2 vWho;
     uniform sampler2DArray uInkTex; uniform sampler2D uHeroTex; uniform float uHero, uLight; uniform vec3 uDye[7], uDeep[7], uSun; ${NOISE} ${FOG}
     float line(float d, float w){ float e = fwidth(d); return 1. - smoothstep(w - e, w + e, abs(d)); }
     // Old textile patterns, one a side: lattice, waves, triangles, bars, checks, hemp leaf, scales.
     float weave(int f, vec2 p){
       if (f == 0) { vec2 q = abs(fract(p * .5) - .5); return max(line(q.x - q.y, .035), line(q.x + q.y - .5, .035)); }
       if (f == 1 || f == 6) {
         if (f == 6) p.y = -p.y;
         float m = 0.;
         for (int k = 2; k >= 0; k--) { float row = floor(p.y * 2.) + float(k) - 1.; float ox = mod(row, 2.) * .5;
           vec2 c = vec2(floor(p.x - ox + .5) + ox, row * .5); float d = distance(p, c);
           if (d < .52) m = f == 1 ? max(line(d - .48, .025), max(line(d - .33, .025), line(d - .18, .025))) : line(d - .48, .04); }
         return m; }
       if (f == 2) { vec2 q = fract(p); return step(q.y, 1. - abs(q.x * 2. - 1.)) * .55; }
       if (f == 3) { return step(.72, fract(p.x + p.y)) * .6; }
       if (f == 4) { return mod(floor(p.x) + floor(p.y), 2.) * .5; }
       vec2 q = p * vec2(1., .577); float m = 0.;
       vec2 r = abs(fract(q) - .5);
       m = max(line(r.x, .02), max(line(r.y * 1.732 - r.x, .03), line(r.x + r.y * 1.732 - .5, .03)));
       return max(m, line(r.y * 1.732 + r.x * .5 - .43, .02) * .8);
     }
     void main(){
       float notch = 1. - .062 * (1. - abs(vUv.x * 2. - 1.));
       if (vUv.y > notch) discard;
       int f = int(vWho.y + .5); float tier = vLook.y;
       vec2 m = vUv * vec2(${W.toFixed(2)}, ${H.toFixed(2)});
       vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
       vec3 dye = mix(uDye[f], uDeep[f], smoothstep(.1, 1., vUv.y) * .85);
       // Before any level the cloth is weathered; the first one brings out the dye.
       dye = tier < .5 ? mix(dye, vec3(dot(dye, vec3(.33))) * 1.05 + .05, .3) : dye;
       // Gold lettering needs a darker cloth to read against.
       if (tier > 3.5) dye *= .5;
       if (tier > 4.5) dye = mix(dye * .64, vec3(.055, .045, .05), .55);
       float far = smoothstep(34., 12., distance(vW, cameraPosition));
       float ends = smoothstep(.3, .0, vUv.y) + smoothstep(.62, 1., vUv.y);
       dye += (tier > 4.5 ? .5 * uDye[f] : vec3(.13, .12, .1)) * weave(f, m * 5.2) * (.25 + .75 * ends) * (.35 + .65 * far);
       dye *= .93 + .1 * noise(vUv * vec2(9., 23.) + vWho.x) + .05 * far * (hash(floor(m * 150.)) - .5);

       float sheen = .5 + .5 * sin(n.x * 5. + vUv.y * 7. + 1.);
       vec3 gold = mix(vec3(.5, .33, .1), vec3(.96, .8, .46), sheen * .75);
       float edge = min(min(m.x, ${W.toFixed(2)} - m.x), min(m.y, (notch - vUv.y) * ${H.toFixed(2)}));
       float trim = 0.;
       if (tier > .5) trim = 1. - smoothstep(.022, .03, edge);
       if (tier > 1.5) trim = max(trim, line(edge - .065, .009));
       if (tier > 2.5) trim = max(trim, step(.075, edge) * (1. - step(.17, edge)) * weave(5, m * 9.) * 1.2);
       if (tier > 2.5) trim = max(trim, line(edge - .175, .009));

       float a = abs(vWho.x - uHero) < .5 ? texture(uHeroTex, vUv).r : texture(uInkTex, vec3(vUv, vWho.x)).r;
       a = smoothstep(.2, .72, a);
       vec3 inkc = tier > 3.5 ? gold * 1.08 : vec3(.95, .91, .81);
       vec3 c = mix(dye, gold, clamp(trim, 0., 1.));
       c = mix(c, inkc, a * (tier < .5 ? .8 : 1.));

       float fold = dot(n, normalize(vec3(-.55, .35, .75)));
       float shade = .5 + .62 * max(fold, 0.);
       c *= shade * uLight;
       // Low sun coming through the cloth.
       c += uSun * dye * .16 * (1. - max(n.z, 0.)) * uLight;
       c = mix(c, c * 1.16 + .025, vLook.w);
       outColor = vec4(mist(c, vW), 1.);
     }`, { side: THREE.DoubleSide }, {
      uInkTex: { value: inkTex }, uHeroTex: { value: heroTex }, uHero,
      uDye: { value: FACTIONS.map((f) => rgb(DYES[f.id][0])) }, uDeep: { value: FACTIONS.map((f) => rgb(DYES[f.id][1])) },
    })));

  // The wood: pole, crossbar and the ornament on top, which turns gold with the second honour.
  const WOOD_F = `in vec3 vN, vW; flat in float vGold; uniform float uLight; uniform vec3 uSun; ${FOG}
     void main(){ vec3 n = normalize(vN); vec3 base = mix(vec3(.17, .105, .07), vec3(.78, .58, .24), vGold);
       float l = .42 + .7 * max(dot(n, normalize(vec3(-.5, .6, .6))), 0.);
       outColor = vec4(mist(base * l * uLight + uSun * vGold * .12 * pow(max(n.y, 0.), 3.), vW), 1.); }`;
  const wood = (g: THREE.BufferGeometry, body: string, gold: string) => add(new THREE.Mesh(planted(g), shader(
    `${PLACE} out vec3 vN, vW; flat out float vGold;
     void main(){ vec3 p = position; ${body} vGold = ${gold}; vW = place(p); vN = place(normal) - aAt.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`, WOOD_F)));
  const side = (-W / 2 - 0.03).toFixed(3);
  wood(new THREE.CylinderGeometry(0.032, 0.042, 1, 8, 1, true), `p = vec3(p.x + ${side}, (p.y + .5) * (aLook.x + .3) - .3, p.z);`, '0.');
  wood(new THREE.CylinderGeometry(0.022, 0.022, W + 0.12, 6).rotateZ(Math.PI / 2), `p.y += aLook.x - .15;`, 'step(1.5, aLook.y)');
  wood(new THREE.LatheGeometry([[0, 0.34], [0.03, 0.24], [0.075, 0.12], [0.05, 0.05], [0.085, 0.02], [0.05, -0.02], [0.03, -0.06]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 10), `p *= step(.5, aLook.y) * (.7 + .14 * aLook.y); p += vec3(${side}, aLook.x + .02, 0.);`, 'step(.5, aLook.y)');

  // A soft shadow on the grass, falling towards the viewer.
  const shadow = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  add(new THREE.Mesh(planted(shadow), shader(
    `${PLACE} out vec2 vUv; void main(){ vUv = uv; vec3 p = vec3(position.x * 2.1, .1, position.z * 3.2 + .9); gl_Position = projectionMatrix * viewMatrix * vec4(place(p), 1.); }`,
    `in vec2 vUv; void main(){ vec2 q = (vUv - vec2(.5, .62)) * 2.; outColor = vec4(0., 0., 0., .42 * exp(-dot(q, q) * 4.)); }`,
    { transparent: true, depthWrite: false })), 1);

  // --- The officer beside the opened banner -----------------------------------------
  const uArt: { value: THREE.Texture | null } = { value: null };
  const uShow = { value: 0 };
  const figure = add(new THREE.Mesh(new THREE.PlaneGeometry(538 / 460, 1), shader(
    `out vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    `in vec2 vUv; uniform sampler2D uArt; uniform float uShow, uLight; uniform vec3 uFog;
     void main(){
       vec4 t = texture(uArt, vUv);
       // They're up in the air with the banner, so their feet are lost in the mist.
       float a = uShow * smoothstep(.0, .2, vUv.y);
       outColor = vec4(mix(t.rgb * mix(.8, 1.06, uLight), uFog * t.a, .04 + .3 * (1. - smoothstep(.0, .34, vUv.y))), t.a) * a;
     }`, { transparent: true, premultipliedAlpha: true, depthWrite: false, depthTest: false }, { uArt, uShow })), 4);
  figure.visible = false;
  let posed: Stand | null = null;
  let ready = false;
  const loader = new THREE.TextureLoader();
  function pose(s: Stand | null) {
    posed = s;
    ready = false;
    const url = s && portrait(officers[s.layer]);
    if (!url) return;
    loader.load(url, (t) => {
      if (posed !== s || gone) return t.dispose();
      t.premultiplyAlpha = true;
      t.anisotropy = inkTex.anisotropy;
      uArt.value?.dispose();
      uArt.value = t;
      ready = true;
      wake();
    });
  }
  /** One leaves before the next arrives. */
  function present(dt: number) {
    const goal = ready && posed === focused ? 1 : 0;
    uShow.value += (goal - uShow.value) * ease(dt, goal ? 3.2 : 9);
    if (Math.abs(goal - uShow.value) > 0.01) wake(200);
    if (posed !== focused && uShow.value < 0.02) { uShow.value = 0; pose(focused); }
    figure.visible = uShow.value > 0.004;
    if (!figure.visible || !posed) return;
    const wide = width > 760;
    const tall = wide ? 4.5 : 3.5;
    const x = (wide ? -1.95 : -1.2) - (1 - uShow.value) * 0.5;
    figure.scale.setScalar(tall);
    figure.rotation.y = -posed.a;
    figure.position.set(posed.x + Math.cos(posed.a) * x - Math.sin(posed.a) * 0.5, posed.y + posed.h - (wide ? 1.95 : 2.05), posed.z + Math.sin(posed.a) * x + Math.cos(posed.a) * 0.5);
  }

  // --- In the air: snow, petals, seeds or leaves, by the season --------------------
  const season = Math.floor(((new Date().getMonth() + 1) % 12) / 3);
  const motes = new THREE.BufferGeometry();
  const many = [520, 260, 150, 220][season];
  motes.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: many * 3 }, rand), 3));
  add(new THREE.Points(motes, shader(
    `uniform float uTime, uPx; out float vR; out float vTurn;
     void main(){ float s = position.x * 91.7 + position.z * 37.;
       float fall = ${['.045', '.03', '-.008', '.04'][season]}, blow = ${['.02', '.035', '.012', '.04'][season]};
       vec3 q = fract(position + vec3(uTime * blow, -uTime * fall * (.6 + .8 * position.x), 0.));
       vec3 p = vec3((q.x - .5) * 62. + sin(uTime * .7 + s) * .6, q.y * 24. - 1., 14. - position.z * 52.);
       vR = fract(s); vTurn = uTime * (.5 + vR) + s;
       vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
       gl_PointSize = min(uPx * ${['.07', '.13', '.05', '.16'][season]} * (.6 + .7 * vR) / -mv.z, 26.); }`,
    `in float vR; in float vTurn; uniform float uLight; void main(){ vec2 p = gl_PointCoord * 2. - 1.;
       float c = cos(vTurn), s = sin(vTurn); p = mat2(c, -s, s, c) * p;
       ${season === 0 || season === 2 ? 'float a = exp(-dot(p, p) * 3.5) * .75;' : 'float a = 1. - smoothstep(.75, .95, length(p * vec2(1., 1.7 + .8 * sin(vTurn * .7))) + .18 * p.x);'}
       vec3 col = ${['vec3(.88, .91, .95)', 'mix(vec3(.93, .74, .77), vec3(.86, .58, .64), vR)', 'vec3(.88, .82, .56)', 'mix(vec3(.72, .27, .12), vec3(.82, .55, .18), vR)'][season]};
       if (a < .02) discard; outColor = vec4(col * uLight, a * .8); }`,
    { transparent: true, depthWrite: false }, { uPx: { get value() { return canvas.height / (2 * Math.tan((camera.fov * Math.PI) / 360)); } } })), 5);

  // --- Birds, far off --------------------------------------------------------------
  const flock = new THREE.InstancedBufferGeometry();
  flock.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, -1.5, 0, -0.25, 0, 0, 0.35, 1.5, 0, -0.25, 0, 0, -0.35], 3));
  flock.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: 13 }, (_, i) => [Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 3.4 + rand(), Math.ceil(i / 2) * -2.6 + rand() * 1.2, rand()]).flat()), 3));
  add(new THREE.Mesh(flock, shader(
    `in vec3 aB; uniform float uTime; void main(){ float x = mod(uTime * 2.2 + 60., 340.) - 170.;
       float flap = sin(uTime * (4. + aB.z) + aB.z * 9.) * .5 + .25;
       vec3 p = vec3(position.x * .9, abs(position.x) * flap * .6, position.z);
       vec3 w = vec3(x + aB.y + p.z, 38. + aB.x * .25 + p.y + sin(uTime * .2) * 2., -112. + aB.x + p.x);
       gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    `uniform vec3 uInk, uFog; void main(){ outColor = vec4(mix(uInk, uFog, .25), 1.); }`, { side: THREE.DoubleSide })), 2);

  // --- Who stands where ---------------------------------------------------------------
  const stands: Stand[] = officers.map((o, layer) => ({ id: o.id, layer, seed: rand(), total: 0, level: -1, shown: false, delay: 0, r: 24, a: 0, h: 3.7, s: 1, tr: 24, ta: 0, th: 3.7, ts: 1, lit: 0, x: 0, y: 0, z: 0 }));
  const byId = new Map(stands.map((s) => [s.id, s]));
  let focused: Stand | null = null;
  let hovered: Stand | null = null;
  let first = true;
  let fit: { x: number; z: number }[] = [];

  /** Each side gets a slice of the hillside as wide as its numbers, and fills it from the front. */
  function form(list: FieldBanner[]) {
    const shown = list.filter((b) => b.shown);
    const arc = Math.min(1.62, 0.5 + shown.length * 0.012);
    const sides = FACTIONS.map((f) => shown.filter((b) => b.officer.faction === f.id)).filter((s) => s.length);
    const spans = sides.map((s) => Math.max(FILE / FRONT, (arc * s.length) / shown.length));
    const gap = 0.045;
    let from = -(spans.reduce((n, s) => n + s, 0) + gap * (sides.length - 1)) / 2;
    sides.forEach((s, k) => {
      let i = 0;
      for (let row = 0; i < s.length; row++) {
        const r = FRONT + row * ROW;
        const files = Math.max(1, Math.floor((spans[k] * r) / FILE + 0.05));
        const here = s.slice(i, i + files);
        const step = spans[k] / files;
        // The best stand in the middle of the front rank, the next to either side of them.
        here.forEach((b, n) => {
          const stand = byId.get(b.officer.id)!;
          const slot = Math.ceil(n / 2) * (n % 2 ? 1 : -1);
          stand.tr = r;
          stand.ta = from + spans[k] / 2 + (slot + (files % 2 ? 0 : 0.5)) * step + (files > 1 && row % 2 ? step * 0.25 : 0);
          stand.delay = still ? 0 : (first ? 0.35 : 0) + row * 0.07 + Math.abs(stand.ta) * 0.35 + stand.seed * 0.15;
        });
        i += files;
      }
      from += spans[k] + gap;
    });
    fit = shown.map((b) => byId.get(b.officer.id)!).map((s) => ({ x: Math.abs(s.tr * Math.sin(s.ta)) + 1.2, z: -s.tr * Math.cos(s.ta) }));
    const top = Math.max(1, ...list.map((b) => b.level));
    for (const b of list) {
      const s = byId.get(b.officer.id)!;
      s.th = 3.7 + 2.5 * Math.sqrt(b.level / top) * Math.min(1, 0.4 + b.total / 300);
      s.ts = b.shown ? 0 : 1;
      // Newcomers rise where they'll stand, not from where they last were.
      if (b.shown && s.s > 0.98) (s.r = s.tr), (s.a = s.ta);
      if (!b.shown) s.delay = still ? 0 : s.seed * 0.25;
      s.shown = b.shown;
    }
    first = false;
  }

  // --- Camera --------------------------------------------------------------------------
  const view = { pan: 0, zoom: 1 };
  const eye = new THREE.Vector3(0, 13, 40);
  const aim = new THREE.Vector3(0, 6, -20);
  const wantEye = new THREE.Vector3();
  const wantAim = new THREE.Vector3();
  const mouse = { x: 0, y: 0 };
  let width = 1;
  let height = 1;

  function plan() {
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const tanH = tanV * camera.aspect;
    if (focused) {
      const s = focused;
      const wide = width > 760;
      const back = wide ? 6.9 : 9.5;
      const y = ground(s.x, s.z) + s.th + LIFT - 1.72;
      const nx = -Math.sin(s.ta), nz = Math.cos(s.ta), rx = Math.cos(s.ta), rz = Math.sin(s.ta);
      const x = s.tr * Math.sin(s.ta), z = -s.tr * Math.cos(s.ta);
      // Room for the sheet: beside the banner on a wide screen, under it on a narrow one.
      // And, with a portrait, for the officer on the banner's left.
      const beside = portrait(officers[s.layer]) ? 1 : 0;
      const sheet = Math.min(400, width * 0.42) + 32;
      const off = wide ? (sheet / width) * back * tanH - beside * 1.25 : beside * -0.8;
      const drop = wide ? 0 : -1.9;
      wantAim.set(x + rx * off, y + drop, z + rz * off);
      wantEye.set(x + rx * (off + mouse.x * 0.25) + nx * back, y + drop + 0.1 - mouse.y * 0.15, z + rz * (off + mouse.x * 0.25) + nz * back);
      return;
    }
    const need = Math.min(38, Math.max(8, ...fit.map((p) => p.x / (tanH * 0.96) + p.z)));
    const far = need + 20;
    const d = far * view.zoom;
    const x = view.pan;
    wantAim.set(x * 1.02, 2 + far * 0.127 - (1 - view.zoom) * 1.6, -20 + (1 - view.zoom) * 2);
    wantEye.set(x * 0.8 + mouse.x * 0.7, 6 + d * 0.125 - mouse.y * 0.4, -20 + d);
  }
  const LIFT = 6.5;

  // --- Frames ----------------------------------------------------------------------------
  let from = PALETTES.dusk;
  let to = PALETTES.dusk;
  let turn = 1;
  const a3 = new THREE.Vector3();
  function colour() {
    const k = turn * turn * (3 - 2 * turn);
    const mix = (u: { value: THREE.Vector3 }, key: 'top' | 'mid' | 'low' | 'ink' | 'fog' | 'sun' | 'grassA' | 'grassB') => u.value.copy(rgb(from[key])).lerp(a3.copy(rgb(to[key])), k);
    mix(U.uTop, 'top'); mix(U.uMid, 'mid'); mix(U.uLow, 'low'); mix(U.uInk, 'ink'); mix(U.uFog, 'fog'); mix(U.uSun, 'sun'); mix(U.uGrassA, 'grassA'); mix(U.uGrassB, 'grassB');
    const n = (key: 'light' | 'sunX' | 'sunY' | 'sunR') => from[key] + (to[key] - from[key]) * k;
    U.uLight.value = n('light');
    U.uSunR.value = n('sunR');
    U.uSunDir.value.set(n('sunX'), n('sunY'), -1).normalize();
  }

  const ease = (dt: number, speed: number) => (still ? 1 : 1 - Math.exp(-dt * speed));
  function move(dt: number) {
    let busy = false;
    const A = at.array as Float32Array;
    const L = look.array as Float32Array;
    for (const s of stands) {
      if (s.delay > 0) { s.delay -= dt; busy = true; }
      else {
        const k = ease(dt, 2.6);
        s.r += (s.tr - s.r) * k; s.a += (s.ta - s.a) * k; s.s += (s.ts - s.s) * k;
      }
      const th = s.th + (s === focused ? LIFT : 0);
      s.h += (th - s.h) * ease(dt, 2.4);
      s.lit += ((s === hovered && !focused ? 1 : 0) - s.lit) * ease(dt, 9);
      if (Math.abs(s.tr - s.r) + Math.abs(s.ta - s.a) * 20 + Math.abs(s.ts - s.s) + Math.abs(th - s.h) > 0.01) busy = true;
      s.x = s.r * Math.sin(s.a); s.z = -s.r * Math.cos(s.a);
      s.y = ground(s.x, s.z) - s.s * 9 + s.lit * 0.35;
      A.set([s.x, s.s > 0.985 ? -500 : s.y, s.z, s.a], s.layer * 4);
      L.set([s.h, honour(s.total), s.seed, s.lit], s.layer * 4);
    }
    at.needsUpdate = look.needsUpdate = true;
    return busy;
  }

  function tag() {
    if (!hovered || focused) return;
    a3.set(hovered.x, hovered.y + hovered.h + 0.45, hovered.z).project(camera);
    cb.onHover(hovered.id, ((a3.x + 1) / 2) * width, ((1 - a3.y) / 2) * height);
  }

  let frame = 0;
  let gone = false;
  let last = 0;
  let awake = 0;
  let onScreen = true;
  const wake = (ms = 1500) => { awake = Math.max(awake, performance.now() + ms); };
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (!onScreen || document.hidden) return void (last = now);
    // Sixty a second while something is happening, half of it for a breeze, nothing at all when motion is unwanted.
    if (now - last < 14 || (now > awake && (still || now - last < 30))) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!still) U.uTime.value += dt;
    if (turn < 1) { turn = still ? 1 : Math.min(1, turn + dt / 2.2); colour(); wake(200); }
    if (move(dt)) wake(200);
    present(dt);
    plan();
    const k = ease(dt, focused ? 2.6 : 3);
    if (eye.distanceTo(wantEye) > 0.02) wake(120);
    eye.lerp(wantEye, k);
    aim.lerp(wantAim, k);
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    if (over && now < awake) hover(focused ? null : under(over));
    tag();
    renderer.render(scene, camera);
  }

  // --- Pointer --------------------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function under(e: PointerEvent | MouseEvent): Stand | null {
    const box = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(ndc, camera);
    const { origin: o, direction: d } = ray.ray;
    let best: Stand | null = null;
    let near = Infinity;
    for (const s of stands) {
      if (s.s > 0.5) continue;
      const nx = -Math.sin(s.a), nz = Math.cos(s.a);
      const t = ((s.x - o.x) * nx + (s.z - o.z) * nz) / (d.x * nx + d.z * nz);
      if (!(t > 0) || t > near) continue;
      const across = (o.x + d.x * t - s.x) * Math.cos(s.a) + (o.z + d.z * t - s.z) * Math.sin(s.a);
      const up = o.y + d.y * t - s.y;
      if (Math.abs(across) < W / 2 + 0.08 && up < s.h + 0.2 && up > s.h - H - 0.2) (best = s), (near = t);
    }
    return best;
  }
  const hover = (s: Stand | null) => {
    if (s === hovered) return;
    hovered = s;
    canvas.style.cursor = s ? 'pointer' : 'grab';
    if (!s) cb.onHover(null, 0, 0);
    wake(500);
  };
  // Where the mouse was last, so the label keeps up when it's the camera that moves.
  let over: PointerEvent | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let dragged = 0;
  let pinch = 0;
  const limit = () => {
    const edge = Math.max(6, ...fit.map((p) => p.x));
    view.pan = Math.max(-edge, Math.min(edge, view.pan));
    view.zoom = Math.max(0.36, Math.min(1.12, view.zoom));
  };
  const spread = () => { const [p, q] = [...touches.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  const events: [string, (e: never) => void, AddEventListenerOptions?][] = [
    ['pointerdown', (e: PointerEvent) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); dragged = touches.size > 1 ? 99 : 0; if (touches.size === 2) pinch = spread(); }],
    ['pointermove', (e: PointerEvent) => {
      mouse.x = (e.offsetX / width) * 2 - 1;
      mouse.y = (e.offsetY / height) * 2 - 1;
      wake(500);
      const p = touches.get(e.pointerId);
      if (e.pointerType === 'mouse') over = p ? null : e;
      if (!p) return hover(focused ? null : under(e));
      const dx = e.clientX - p.x;
      dragged += Math.abs(dx) + Math.abs(e.clientY - p.y);
      p.x = e.clientX; p.y = e.clientY;
      if (focused) return;
      if (touches.size === 2) { const s = spread(); if (pinch) view.zoom *= pinch / s; pinch = s; }
      else view.pan -= dx * 0.05 * view.zoom * (900 / Math.max(500, width));
      limit();
    }],
    ['pointerup', (e: PointerEvent) => { touches.delete(e.pointerId); if (dragged < 7) cb.onPick(under(e)?.id ?? null); if (e.pointerType !== 'mouse') hover(null); }],
    ['pointercancel', (e: PointerEvent) => { touches.delete(e.pointerId); }],
    ['pointerleave', () => { mouse.x = mouse.y = 0; over = null; hover(null); }],
    ['wheel', (e: WheelEvent) => {
      if (focused) return;
      const before = view.zoom;
      const nextZoom = view.zoom * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.003);
      // Pinned at the widest view, the wheel goes back to scrolling the page.
      if (before >= 1.12 && nextZoom > before && !e.deltaX) return;
      e.preventDefault();
      view.zoom = nextZoom;
      view.pan += e.deltaX * 0.03 + (nextZoom < before ? mouse.x * 1.1 : 0);
      limit(); wake();
    }, { passive: false }],
  ];
  for (const [n, f, o] of events) canvas.addEventListener(n, f as unknown as EventListener, o);

  const size = new ResizeObserver(() => {
    const box = canvas.parentElement!.getBoundingClientRect();
    if (!box.width || !box.height) return;
    width = box.width; height = box.height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    wake();
  });
  size.observe(canvas.parentElement!);
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; wake(); });
  seen.observe(canvas);
  colour();
  frame = requestAnimationFrame(tick);

  return {
    setBanners(list) {
      let stale = false;
      for (const b of list) {
        const s = byId.get(b.officer.id)!;
        s.total = b.total;
        if (s.level === b.level) continue;
        s.level = b.level;
        drawLayer(s.layer, b.level);
        stale = true;
        if (s === focused) sharpen(s);
      }
      if (stale) inkTex.needsUpdate = true;
      form(list);
      wake(2500);
    },
    focus(id) {
      focused = (id && byId.get(id)) || null;
      if (focused) {
        sharpen(focused);
        uHero.value = focused.layer;
        hover(null);
      }
      wake(2500);
    },
    setHour(hour) {
      if (to === PALETTES[hour]) return;
      // Nothing has been shown yet the first time, so there's nothing to fade from.
      from = first ? PALETTES[hour] : to;
      to = PALETTES[hour];
      turn = first ? 1 : 0;
      colour();
      wake(2500);
    },
    home() { view.pan = 0; view.zoom = 1; wake(2000); },
    dispose() {
      gone = true;
      uArt.value?.dispose();
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      for (const [n, f] of events) canvas.removeEventListener(n, f as unknown as EventListener);
      scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      inkTex.dispose(); heroTex.dispose(); cloth.geometry.dispose();
      renderer.dispose();
    },
  };
}
