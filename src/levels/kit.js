// Building kit shared by the desert and void levels: merged meshes per material, stairs, climb walls, stepping stones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, noise3 } from '../util.js';
import { makeBox, makeCyl } from '../physics.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function createKit(G, seed) {
  const group = new THREE.Group(), R = rng(seed), rr = (a, b) => a + (b - a) * R();
  const bins = {}, colliders = [], climbs = [], path = [], disposables = [], mats = {};
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color();

  /** adds a geometry to the merged mesh of a material; shade darkens or tints it */
  function put(mat, g, x, y, z, { ry = 0, rx = 0, rz = 0, s = 1, tint = 0xffffff, vary = 0.12 } = {}) {
    g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const sc = Array.isArray(s) ? V(...s) : V(s, s, s); g.applyMatrix4(m4.compose(V(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc));
    const n = g.attributes.position.count, a = new Float32Array(n * 3), k = 1 + (R() - 0.5) * 2 * vary; c.set(tint).multiplyScalar(k); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); (bins[mat] ||= []).push(g);
  }
  const bb = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
  /** solid block given by its top; half sizes hx, hz */
  function block(mat, x, top, z, hx, h, hz, o = {}) { put(mat, bb(hx * 2, h, hz * 2, o.r ?? 0.08), x, top - h / 2, z, { ry: o.yaw || 0, ...o }); colliders.push(makeBox(x, top - h / 2, z, hx, h / 2, hz, o.yaw || 0, { surface: 'stone', ...o.col })); }
  function drum(mat, x, top, z, r, h, o = {}) { put(mat, new THREE.CylinderGeometry(r * (o.taper ?? 1), r, h, o.seg || 14), x, top - h / 2, z, o); colliders.push(makeCyl(x, top - h / 2, z, r, h / 2, { surface: 'stone', ...o.col })); }
  /** steps that climb from a point in direction yaw; returns the end */
  function stairs(mat, x, y, z, yaw, width, rise, run, o = {}) {
    const n = Math.ceil(rise / 0.3), d = run / n, sx = Math.sin(yaw), sz = Math.cos(yaw);
    for (let i = 0; i < n; i++) { const k = (i + 0.5) * d, top = y + (rise * (i + 1)) / n, h = o.thick || top - y + 0.4; block(mat, x + sx * k, top, z + sz * k, width / 2, h, d / 2 + 0.03, { yaw, r: 0.04, ...o }); }
    return V(x + sx * run, y + rise, z + sz * run);
  }
  /** a wall to climb: (x, y, z) is the middle of its foot, normal points at the climber */
  function climb(x, y, z, w, h, yaw, holds, glow) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw); climbs.push({ center: V(x, y, z), width: w, height: h, normal: V(nx, 0, nz) });
    const at = (s, t, o) => [x + nz * s + nx * o, y + t, z - nx * s + nz * o];
    for (let t = 0.5; t < h; t += 0.62) for (let k = 0; k < 3; k++) put(holds, bb(rr(0.45, 0.8), 0.16, 0.24, 0.05), ...at(rr(-w / 2 + 0.4, w / 2 - 0.4), t + rr(-0.12, 0.12), 0.06), { ry: yaw, rz: rr(-0.12, 0.12) });
    for (const s of [-1, 1]) { put(holds, bb(0.42, h + 0.4, 0.5), ...at(s * (w / 2 + 0.35), h / 2, 0.02), { ry: yaw }); put(glow, new THREE.BoxGeometry(0.1, h * 0.94, 0.06), ...at(s * (w / 2 + 0.35), h / 2, 0.3), { ry: yaw }); }
  }
  /** rough boulder or island belly: a sphere pushed around by noise, cut flat at height maxY */
  function rock(r, seg = 1, amp = 0.35, sd = 0, maxY = 9) { const g = new THREE.IcosahedronGeometry(1, seg), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = r * (1 + amp * noise3(x * 1.6 + sd, y * 1.6, z * 1.6 + sd * 3)); p.setXYZ(i, x * k, Math.min(y * k, maxY), z * k); } g.computeVertexNormals(); return g; }
  const walk = (...p) => { for (const a of p) path.push({ pos: V(...a), move: 'walk' }); }, jump = (...p) => { for (const a of p) path.push({ pos: V(...a), move: 'jump' }); }, up = (...p) => path.push({ pos: V(...p), move: 'climb' });
  function finish(noShadow = []) {
    for (const k in bins) { const mesh = new THREE.Mesh(mergeGeometries(bins[k]), mats[k]); mesh.name = k; mesh.castShadow = mesh.receiveShadow = !noShadow.includes(k); group.add(mesh); for (const g of bins[k]) g.dispose(); }
    for (const k in mats) disposables.push(mats[k]);
  }
  /** soft shader sheet used for falling sand, flames, light */
  function sheet(g, frag, col, o = {}) { const u = { uT: { value: 0 }, uCol: { value: new THREE.Color(col) } }, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: 'varying vec2 vU; varying float vD; void main(){ vU=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }',
    fragmentShader: `uniform float uT; uniform vec3 uCol; varying vec2 vU; varying float vD; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); } float fb(vec2 p){ return n(p)*.55+n(p*2.1+3.)*.3+n(p*4.3+9.)*.15; } void main(){ ${frag} }`, ...o }); disposables.push(m); const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 4; group.add(mesh); return u; }
  /** ground mesh over a square of half size ext, shaped by heightAt; tint(x, z, h) shades it */
  function terrain(heightAt, ext, n, mat, tint) {
    const p = [], uv = [], idx = [], col = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n * 2 - 1) * ext, z = (j / n * 2 - 1) * ext, h = heightAt(x, z); p.push(x, h, z); uv.push(x / 4, z / 4); col.push(...tint(x, z, h)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    disposables.push(mat); const mesh = new THREE.Mesh(g, mat); mesh.name = 'terrain'; mesh.receiveShadow = true; group.add(mesh); return mesh;
  }
  /** flames of one colour at a list of points [x, y, z, size] */
  function flames(list, hot, edge) {
    const gs = []; for (const [x, y, z, s = 1] of list) for (let k = 0; k < 3; k++) gs.push(new THREE.PlaneGeometry(s, s * 1.7).translate(0, s * 0.8, 0).rotateY(k * 1.047).translate(x, y, z)); const c2 = new THREE.Color(edge);
    return sheet(mergeGeometries(gs), `float x=vU.x*2.-1., f=fb(vec2(vU.x*3.,vU.y*2.2-uT*1.8)); float w=(1.-vU.y)*.75*sqrt(clamp(vU.y*6.,0.,1.)); float a=smoothstep(0.,.5,w-abs(x+(f-.5)*.9*vU.y)+f*.25-.1)*(1.-vU.y); gl_FragColor=vec4(mix(vec3(${c2.r.toFixed(3)},${c2.g.toFixed(3)},${c2.b.toFixed(3)}),uCol,a)*a*2.2,1.);`, hot, { blending: THREE.AdditiveBlending });
  }
  /** a still sheet of water with moving glints, r wide */
  const water = (x, y, z, w, d, col, glint = 0.5) => sheet(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z), `vec2 p=vU*vec2(${(w / 5).toFixed(1)},${(d / 5).toFixed(1)}); float a=fb(p+vec2(uT*.05,uT*.03)), b=fb(p*2.3-vec2(uT*.07,-uT*.04)+a); vec3 c=uCol*(.55+.7*a)+mix(uCol,vec3(.8,.85,.9),.5)*smoothstep(.6,.95,b)*${glint.toFixed(2)}; gl_FragColor=vec4(c,.92*smoothstep(400.,120.,vD)+.0);`, col);
  /** low wall around a round arena with openings [yaw, half width in radians] */
  function rim(mat, x, y, z, r, h, gaps, o = {}) { const n = Math.round(r * 1.7), w = Math.PI * r / n; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; if (gaps.some(([g, d]) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < d)) continue; block(mat, x + Math.sin(a) * r, y + h * (o.ruin ? rr(0.6, 1.25) : 1), z + Math.cos(a) * r, w + 0.04, h + 0.5, 0.45, { yaw: a, ...o }); } }
  const spawn = (heightAt) => (type, x, y, z, level, patrol) => ({ type, pos: V(x, y ?? heightAt(x, z), z), level, patrol });
  return { group, terrain, flames, water, rim, R, rr, put, bb, block, drum, stairs, climb, rock, walk, jump, up, finish, sheet, spawn, colliders, climbs, path, disposables, mats, dispose() { for (const d of disposables) d.dispose?.(); } };
}
/** colour that glows through bloom */
export const glowMat = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), vertexColors: true });
