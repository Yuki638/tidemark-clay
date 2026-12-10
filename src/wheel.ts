import {
  ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture,
  CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, LatheGeometry, Line,
  LineBasicMaterial, LineLoop, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PCFShadowMap,
  PerspectiveCamera, Plane, PointLight, PMREMGenerator, Points, PointsMaterial, Raycaster, Scene, SRGBColorSpace,
  Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeClay, press, path, ease, settle, radiusAt, kilnTemp, PRESETS, P, N, type Clay } from './clay';

export type Stage = 'throw' | 'glaze' | 'fire' | 'keep';
export type FireTick = { f: number; T: number; done: boolean };
export const GLAZES = ['celadon', 'tenmoku', 'shino', 'jun'] as const;

const SEG = 112; // segments around the pot

/* ---------- glaze and clay shader, injected into MeshPhysicalMaterial ---------- */

const GLSL_COMMON = /* glsl */ `
uniform float uReveal, uWet, uBody, uGlaze, uGlazeAmt, uGlazeWet, uDip, uMature, uHeat, uCraze, uTime;
// always 1: a run-time loop bound stops D3D's compiler unrolling the noise loops (seconds of compile on Windows)
uniform int uOne;
varying vec4 vProf;
varying vec3 vLoc;
#define TAU 6.2831853
vec3 srgb(vec3 c){ return pow(c, vec3(2.2)); }
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
float h31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm3(vec3 p){ float a=.5, s=0.; for(int i=0;i<4*uOne;i++){ s+=a*vn3(p); p=p*2.03+17.1; a*=.5; } return s; }
// Voronoi wrapped around the pot (M cells per turn): x = F1, y = F2 - F1, z = cell random.
vec3 voro(vec2 p, float M){
  vec2 i=floor(p), f=fract(p); float d1=8., d2=8., id=0.;
  for(int y=-uOne;y<=uOne;y++) for(int x=-uOne;x<=uOne;x++){
    vec2 g=vec2(x,y); vec2 c=i+g; c.x=mod(c.x,M);
    vec2 o=vec2(h21(c), h21(c+19.7)); vec2 r=g+o-f; float d=dot(r,r);
    if(d<d1){ d2=d1; d1=d; id=h21(c+5.3); } else if(d<d2){ d2=d; }
  }
  return vec3(sqrt(d1), sqrt(d2)-sqrt(d1), id);
}
vec3 heatCol(float t){
  return mix(mix(vec3(0.5,0.02,0.0), vec3(1.0,0.22,0.02), smoothstep(0.,.45,t)), vec3(1.0,0.5,0.16), smoothstep(.45,1.,t));
}
`;

const GLSL_SURFACE = /* glsl */ `
vec2 cs = normalize(vLoc.xz + vec2(1e-5));
if (uReveal < 0.999 && abs(cs.y) > uReveal) discard;
float ang = atan(cs.y, cs.x);
float s = vProf.x, side = vProf.y, pool = vProf.z, rg = vProf.w;
float y = vLoc.y;
vec3 P3 = vec3(cs.x, y, cs.y);
vec2 W = vec2((ang + 3.14159265) / TAU, y / TAU); // unwrapped surface, one turn = 1

// clay body: wet -> bisque -> fired, with iron specks
float n1 = fbm3(P3 * 3.0);
vec3 vs = voro(W * 140.0, 140.0);
float speck = (1.0 - smoothstep(0.05, 0.12, vs.x)) * step(0.8, vs.z);
float slip = smoothstep(0.42, 0.85, vn3(vec3(cs.x * 1.6, y * 15.0, cs.y * 1.6)));
vec3 wet = mix(srgb(vec3(0.43, 0.35, 0.3)), srgb(vec3(0.62, 0.54, 0.47)), slip * 0.65) * (0.92 + 0.12 * n1);
vec3 bis = srgb(vec3(0.86, 0.77, 0.67)) * (0.93 + 0.12 * n1);
vec3 frd = mix(srgb(vec3(0.70, 0.47, 0.30)), srgb(vec3(0.86, 0.64, 0.44)), n1);
frd = mix(frd, srgb(vec3(0.83, 0.42, 0.21)), 0.35 * smoothstep(0.35, 0.85, vn3(P3 * 1.3 + 4.0)));
vec3 col = uBody < 1.0 ? mix(wet, bis, uBody) : mix(bis, frd, uBody - 1.0);
col = mix(col, col * 0.32, speck * 0.85);
float rough = uBody < 1.0 ? mix(mix(0.55, 0.22, uWet), 0.9, uBody) : 0.84;
float coat = (1.0 - min(uBody, 1.0)) * uWet * (0.55 + 0.45 * slip);
float coatR = 0.1 + 0.25 * (1.0 - uWet);
float ringH = rg * (0.5 + 0.5 * sin(y * 92.0 + ang * 0.3 + 1.4 * vn3(P3 * 4.0)));
float bump = ringH * 0.0042 * (1.0 - 0.5 * step(0.99, uBody));

// glaze
if (uGlazeAmt > 0.001 && side < 1.5) {
  int g = int(uGlaze + 0.5);
  float flow = g == 0 ? 0.45 : g == 1 ? 1.0 : g == 2 ? 0.2 : 0.85;
  float dn = vn(cs * 4.5 + vec2(3.7, 1.1)), dn2 = vn(cs * 11.0 + vec2(8.1, 2.3));
  float drip = (smoothstep(0.55, 0.95, dn) * 0.1 + smoothstep(0.62, 0.95, dn2) * 0.07) * uMature * flow;
  float edge = uDip + 0.012 * sin(ang * 3.0 + 1.7) + 0.007 * sin(ang * 7.0) - drip;
  float reach = mix(1.08, 0.0, uGlazeAmt);
  float cov;
  if (side < 0.25) cov = smoothstep(reach - 0.01, reach + 0.01, s);
  else cov = smoothstep(max(reach, edge) - 0.004, max(reach, edge) + 0.004, s);

  float th = 0.55 + 0.6 * max(pool, 0.0) - 0.45 * max(-pool, 0.0)
    + rg * 0.2 - ringH * (g == 1 ? 0.18 : 0.4)
    - 0.25 * smoothstep(0.95, 1.0, s) * step(0.25, side)
    - 0.18 * step(0.4, side) * step(side, 0.6)
    + (0.55 + 0.4 * flow) * (1.0 - smoothstep(0.0, 0.04, s - edge)) * step(0.75, side)
    + 0.15 * (1.0 - s) + 0.25 * (fbm3(P3 * vec3(2.0, 6.0, 2.0)) - 0.5);
  th = clamp(th, 0.0, 1.7);

  vec3 raw = g == 0 ? vec3(0.80, 0.82, 0.80) : g == 1 ? vec3(0.56, 0.48, 0.43) : g == 2 ? vec3(0.95, 0.93, 0.89) : vec3(0.84, 0.85, 0.88);
  raw = srgb(raw) * (0.92 + 0.1 * n1);
  raw = mix(raw, raw * 0.62, uGlazeWet);

  vec3 fc; float fr, fcoat;
  if (g == 0) { // celadon: translucent jade, deep where it pools, crazed as it cools
    vec3 thin = srgb(vec3(0.68, 0.79, 0.67)), thick = srgb(vec3(0.25, 0.47, 0.38));
    fc = mix(mix(frd, bis, 0.5) * srgb(vec3(0.86, 0.95, 0.86)), mix(thin, thick, smoothstep(0.5, 1.5, th)), smoothstep(0.05, 0.6, th));
    vec2 Wc = W; Wc.x += 0.01 * vn(W * 40.0);
    float c1 = 1.0 - smoothstep(0.0, 0.035, voro(Wc * 38.0, 38.0).y);
    float c2 = 1.0 - smoothstep(0.0, 0.045, voro(Wc * 96.0 + 3.0, 96.0).y);
    fc = mix(fc, fc * srgb(vec3(0.78, 0.8, 0.74)), max(c1, c2 * 0.55) * uCraze);
    fr = 0.05; fcoat = 1.0;
  } else if (g == 1) { // tenmoku: black-brown, rust where thin, hare's-fur streaks
    vec3 rust = srgb(vec3(0.58, 0.29, 0.12)), black = srgb(vec3(0.07, 0.04, 0.03));
    fc = mix(rust, black, smoothstep(0.18, 0.55, th));
    float fur = smoothstep(0.55, 0.9, vn(vec2(ang * 40.0 / TAU * 6.0, s * 3.0)) * 0.6 + vn(cs * 30.0) * 0.5);
    fc = mix(fc, srgb(vec3(0.66, 0.42, 0.2)), fur * 0.55 * smoothstep(0.35, 0.95, s) * (1.0 - smoothstep(1.0, 1.4, th)));
    fr = 0.04; fcoat = 1.0;
  } else if (g == 2) { // shino: white, orange flashing where thin, carbon-trap specks
    vec3 white = srgb(vec3(0.94, 0.90, 0.84)), orange = srgb(vec3(0.86, 0.46, 0.22));
    fc = mix(orange, white, smoothstep(0.35, 0.95, th + 0.35 * (fbm3(P3 * vec3(1.4, 2.5, 1.4)) - 0.5)));
    vec3 vp = voro(W * 90.0 + 7.0, 90.0);
    fc = mix(fc, srgb(vec3(0.28, 0.24, 0.22)), (1.0 - smoothstep(0.04, 0.1, vp.x)) * step(0.7, vp.z) * 0.85);
    fr = 0.42; fcoat = 0.25;
  } else { // jun: opalescent blue, olive where thin, purple splashes
    vec3 blue = srgb(vec3(0.56, 0.67, 0.82)), olive = srgb(vec3(0.55, 0.47, 0.32));
    fc = mix(olive, blue, smoothstep(0.25, 0.8, th));
    fc = mix(fc, srgb(vec3(0.78, 0.84, 0.92)), 0.45 * smoothstep(0.5, 0.8, vn3(vec3(cs.x * 3.0, y * 9.0, cs.y * 3.0))));
    fc = mix(fc, srgb(vec3(0.52, 0.22, 0.4)), smoothstep(0.62, 0.76, fbm3(P3 * vec3(1.2, 1.6, 1.2) + 3.0)) * 0.85);
    fr = 0.08; fcoat = 1.0;
  }
  float m = smoothstep(0.0, 1.0, uMature);
  vec3 gc = mix(raw, fc, m);
  float gr = mix(mix(0.95, 0.35, uGlazeWet), fr, smoothstep(0.2, 0.8, uMature));
  float gco = mix(uGlazeWet * 0.6, fcoat, m);
  col = mix(col, gc, cov);
  rough = mix(rough, gr, cov);
  coat = mix(coat, gco, cov);
  coatR = mix(coatR, 0.04, cov * m);
  bump *= 1.0 - cov * mix(0.3, 0.7, m);
}

col *= 1.0 - 0.7 * uHeat;
vec3 emit = heatCol(uHeat) * pow(uHeat, 1.6) * 1.5 * (0.88 + 0.12 * vn3(P3 * 3.0 + uTime * 0.8));
diffuseColor.rgb = col;
`;

function patchMaterial(mat: MeshPhysicalMaterial, uniforms: Record<string, { value: number }>) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aProf;\nvarying vec4 vProf;\nvarying vec3 vLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvProf = aProf;\nvLoc = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMMON)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_SURFACE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 pos = -vViewPosition; vec3 dpx = dFdx(pos), dpy = dFdy(pos);
          float dhx = dFdx(bump), dhy = dFdy(bump);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += emit;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = coat;\nmaterial.clearcoatRoughness = clamp(coatR, 0.0525, 1.0);');
  };
}

/* ---------- small textures drawn on a canvas ---------- */

function radial(size: number, stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function wheelHeadTexture() {
  const S = 1024, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8e8a84';
  g.fillRect(0, 0, S, S);
  for (let r = 6; r < S / 2; r += 3) {
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,250,240' : '40,36,32'},${0.03 + Math.random() * 0.05})`;
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    g.arc(S / 2, S / 2, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 26; i++) { // dried slip smears
    const r = 160 + Math.random() * 330, a = Math.random() * 6.28;
    g.strokeStyle = `rgba(150,118,92,${0.15 + Math.random() * 0.3})`;
    g.lineWidth = 3 + Math.random() * 16;
    g.beginPath();
    g.arc(S / 2, S / 2, r, a, a + 0.3 + Math.random() * 1.6);
    g.stroke();
  }
  for (const a of [0, Math.PI]) { // bat pins
    g.fillStyle = '#2b2622';
    g.beginPath();
    g.arc(S / 2 + Math.cos(a) * 400, S / 2 + Math.sin(a) * 400, 13, 0, 6.28);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------- the wheel ---------- */

export function createWheel(canvas: HTMLCanvasElement, opts: { reduced: boolean; small: boolean }) {
  const reduced = opts.reduced;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, opts.small ? 1.75 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;

  const camera = new PerspectiveCamera(28, 1, 0.1, 100);

  const key = new DirectionalLight(0xffe0c2, 3.0);
  key.position.set(-2.6, 7.5, 4.2);
  key.target.position.set(0, 0.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(opts.small ? 1024 : 2048, opts.small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 20 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const rim = new DirectionalLight(0xbcc8ff, 0.9);
  rim.position.set(3.5, 3.0, -4.5);
  const hemi = new HemisphereLight(0xffeedd, 0x1a120c, 0.35);
  scene.add(key, key.target, rim, hemi);

  /* the pot */
  const clay: Clay = makeClay();
  const xy = new Float32Array(P * 2), sArr = new Float32Array(P), sideArr = new Float32Array(P), poolArr = new Float32Array(P), ringArr = new Float32Array(P);
  const cols = SEG + 1;
  const geo = new BufferGeometry();
  const pos = new Float32Array(P * cols * 3), nor = new Float32Array(P * cols * 3), prof = new Float32Array(P * cols * 4);
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('normal', new BufferAttribute(nor, 3));
  geo.setAttribute('aProf', new BufferAttribute(prof, 4));
  const idx: number[] = [];
  for (let p = 0; p < P - 1; p++)
    for (let j = 0; j < SEG; j++) {
      const a = p * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  geo.setIndex(idx);
  const cosT = new Float32Array(cols), sinT = new Float32Array(cols);
  for (let j = 0; j < cols; j++) {
    cosT[j] = Math.cos((j / SEG) * Math.PI * 2);
    sinT[j] = Math.sin((j / SEG) * Math.PI * 2);
  }

  const U = {
    uReveal: { value: reduced ? 1 : 0 }, uWet: { value: 0.8 }, uBody: { value: 0 }, uGlaze: { value: 0 },
    uGlazeAmt: { value: 0 }, uGlazeWet: { value: 0 }, uDip: { value: 0.3 }, uMature: { value: 0 },
    uHeat: { value: 0 }, uCraze: { value: 0 }, uTime: { value: 0 }, uOne: { value: 1 },
  };
  const mat = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 });
  patchMaterial(mat, U);
  const pot = new Mesh(geo, mat);
  pot.castShadow = pot.receiveShadow = true;
  pot.frustumCulled = false;

  function rebuild() {
    path(clay, xy, sArr, sideArr, poolArr, ringArr);
    for (let p = 0; p < P; p++) {
      const x = xy[p * 2], y = xy[p * 2 + 1];
      const pa = Math.max(0, p - 1), pb = Math.min(P - 1, p + 1);
      let tx = xy[pb * 2] - xy[pa * 2], ty = xy[pb * 2 + 1] - xy[pa * 2 + 1];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      const nx = ty, ny = -tx; // outward normal of the profile
      for (let j = 0; j < cols; j++) {
        const v = p * cols + j;
        pos[v * 3] = x * cosT[j];
        pos[v * 3 + 1] = y;
        pos[v * 3 + 2] = x * sinT[j];
        nor[v * 3] = nx * cosT[j];
        nor[v * 3 + 1] = ny;
        nor[v * 3 + 2] = nx * sinT[j];
        prof[v * 4] = sArr[p];
        prof[v * 4 + 1] = sideArr[p];
        prof[v * 4 + 2] = poolArr[p];
        prof[v * 4 + 3] = ringArr[p];
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    geo.attributes.aProf.needsUpdate = true;
  }
  rebuild();

  /* the wheel head and splash pan */
  const wheel = new Group();
  const head = new Mesh(new CylinderGeometry(2.05, 2.08, 0.16, 96), [
    new MeshStandardMaterial({ color: 0x6f6a64, metalness: 0.7, roughness: 0.45 }),
    new MeshStandardMaterial({ map: wheelHeadTexture(), metalness: 0.75, roughness: 0.34 }),
    new MeshStandardMaterial({ color: 0x3a3632 }),
  ]);
  head.position.y = -0.08;
  head.receiveShadow = true;
  const pan = new Mesh(
    new LatheGeometry([new Vector2(2.2, -0.55), new Vector2(2.95, -0.5), new Vector2(3.05, 0.12), new Vector2(3.13, 0.2), new Vector2(3.2, 0.15), new Vector2(3.1, -0.62)].map((v) => v), 96),
    new MeshStandardMaterial({ color: 0x3b302a, roughness: 0.8, side: 2 }),
  );
  pan.receiveShadow = true;
  wheel.add(head, pan);
  scene.add(wheel);
  // a kiln shelf (with its posts) replaces the wheel in the kiln
  const shelfMat = new MeshStandardMaterial({ color: 0x4d433b, roughness: 0.95 });
  const shelf = new Group();
  const slab = new Mesh(new CylinderGeometry(2.2, 2.2, 0.14, 64), shelfMat);
  slab.position.y = -0.08;
  slab.receiveShadow = true;
  shelf.add(slab);
  shelf.visible = false;
  scene.add(shelf);
  const heatLight = new PointLight(0xff7a30, 0, 9, 1.6);
  heatLight.position.set(0.6, 1.2, 1.6);
  scene.add(heatLight);
  const spinner = new Group(); // turns with the wheel
  spinner.add(pot);
  scene.add(spinner);

  /* drawn profile lines for the intro: an elevation drawing that becomes clay */
  const lineGeo = new BufferGeometry();
  const linePts = new Float32Array((N * 2 + 4) * 3);
  lineGeo.setAttribute('position', new BufferAttribute(linePts, 3));
  const lineMat = new LineBasicMaterial({ color: 0xefe6da, transparent: true, opacity: 0.85 });
  const drawing = new Line(lineGeo, lineMat);
  function drawElevation() {
    let k = 0;
    const put = (x: number, y: number) => { linePts[k++] = x; linePts[k++] = y; linePts[k++] = 0.002; };
    put(0, 0);
    for (let i = 0; i < N; i++) put(-clay.r[i], (clay.H * i) / (N - 1));
    for (let i = N - 1; i >= 0; i--) put(clay.r[i], (clay.H * i) / (N - 1));
    put(0, 0);
    put(0, clay.H + 0.5);
    put(0, -0.05);
    lineGeo.attributes.position.needsUpdate = true;
  }
  drawElevation();
  lineGeo.setDrawRange(0, 0);
  if (!reduced) scene.add(drawing);

  /* tidemark ring: a pencil line round the pot where the glaze will stop */
  const ringGeo = new BufferGeometry();
  const ringPts = new Float32Array(SEG * 3);
  ringGeo.setAttribute('position', new BufferAttribute(ringPts, 3));
  const tideLine = new LineLoop(ringGeo, new LineBasicMaterial({ color: 0x1d1814, transparent: true, opacity: 0.7 }));
  tideLine.visible = false;
  spinner.add(tideLine);
  function placeTide() {
    const y = U.uDip.value * clay.H, r = radiusAt(clay, y) + 0.006;
    for (let j = 0; j < SEG; j++) {
      ringPts[j * 3] = r * cosT[j];
      ringPts[j * 3 + 1] = y;
      ringPts[j * 3 + 2] = r * sinT[j];
    }
    ringGeo.attributes.position.needsUpdate = true;
  }

  /* kiln glow and embers */
  const glow = new Sprite(new SpriteMaterial({ map: radial(256, [[0, 'rgba(255,170,90,1)'], [0.35, 'rgba(255,90,30,0.5)'], [1, 'rgba(120,20,0,0)']]), blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  glow.position.set(0, 1, -1.2);
  scene.add(glow);
  const EMB = 140;
  const embGeo = new BufferGeometry();
  const embPos = new Float32Array(EMB * 3), embVel = new Float32Array(EMB * 3);
  for (let i = 0; i < EMB; i++) resetEmber(i, true);
  function resetEmber(i: number, any = false) {
    embPos[i * 3] = (Math.random() - 0.5) * 5;
    embPos[i * 3 + 1] = any ? Math.random() * 4 - 0.5 : -0.6;
    embPos[i * 3 + 2] = (Math.random() - 0.5) * 3 - 0.5;
    embVel[i * 3] = (Math.random() - 0.5) * 0.15;
    embVel[i * 3 + 1] = 0.4 + Math.random() * 0.9;
    embVel[i * 3 + 2] = (Math.random() - 0.5) * 0.1;
  }
  embGeo.setAttribute('position', new BufferAttribute(embPos, 3));
  const embMat = new PointsMaterial({ color: 0xffa060, size: 0.05, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, map: radial(64, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]) });
  const embers = new Points(embGeo, embMat);
  scene.add(embers);

  /* slip spray where the finger touches */
  const SL = 90;
  const slGeo = new BufferGeometry();
  const slPos = new Float32Array(SL * 3).fill(-99), slVel = new Float32Array(SL * 3);
  slGeo.setAttribute('position', new Float32BufferAttribute(slPos, 3));
  const slMat = new PointsMaterial({ color: 0x9a7a60, size: 0.035, transparent: true, opacity: 0.9, depthWrite: false, map: radial(64, [[0, 'rgba(255,255,255,1)'], [0.6, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]) });
  const spray = new Points(slGeo, slMat);
  spray.frustumCulled = false;
  scene.add(spray);
  let slNext = 0;

  /* framing */
  let W = 1, H = 1, shiftX = 0, shiftY = 0, freeW = 1, freeH = 1;
  const camPos = new Vector3(0, 3, 9), camLook = new Vector3(0, 1, 0);
  const curPos = camPos.clone(), curLook = camLook.clone();
  let stage: Stage = 'throw';
  function frame() {
    const aspect = W / H;
    const t = Math.tan(((camera.fov / 2) * Math.PI) / 180);
    const half = Math.max(clay.H * 0.5 + 0.55, 1.35);
    const halfW = Math.max(...clay.r) + (aspect < 0.8 ? 0.5 : stage === 'throw' ? 1.0 : 0.75);
    const dist = Math.max(half / (t * freeH), halfW / (t * aspect * freeW)) * (stage === 'fire' ? 0.94 : 1.04);
    const lookY = clay.H * 0.42 + 0.15;
    camLook.set(0, lookY, 0);
    camPos.set(0, lookY + dist * 0.3, dist);
  }
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    if (shiftX || shiftY) camera.setViewOffset(W, H, -shiftX * W, -shiftY * H, W, H);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    frame();
  }

  /* input: a finger on the clay */
  const ray = new Raycaster(), ndc = new Vector2(), hit = new Vector3();
  const plane = new Plane(new Vector3(0, 0, 1), 0);
  let finger: { x: number; y: number } | null = null; // world point on the z = 0 plane
  function toWorld(cx: number, cy: number) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : null;
  }

  /* state */
  let omega = 0, omegaTarget = 0, angle = 0;
  let intro = reduced ? 3 : 0; // seconds into the intro
  let ready = reduced;
  let lastTouch = 0, t0 = performance.now() / 1000, time = 0;
  let firing: { t: number; dur: number; peak: number; cb: (f: FireTick) => void } | null = null;
  let bodyTarget = 0, glazeTarget = 0, glazeWet = 0;
  let presetFn: ((t: number) => number) | null = null, presetT = 0;
  let running = true, raf = 0;

  function spin(target: number) { omegaTarget = reduced ? 0 : target; }

  function tick() {
    raf = requestAnimationFrame(tick);
    if (!running) return;
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - t0);
    t0 = now;
    time += dt;
    U.uTime.value = time;

    // intro: draw the elevation, revolve it into clay, spin the wheel up
    if (intro < 3) {
      intro += dt;
      const draw = Math.min(1, intro / 0.8);
      lineGeo.setDrawRange(0, Math.floor((N * 2 + 4) * (1 - (1 - draw) ** 3)));
      U.uReveal.value = Math.min(1, Math.max(0, (intro - 0.7) / 0.9)) ** 1.4;
      lineMat.opacity = 0.85 * (1 - Math.min(1, Math.max(0, (intro - 1.2) / 0.6)));
      if (intro >= 1.6 && !ready) { ready = true; spin(2.4); }
      if (intro >= 2) { intro = 3; scene.remove(drawing); U.uReveal.value = 1; }
    }

    omega += (omegaTarget - omega) * (1 - Math.exp(-dt * 1.6));
    angle += omega * dt;
    spinner.rotation.y = angle;

    // shaping
    if (presetFn) {
      presetT += dt;
      ease(clay, presetFn, 1 - Math.exp(-dt * 3.2));
      if (presetT > 1.6) presetFn = null;
      dirty = true;
    }
    if (finger && stage === 'throw' && ready) {
      press(clay, finger.y, Math.abs(finger.x), dt, 1);
      lastTouch = time;
      dirty = true;
      if (!reduced) emitSlip(dt);
    } else if (stage === 'throw') settle(clay);
    if (dirty) { rebuild(); drawElevation(); dirty = false; }

    // wetness: water on the hands keeps it glossy; it dries back to satin
    const wetTarget = stage === 'throw' ? (time - lastTouch < 0.3 ? 1 : 0.55) : 0;
    U.uWet.value += (wetTarget - U.uWet.value) * (1 - Math.exp(-dt * (wetTarget > U.uWet.value ? 6 : 0.35)));
    U.uBody.value += (bodyTarget - U.uBody.value) * (1 - Math.exp(-dt * 2.2));
    U.uGlazeAmt.value += (glazeTarget - U.uGlazeAmt.value) * (1 - Math.exp(-dt * (reduced ? 20 : 2.6)));
    glazeWet = Math.max(0, glazeWet - dt * 0.5);
    U.uGlazeWet.value = glazeWet;

    if (stage === 'glaze') placeTide();

    // the kiln
    if (firing) {
      firing.t += dt;
      const f = Math.min(1, firing.t / firing.dur);
      const T = kilnTemp(f);
      firing.peak = Math.max(firing.peak, T);
      U.uHeat.value = Math.min(1, Math.max(0, (T - 520) / 780));
      U.uMature.value = Math.min(1, Math.max(0, (firing.peak - 1060) / 220));
      if (T > 950) bodyTarget = 2;
      U.uCraze.value = U.uGlaze.value === 0 ? Math.min(1, Math.max(0, (f - 0.84) / 0.14)) : 0;
      firing.cb({ f, T, done: f >= 1 });
      if (f >= 1) firing = null;
    }
    const heat = U.uHeat.value;
    (glow.material as SpriteMaterial).opacity = heat * 0.9;
    heatLight.intensity = heat * 6;
    glow.scale.setScalar(3.2 + clay.H * 1.6 + heat * 1.5);
    glow.position.y = clay.H * 0.5;
    embMat.opacity = Math.min(1, heat * 1.6);
    if (embMat.opacity > 0.01 && !reduced) {
      for (let i = 0; i < EMB; i++) {
        embPos[i * 3] += (embVel[i * 3] + Math.sin(time * 2 + i) * 0.05) * dt;
        embPos[i * 3 + 1] += embVel[i * 3 + 1] * dt;
        embPos[i * 3 + 2] += embVel[i * 3 + 2] * dt;
        if (embPos[i * 3 + 1] > 4.5) resetEmber(i);
      }
      embGeo.attributes.position.needsUpdate = true;
    }
    stepSlip(dt);

    frame();
    const k = 1 - Math.exp(-dt * 3);
    curPos.lerp(camPos, k);
    curLook.lerp(camLook, k);
    camera.position.copy(curPos);
    camera.lookAt(curLook);
    renderer.render(scene, camera);
  }
  let dirty = false;

  function emitSlip(dt: number) {
    if (!finger || Math.random() > dt * 40) return;
    const y = Math.max(0.05, Math.min(clay.H, finger.y));
    const r = radiusAt(clay, y);
    const sx = Math.sign(finger.x) || 1;
    for (let n = 0; n < 2; n++) {
      const i = slNext++ % SL;
      slPos[i * 3] = sx * r;
      slPos[i * 3 + 1] = y;
      slPos[i * 3 + 2] = 0.05;
      const v = omega * r;
      slVel[i * 3] = sx * (0.2 + Math.random() * 0.6);
      slVel[i * 3 + 1] = 0.3 + Math.random() * 0.8;
      slVel[i * 3 + 2] = v * (0.6 + Math.random() * 0.5) * -sx;
    }
  }
  function stepSlip(dt: number) {
    for (let i = 0; i < SL; i++) {
      if (slPos[i * 3 + 1] < -5) continue;
      slVel[i * 3 + 1] -= 9 * dt;
      slPos[i * 3] += slVel[i * 3] * dt;
      slPos[i * 3 + 1] += slVel[i * 3 + 1] * dt;
      slPos[i * 3 + 2] += slVel[i * 3 + 2] * dt;
      if (slPos[i * 3 + 1] < 0 && Math.hypot(slPos[i * 3], slPos[i * 3 + 2]) < 2.05) slPos[i * 3 + 1] = -99;
    }
    slGeo.attributes.position.needsUpdate = true;
  }

  resize();
  curPos.copy(camPos);
  curLook.copy(camLook);
  new ResizeObserver(resize).observe(canvas);
  // compile every shader in parallel (KHR_parallel_shader_compile) so boot never stalls the main thread
  const warm = renderer.compileAsync(scene, camera).then(() => {
    t0 = performance.now() / 1000;
    tick();
    if (reduced) spin(0);
  });

  return {
    warm,
    get ready() { return ready; },
    get clay() { return clay; },
    get dip() { return U.uDip.value; },
    get glaze() { return GLAZES[U.uGlaze.value]; },
    /** Centre the pot in a free area: offsets and size as fractions of the canvas. */
    setView(x: number, y: number, fw: number, fh: number) { shiftX = x; shiftY = y; freeW = fw; freeH = fh; resize(); },
    setRunning(v: boolean) { running = v; if (v) t0 = performance.now() / 1000; },
    setStage(s: Stage) {
      stage = s;
      wheel.visible = s === 'throw' || s === 'glaze';
      shelf.visible = !wheel.visible;
      tideLine.visible = s === 'glaze';
      if (s === 'throw') { spin(2.4); bodyTarget = 0; }
      if (s === 'glaze') { spin(0.45); bodyTarget = 1; finger = null; placeTide(); }
      if (s === 'fire') spin(0.25);
      if (s === 'keep') spin(0.5);
    },
    pointer(cx: number, cy: number, down: boolean) {
      finger = down ? toWorld(cx, cy) : null;
      return finger;
    },
    nudge(y: number, dr: number) { // keyboard shaping
      const yy = Math.max(0, Math.min(clay.H, y * clay.H));
      for (let i = 0; i < 8; i++) press(clay, yy, radiusAt(clay, yy) + dr, 1 / 30);
      lastTouch = time;
      dirty = true;
    },
    preset(name: keyof typeof PRESETS) { presetFn = PRESETS[name]; presetT = 0; lastTouch = time + 1; },
    reset() {
      const fresh = makeClay();
      clay.r.set(fresh.r);
      clay.ring.set(fresh.ring);
      clay.H = fresh.H;
      U.uGlazeAmt.value = glazeTarget = 0;
      U.uMature.value = U.uHeat.value = U.uCraze.value = 0;
      bodyTarget = 0;
      dirty = true;
    },
    setGlaze(i: number) {
      if (U.uGlazeAmt.value > 0.05 && U.uGlaze.value !== i) U.uGlazeAmt.value = 0; // wipe and dip again
      U.uGlaze.value = i;
      U.uMature.value = U.uCraze.value = 0;
      glazeTarget = 1;
      glazeWet = 1;
    },
    setDip(v: number) { U.uDip.value = Math.max(0.06, Math.min(0.9, v)); placeTide(); },
    /** Screen position (CSS px, canvas-relative) of the tidemark, right of the pot. */
    dipScreen() {
      const y = U.uDip.value * clay.H;
      const v = new Vector3(radiusAt(clay, y) + 0.12, y, 0).project(camera);
      const top = new Vector3(0, clay.H, 0).project(camera), bot = new Vector3(0, 0, 0).project(camera);
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, top: ((1 - top.y) / 2) * H, bottom: ((1 - bot.y) / 2) * H };
    },
    fire(dur: number, cb: (f: FireTick) => void) {
      U.uMature.value = 0;
      U.uCraze.value = 0;
      firing = { t: 0, dur, peak: 20, cb };
    },
    skipFire() { if (firing) firing.t = firing.dur; },
    /** A clean render of the pot alone, transparent background. */
    snapshot(w: number, h: number) {
      const prevRatio = renderer.getPixelRatio();
      const hidden = [wheel, shelf, glow, embers, spray, tideLine];
      hidden.forEach((o) => (o.visible = false));
      const cam = new PerspectiveCamera(24, w / h, 0.1, 100);
      const half = Math.max(clay.H * 0.5 + 0.12, (Math.max(...clay.r) + 0.15) / (w / h));
      const dist = half / Math.tan((12 * Math.PI) / 180);
      cam.position.set(0, clay.H * 0.5 + dist * 0.22, dist);
      cam.lookAt(0, clay.H * 0.47, 0);
      const keepAngle = spinner.rotation.y;
      spinner.rotation.y = 0.6;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.render(scene, cam);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      out.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, 0, 0);
      out.dataset.base = String((1 - new Vector3(0, 0, 0).project(cam).y) / 2);
      spinner.rotation.y = keepAngle;
      hidden.forEach((o) => (o.visible = true));
      tideLine.visible = stage === 'glaze';
      renderer.setPixelRatio(prevRatio);
      resize();
      renderer.render(scene, camera);
      return out;
    },
    dispose() { cancelAnimationFrame(raf); renderer.dispose(); },
  };
}

export type Wheel = ReturnType<typeof createWheel>;
