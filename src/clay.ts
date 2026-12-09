// The clay: an outer radius sampled up the wall. Wall clay keeps its volume,
// so pushing in makes the pot taller and pulling out makes it squatter.

export const N = 64; // samples up the wall
export const WALL = 0.085; // wall thickness (1 unit = 10 cm)
export const BASE = 0.1; // floor thickness
export const RMIN = 0.18;
export const RMAX = 2.05;
export const HMIN = 0.5;
export const HMAX = 3.1;
const LIP = 9; // points over the rounded rim
export const P = 2 + N + LIP + N + 2; // points in the lathe path

export type Clay = { r: Float32Array; ring: Float32Array; H: number; C: number };

const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** A centred, opened lump: what the potter hands you. */
export function makeClay(): Clay {
  const r = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    r[i] = 1.04 - 0.1 * t * t;
  }
  const H = 1.05;
  return { r, ring: new Float32Array(N).fill(0.25), H, C: H * mean(r) };
}

/** Radius of the outer wall at height y (world units). */
export function radiusAt(c: Clay, y: number): number {
  const f = clamp(y / c.H, 0, 1) * (N - 1);
  const i = Math.min(N - 2, Math.floor(f));
  return c.r[i] + (c.r[i + 1] - c.r[i]) * (f - i);
}

/** One finger at height y pulling the wall toward radius `target`. */
export function press(c: Clay, y: number, target: number, dt: number, strength = 1) {
  const t = clamp(target, RMIN, RMAX);
  const sigma = 0.11 + 0.05 * c.H; // finger footprint grows a little on tall pots
  for (let i = 0; i < N; i++) {
    const yi = (c.H * i) / (N - 1);
    const w = Math.exp(-(((yi - y) / sigma) ** 2));
    if (w < 0.01) continue;
    c.r[i] += (t - c.r[i]) * (1 - Math.exp(-dt * 6 * w * strength));
    c.ring[i] = Math.min(1, c.ring[i] + w * dt * 2.5);
  }
  settle(c);
}

/** Smooth, keep the wall from overhanging too far, and conserve volume. */
export function settle(c: Clay) {
  const r = c.r;
  for (let i = 1; i < N - 1; i++) r[i] += 0.12 * ((r[i - 1] + r[i + 1]) * 0.5 - r[i]);
  const step = (1.7 * c.H) / (N - 1);
  for (let i = 1; i < N; i++) r[i] = clamp(r[i], r[i - 1] - step, r[i - 1] + step);
  for (let i = 0; i < N; i++) r[i] = clamp(r[i], RMIN, RMAX);
  c.H = clamp(c.C / mean(r), HMIN, HMAX);
}

/** Ease the whole profile toward a preset shape (fn: 0..1 height -> radius). */
export function ease(c: Clay, fn: (t: number) => number, k: number) {
  for (let i = 0; i < N; i++) c.r[i] += (fn(i / (N - 1)) - c.r[i]) * k;
  settle(c);
}

export const PRESETS: Record<string, (t: number) => number> = {
  cup: (t) => 0.72 + 0.06 * t - 0.03 * Math.sin(t * Math.PI),
  bowl: (t) => 0.55 + 1.05 * Math.sin((t * Math.PI) / 2) ** 1.4,
  bottle: (t) => 0.42 + 0.62 * Math.exp(-(((t - 0.32) / 0.26) ** 2)) - 0.12 * t + 0.1 * Math.max(0, t - 0.86) * 8,
  vase: (t) => 0.5 + 0.38 * Math.exp(-(((t - 0.38) / 0.3) ** 2)) + 0.32 * Math.max(0, t - 0.7) ** 1.6 * 4,
};

/**
 * The lathe path in (radius, height), from the centre of the foot, up the
 * outside, over the rim, down the inside, to the centre of the floor.
 * Also writes per-point data for the glaze: s = height / H, side
 * (2 foot, 1 outside, 0.5 rim, 0 inside), pool (+ = concave, glaze pools),
 * ring (throwing-ring depth).
 */
export function path(c: Clay, xy: Float32Array, s: Float32Array, side: Float32Array, pool: Float32Array, ring: Float32Array) {
  let k = 0;
  const put = (x: number, y: number, si: number, sd: number, pl: number, rg: number) => {
    xy[k * 2] = x;
    xy[k * 2 + 1] = y;
    s[k] = si;
    side[k] = sd;
    pool[k] = pl;
    ring[k] = rg;
    k++;
  };
  const H = c.H;
  const lift = 0.03;
  const dy = H / (N - 1);
  put(0, 0, 0, 2, 0, 0);
  put(c.r[0] - lift, 0, 0, 2, 0, 0);
  for (let i = 0; i < N; i++) {
    const y = lift + ((H - lift) * i) / (N - 1);
    const a = c.r[Math.max(0, i - 1)], b = c.r[i], d = c.r[Math.min(N - 1, i + 1)];
    const curv = Math.tanh(((a + d - 2 * b) / (dy * dy)) * 0.08);
    put(c.r[i], y, y / H, 1, curv, c.ring[i]);
  }
  const top = c.r[N - 1];
  for (let j = 1; j <= LIP; j++) {
    const a = (Math.PI * j) / (LIP + 1);
    put(top - WALL / 2 + (Math.cos(a) * WALL) / 2, H + (Math.sin(a) * WALL) / 2, 1, 0.5, -1, 0);
  }
  for (let i = N - 1; i >= 0; i--) {
    const y = BASE + 0.03 + ((H - BASE - 0.03) * i) / (N - 1);
    const ri = Math.max(0.06, radiusAt(c, y) - WALL);
    put(ri, y, y / H, 0, 0.6 * (1 - i / (N - 1)) ** 3, c.ring[i] * 0.6);
  }
  const ri0 = Math.max(0.06, radiusAt(c, BASE) - WALL);
  put(Math.max(0, ri0 - 0.05), BASE, BASE / H, 0, 1, 0);
  put(0, BASE, BASE / H, 0, 1, 0);
  return k;
}

/** Kiln temperature (°C) through a compressed cone 10 firing: climb, soak, cool. */
export function kilnTemp(f: number): number {
  if (f < 0.46) return 20 + 1265 * (1 - (1 - f / 0.46) ** 1.6);
  if (f < 0.58) return 1285;
  const c = (f - 0.58) / 0.42;
  return 60 + 1225 * Math.exp(-3.4 * c) * (1 - c);
}
