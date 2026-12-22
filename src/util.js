export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
export const dampAngle = (a, b, lambda, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-lambda * dt));
/** Seeded PRNG: const r = rng(1); r() -> 0..1 */
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function h3(x, y, z) { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** value noise, -1..1 */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = f(x - xi), v = f(y - yi);
  return lerp(lerp(h3(xi, yi, 0), h3(xi + 1, yi, 0), u), lerp(h3(xi, yi + 1, 0), h3(xi + 1, yi + 1, 0), u), v) * 2 - 1;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const p = (k) => lerp(lerp(h3(xi, yi, k), h3(xi + 1, yi, k), u), lerp(h3(xi, yi + 1, k), h3(xi + 1, yi + 1, k), u), v);
  return lerp(p(zi), p(zi + 1), w) * 2 - 1;
}
export function fbm2(x, y, oct = 5, lac = 2.03, gain = 0.5) { let a = 1, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; a *= gain; x = x * lac + 17.3; y = y * lac - 9.1; } return s / n; }
export function ridged2(x, y, oct = 5) { let a = 1, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(noise2(x, y))); n += a; a *= 0.5; x = x * 2.07 + 5.1; y = y * 2.07 + 3.7; } return s / n; }
