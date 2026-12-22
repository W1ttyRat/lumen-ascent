// The timing ring before an execution: a needle runs around it once, and only Space inside the bright arc lets the special move happen.
export const TURN = 1.7, ARC = 42; // seconds for the full ring, degrees that count

/** Pure rules, so they can be tested: state 'run' until the key or the end of the ring, then 'hit' or 'miss'. */
export function createDial(from) {
  return { from, angle: 0, state: 'run', step(dt, press) {
    if (this.state !== 'run') return; this.angle += (360 / TURN) * dt;
    if (press) this.state = this.angle >= from && this.angle <= from + ARC ? 'hit' : 'miss'; else if (this.angle >= 360) this.state = 'miss';
  } };
}
export function createTiming(G) {
  const el = document.createElement('div'); el.className = 'dial'; el.hidden = true; el.setAttribute('role', 'status');
  el.innerHTML = '<svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="46" class="ring"/><path class="arc"/><path class="needle" d="M0-34V-57"/></svg><b>Space</b><span></span>';
  document.getElementById('ui').append(el);
  const arc = el.querySelector('.arc'), needle = el.querySelector('.needle'), word = el.querySelector('span'), at = (a) => `${(Math.sin(a * Math.PI / 180) * 46).toFixed(2)} ${(-Math.cos(a * Math.PI / 180) * 46).toFixed(2)}`;
  let dial = null, done = null, boss = null, rest = 0;
  function play(b, fn) {
    boss = b; done = fn; rest = 0; dial = createDial(110 + Math.random() * 195); arc.setAttribute('d', `M${at(dial.from)}A46 46 0 0 1 ${at(dial.from + ARC)}`); needle.style.transform = '';
    el.className = 'dial'; word.textContent = 'Strike in the bright arc'; el.hidden = false; G.ui.prompt(null); G.ui.hush(); G.audio.play('aegis', { volume: 0.5 });
  }
  function update(dt) {
    G.player.hold(dt, boss.pos); boss.model.update(dt * 0.3); // the world holds its breath
    if (dial.state !== 'run') { if ((rest -= dt) <= 0) { const fn = done, hit = dial.state === 'hit'; clear(); fn(hit); } return; }
    dial.step(dt, G.input.pressed('jump')); needle.style.transform = `rotate(${Math.min(360, dial.angle)}deg)`; if (dial.state === 'run') return;
    const hit = dial.state === 'hit'; rest = hit ? 0.3 : 0.6; el.classList.add(dial.state); word.textContent = hit ? 'Now!' : 'Missed'; G.audio.play(hit ? 'crit' : 'block'); if (hit) G.vfx.shake(0.3, 0.25);
  }
  function clear() { el.hidden = true; dial = done = null; }
  return { play, update, clear, get dial() { return dial; } };
}
