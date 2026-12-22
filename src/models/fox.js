// Spirits of the Vermilion Vale: foxes, floating masks, a masked swordsman and the nine-tailed Kitsune (boss).
// Built with the sculpting kit in ember.js; only shapes, poses and gaits live here.
import { lerp, smoothstep, clamp } from '../util.js';
import { Sculpt, Builder, BUILD, Rig, makeModel, finishDef, sweep, plate, band, blob, claw, knightRig, knightMoves, houndRig, houndMoves, add3, mixv } from './ember.js';

const { sin, cos, abs, PI } = Math;
const FOXFIRE = [[0.05, 0.42, 1.0], [0.5, 0.92, 1.0]], RED = [0.42, 0.02, 0.015], WHITE = [0.62, 0.58, 0.52], INK = [0.02, 0.016, 0.018], GOLD = { col: [0.55, 0.34, 0.08], fx: [0, 0, 0.25, 0.95], wear: 0.4, vary: 0.2 };
const SEG = 'abcde';

/** Points of tail i of n: a fan that rises from the rump and curls back. */
function tailPath(i, n, len, lift) { const a = n > 1 ? lerp(-1.28, 1.28, i / (n - 1)) : 0, P = []; for (let k = 0; k <= 5; k++) { const u = k / 5; P.push([sin(a) * (0.04 + u * len * 0.85), 1.0 + cos(a) * u * len * lift + 0.05 * sin(u * PI), -0.72 - len * (0.8 - lift * 0.35) * sin(u * 1.75) - (1 - abs(a) / 1.28) * 0.06]); } return P; }
const tailBones = (parent, paths) => paths.flatMap((P, i) => P.slice(0, 5).map((p, k) => [`t${i}${SEG[k]}`, k ? `t${i}${SEG[k - 1]}` : parent, p]));
function brushes(B, paths, r, { col, tip, fire = 0 }) {
  paths.forEach((P, i) => {
    const g = sweep(P, [r * 0.3, r * 0.55, r * 0.95, r * 1.2, r * 0.9, 0.002], { rings: 20, seg: 11, up: [1, 0.2, 0] }), w = (x, y, z, q) => { const f = clamp(g.tv[q] * 5 - 0.35, 0, 4), j = Math.min(3, f | 0); return [[`t${i}${SEG[j]}`, 1 - f + j], [`t${i}${SEG[j + 1]}`, f - j]]; };
    B.add('flesh', g, w, { col, vary: 0.3, fx: [0, 0, 0.85, 0], shade: (x, y, z, q) => { const t = g.tv[q]; return 0.7 + 0.5 * t; } });
    // the brush tip is a second, slightly wider sleeve in the tip colour
    const Q = [0.62, 0.72, 0.82, 0.92, 1].map((t) => { const f = t * 5, j = Math.min(4, f | 0); return mixv(P[j], P[j + 1], f - j); }), h = sweep(Q, [r * 1.1, r * 1.27, r * 1.05, r * 0.6, 0.002], { rings: 9, seg: 11, up: [1, 0.2, 0] });
    B.add('flesh', h, (x, y, z, q) => [[`t${i}${h.tv[q] < 0.35 ? 'd' : 'e'}`, 1]], { col: tip, fx: [0, 0, 0.8, 0], fx2: [0, fire ? 0.5 : 0, 0.7, 0], vary: 0.2 }); if (fire) B.flame(`t${i}e`, P[5], fire);
  });
}
/** head of a fox around the hound's head bone; o: ears, muzzle and markings */
function foxHead(S, B, { col, cheek, mark, at = [0, 0, 0], bone = 'head', jaw = 'jaw', ear = 'earL' }) {
  const q = (x, y, z) => [x + at[0], y + at[1], z + at[2]], m = { mir: true, k: 0.02 };
  S.style(col, [0, 0, 0.85, 0]).ell(bone, q(0, 1.345, 0.84), [0.1, 0.088, 0.108]).cone(bone, q(0, 1.325, 0.9), q(0, 1.292, 1.12), 0.06, 0.026, { k: 0.04 }).ell(bone, q(0.072, 1.3, 0.85), [0.052, 0.052, 0.07], { ...m, col: cheek }).cone(bone, q(0.018, 1.285, 0.95), q(0.012, 1.272, 1.13), 0.026, 0.014, { ...m, k: 0.012, col: cheek });
  S.cone(jaw, q(0, 1.262, 0.9), q(0, 1.247, 1.1), 0.03, 0.014, { k: 0.01, col: cheek });
  if (mark) S.ell(bone, q(0, 1.432, 0.86), [0.014, 0.012, 0.045], { k: 0.008, col: mark, soft: 0.012 }).ell(bone, q(0.034, 1.42, 0.875), [0.009, 0.012, 0.035], { ...m, k: 0.008, col: mark, soft: 0.012, rot: [0, 0.35, 0] }).ell(bone, q(0.088, 1.325, 0.9), [0.018, 0.007, 0.04], { ...m, k: 0.008, col: mark, soft: 0.01, rot: [0, 0.3, 0.2] });
  B.add('flesh', blob(q(0, 1.306, 1.143), [0.017, 0.014, 0.014], 8), bone, { col: INK, fx: [0, 0, 0.25, 0] });
  B.add('flesh', blob(q(0.058, 1.362, 0.925), [0.026, 0.012, 0.015], 10, [0, 0.55, 0.45]), bone, { col: [0.02, 0.1, 0.2], fx: [0, 1.4, 0.2, 0], mir: true });
  if (mark) B.add('flesh', sweep([q(0.036, 1.352, 0.952), q(0.062, 1.375, 0.93), q(0.09, 1.392, 0.885)], [[0.002, 0.002], [0.006, 0.005], [0.002, 0.002]], { rings: 5, seg: 5 }), bone, { col: mark, fx: [0, 0, 0.8, 0], mir: true });
  B.add('flesh', sweep([q(0.052, 1.385, 0.83), q(0.078, 1.5, 0.82), q(0.1, 1.62, 0.79), q(0.112, 1.7, 0.755)], [[0.045, 0.02], [0.05, 0.014], [0.028, 0.008], [0.001, 0.001]], { rings: 9, seg: 9, up: [0, 0, 1] }), ear, { col, col2: INK, fx: [0, 0, 0.85, 0], mir: true });
  B.add('flesh', sweep([q(0.058, 1.41, 0.85), q(0.082, 1.5, 0.836), q(0.1, 1.6, 0.8)], [[0.026, 0.006], [0.03, 0.006], [0.004, 0.002]], { rings: 6, seg: 7, up: [0, 0, 1] }), ear, { col: cheek, fx: [0, 0, 0.9, 0], mir: true });
}
const tuft = (B, bone, a, d, r, o) => B.add('flesh', sweep([a, add3(add3(a, d, 0.55), [0, -0.01, 0]), add3(a, d)], [[r, r * 0.45], [r * 0.7, r * 0.35], [0.001, 0.001]], { rings: 4, seg: 7, up: [0.3, 1, 0.2] }), bone, { fx: [0, 0, 0.9, 0], vary: 0.25, ...o });

function fox({ tails, len, lift, r, scale = 1, col, cheek, sock, tip, mark, fire = 0, regal = false, out }) {
  const T = Array.from({ length: tails }, (_, i) => tailPath(i, tails, len, lift)), rig = houndRig({ extra: tailBones('pelvis', T), scale }), p = (n) => rig.p(n), B = new Builder(rig), S = new Sculpt(rig, { k: 0.045, soft: 0.04, noise: 0.004, nf: 22, ao: 0.08 }), m = { mir: true };
  S.style(col, [0, 0, 0.85, 0]).ell('chest', [0, 0.93, 0.18], [0.145, 0.195, 0.27]).ell('chest', [0, 0.85, 0.32], [0.1, 0.14, 0.13], { col: cheek }).ell('spine', [0, 0.97, -0.16], [0.112, 0.125, 0.28]).ell('spine', [0, 0.88, -0.14], [0.08, 0.07, 0.25], { col: cheek }).ell('pelvis', [0, 0.96, -0.52], [0.128, 0.145, 0.19]).cone('neck', [0, 1.04, 0.34], [0, 1.2, 0.62], 0.135, 0.1).cone('neck2', [0, 1.2, 0.62], [0, 1.32, 0.8], 0.1, 0.085).ell('neck', [0, 1.02, 0.47], [0.105, 0.15, 0.1], { col: cheek });
  S.ell('chest', [0.075, 0.93, 0.3], [0.1, 0.17, 0.17], { ...m, k: 0.07 }).ell('neck', [0, 1.1, 0.5], [0.15, 0.16, 0.13], { k: 0.07 }).ell('chest', [0, 0.96, 0.38], [0.135, 0.17, 0.12], { k: 0.06, col: cheek }).ell('scapL', [0.115, 0.96, 0.24], [0.055, 0.16, 0.11], { ...m, rot: [0.5, 0, 0], k: 0.06 }).cone('faL', p('faL'), p('fbL'), 0.068, 0.046, m).cone('fbL', p('fbL'), p('fcL'), 0.044, 0.03, { ...m, col: sock }).cone('fcL', p('fcL'), [0.185, 0.045, 0.32], 0.031, 0.036, { ...m, k: 0.02, col: sock }).ell('fcL', [0.185, 0.035, 0.35], [0.04, 0.032, 0.058], { ...m, k: 0.02, col: sock });
  S.ell('haL', add3(p('haL'), [0.015, -0.1, 0.05]), [0.08, 0.18, 0.13], { ...m, rot: [-0.4, 0, 0] }).cone('haL', p('haL'), p('hbL'), 0.092, 0.05, m).cone('hbL', p('hbL'), p('hcL'), 0.047, 0.029, m).cone('hcL', p('hcL'), [0.175, 0.045, -0.67], 0.03, 0.036, { ...m, k: 0.02, col: sock }).ell('hcL', [0.175, 0.035, -0.64], [0.04, 0.032, 0.058], { ...m, k: 0.02, col: sock });
  if (mark && regal) for (let i = 0; i < 4; i++) S.cone('spine', [0.02, 1.095 - i * 0.004, 0.1 - i * 0.16], [0.11, 1.0, 0.04 - i * 0.16], 0.011, 0.004, { ...m, k: 0.01, soft: 0.014, col: mark });
  foxHead(S, B, { col, cheek, mark }); B.body('flesh', S.mesh(0.026));
  for (let j = 0; j < 4; j++) for (let i = 0; i < 13; i++) { const a = -2.1 + (i + (j % 2) * 0.5) * 0.34, R = [0.12, 0.15, 0.155, 0.145][j], y = [1.17, 1.09, 1.0, 0.95][j], z = [0.6, 0.52, 0.43, 0.34][j], l = 0.7 + 0.3 * sin(i * 5.1 + j); tuft(B, j < 2 ? 'neck' : 'chest', [sin(a) * R * 0.86, y - cos(a) * R * 0.86, z], [sin(a) * 0.045 * l, -cos(a) * 0.05 * l - 0.045, -0.085 * l], 0.052, { col: abs(a) < 1.5 ? cheek : col }); }
  for (const [y, z] of [[1.27, 0.8], [1.22, 0.86]]) tuft(B, 'head', [0.095, y + 0.05, z], [0.075, -0.05, -0.05], 0.03, { col: cheek, mir: true });
  for (const [b, z] of [['fcL', 0.385], ['hcL', -0.605]]) for (const x of [0.162, 0.185, 0.208]) claw(B, b, [x, 0.022, z], [x, 0.004, z + 0.035], 0.007, { col: INK });
  for (let i = 0; i < 4; i++) { claw(B, 'head', [0.013 + i * 0.006, 1.272, 1.12 - i * 0.04], [0.013 + i * 0.006, 1.272 - (i === 1 ? 0.034 : 0.016), 1.125 - i * 0.04], 0.005, { col: [0.7, 0.66, 0.55], col2: [0.85, 0.82, 0.75] }); claw(B, 'jaw', [0.01 + i * 0.006, 1.255, 1.09 - i * 0.04], [0.01 + i * 0.006, 1.274, 1.095 - i * 0.04], 0.0045, { col: [0.7, 0.66, 0.55], col2: [0.85, 0.82, 0.75] }); }
  brushes(B, T, r, { col, tip, fire });
  if (regal) { // shrine rope with paper streamers and a golden bell, a jewel of foxfire on the brow
    const c = [], R = [0.158, 0.168]; for (let i = 0; i <= 16; i++) { const a = (i / 16) * PI * 2; c.push([sin(a) * R[0], 1.06 - cos(a) * R[1], 0.44 + cos(a) * 0.09]); }
    B.add('flesh', sweep(c, [0.026, 0.026], { rings: 40, seg: 8, up: [0, 0.4, 1], ridge: 0.4, ridges: 34 }), 'neck', { col: RED, fx: [0, 0, 0.8, 0] }); B.add('metal', blob([0, 0.862, 0.55], [0.045, 0.045, 0.045], 14), 'neck', GOLD);
    for (const s of [0.6, 1.15]) B.add('wing', plate((u, v) => [sin(s) * R[0] + (u - 0.5) * 0.05 + (((v * 3) | 0) % 2) * 0.022, 1.05 - cos(s) * R[1] - v * 0.2, 0.44 + cos(s) * 0.09 + 0.03], 2, 6, { th: 0.001, lip: 0 }), 'neck', { col: [0.8, 0.78, 0.72], fx: [0, 0, 0.9, 0], mir: true });
    B.add('flesh', blob([0, 1.418, 0.918], [0.013, 0.02, 0.012], 8), 'head', { col: [0, 0.2, 0.5], fx: [0, 2.2, 0.1, 0] });
    for (const [b, y] of [['fcL', 0.13], ['hcL', 0.14]]) { B.add('metal', band({ c: [p(b)[0], 0, b === 'fcL' ? 0.3 : -0.7], prof: [[y - 0.02, 0.042], [y, 0.046], [y + 0.02, 0.042]], nu: 12, nv: 2 }), b, { ...GOLD, mir: true }); B.flame(b, [p(b)[0], 0.1, b === 'fcL' ? 0.3 : -0.7], 0.2); B.flame(b.replace('L', 'R'), [-p(b)[0], 0.1, b === 'fcL' ? 0.3 : -0.7], 0.2); }
  }
  const { base, clips, loco } = houndMoves(), each = (n, fn) => clips[n].slice(0, -1).forEach(([, P]) => { for (let i = 0; i < tails; i++) for (let k = 0; k < 3; k++) P[`t${i}${SEG[k]}`] = fn(tails > 1 ? (i / (tails - 1)) * 2 - 1 : 0, k); });
  each('cast', (a) => [0.34, 0, 0]); each('roar', (a, k) => [k ? 0.05 : -0.12, 0, -a * 0.22]); each('slam', () => [0.22, 0, 0]); each('attack2', (a) => [0.15, 0.2, 0]); each('stagger', (a, k) => [-0.25 - k * 0.1, 0, -a * 0.1]); each('charge', () => [-0.3, 0, 0]); clips.die.forEach(([t, P]) => { if (t > 0.3) for (let i = 0; i < tails; i++) P[`t${i}a`] = [-0.5, 0, 0]; });
  const hang = { pos: [0, 0.06, -0.05], pelvis: [-0.3], chest: [-0.12], neck: [-0.1], neck2: [-0.15], head: [0.1], jaw: [0.45], footF2: [0.02, 0.22, 0.2], toeF2: [0.8], footH2: [0.03, 0.02, -0.18], toeH2: [0.7], ear2: [-0.5], heat: [2, 1.2] }, lift2 = { ...hang, pos: [0, 0.14, -0.05], pelvis: [-0.36], jaw: [0.7], heat: [2.6, 1.6] };
  for (const [P, q] of [[hang, 0.1], [lift2, 0.17]]) for (let i = 0; i < tails; i++) for (let k = 0; k < 5; k++) P[`t${i}${SEG[k]}`] = [k < 3 ? q * 1.6 : -q, 0, (tails > 1 ? 0.5 - i / (tails - 1) : 0) * q * 1.4]; clips.float = [[0.18, hang, 'out'], [0.36, lift2], [0.54, hang], [0.72, lift2], [0.88, hang], [1, {}]]; // paws off the ground, every tail spread and burning
  const gait = (P, st) => { loco(P, st); const t = st.t, v = Math.min(1, st.speed / (6 * Math.sqrt(scale))); for (let i = 0; i < tails; i++) for (let k = 0; k < 5; k++) P.add(`t${i}${SEG[k]}`, 0.07 * sin(t * 1.6 - k * 0.75 + i * 1.3) - v * (k < 3 ? 0.15 : -0.08) + v * 0.1 * sin(st.ph * PI * 2 - k * 0.8 + i), 0.09 * sin(t * 1.15 - k * 0.8 + i * 0.9) - st.turn * 0.05, 0.05 * sin(t * 0.9 - k * 0.7 + i * 2)); };
  return finishDef(rig, B, base, clips, gait, { muzzle: ['head', [0, 0, 0.36]], maps: { flesh: 'fur', metal: 'metal', wing: 'cloth' }, scl: { flesh: 2.6 / scale, metal: 1.5 }, cs: 1.2 / scale, wind: 0.01, hot: FOXFIRE, ...out });
}
BUILD.fox = () => fox({ tails: 1, len: 1.05, lift: 0.42, r: 0.135, col: [0.42, 0.13, 0.03], cheek: WHITE, sock: INK, tip: WHITE, fire: 0.16, out: { height: 1.45, radius: 0.5, bound: 2.4 } });
BUILD.twintail = () => fox({ tails: 3, len: 1.2, lift: 0.65, r: 0.14, scale: 1.55, col: [0.05, 0.045, 0.06], cheek: [0.24, 0.23, 0.27], sock: INK, tip: [0.1, 0.35, 0.7], mark: [0.05, 0.25, 0.5], fire: 0.34, out: { height: 2.2, radius: 0.8, bound: 3.8 } });
BUILD.kitsune = () => fox({ tails: 9, len: 1.75, lift: 0.82, r: 0.128, scale: 2.5, col: WHITE, cheek: [0.72, 0.68, 0.62], sock: RED, tip: RED, mark: RED, fire: 0.32, regal: true, out: { height: 4.2, radius: 1.35, bound: 7.5 } });

/* a shrine mask carried by foxfire, trailing red cords */
BUILD.foxwisp = () => {
  const C = [[0.11, 0.95, -0.02], [-0.11, 0.95, -0.02], [0, 0.93, -0.08]], rig = new Rig([['pelvis', null, [0, 1.05, 0]], ['head', 'pelvis', [0, 1.08, 0]], ...C.flatMap((c, i) => [0, 1, 2].map((k) => [`c${i}${SEG[k]}`, k ? `c${i}${SEG[k - 1]}` : 'pelvis', add3(c, [0, -k * 0.22, -k * 0.04])])), ['ring', 'pelvis', [0, 1.05, 0]]]).finish();
  const B = new Builder(rig), S = new Sculpt(rig, { k: 0.03, soft: 0.02, ao: 0.05 }), m = { mir: true }, L = { mir: true, k: 0.008, soft: 0.009, col: RED };
  S.style([0.68, 0.65, 0.58], [0, 0, 0.35, 0]).ell('head', [0, 1.12, 0.0], [0.165, 0.17, 0.09]).cone('head', [0, 1.08, 0.05], [0, 1.03, 0.25], 0.075, 0.026).ell('head', [0.11, 1.07, 0.02], [0.07, 0.08, 0.06], m).ell(null, [0, 1.1, -0.1], [0.2, 0.2, 0.12], { cut: true, k: 0.01 });
  S.ell('head', [0, 1.225, 0.068], [0.016, 0.045, 0.014], { k: 0.006, soft: 0.009, col: RED }).cone('head', [0.05, 1.22, 0.066], [0.1, 1.2, 0.05], 0.012, 0.006, L).cone('head', [0.09, 1.06, 0.095], [0.16, 1.075, 0.045], 0.009, 0.004, L).cone('head', [0.085, 1.035, 0.09], [0.145, 1.03, 0.045], 0.009, 0.004, L).ell(null, [0.066, 1.142, 0.09], [0.034, 0.013, 0.05], { cut: true, mir: true, k: 0.005, rot: [0, 0.3, 0.42], col: [0, 0.1, 0.2], fx: [0, 1.6, 0.3, 0] }); B.body('flesh', S.mesh(0.0145));
  B.add('flesh', blob([0, 1.035, 0.272], [0.02, 0.016, 0.014], 8), 'head', { col: INK }); for (const [r, c, z] of [[1, [0.68, 0.65, 0.58], 0], [0.6, RED, 0.016]]) B.add('flesh', sweep([[0.09, 1.24, z], [0.13, 1.36, z - 0.01], [0.155, 1.48, z - 0.03]], [[0.055 * r, 0.014], [0.045 * r, 0.012], [0.002, 0.002]], { rings: 7, seg: 8, up: [0, 0, 1] }), 'head', { col: c, fx: [0, 0, 0.4, 0], mir: true });
  C.forEach((c, i) => { const g = sweep([c, add3(c, [0, -0.22, -0.04]), add3(c, [0, -0.44, -0.08]), add3(c, [0, -0.66, -0.12])], [0.014, 0.014, 0.014, 0.03], { rings: 12, seg: 6, ridge: 0.3, ridges: 18 }); B.add('flesh', g, (x, y, z, q) => [[`c${i}${SEG[Math.min(2, (g.tv[q] * 3) | 0)]}`, 1]], { col: RED, fx: [0, 0, 0.8, 0] }); });
  for (let i = 0; i < 4; i++) { const a = i * PI / 2; B.add('wing', plate((u, v) => [sin(a) * 0.5 + cos(a) * (u - 0.5) * 0.1, 0.9 - v * 0.2, cos(a) * 0.5 - sin(a) * (u - 0.5) * 0.1], 2, 4, { th: 0.001, lip: 0 }), 'ring', { col: [0.75, 0.62, 0.3], fx: [0, 0.12, 0.9, 0] }); }
  for (const [x, y, z, s] of [[0, 1.12, -0.06, 0.42], [0.08, 1.05, -0.08, 0.34], [-0.08, 1.05, -0.08, 0.34], [0, 0.95, -0.06, 0.38], [0, 1.24, -0.06, 0.34], [0, 0.8, -0.08, 0.24]]) B.flame('head', [x, y, z], s);
  const base = { pos: [0, 0.05, 0] }, clips = {
    attack1: [[0.42, { pos: [0, 0.2, -0.3], pelvis: [-0.35], heat: [1] }], [0.51, { pos: [0, 0, 0.45], pelvis: [0.4], heat: [1.5] }, 'in'], [0.7, { pos: [0, 0, 0.35], pelvis: [0.3] }], [1, {}]],
    cast: [[0.4, { pos: [0, 0.2, -0.1], pelvis: [-0.2], ring: [0, 3, 0], heat: [1.6, 1] }], [0.5, { pos: [0, 0.05, 0.15], pelvis: [0.25], ring: [0, 5, 0], heat: [2, 1.4] }, 'in'], [1, {}]],
    roar: [[0.45, { pos: [0, 0.3, 0], pelvis: [-0.3], ring: [0, 4, 0], heat: [1.6, 1] }, 'out'], [1, {}]], hit: [[0.25, { pos: [0, 0, -0.2], pelvis: [-0.4, 0.3] }, 'out'], [1, {}]],
    stagger: [[0.2, { pos: [0, -0.2, -0.2], pelvis: [-0.3, 0.2, 0.6], heat: [0, -0.4] }, 'out'], [0.8, { pos: [0, -0.35, -0.1], pelvis: [0.4, 0, -0.5], heat: [0, -0.5] }], [1, {}]],
    spawn: [[0.001, { pos: [0, -0.5, 0], pelvis: [0.8, 3, 0], heat: [2.4, 1.4] }], [0.6, { pos: [0, 0.2, 0], heat: [1.8, 1] }, 'out'], [1, {}]],
    die: [[0.2, { pos: [0, 0.2, -0.1], pelvis: [-0.5], heat: [2, 1] }, 'out'], [0.65, { pos: [0, -0.95, 0], pelvis: [-1.3, 0.3, 0.2], heat: [0, -0.8] }, 'in'], [1, { pos: [0, -0.97, 0], pelvis: [-1.5, 0.3, 0.1], heat: [0, -1] }]],
  };
  const loco = (P, st) => { const t = st.t, v = smoothstep(0.2, 5, st.speed); P.add('pos', 0.04 * sin(t * 1.3), 0.07 * sin(t * 2), 0); P.add('pelvis', v * 0.3 + 0.06 * sin(t * 1.1), 0.12 * sin(t * 0.8), 0.1 * sin(t * 1.5) - st.turn * 0.08); P.add('ring', 0, t * 1.2, 0); for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) P.add(`c${i}${SEG[k]}`, 0.15 * sin(t * 2.4 - k * 0.8 + i) + v * 0.35, 0, 0.12 * sin(t * 1.8 + i * 2 - k)); };
  return finishDef(rig, B, base, clips, loco, { height: 1.5, radius: 0.4, bound: 1.8, muzzle: ['head', [0, 0, 0.35]], maps: { flesh: 'plaster', wing: 'cloth' }, scl: { flesh: 1.5 }, cs: 1.6, wind: 0.01, hot: FOXFIRE });
};

/* swordsman of the shrine: fox head, wide trousers, lacquered shoulders, a blade of blue fire */
BUILD.foxblade = () => {
  const T = [0, 1].map((i) => tailPath(i, 2, 0.95, 0.35).map(([x, y, z]) => [x * 0.45, y + 0.02, z + 0.6])), rig = knightRig('fk', 1.08, tailBones('pelvis', T)), p = (n) => rig.p(n), B = new Builder(rig), S = new Sculpt(rig, { k: 0.035, soft: 0.03, noise: 0.002, nf: 18, ao: 0.07 }), m = { mir: true };
  const robe = [0.075, 0.07, 0.1], fur = [0.4, 0.13, 0.035], LAC = { col: [0.2, 0.012, 0.012], fx: [0, 0, 0.2, 0.3], wear: 0.5, vary: 0.2 };
  S.style(robe, [0, 0, 0.9, 0]).ell('pelvis', [0, 1.03, 0], [0.165, 0.11, 0.13]).ell('spine', [0, 1.2, 0], [0.14, 0.14, 0.105]).ell('chest', [0, 1.44, 0], [0.195, 0.18, 0.125]).cone('clavL', [0.05, 1.555, 0], [0.22, 1.555, 0], 0.075, 0.08, m).cone('armL', p('armL'), p('foreL'), 0.078, 0.082, m).cone('foreL', p('foreL'), mixv(p('foreL'), p('handL'), 0.7), 0.075, 0.11, m).cone('thighL', p('thighL'), p('shinL'), 0.115, 0.125, m).cone('shinL', p('shinL'), add3(p('footL'), [0, 0.1, 0]), 0.125, 0.155, m);
  S.style(fur, [0, 0, 0.85, 0]).cone('neck', [0, 1.56, 0], [0, 1.76, 0.02], 0.08, 0.07).cone('foreL', mixv(p('foreL'), p('handL'), 0.6), p('handL'), 0.04, 0.034, m).cone('shinL', add3(p('footL'), [0, 0.12, 0]), p('footL'), 0.05, 0.042, m).cone('footL', p('footL'), add3(p('footL'), [0, -0.05, 0.1]), 0.045, 0.042, m); for (const h of ['handL', 'handR']) S.ell(h, add3(p(h), [h === 'handL' ? 0.03 : -0.03, -0.05, 0]), [0.045, 0.055, 0.05]); foxHead(S, B, { col: fur, cheek: WHITE, at: [0, 0.52, -0.8], jaw: 'head', ear: 'head' }); B.body('flesh', S.mesh(0.03));
  for (const s of [-1, 1]) B.add('flesh', sweep([[0.13 * s, 1.6, 0.03], [0.05 * s, 1.48, 0.135], [-0.02 * s, 1.34, 0.135], [-0.08 * s, 1.18, 0.12]], [[0.035, 0.014], [0.035, 0.014], [0.035, 0.012], [0.03, 0.01]], { rings: 9, seg: 7 }), 'chest', { col: [0.6, 0.57, 0.5], fx: [0, 0, 0.9, 0] });
  B.add('metal', band({ prof: [[1.07, 0.168], [1.12, 0.165], [1.17, 0.158]], sz: 0.82, nu: 22, nv: 3 }), 'spine', LAC); for (let i = 0; i < 3; i++) B.add('metal', plate((u, v) => { const a = lerp(-0.95, 0.95, u); return [0.09 + cos(a) * 0.05 + i * 0.012, 0.06 - i * 0.075 - v * 0.09, sin(a) * 0.13]; }, 6, 2), 'armL', { ...LAC, local: true, mir: true });
  for (let i = 0; i < 5; i++) B.add('metal', plate((u, v) => { const a = (i - 2) * 0.62 + (u - 0.5) * 0.56; return [sin(a) * (0.185 + v * 0.05), 1.06 - v * 0.2, cos(a) * (0.15 + v * 0.05)]; }, 3, 3), 'pelvis', LAC);
  B.add('metal', sweep([[0, -0.07, -0.2], [0, -0.07, 0.08]], [0.015, 0.016], { rings: 6, seg: 7, up: [0, 1, 0], ridge: 0.25, ridges: 9 }), 'handR', { col: INK, fx: [0, 0, 0.6, 0.2], local: true }); B.add('metal', blob([0, -0.07, 0.09], [0.05, 0.05, 0.008], 12), 'handR', { ...GOLD, local: true });
  B.add('metal', sweep([[0, -0.07, 0.1], [0, -0.055, 0.5], [0, -0.02, 0.9], [0, 0.04, 1.25]], [[0.006, 0.022], [0.006, 0.022], [0.005, 0.02], [0.001, 0.001]], { rings: 14, seg: 5, up: [1, 0, 0], flat: true }), 'handR', { col: [0.6, 0.65, 0.7], fx: [0, 0.35, 0.12, 0.95], local: true }); for (let i = 0; i < 5; i++) B.flame('handR', [0, -0.05 + i * i * 0.005, 0.3 + i * 0.22], 0.17, { local: true });
  brushes(B, T, 0.12, { col: fur, tip: WHITE, fire: 0.14 });
  const { base, clips, loco } = knightMoves(); base.armL = [0.35, -0.75, 0.25]; for (const k of ['attack1', 'slam']) for (const q of clips[k]) if (q[1].armR) q[1].armL = [-0.05 - q[1].armR[0], q[1].armR[1] - 0.05, q[1].armR[2]];
  const gait = (P, st) => { loco(P, st); for (let i = 0; i < 2; i++) for (let k = 0; k < 5; k++) P.add(`t${i}${SEG[k]}`, 0.06 * sin(st.t * 1.7 - k * 0.7 + i), 0.12 * sin(st.t * 1.4 - k * 0.8 + i * 1.6), 0); };
  return finishDef(rig, B, base, clips, gait, { height: 2.2, radius: 0.5, bound: 3, muzzle: ['handR', [0, -0.05, 1.1]], maps: { flesh: 'fur', metal: 'metal', wing: 'cloth' }, scl: { flesh: 2.2, metal: 1.5 }, cs: 1.1, hot: FOXFIRE });
};

export const models = Object.fromEntries(['fox', 'twintail', 'foxwisp', 'foxblade', 'kitsune'].map((t) => [t, (G) => makeModel(G, t)]));
