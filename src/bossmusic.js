// Boss fight music "Crown of Ruin": synthesised orchestra, the written score, and a renderer that mixes it into one stereo buffer.
import { SR, METAL, mk, mtof, rr, rand, seed, hash, nz, tone, modal, voice, lpf, drive, finish } from './audio.js';
const TAU = Math.PI * 2, mix = (b, s, g) => { for (let i = 0; i < b.length; i++) b[i] += s[i] * g; };

// A string/brass section: several slightly detuned players, each with their own vibrato and timing.
function section(m, d, { n = 7, cents = 11, a = 0.1, vib = 0.0035, scoop = 0 }) {
  const b = mk(d), f = mtof(m);
  for (let k = 0; k < n; k++) {
    const q = f * Math.pow(2, (((k / (n - 1)) * 2 - 1) * cents + rr(-3, 3)) / 1200), vf = rr(4.7, 6.1), vp = rr(0, TAU), late = rr(0, 0.018), at = a * rr(0.8, 1.3); let p = rand();
    for (let i = (late * SR) | 0; i < b.length; i++) { const t = i / SR - late; p += (q * (1 + vib * Math.min(1, t * 1.6) * Math.sin(TAU * vf * t + vp) - scoop * Math.exp(-t * 28))) / SR; p -= Math.floor(p); b[i] += ((1 - 2 * p) / n) * Math.min(1, t / at); }
  }
  return b;
}
function bright(b, f, curve) { let y = 0, z = 0; for (let i = 0; i < b.length; i++) { const k = 1 - Math.exp((-TAU * Math.min(9000, f * curve(i / SR))) / SR); y += (b[i] - y) * k; z += (y - z) * k; b[i] = z; } return b; }
function peak(b, f, q, amt) { // resonant body colour
  const g = Math.tan((Math.PI * f) / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)); let i1 = 0, i2 = 0;
  for (let i = 0; i < b.length; i++) { const v3 = b[i] - i2, v1 = a1 * (i1 + g * v3), v2 = i2 + g * v1; i1 = 2 * v1 - i1; i2 = 2 * v2 - i2; b[i] += v1 * k * amt; } return b;
}
const bowed = (b) => peak(peak(b, 480, 1.4, 0.5), 2600, 1.2, 0.35);

// name -> [pan, reverb send, semitone grid (0 = unpitched), render(midi)]
const ORCH = {
  strings: [-0.3, 0.42, 3, (m) => { const b = section(m, 4.6, { n: 9 }); nz(b, { d: 4.5, a: 0.1, shape: 'hold', f0: 3400, q: 0.8, amp: 0.012 }); return finish(bowed(bright(b, mtof(m), () => 9)), 0.6); }],
  cellos: [0.35, 0.36, 3, (m) => finish(bowed(bright(section(m, 4.6, { n: 7, a: 0.09 }), mtof(m), () => 11)), 0.65)],
  spic: [-0.15, 0.3, 3, (m) => { const f = mtof(m), b = section(m, 0.5, { n: 7, a: 0.008, vib: 0 }); for (let i = 0; i < b.length; i++) b[i] *= Math.exp(-i / SR / 0.085); nz(b, { d: 0.035, f0: 2800, q: 0.9, amp: 0.12 }); return finish(bowed(bright(b, f, (t) => 5 + 11 * Math.exp(-t * 16))), 0.7); }],
  horns: [-0.4, 0.5, 3, (m) => finish(peak(bright(section(m, 4.2, { n: 4, cents: 7, a: 0.055, vib: 0.0016, scoop: 0.025 }), mtof(m), (t) => 1.7 + 4.6 * Math.min(1, t / 0.09) * (0.55 + 0.45 * Math.exp(-t * 2.4))), 520, 1.5, 0.6), 0.68)],
  bones: [0.42, 0.42, 3, (m) => finish(drive(peak(bright(section(m, 4.2, { n: 4, cents: 8, a: 0.03, vib: 0.001, scoop: 0.03 }), mtof(m), (t) => 2 + 11 * Math.min(1, t / 0.05) * (0.5 + 0.5 * Math.exp(-t * 3))), 700, 1.3, 0.5), 1.5), 0.68)],
  choir: [0, 0.62, 4, (m) => { const b = mk(4.6); for (let k = 0; k < 6; k++) voice(b, { t: rr(0, 0.05), d: 4.5, f0: mtof(m) * rr(0.994, 1.006), f1: mtof(m) * rr(0.994, 1.006), from: k % 2 ? 'ah' : 'oh', to: 'ah', size: rr(0.86, 1.12), rough: 0.02, breath: 0.14, jit: 0.005, q: 5, shape: 'hold', a: 0.22, amp: 0.2 }); return finish(lpf(b, 3800), 0.62); }],
  timp: [0.1, 0.45, 3, (m) => { const b = mk(1.9); modal(b, { f: mtof(m), r: [1, 1.5, 1.98, 2.44, 2.91], d: 1.7, tilt: 0.8, damp: 0.9, a: 0.002 }); nz(b, { d: 0.05, type: 'lp', f0: 1100, amp: 0.5 }); tone(b, { d: 0.2, f0: mtof(m) * 1.25, f1: mtof(m), amp: 0.6 }); return finish(b, 0.85); }],
  braam: [0, 0.5, 4, (m) => { const b = mk(4.4); for (const [k, a] of [[0, 1], [-12, 0.8], [7, 0.35], [12, 0.4]]) mix(b, bright(section(m + k, 4.4, { n: 6, cents: 16, a: 0.03, vib: 0.0012, scoop: 0.05 }), mtof(m + k), (t) => 2 + 16 * Math.min(1, t / 0.12) * Math.exp(-t * 0.9)), a); for (let i = 0; i < b.length; i++) b[i] *= Math.exp(-i / SR / 1.5); return finish(peak(drive(b, 3.5), 420, 1.2, 0.6), 0.8); }],
  trem: [-0.35, 0.5, 3, (m) => { const b = section(m, 4.6, { n: 9, cents: 16, a: 0.25 }); let p = 0; for (let i = 0; i < b.length; i++) { p += (13 + Math.sin(i / 9000)) / SR; b[i] *= 0.3 + 0.7 * Math.abs(Math.sin(Math.PI * p)); } return finish(bowed(bright(b, mtof(m), () => 8)), 0.55); }],
  men: [0.1, 0.6, 3, (m) => { const b = mk(4.6); for (let k = 0; k < 7; k++) { const f = mtof(m) * rr(0.992, 1.008); voice(b, { t: rr(0, 0.07), d: 4.5, f0: f, f1: f, from: 'oh', to: 'uh', size: rr(1.15, 1.4), rough: 0.12, breath: 0.12, jit: 0.006, q: 5, shape: 'hold', a: 0.25, amp: 0.2 }); } return finish(lpf(b, 2600), 0.65); }],
  chant: [-0.1, 0.55, 3, (m) => { const b = mk(0.7); for (let k = 0; k < 8; k++) { const f = mtof(m) * rr(0.988, 1.012); voice(b, { t: rr(0, 0.03), d: 0.42, f0: f * 1.03, f1: f * 0.97, from: 'ah', to: 'oh', size: rr(1.1, 1.35), rough: 0.35, breath: 0.3, q: 5, a: 0.02, amp: 0.25 }); } nz(b, { d: 0.05, f0: 2400, q: 0.8, amp: 0.25 }); return finish(drive(lpf(b, 3400), 1.6), 0.7); }],
  shriek: [-0.4, 0.55, 0, () => { const b = mk(1.8); for (let k = 0; k < 11; k++) tone(b, { t: rr(0, 0.03), d: rr(1.1, 1.7), a: 0.02, f0: 1500 * rr(0.75, 1.5), f1: 1500 * rr(0.5, 1.2), w: 'saw', vib: 0.012, vf: rr(5, 8), amp: 0.12 }); return finish(peak(lpf(b, 6500), 2700, 1.2, 0.5), 0.5); }],
  riser: [0, 0.4, 0, () => { const b = mk(4); for (let k = 0; k < 12; k++) tone(b, { d: 3.95, a: 3.4, f0: rr(110, 330), f1: rr(900, 1900), w: 'saw', vib: 0.01, vf: rr(5, 8), shape: 'hold', amp: 0.1 }); nz(b, { d: 3.95, a: 3.6, shape: 'hold', f0: 500, f1: 5000, q: 0.8, amp: 0.35 }); return finish(lpf(b, 6000), 0.55); }],
  sub: [0, 0.15, 0, () => { const b = mk(2.8); tone(b, { d: 2.6, f0: 68, f1: 27, c: 0.4, amp: 1.2 }); nz(b, { d: 0.4, type: 'lp', f0: 420, f1: 60, amp: 0.8 }); return finish(drive(b, 1.6), 0.95); }],
  taiko: [-0.2, 0.42, 0, () => { const b = mk(1.1); tone(b, { d: 0.9, f0: 112, f1: 52, c: 0.3, amp: 1.1 }); modal(b, { f: 158, r: [1, 1.6, 2.3], d: 0.3, amp: 0.3 }); nz(b, { d: 0.05, f0: 1300, f1: 500, q: 0.7, amp: 0.8 }); return finish(drive(b, 1.5), 0.9); }],
  crash: [0.3, 0.45, 0, () => { const b = mk(3.2); nz(b, { d: 3.1, type: 'hp', f0: 3000, amp: 0.7 }); nz(b, { d: 1.2, f0: 5200, q: 0.6, amp: 0.7 }); modal(b, { f: 640, r: METAL, d: 1.4, amp: 0.05 }); return finish(lpf(b, 12000), 0.5); }],
  gong: [0.35, 0.6, 0, () => { const b = mk(5); for (let i = 0; i < 26; i++) modal(b, { f: rr(70, 1400), r: [1], d: rr(1.5, 4.6), amp: rr(0.05, 0.2), a: rr(0.005, 0.25) }); nz(b, { d: 4, a: 0.5, f0: 2400, f1: 700, q: 0.6, amp: 0.25 }); return finish(b, 0.75); }],
};

// ---------------------------------------------------------------- scores
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (s) => { const [, l, acc, o] = /^([A-G])([b#]?)(-?\d)$/.exec(s); return PC[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12 * (+o + 1); };
// '' major, m minor, o diminished, x evil: root, flat second and tritone
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], o: [0, 3, 6], x: [0, 1, 6] };
const chordOf = (s) => { const [, l, acc, m] = /^([A-G])([b#]?)([mox]?)$/.exec(s), r = PC[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12; return QUAL[m].map((k) => (r + k) % 12); };
const tonesIn = (ch, lo, hi) => { const o = []; for (let m = lo; m <= hi; m++) if (ch.includes(m % 12)) o.push(m); return o; };
const rootFrom = (ch, lo) => lo + ((ch[0] - lo) % 12 + 12) % 12;
const VEL = { X: 1, x: 0.66, o: 0.38 };

// Section: ch = one chord per bar; hits = rhythm per bar for drums; ost = chord-tone indexes; bass/stab = rhythm; pad = held chords; mel = written lines.
const RUIN = 'C5:2 G5:2 Ab5:3 Gb5:1 Ab5:2 C6:2 Db6:4 Eb6:3 D6:1 B5:2 Ab5:2 G5:4 Gb5:4', down = (l) => l.replace(/\d(?=:)/g, (o) => o - 1);
const CROWN = { name: 'Crown of Ruin', bpm: 126, bar: 4, steps: 12, sections: [
  { ch: 'Cm Cm Abm Cm', ost: ['spic', 36, '001001001002', 0.55], hits: { sub: 'X...........', braam: 'X...........', timp: '.........xxx' }, pad: [['men', 43, 57, 0.36]], open: 'gong', close: 'riser' },
  { ch: 'Cm Abm Cm Ebm Cm Em Gm Gb', ost: ['spic', 36, '001001001002', 0.52], bass: ['cellos', 'h'], hits: { taiko: 'X..x.xX..xxx', sub: 'X...........' }, pad: [['trem', 60, 74, 0.14]], mel: [['horns', 0.62, 'C4:3 Eb4:1 Eb4:2 B3:2 C4:3 G4:1 Gb4:4 G4:3 C4:1 B3:2 E4:2 D4:3 Bb3:1 Db4:4'], ['bones', 0.45, 'C3:3 Eb3:1 Eb3:2 B2:2 C3:3 G3:1 Gb3:4 G3:3 C3:1 B2:2 E3:2 D3:3 Bb2:1 Db3:4']], open: 'crash', close: 'riser' },
  { ch: 'Cm Abm Fm Dbm Cm Abm Gm B', ost: ['spic', 48, '012012012012', 0.42], bass: ['bones', 'h'], stab: ['chant', 'X..x..X..x..', 0.34], hits: { braam: 'X...........', taiko: 'X..x..X..xxx', timp: 'X.....X.....', sub: 'X...........' }, pad: [['choir', 55, 72, 0.4]], mel: [['trem', 0.5, RUIN], ['strings', 0.45, down(RUIN)]], open: 'crash', close: 'shriek' },
  { ch: 'Cm Dbm Cm Cx', ost: ['spic', 36, '000000000012', 0.5], stab: ['bones', 'X..X..X..X..', 0.44], hits: { braam: 'X...........', sub: 'X...........', taiko: 'X..X..X..XXX', timp: 'X..X..X..XXX' }, pad: [['choir', 55, 72, 0.4], ['men', 43, 57, 0.34]], open: 'crash' } ] };

/** Flattens a score into notes: {inst, m, t, d (0 = let it ring), g}. */
function notesOf(p) {
  const out = [], beat = 60 / p.bpm, bl = beat * p.bar, st = bl / p.steps; let t0 = 0; seed(hash(p.name));
  const put = (inst, m, t, d, g) => out.push({ inst, m, t: Math.max(0, t + rr(-0.006, 0.006)), d, g: g * rr(0.92, 1.05) });
  for (const s of p.sections) {
    const chords = s.ch.split(' ').map(chordOf), len = chords.length * bl;
    chords.forEach((ch, i) => {
      const t = t0 + i * bl;
      if (s.ost) { const [inst, lo, pat, g] = s.ost, tn = [rootFrom(ch, lo)]; for (const m of tonesIn(ch, tn[0] + 1, tn[0] + 24)) tn.push(m); [...pat].forEach((c, k) => { if (c !== '.') put(inst, tn[+c], t + k * st, 0, g * (k % 4 ? 0.72 : 1)); }); }
      if (s.bass) { const [inst, pat] = s.bass, m = rootFrom(ch, 33); if (pat === 'h') { put(inst, m, t, bl * 0.97, 0.42); if (inst === 'cellos') put(inst, m + 12, t, bl * 0.97, 0.26); } else [...pat].forEach((c, k) => { if (VEL[c]) put(inst, m, t + k * st, inst === 'bones' ? beat * 0.9 : 0, 0.6 * VEL[c]); }); }
      if (s.stab) { const [inst, pat, g] = s.stab, tn = inst === 'chant' ? tonesIn(ch, 43, 57) : tonesIn(ch, inst === 'bones' ? 46 : 55, inst === 'bones' ? 60 : 69); [...pat].forEach((c, k) => { if (VEL[c]) for (const m of tn) put(inst, m, t + k * st, inst === 'chant' ? 0 : 0.2, g * VEL[c]); }); }
      for (const [inst, lo, hi, g] of s.pad || []) for (const m of tonesIn(ch, lo, hi)) put(inst, m, t, bl * 0.98, g);
      for (const [inst, pat] of Object.entries(s.hits || {})) [...pat].forEach((c, k) => { if (VEL[c]) put(inst, inst === 'timp' ? rootFrom(ch, 38) : inst === 'braam' ? rootFrom(ch, 33) : 0, t + k * st, 0, VEL[c] * ({ braam: 0.62, shriek: 0.3, taiko: 0.62, timp: 0.6 }[inst] ?? 0.75)); });
    });
    for (const [inst, g, line] of s.mel || []) { let t = 0; for (const x of line.split(' ')) { const [n, d] = x.split(':'); put(inst, pitch(n), t0 + t * beat, d * beat * 0.98, g); t += +d; } if (Math.abs(t - chords.length * p.bar) > 1e-6) throw new Error(`${p.name}: ${inst} line has ${t} beats, needs ${chords.length * p.bar}`); }
    if (s.open) put(s.open, 0, t0, 0, 0.55); if (s.close) put(s.close, 0, t0 + len - { riser: 3.95, shriek: 1.2 }[s.close], 0, 0.36);
    t0 += len;
  }
  return { notes: out, length: t0 };
}

const baseOf = (n) => { const g = ORCH[n.inst][2]; return g ? Math.round(n.m / g) * g : 0; }; // samples exist every few semitones and are pitched in between
/** Every [instrument, pitch] sample the theme needs. */
export const bossSamples = () => [...new Map(notesOf(CROWN).notes.map((n) => [n.inst + baseOf(n), [n.inst, baseOf(n)]])).values()];
export function renderBossSample(inst, base) { seed(hash(inst + base)); return ORCH[inst][3](base); }

/** Mixes the theme into a stereo AudioBuffer: {buffer, loop: where a repeat starts, end: where it ends, before the last echoes}. */
export async function renderBossTheme(sample) {
  const { notes, length } = notesOf(CROWN), ctx = new OfflineAudioContext(2, Math.ceil((length + 3.5) * SR), SR), bufs = new Map();
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(); master.gain.value = 0.42; comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25; master.connect(comp); comp.connect(ctx.destination);
  const L = 3 * SR, ir = ctx.createBuffer(2, L, SR); seed(7); // concert hall
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0, e = 0; for (let i = 0; i < L; i++) { const t = i / SR; y += (rand() * 2 - 1 - y) * (0.55 * Math.exp(-t * 1.5) + 0.05); d[i] = y * Math.exp(-t * 2.2) * Math.min(1, t / 0.02); e += d[i] * d[i]; } e = 1 / Math.sqrt(e); for (let i = 0; i < L; i++) d[i] *= e; }
  const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = ir; conv.connect(master);
  const bus = {}; for (const [n, [pan, send]] of Object.entries(ORCH)) { const g = ctx.createStereoPanner(), s = ctx.createGain(); g.pan.value = pan; s.gain.value = send; g.connect(master); g.connect(s); s.connect(conv); bus[n] = g; }
  let last = performance.now();
  for (const n of notes) {
    const base = baseOf(n), k = n.inst + base; let b = bufs.get(k); if (!b) { const d = sample(n.inst, base); b = ctx.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); bufs.set(k, b); }
    const src = ctx.createBufferSource(), a = ctx.createGain(); src.buffer = b; if (base) src.playbackRate.value = Math.pow(2, (n.m - base) / 12); a.gain.setValueAtTime(n.g, n.t); src.connect(a); a.connect(bus[n.inst]); src.start(n.t);
    if (n.d) { a.gain.setValueAtTime(n.g, n.t + n.d); a.gain.setTargetAtTime(0, n.t + n.d, 0.09); src.stop(n.t + n.d + 0.7); }
    if (performance.now() - last > 8) { await new Promise((r) => setTimeout(r)); last = performance.now(); }
  }
  const out = await ctx.startRendering(); let m = 0; for (let c = 0; c < 2; c++) for (const v of out.getChannelData(c)) m = Math.max(m, Math.abs(v));
  for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let j = 0; j < d.length; j++) d[j] *= 0.9 / (m || 1); }
  return { buffer: out, loop: (CROWN.sections[0].ch.split(' ').length * CROWN.bar * 60) / CROWN.bpm, end: length };
}
