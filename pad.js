// Game controller (standard layout: Xbox, PlayStation and most Bluetooth pads), in the game and in the menus.
import { hooks, stick, turn, jump, mode, P, doorAhead, useDoor } from './app.js';
import { G, me, acts } from './game.js';

const $ = id => document.getElementById(id), A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, BACK = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
let was = [], repeat = 0, driving = false;
const curve = v => { const a = Math.abs(v); return a < 0.14 ? 0 : Math.sign(v) * ((a - 0.14) / 0.86) ** 1.7; };
function awake(on) { if (acts.pad === on) return; acts.pad = on; document.body.classList.toggle('pad', on); if (on) acts.tell(); else document.activeElement?.blur?.(); }
for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => awake(false), true);
addEventListener('gamepaddisconnected', () => { was = []; awake(false); rest(); });
function rest() { if (driving) { driving = false; stick.x = stick.y = 0; stick.run = false; } }

function seek(list, dx, dy) {              // the next button in that direction
  const mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, now = document.activeElement;
  if (!list.includes(now)) return list[0]; const [x, y] = mid(now); let best = now, bd = 1e9;
  for (const e of list) { const [a, b] = mid(e), along = (a - x) * dx + (b - y) * dy, off = Math.abs((a - x) * dy) + Math.abs((b - y) * dx), d = along + off * 2.5; if (e !== now && along > 4 && d < bd) { bd = d; best = e; } }
  return best;
}
function menu(box, hit, held, ax, ay, dt) {
  const list = [...box.querySelectorAll('button,input')].filter(e => e.offsetParent && !e.disabled); if (!list.length) return;
  const dx = held(RIGHT) || ax > 0.6 ? 1 : held(LEFT) || ax < -0.6 ? -1 : 0, dy = dx ? 0 : held(DOWN) || ay > 0.6 ? 1 : held(UP) || ay < -0.6 ? -1 : 0;
  if (!list.includes(document.activeElement)) ((box.id === 'pick' && box.querySelector('[aria-pressed=true]')) || list.find(e => e.tagName === 'BUTTON' && e.closest('#menu,.grid')) || list[0]).focus();
  if (!dx && !dy) repeat = 0; else if ((repeat -= dt) <= 0) { repeat = repeat < -1 ? 0.12 : 0.28; const e = seek(list, dx, dy); e.focus(); e.scrollIntoView({ block: 'nearest' }); }
  if (hit(A)) document.activeElement.click();
}
hooks.pad = dt => {
  const p = [...(navigator.getGamepads?.() || [])].find(q => q?.connected && q.mapping === 'standard') || [...(navigator.getGamepads?.() || [])].find(q => q?.connected && q.axes.length > 3); if (!p) return;
  const now = p.buttons.map(b => b.pressed || b.value > 0.4), old = was, hit = i => now[i] && !old[i], held = i => now[i], [lx, ly, rx, ry] = p.axes; was = now;
  if (now.some((b, i) => b && !old[i]) || Math.max(...[lx, ly, rx, ry].map(Math.abs)) > 0.5) awake(true);
  if (!acts.pad) return;
  const pick = !$('pick').hidden;
  if (!mode.play || pick) { rest(); acts.pull(false); if (pick && (hit(B) || hit(Y))) return acts.choose(false); return menu(pick ? $('pick') : $('start'), hit, held, lx, ly, dt); }
  if (mode.map) { if (hit(B)) $('bMap').click(); return; }
  const far = Math.hypot(lx, ly);          // the left stick walks, pushed all the way it runs
  if (stick.id === null) { driving = true; const k = far < 0.16 ? 0 : Math.min(1, far / 0.8) / far; stick.x = lx * k; stick.y = ly * k; stick.run = far > 0.92 || held(10); }
  if (mode.intro) return;
  const slow = !me && held(LT) ? 0.35 : 1; turn(curve(rx) * dt * 3.1 * slow, curve(ry) * dt * 2.2 * slow, 1);
  if (hit(A)) jump(); if (hit(X)) useDoor(doorAhead());
  if (hit(BACK) && hooks.on) return $('bQuit').click();
  if (!hooks.on) { if (hit(START)) $('bMenu').click(); return; }
  if (me) {
    if (hit(Y)) acts.choose(true); if (hit(B)) acts.take(); if (hit(LT)) acts.music(); if (hit(RT)) acts.bait();
    if (held(LB)) acts.spin(-dt * 2.6); if (held(RB)) acts.spin(dt * 2.6); if (hit(START) && !$('bDone').hidden) $('bDone').click();
  } else { acts.pull(held(RT)); if (hit(RB) || hit(Y)) acts.swap(1); if (hit(LB)) acts.swap(2); }
};
