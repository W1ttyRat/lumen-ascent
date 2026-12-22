// Keyboard + mouse + gamepad -> named actions. See CONTRACT.md.
const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'dodge', KeyF: 'block',
  Digit1: 'ability1', Digit2: 'ability2', Digit3: 'ability3', Digit4: 'ability4', Numpad4: 'ability4', Numpad1: 'ability1', Numpad2: 'ability2', Numpad3: 'ability3',
  KeyQ: 'potion', KeyE: 'interact', KeyI: 'inventory', Tab: 'inventory', KeyK: 'skills', Escape: 'pause', KeyP: 'pause', KeyT: 'lockon',
};
const MOUSE = ['attack', 'lockon', 'heavy'];
const PAD = ['jump', 'dodge', 'attack', 'heavy', 'block', 'ability1', 'ability2', 'ability3', 'inventory', 'pause', 'sprint', 'lockon', 'potion', 'interact', 'skills', 'interact'];
// These keep working while gameplay input is disabled (panels, pause menu).
const MENU = new Set(['inventory', 'skills', 'pause']);
const TAP = 200; // ms: a shorter Shift press is a dodge
const MOUSE_RAD = 0.0023;

export function createInput(el, G = {}) {
  const sources = new Map(); // action -> Set of source ids holding it
  const pressed = new Set(), released = new Set();
  const move = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  const stick = { x: 0, y: 0 };
  const padPrev = [];
  const offs = [];
  let enabled = true, wheel = 0, wantLock = false, askT = 0, askEnd = 0, everLocked = false, fallback = false, lostAt = -1e9, shiftAt = 0, byClick = false;
  let drag = null; // {button, moved}
  let last = 0;
  const now = () => performance.now();
  const doc = el.ownerDocument || document, win = doc.defaultView || window;
  const locked = () => doc.pointerLockElement === el;

  function hold(action, src) {
    let s = sources.get(action); if (!s) sources.set(action, (s = new Set()));
    if (!s.size) pressed.add(action);
    s.add(src);
  }
  function drop(action, src) {
    const s = sources.get(action);
    if (s && s.delete(src) && !s.size) released.add(action);
  }
  function tap(action) { pressed.add(action); released.add(action); }
  function clear() {
    for (const [a, s] of sources) if (s.size) { s.clear(); released.add(a); }
    pressed.clear(); stick.x = stick.y = 0; look.x = look.y = 0; wheel = 0; drag = null;
  }
  const playing = () => enabled && (!G.state || G.state === 'playing');
  const allowed = (a) => enabled || MENU.has(a);
  const on = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); offs.push(() => t.removeEventListener(type, fn, opt)); };
  const typing = (t) => t && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test(t.type)));

  on(win, 'keydown', (e) => {
    const a = KEYS[e.code];
    if (!a || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (playing() || (e.code === 'Tab' && G.state === 'panel')) e.preventDefault(); // no scrolling / focus changes while playing
    if (e.repeat) return;
    // Browsers that report Esc *and* drop the pointer lock must not toggle pause twice.
    if (e.code === 'Escape' && now() - lostAt < 300) return;
    if (a === 'sprint') shiftAt = now();
    hold(a, e.code);
    if (playing() && everLocked && !fallback && !locked() && a !== 'pause' && !MENU.has(a)) request();
  });
  on(win, 'keyup', (e) => {
    const a = KEYS[e.code]; if (!a) return;
    const was = sources.get(a)?.has(e.code);
    drop(a, e.code);
    if (a === 'sprint' && was && now() - shiftAt < TAP) tap('dodge');
  });
  on(el, 'mousedown', (e) => {
    const a = MOUSE[e.button]; if (!a) return;
    if (!playing()) return;
    e.preventDefault(); win.focus?.();
    if (locked()) { hold(a, 'm' + e.button); return; }
    if (!fallback) { byClick = true; api.lock(); return; } // this click only captures the mouse
    if (e.button === 1) { hold(a, 'm1'); return; }
    drag = { button: e.button, moved: 0 };
  });
  on(win, 'mouseup', (e) => {
    const a = MOUSE[e.button]; if (a) drop(a, 'm' + e.button);
    if (drag && drag.button === e.button) { if (drag.moved < 8) tap(a); drag = null; }
  });
  on(win, 'mousemove', (e) => {
    if (!enabled || !(locked() || drag)) return;
    let dx = e.movementX || 0, dy = e.movementY || 0;
    if (drag) drag.moved += Math.abs(dx) + Math.abs(dy);
    // Chromium occasionally reports one huge jump while locked
    if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return;
    const s = G.settings || {}, k = MOUSE_RAD * (s.sensitivity ?? 1) * (drag ? 1.8 : 1);
    look.x += dx * k; look.y += dy * k * (s.invertY ? -1 : 1);
  });
  on(el, 'wheel', (e) => { e.preventDefault(); if (enabled) wheel += Math.sign(e.deltaY); }, { passive: false });
  on(win, 'contextmenu', (e) => { if (!typing(e.target)) e.preventDefault(); });
  on(win, 'blur', clear);
  on(doc, 'visibilitychange', () => { if (doc.hidden) clear(); });
  on(doc, 'pointerlockchange', () => {
    if (locked()) { everLocked = true; fallback = false; if (!wantLock) doc.exitPointerLock?.(); return; }
    for (let b = 0; b < 3; b++) drop(MOUSE[b], 'm' + b);
    if (wantLock) { wantLock = false; lostAt = now(); if (enabled) tap('pause'); } // Esc released the mouse
  });
  // A request without a user gesture (after loading) or right after Esc is refused too; only a refused click means the lock is unavailable.
  // The browser may also refuse for a moment after a panel closes: keep asking for a few seconds, and again on every key.
  const refused = () => { wantLock = false; if (now() < askEnd) askT = now() + 150; if (!everLocked && byClick) fallback = true; byClick = false; };
  on(doc, 'pointerlockerror', refused);

  function request() {
    askT = 0; if (locked()) { wantLock = true; return; }
    if (!el.requestPointerLock) { fallback = true; return; }
    wantLock = true;
    try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(refused); } catch { refused(); }
  }

  function pollPad() {
    const t = now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
    let pad = null;
    try { for (const p of win.navigator.getGamepads?.() || []) if (p && p.connected && p.mapping === 'standard') { pad = p; break; } } catch { /* blocked by permissions policy */ }
    if (!pad) {
      if (padPrev.length) { padPrev.forEach((v, i) => v && drop(PAD[i], 'g' + i)); drop('sprint', 'gs'); padPrev.length = 0; stick.x = stick.y = 0; }
      return;
    }
    const dz = (x, y, out) => { const l = Math.hypot(x, y); const k = l < 0.18 ? 0 : Math.min(1, (l - 0.18) / 0.77) / l; out.x = x * k; out.y = y * k; };
    dz(pad.axes[0] || 0, -(pad.axes[1] || 0), stick);
    const r = pollPad.r || (pollPad.r = { x: 0, y: 0 }); dz(pad.axes[2] || 0, pad.axes[3] || 0, r);
    if (enabled) {
      const s = G.settings || {}, k = 3.2 * (s.sensitivity ?? 1) * dt;
      look.x += r.x * Math.abs(r.x) * k; look.y += r.y * Math.abs(r.y) * k * 0.7 * (s.invertY ? -1 : 1);
    }
    for (let i = 0; i < PAD.length; i++) {
      const v = !!pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.4);
      if (v && !padPrev[i]) { if (i === 10) hold('sprint', 'gs'); else hold(PAD[i], 'g' + i); } else if (!v && padPrev[i] && i !== 10) drop(PAD[i], 'g' + i);
      padPrev[i] = v;
    }
    if (stick.x === 0 && stick.y === 0) drop('sprint', 'gs'); // L3 sprint lasts until the stick is released
  }

  const down = (a) => allowed(a) && (sources.get(a)?.size || 0) > 0;
  const api = {
    look, down,
    pressed: (a) => allowed(a) && pressed.has(a),
    released: (a) => allowed(a) && released.has(a),
    /** x: right, y: forward, length <= 1 */
    get move() {
      if (!enabled) { move.x = move.y = 0; return move; }
      let x = (down('right') ? 1 : 0) - (down('left') ? 1 : 0) + stick.x, y = (down('forward') ? 1 : 0) - (down('back') ? 1 : 0) + stick.y;
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      move.x = x; move.y = y; return move;
    },
    get wheel() { return enabled ? wheel : 0; },
    get locked() { return locked(); },
    /** true when the browser refused pointer lock: drag looks, a click without dragging attacks */
    get fallback() { return fallback; },
    get enabled() { return enabled; },
    set enabled(v) { v = !!v; if (v !== enabled) { enabled = v; const keep = MENU; for (const a of [...pressed]) if (!keep.has(a)) pressed.delete(a); look.x = look.y = 0; wheel = 0; drag = null; } },
    endFrame() { pressed.clear(); released.clear(); look.x = look.y = 0; wheel = 0; pollPad(); if (askT && now() > askT && playing()) request(); },
    lock() { askEnd = now() + 4000; request(); },
    unlock() { wantLock = false; askEnd = 0; if (locked()) doc.exitPointerLock(); },
    clear,
    /** Scripted input, for tests and tutorials. */
    press(a) { hold(a, 'script'); }, release(a) { drop(a, 'script'); }, tap,
    dispose() { clear(); for (const f of offs) f(); offs.length = 0; },
  };
  return api;
}
