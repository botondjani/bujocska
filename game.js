// Hide and seek as household objects. app.js owns the house, the walking and the input.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GUNS, takeGun, initGun, handGun, showGun, muzzle, recoil, fly, sing, tickGun, clearDarts } from './gun.js';
import { turn, closets, closetAt, doorAt, doorAhead, useDoor, setDoor, hooks, ready, climb, setDark, wide, EYE, P, mode, scene, cam, ray, renderer, spots, solids, doors, ceilings, shiny, touch, collide, cells, support, roof, move, jump, headroom, MAP, body, hint, setMap, self } from './app.js';
export const online = { open: null, tick: null, done: null, leave: null, things: null, hit: null, miss: null, shot: null, music: null, bait: null, star: null, moved: null };   // filled in by net.js

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const v = new THREE.Vector3(), w = new THREE.Vector3();
const HIDE_S = 40, REACH = 3.2, LIVES = 5, CHASE_S = 180, FLEE_S = 120, WHISTLE_S = 30, BAITS = 2, SLOW = 0.8, DASH = 0.98;   // hiders run at 2.7 m/s, when hit or starred at 3.3, hunters at 3.4

const KINDS = [                            // [model nodes, name, home room]
  ['Hall_KidChair_Red', 'piros kisszék'], ['Hall_KidChair_Teal', 'türkiz kisszék'], ['Hall_Basket_Cushion', 'párnás kosár'],
  ['Hall_Ficus Hall_Ficus_Pot', 'fikusz'], ['Hall_Bin_Green', 'zöld kuka'], ['Hall_PaperBag', 'papírtáska'], ['Hall_Crate_Magazines', 'újságos láda'],
  ['RoomA_Backpack', 'fekete hátizsák'], ['RoomA_Chair_Birch', 'nyírfa szék'], ['RoomA_SwivelChair', 'fehér forgószék'], ['RoomA_WickerChair', 'fonott szék'],
  ['RoomA_Stool_High', 'bárszék'], ['RoomA_CardboardBox', 'kék ruhás doboz'], ['RoomB_Bag_Red', 'bordó láda'], ['RoomB_Chair', 'fenyőszék'], ['RoomB_DrumStool', 'dobszék'],
  ['RoomC_Panda', 'plüsspanda'], ['RoomC_LaundryTub', 'lavór'], ['RoomC_SwivelChair', 'kerek forgószék'], ['RoomC_Armchair', 'türkiz fotel'],
  ['RoomD_Backpack', 'iskolatáska'], ['RoomD_CardboardBox', 'kartondoboz'], ['RoomD_Fan', 'ventilátor'], ['RoomD_LaundryBasket', 'szennyeskosár'],
  ['RoomD_SideTable', 'fiókos asztalka'], ['RoomD_ToteBag', 'zöld láda'], ['RoomD_SwivelChair', 'ruhás forgószék'],
  ['Bath_PaperShelf', 'papírtartó polc'], ['Bath_ToiletBrush', 'vécékefe'],
].map(([nodes, name]) => ({ nodes: nodes.split(' '), name }));

// ---------- objects ----------
const things = [];                         // everything that can be tapped: { obj, kind, real, who, r, h }
online.things = things;
let extras = [];                           // the added ones (decoys and hiders), removed after the round
const amb = { value: new THREE.Color(0.86, 0.76, 0.64) }, AMB = amb.value.clone();
const soft = new Map();
function softCopy(m) {                     // moved objects cannot use the baked light, so they get an even room light
  if (m.isMeshBasicMaterial) return m;
  if (!soft.has(m)) {
    const c = m.clone(); c.lightMap = null;
    c.onBeforeCompile = s => {
      s.uniforms.amb = amb;
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 amb;\nvoid main() {')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * amb * (0.66 + 0.34 * dot(normal, (viewMatrix * vec4(0.25, 0.95, 0.2, 0.0)).xyz));');
    };
    if (c.envMap) shiny.push([c, c.reflectivity]);
    soft.set(m, c);
  }
  return soft.get(m);
}
const dab = (stops, n = 64) => {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  const q = g.createRadialGradient(n * stops[0], n * stops[1], 0, n / 2, n / 2, n / 2); stops[2].forEach(([t, col]) => q.addColorStop(t, col)); g.fillStyle = q; g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const shade = new THREE.MeshBasicMaterial({ map: dab([0.5, 0.5, [[0, 'rgba(20,12,6,.62)'], [0.55, 'rgba(20,12,6,.4)'], [1, 'rgba(20,12,6,0)']]]), transparent: true, depthWrite: false });
const ball = dab([0.36, 0.3, [[0, '#fff'], [0.55, '#cfc6bc'], [1, '#6b5d54']]], 128);
const paints = [];
const paint = hex => { const m = new THREE.MeshMatcapMaterial({ matcap: ball, color: hex }); paints.push([m, m.color.clone()]); return m; };
const WHITE = paint('#ffffff'), BLACK = paint('#1c1a1e');
function blob(r) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.7, r * 2.7), shade); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; return m; }
function eyes(size) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), WHITE), p = new THREE.Mesh(new THREE.SphereGeometry(size * 0.55, 12, 10), BLACK);
    e.position.x = s * size * 1.05; p.position.set(s * size * 0.95, 0, size * 0.62); g.add(e, p);
  }
  return g;
}

let house, floors = [];
function measure() {
  house = scene.children.find(o => o.children.length > 100);
  for (const k of KINDS) {
    k.src = k.nodes.map(n => house.children.find(o => o.name === n));
    const box = new THREE.Box3(); k.src.forEach(o => box.expandByObject(o));
    box.getCenter(k.c = new THREE.Vector3()); box.getSize(v); k.c.y = 0; k.h = v.y; k.r = Math.max(v.x, v.z) / 2;
    k.home = roomOf(k.c.x, -k.c.z);
    const tops = []; for (let i = 0; i < 9; i++) { ray.set(v.set(k.c.x + (i % 3 - 1) * k.r * 0.3, k.h + 0.2, k.c.z + (Math.floor(i / 3) - 1) * k.r * 0.3), w.set(0, -1, 0)); ray.far = k.h + 0.3; const h = ray.intersectObjects(k.src, true)[0]; if (h) tops.push(h.point.y); }
    k.flat = Math.min(k.h, tops.sort((a, b) => a - b)[tops.length >> 1] || k.h);   // seat height: where others can stand on it
    k.foot = Math.min(0.34, k.r * 0.8); if (k.src.length > 1) { new THREE.Box3().setFromObject(k.src[1]).getSize(v); k.foot = v.x / 2; }   // of a plant only the pot is in the way
    const one = k.one = { kind: k, key: 'r' + KINDS.indexOf(k), r: k.r, foot: k.foot, h: k.h, flat: k.flat, x: k.c.x, y: -k.c.z, z: 0, home: [k.c.x, -k.c.z], parts: [] };   // a plant is two nodes, but one thing to push
    for (const o of k.src) { const t = { obj: o, kind: k, real: true, r: k.r, h: k.h, x: one.x, y: one.y, z: 0, off: [o.position.x - one.x, o.position.z + one.y, o.position.y] }; one.parts.push(t); things.push(t); }
    solids.push({ node: k.src[0], dyn: one });
  }
}
const tough = k => Math.max(2, Math.min(7, Math.round(1.6 + 5.2 * Math.cbrt(k.r * k.r * k.h * 4)))), left = (life, k) => Math.max(0, Math.ceil(life * tough(k) - 0.001));   // the bigger the object, the more hits it takes; damage is kept as a share, so changing shape never heals
function make(kind, x, y, turn, who = null, z = 0) {
  const g = new THREE.Group(), t = { obj: g, kind, who, x, y, z, wob: 0 };
  scene.add(g); dress(t, kind); g.position.set(x, z, -y); g.rotation.y = turn;
  things.push(t); extras.push(t); return t;
}
function shape(kind) {
  const g = new THREE.Group();
  for (const o of kind.src) { const c = o.clone(); c.position.sub(kind.c); c.traverse(m => { if (m.isMesh) m.material = softCopy(m.material); }); g.add(c); }
  return g;
}
function dress(t, kind) {                  // (re)build the group in the shape of one kind
  t.obj.clear(); t.kind = kind; t.r = kind.r; t.foot = kind.foot; t.h = kind.h; t.flat = kind.flat;
  t.body = shape(kind); t.eyes = eyes(Math.min(0.055, 0.03 + kind.h * 0.03)); t.eyes.position.y = kind.h + 0.035; t.eyes.visible = false; t.shade = blob(kind.r);
  t.obj.add(t.body, t.eyes, t.shade);
}
function put(t, x, y, z = ground(t, x, y)) {   // moves a thing with everything that belongs to it
  t.x = x; t.y = y; t.z = z; if (!t.parts) { t.obj.position.set(x, z, -y); return; }
  for (const p of t.parts) { p.x = x; p.y = y; p.z = z; p.obj.position.set(x + p.off[0], z + p.off[2], -y + p.off[1]); p.obj.updateMatrixWorld(true); }
}
function ground(t, x, y) { const was = self.not; self.not = t; const s = support(x, y, t.z || 0, t.foot); self.not = was; return s; }   // small unevenness under it
function depth(x, y, r, z, h) { const { x: a, y: b } = P; P.x = x; P.y = y; collide(r, z, h); const d = Math.hypot(P.x - x, P.y - y); P.x = a; P.y = b; return d; }   // how deep something would stand in other things
function shove(t, dx, dy, chain = 0) {     // pushes a loose thing, along the wall if it has to, and what stands behind it
  if (t.path || Math.hypot(dx, dy) < 1e-4) return; const z = t.z || 0, r = t.foot;
  if (chain < 2) for (const { dyn: q } of solids) {
    if (!q || q === t) continue; const R = r + q.foot, a = q.x - t.x - dx, b = q.y - t.y - dy, d = Math.hypot(a, b) || 1e-3;
    if (d < R && a * dx + b * dy > 0 && Math.abs((q.z || 0) - z) < 0.2) shove(q, a / d * Math.min(0.05, R - d), b / d * Math.min(0.05, R - d), chain + 1);
  }
  const old = self.not; self.not = t; const was = depth(t.x, t.y, r, z, t.h);
  for (const [a, b] of [[dx, dy], [dx, 0], [0, dy]]) {
    const x = t.x + a, y = t.y + b; if ((!a && !b) || depth(x, y, r, z, t.h) > was + 0.002 || Math.abs(ground(t, x, y) - z) > 0.13 || roomOf(x, y) === 'Stairs') continue;
    put(t, x, y); if (G.online) online.moved(t); break;
  }
  self.not = old;
}
hooks.push = shove;
function aside(x, y, r, not) { for (const { dyn: t } of solids) { if (!t || t === not || t.z > 1.4) continue; const R = t.foot + r, dx = t.x - x, dy = t.y - y, d = Math.hypot(dx, dy) || 1e-3; if (d < R) shove(t, dx / d * (R - d), dy / d * (R - d)); } }   // computer players push, too
function nudge(x, y) {                     // somebody else pushes the player
  const a = P.x, b = P.y; if (!me || Math.hypot(x - a, y - b) > 0.9 || depth(x, y, body.r, P.z, body.h) > depth(a, b, body.r, P.z, body.h) + 0.03 || roomOf(x, y) === 'Stairs') return; P.x = x; P.y = y;
}
function block(t) { solids.push(t.solid = { node: t.obj, dyn: t }); }   // others bump into it or stand on it
function clearExtras() {
  for (const t of extras) { scene.remove(t.obj); things.splice(things.indexOf(t), 1); if (t.solid) solids.splice(solids.indexOf(t.solid), 1); }
  extras = [];
}

// ---------- where one can stand ----------
const free = new Set(), key = (i, j) => i * 1000 + j, cell = (x, y) => [Math.round(x * 10), Math.round(y * 10)];
const at = k => { const j = ((k + 500) % 1000 + 1000) % 1000 - 500; return [(k - j) / 10000, j / 10]; };
const roomOf = (x, y) => y < -0.05 ? (x < -1.07 ? 'RoomD' : x < 1.41 ? 'Bath' : x < 2.87 ? 'Stairs' : 'RoomB') : x > 4.55 ? 'RoomA' : x > 0 ? 'Hall' : y < 1.24 ? (x < -1.04 ? 'RoomD' : 'Folyosó') : 'RoomC';
const NAMES = { Stairs: 'lépcső', Hall: 'nagy közös tér', Folyosó: 'folyosó', RoomA: 'kétágyas szoba', RoomB: 'dobos szoba', RoomC: 'türkiz szoba', RoomD: 'zöld szoba', Bath: 'fürdő' };
const ROUND = Object.keys(spots).filter(s => s !== 'Stairs');
const gates = [[4.55, 0.55], [3.88, -0.05], [-0.53, 1.25], [-1.06, 0.7], [0.05, -0.05], [2.15, 0]];
function fits(x, y, r, z = 0, h = 1.6) { const { x: a, y: b } = P; P.x = x; P.y = y; collide(r, z, h); const ok = Math.hypot(P.x - x, P.y - y) < 0.004; P.x = a; P.y = b; return ok; }
function survey() {                        // flood the floor from the hall, doors open
  const q = [[24, 10]]; free.add(key(24, 10));
  while (q.length) {
    const [i, j] = q.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(i + a, j + b); if (free.has(k)) continue;
      const x = (i + a) / 10, y = (j + b) / 10; if (roomOf(x, y) === 'Stairs' || !fits(x, y, 0.2)) continue;
      free.add(k); q.push([i + a, j + b]);
    }
  }
}
const near = (x, y) => { let best, bd = 1e9; for (const k of free) { const [a, b] = at(k), d = (a - x) ** 2 + (b - y) ** 2; if (d < bd) { bd = d; best = k; } } return best; };
const low = t => !(t.z > 0.3);             // stands on the floor, so one has to go around it
const taken = (x, y, list) => list.some(t => (t.x - x) ** 2 + (t.y - y) ** 2 < (t.foot + 0.19) ** 2);
function flood(from, list) {               // breadth-first over free cells, going around the objects in list
  const prev = new Map([[from, null]]), q = [from];
  for (let n = 0; n < q.length; n++) {
    const [x, y] = at(q[n]), [i, j] = cell(x, y);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const k = key(i + a, j + b);
      if (prev.has(k) || !free.has(k) || (a && b && !(free.has(key(i + a, j)) && free.has(key(i, j + b)))) || taken((i + a) / 10, (j + b) / 10, list)) continue;
      prev.set(k, q[n]); q.push(k);
    }
  }
  return prev;
}
const standing = not => solids.filter(q => q.dyn && q.dyn !== not && low(q.dyn)).map(q => q.dyn);
function blocksWay(t) {                    // would it close off a room, together with what already stands around?
  const list = [...standing(), ...(low(t) ? [t] : [])];
  const seen = [...flood(key(24, 10), list).keys()].map(at);
  return ROUND.some(n => !seen.some(([x, y]) => Math.hypot(x - spots[n][0], y - spots[n][1]) < 0.6));
}
function route(x, y, tx, ty, not) {
  const list = standing(not), go = l => {   // as close to the target as one gets
    const p = flood(near(x, y), l); let goal = near(tx, ty), bd = p.has(goal) ? 0 : 1e9; if (bd) for (const k of p.keys()) { const [a, b] = at(k), d = Math.hypot(a - tx, b - ty); if (d < bd) { bd = d; goal = k; } }
    if (bd > 1.2) return null; const o = []; for (let k = goal; k !== null; k = p.get(k)) o.unshift(at(k)); return o;
  };
  const raw = go(list) || go([]) || [], out = [], clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.06); for (let i = 1; i < n; i++) { const p = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]; if (!free.has(key(...cell(...p))) || taken(...p, list)) return false; } return true; };
  for (let i = 0; i < raw.length - 1;) { let j = Math.min(raw.length - 1, i + 40); while (j > i + 1 && !clear(raw[i], raw[j])) j--; out.push(raw[j]); i = j; }
  return out;
}
function placeUp(who, rooms) {             // the same on top of a bed, desk or shelf, small objects only
  const small = KINDS.filter(k => k.r < 0.27 && k.h < 0.62);
  for (let n = 0, kind; n < 2400; n++) {
    if (n % 200 === 0) kind = pick(small);   // the shape first, then a spot for it, so tiny ones do not win every time
    const i = Math.floor(Math.random() * MAP.top.length), z = MAP.top[i]; if (z < 0.35 || z > 1.15) continue;
    const x = MAP.x0 + (i % MAP.w + 0.5) * MAP.c, y = MAP.y0 + (Math.floor(i / MAP.w) + 0.5) * MAP.c, room = roomOf(x, y);
    if (!rooms.includes(room) || !fits(x, y, kind.r, z, kind.h) || headroom(x, y, z) < kind.h + 0.05) continue;
    let flat = true; cells(x, y, kind.r * 0.85, n => { if (Math.abs(MAP.top[n] - z) > 0.05) flat = false; });
    if (!flat || things.some(t => Math.hypot(t.x - x, t.y - y) < t.r + kind.r + 0.03)) continue;
    const c = at(near(x, y)); if (Math.hypot(c[0] - x, c[1] - y) > 1.2) continue;
    v.set(c[0], EYE, -c[1]); w.set(x, z + kind.h * 0.7, -y).sub(v); ray.far = w.length() - 0.05; ray.set(v, w.normalize()); if (ray.intersectObjects(cover, true).length) continue;   // must be visible
    const t = make(kind, x, y, rnd(0, 6.28), who, z); block(t); return t;
  }
}
const shut = t => { const c = closetAt(t.x, t.y); return c && c.doors.every(d => !d.want) ? c : null; };   // inside a closed wardrobe
function placeIn(who, rooms) {             // inside a wardrobe
  const c = pick(closets), z = c.z[0];
  for (let n = 0; n < 60; n++) {
    const kind = pick(KINDS), x = rnd(c.i[0], c.i[1]), y = rnd(c.i[2], c.i[3]); if (kind.h > c.z[1] - z - 0.05 || !rooms.includes(roomOf(x, y))) continue;
    if (!fits(x, y, kind.r * 0.9, z, kind.h) || things.some(t => Math.hypot(t.x - x, t.y - y) < t.r + kind.r)) continue;
    const t = make(kind, x, y, rnd(0, 6.28), who, z); block(t); return t;
  }
}
function nook(kind, rooms, n) {            // a believable spot on the floor
  const all = [...free];
  while (n-- > 0) {
    const [x, y] = at(pick(all)), k = kind || pick(KINDS);
    if (!rooms.includes(roomOf(x, y)) || k.r > 0.36) continue;
    if (gates.some(g => Math.hypot(g[0] - x, g[1] - y) < 0.75) || ROUND.some(s => Math.hypot(spots[s][0] - x, spots[s][1] - y) < 0.5)) continue;
    if (closets.some(c => x > c.o[0] - 0.75 && x < c.o[1] + 0.75 && y > c.o[2] - 0.75 && y < c.o[3] + 0.75)) continue;   // wardrobe doors need room to swing
    if (things.some(t => Math.hypot(t.x - x, t.y - y) < t.r + k.r + 0.06) || !fits(x, y, k.r) || fits(x, y, k.r + 0.3)) continue;   // beside something, not mid-floor
    if (headroom(x, y, 0) < k.h + 0.1 || blocksWay({ x, y, foot: k.foot })) continue;
    return [x, y, k];
  }
}
function place(who, rooms = ROUND) {       // put a random object somewhere believable
  const luck = Math.random(), t = luck < 0.3 ? placeUp(who, rooms) : luck < 0.48 ? placeIn(who, rooms) : null; if (t) return t;
  const s = nook(null, rooms, 400); if (s) { const t = make(s[2], s[0], s[1], rnd(0, 6.28), who); block(t); return t; }
}

// ---------- sound (synthesised) ----------
let ac;
const wake = () => { try { ac ||= new AudioContext(); ac.resume(); } catch { /* silent */ } };
function tone(f0, f1, t, len, vol, pan = 0, type = 'sine') {
  if (!ac || vol < 0.004) return;
  const o = ac.createOscillator(), g = ac.createGain(), s = ac.createStereoPanner(), a = ac.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f0, a); o.frequency.exponentialRampToValueAtTime(f1, a + len);
  g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(vol, a + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, a + len);
  s.pan.value = pan; o.connect(g).connect(s).connect(ac.destination); o.start(a); o.stop(a + len + 0.02);
}
function heard(x, y) { const dx = x - P.x, dy = y - P.y, d = Math.hypot(dx, dy); return { d, vol: 0.35 / (1 + d * d / 5), pan: d < 0.1 ? 0 : (dx * Math.cos(P.yaw) + dy * Math.sin(P.yaw)) / d * 0.85, front: (-dx * Math.sin(P.yaw) + dy * Math.cos(P.yaw)) / (d || 1) }; }
const arrow = h => (h.front > 0.72 ? '↑' : h.front < -0.72 ? '↓' : h.pan < 0 ? '←' : '→'), where = h => { if (!me && h.d < 9) hint('♪ ' + arrow(h), 1500); };   // where a sound came from, also for the deaf and for phones on mute
function whistle(t) { const h = heard(t.x, t.y), k = h.vol * 1.1; tone(1250, 2300, 0, 0.32, k, h.pan); tone(2300, 1450, 0.36, 0.42, k, h.pan); t.wob = 0.6; where(h); }
const TUNES = ['CECEGG', 'EEFGGFEDCCDEEDD', 'GEGEGEDCDEC', 'CDEFGAGECC'].map(t => [...t].map(c => ({ C: 523, D: 587, E: 659, F: 698, G: 784, A: 880 })[c]));
function tune(t, n) { const h = heard(t.x, t.y); (TUNES[n % TUNES.length]).forEach((f, i) => { tone(f, f, i * 0.17, 0.16, h.vol, h.pan, 'square'); tone(f / 2, f / 2, i * 0.17, 0.16, h.vol, h.pan, 'triangle'); }); t.wob = 1; sing(t.x, t.y, (t.z || 0) + t.h); where(h); }
let hiss;
function pop(x = P.x, y = P.y, n = 1) {    // a shot: a burst of filtered noise and a thump
  if (!ac) return; const h = heard(x, y), a = ac.currentTime, len = [0.16, 0.1, 0.32][n], o = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), s = ac.createStereoPanner();
  if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate / 2, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  o.buffer = hiss; f.type = 'lowpass'; f.frequency.setValueAtTime([3800, 4600, 2600][n], a); f.frequency.exponentialRampToValueAtTime(300, a + len); g.gain.setValueAtTime(h.vol * [1, 0.7, 1.4][n], a); g.gain.exponentialRampToValueAtTime(0.0001, a + len); s.pan.value = h.pan;
  o.connect(f).connect(g).connect(s).connect(ac.destination); o.start(a); o.stop(a + len); tone([190, 230, 130][n], 45, 0, len, h.vol, h.pan, 'triangle');
}
const chime = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.25, 0.16));
const buzz = () => tone(170, 110, 0, 0.3, 0.2, 0, 'sawtooth');

// ---------- baits: a hider leaves a copy of itself behind ----------
function drop(i, kind, x, y, z, turn) { const t = make(kind, x, y, turn, null, z); t.bait = i; t.key = 'b' + i; puff(x, y, z, kind.h); return t; }
function unbait(t) {
  puff(t.x, t.y, t.z, t.h); scene.remove(t.obj); things.splice(things.indexOf(t), 1); extras.splice(extras.indexOf(t), 1);
  if (t.solid) solids.splice(solids.indexOf(t.solid), 1);
}
const baitButton = () => { $('bBait').textContent = `Csali (${G.baits})`; $('bBait').disabled = !G.baits; };
function bait() {
  if (G.tag) return;
  if (!me || !G.baits || !/^(o?hide|survive|oseek)$/.test(G.phase)) return;
  if (!P.ground || gates.some(g => Math.hypot(g[0] - P.x, g[1] - P.y) < 0.6) || blocksWay({ x: P.x, y: P.y, z: P.z, foot: me.foot })) { buzz(); return hint('Itt nem fér el a csali.', 1500); }
  G.baits--; baitButton(); tone(500, 250, 0, 0.2, 0.15, 0, 'triangle'); once('csali', 'Ha rálőnek a csalidra, a vadász életet veszít, te pontot kapsz.'); if (G.online) return online.bait();
  const t = drop(1, me.kind, P.x, P.y, P.z, me.obj.rotation.y);
  if (G.phase === 'survive' && S.chase && !S.see) { Object.assign(S, { chase: false, goal: t, last: t, spot: [t.x, t.y], wait: 0, lost: 0 }); G.sus = 0.4; mark('?'); sendTo(t.x, t.y); }   // the computer falls for it
}

// ---------- stars: a life for whoever gets there first ----------
const stars = new Map(), STARS = 3, STAR_S = 18;
const starShape = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, q = i % 2 ? 0.075 : 0.17; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }); g.translate(0, 0, -0.025); return g; })();
let starPaint;
function star(i, x, y) {
  if (stars.has(i)) return; const g = new THREE.Group(), body = new THREE.Mesh(starShape, starPaint ||= paint('#ffd23f'));
  body.position.y = 0.42; g.add(body, blob(0.2)); g.position.set(x, 0, -y); scene.add(g); stars.set(i, { obj: g, body, x, y, asked: 0 });
}
function unstar(i) { const s = stars.get(i); if (s) { scene.remove(s.obj); stars.delete(i); } }
function starSpot() {                      // open floor, away from things and from the other stars
  const all = [...free];
  for (let n = 0; n < 300; n++) { const [x, y] = at(pick(all)); if (fits(x, y, 0.25) && !things.some(t => Math.hypot(t.x - x, t.y - y) < t.r + 0.35) && ![...stars.values()].some(s => Math.hypot(s.x - x, s.y - y) < 3) && Math.hypot(P.x - x, P.y - y) > 2) return [x, y]; }
}
function prize(life, spot) {               // hiders: a life and speed; hunters: a life and the way to the nearest hider
  chime(); if (me) { G.life = life; hooks.fast = DASH; G.dash = 6; hint('+1 élet, és gyors vagy!', 1500); }
  else { G.lives = life; const h = spot && heard(...spot); if (h) hint(`★ Bújó: ${arrow(h)} ${Math.max(1, Math.round(h.d))} m`, 3500); }
  hearts();
}
function starTick(dt) {
  G.t2 = (G.t2 || 0) + dt; const mine = !mode.intro && !G.out && /^(seek|survive|oseek)$/.test(G.phase);
  for (const [i, s] of stars) {
    s.body.rotation.y += dt * 2.2; s.body.position.y = 0.42 + Math.sin(G.t2 * 2.5 + i) * 0.05; s.asked -= dt;
    if (!mine || s.asked > 0 || P.z > 1.2 || Math.hypot(P.x - s.x, P.y - s.y) > 0.5) continue;
    if (G.online) { s.asked = 0.5; online.star(i); continue; }
    unstar(i); const h = hidden().sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
    if (me) prize(Math.min(1, G.life + 1 / tough(me.kind))); else prize(Math.min(LIVES, G.lives + 1), h && [h.x, h.y]);
  }
  if (!G.online && mine && (G.nextStar -= dt) < 0) { G.nextStar = STAR_S; const p = stars.size < STARS && starSpot(); if (p) star(++G.stars, ...p); }
}
// ---------- the last half minute ----------
function finale() {
  const hot = G.left <= 30 && /^(seek|survive|oseek)$/.test(G.phase), n = Math.ceil(G.left); $('clock').className = hot ? 'hot' : '';
  if (hot && !G.hot) { G.hot = 99; tone(440, 880, 0, 0.5, 0.16, 0, 'square'); hint('Utolsó 30 másodperc!', 1500); }
  if (hot && n <= 10 && n > 0 && n < G.hot) { G.hot = n; tone(880, 880, 0, 0.07, 0.12, 0, 'square'); }
}

// ---------- the seeker figure ----------
const S = { x: 2.15, y: -3, z: -1.62, yaw: 0, path: [], wait: 0, step: 0 };
function buildSeeker(S, color = '#e2483a') {   // S gets the figure's parts
  const g = new THREE.Group(), box = (x, y, z, px, py, pz, m, r = 0.05) => { const o = new THREE.Mesh(new RoundedBoxGeometry(x, y, z, 3, r), m); o.position.set(px, py, pz); return o; };
  const skin = paint('#f2bf94'), shirt = paint(color), stripe = paint('#fff1dc'), jeans = paint('#33609a'), hair = paint('#6b3a1e'), shoe = paint('#f4f0e6');
  const limb = (x, y, parts) => { const l = new THREE.Group(); l.position.set(x, y, 0); l.add(...parts); g.add(l); return l; };
  S.legL = limb(-0.1, 0.62, [box(0.16, 0.56, 0.18, 0, -0.27, 0, jeans), box(0.17, 0.1, 0.27, 0, -0.57, 0.04, shoe, 0.04)]);
  S.legR = limb(0.1, 0.62, [box(0.16, 0.56, 0.18, 0, -0.27, 0, jeans), box(0.17, 0.1, 0.27, 0, -0.57, 0.04, shoe, 0.04)]);
  g.add(box(0.42, 0.5, 0.26, 0, 0.86, 0, shirt, 0.09), box(0.43, 0.07, 0.27, 0, 0.93, 0, stripe, 0.03), box(0.43, 0.07, 0.27, 0, 0.78, 0, stripe, 0.03));
  S.armL = limb(-0.26, 1.05, [box(0.12, 0.26, 0.14, 0, -0.1, 0, shirt), box(0.1, 0.24, 0.11, 0, -0.32, 0, skin)]);
  S.armR = limb(0.26, 1.05, [box(0.12, 0.26, 0.14, 0, -0.1, 0, shirt), box(0.1, 0.24, 0.11, 0, -0.32, 0, skin)]);
  S.gun = handGun(S.armR, paint);
  const head = S.head = new THREE.Group(); head.position.y = 1.13; g.add(head);
  const e = eyes(0.042); e.position.set(0, 0.2, 0.16);
  head.add(box(0.36, 0.36, 0.34, 0, 0.18, 0, skin, 0.13), box(0.39, 0.17, 0.38, 0, 0.34, -0.02, hair, 0.08), box(0.39, 0.24, 0.12, 0, 0.22, -0.15, hair, 0.05), box(0.07, 0.06, 0.07, 0, 0.14, 0.18, skin, 0.03), box(0.12, 0.025, 0.02, 0, 0.065, 0.166, paint('#8c2f25'), 0.01), e);
  const c = document.createElement('canvas'); c.width = c.height = 64; S.bub = c.getContext('2d'); S.tex = new THREE.CanvasTexture(c);
  S.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.tex, transparent: true, depthTest: false })); S.mark.scale.setScalar(0.32); S.mark.position.y = 1.86; g.add(S.mark, blob(0.26));
  g.visible = false; scene.add(g); S.obj = g;
}
function mark(ch) {
  if (S.sign === ch) return; S.sign = ch; S.bub.clearRect(0, 0, 64, 64);
  if (ch) { S.bub.font = '700 60px Figtree, sans-serif'; S.bub.textAlign = 'center'; S.bub.lineWidth = 8; S.bub.strokeStyle = '#0b1420'; S.bub.fillStyle = ch === '!' ? '#ff5a3c' : '#ffc46b'; S.bub.strokeText(ch, 32, 54); S.bub.fillText(ch, 32, 54); }
  S.tex.needsUpdate = true;
}
let cover;                                 // what blocks the view
function sees() {
  const dx = P.x - S.x, dy = P.y - S.y, d = Math.hypot(dx, dy);
  if (d > 6 || (d > 0.6 && (-Math.sin(S.yaw) * dx + Math.cos(S.yaw) * dy) / d < 0.45)) return false;
  v.set(S.x, S.z + 1.42, -S.y); w.set(P.x, P.z + me.h * 0.7, -P.y).sub(v); const len = w.length();
  ray.set(v, w.normalize()); ray.far = len - 0.1;
  return !ray.intersectObjects(cover, true).length;
}
function sendTo(x, y) { S.path = route(S.x, S.y, x, y); }
function decide() {                        // the seeker's next idea: check an object or a wardrobe here, or go to another room
  const room = roomOf(S.x, S.y), here = things.filter(t => roomOf(t.x, t.y) === room && t !== S.last && !shut(t));
  for (const c of closets) if (roomOf((c.i[0] + c.i[1]) / 2, (c.i[2] + c.i[3]) / 2) === room && c.doors.every(d => !d.want) && c !== S.last?.closet) here.push({ closet: c, x: (c.i[0] + c.i[1]) / 2, y: (c.i[2] + c.i[3]) / 2 });
  if (here.length && S.checks > 0) {
    S.checks--; const odds = here.map(t => t.closet ? 0.8 : t.who ? (t.kind.home === room ? 0.1 : 0.7) : t.real ? 0.6 : 1), sum = odds.reduce((a, b) => a + b, 0); let r = Math.random() * sum, i = 0; while ((r -= odds[i]) > 0 && i < here.length - 1) i++;
    S.goal = S.last = here[i]; S.spot = [here[i].x, here[i].y]; sendTo(...S.spot); mark('?');
  } else {
    S.left = S.left.length ? S.left : ROUND.filter(n => n !== room).sort(() => Math.random() - 0.5);
    S.goal = null; S.checks = room === 'Folyosó' ? 1 : 2; const n = S.left.shift(); sendTo(spots[n][0], spots[n][1]); mark('');
  }
}
function noise(x, y) { if (S.chase || Math.hypot(x - S.x, y - S.y) > 9) return; S.goal = null; S.wait = 0; S.checks = 2; S.last = null; mark('?'); sendTo(x + rnd(-1, 1), y + rnd(-1, 1)); }   // goes to where the sound came from
function aimAt() {                         // the computer shoots: running, distance and jumping make it miss
  const d = Math.hypot(P.x - S.x, P.y - S.y), speed = Math.hypot(P.vx, P.vy), hit = Math.random() < Math.max(0.1, 0.95 - speed * 0.21 - d * 0.05 - (P.ground ? 0 : 0.2)), off = hit ? 0 : 0.35;
  v.set(S.x, S.z + 1.05, -S.y); w.set(P.x + rnd(-off, off), P.z + me.h * 0.5 + (hit ? 0 : 0.35), -P.y + rnd(-off, off)); fly(v, w); pop(S.x, S.y); if (hit) hurt();
}
function seekerTick(dt) {
  G.look = (G.look || 0) - dt; if (G.look < 0) { G.look = 0.12; S.see = sees(); }
  const d = Math.hypot(P.x - S.x, P.y - S.y), moving = G.stir > 0;
  if (S.see) G.sus += dt * (moving ? 1.5 / (0.6 + d * 0.35) : d < 1.3 ? 0.1 : 0.02); else G.sus -= dt * (S.chase ? 0.12 : 0.07);
  G.sus = Math.max(0, Math.min(1, G.sus));
  if (G.sus >= 1 && !S.chase) { S.chase = true; S.wait = 0; S.goal = null; mark('!'); tone(300, 900, 0, 0.35, 0.2, 0, 'square'); }
  if (S.chase) {
    if (S.see) S.spot = [P.x, P.y];
    S.cool -= dt; if (S.see && d < 6.5 && S.cool < 0) { S.cool = rnd(0.8, 1.3); aimAt(); if (G.phase !== 'survive') return; } if (S.see && d < 1.8) S.path = []; if (S.see) face(P.x - S.x, P.y - S.y, dt);
    S.re = (S.re || 0) - dt; if (S.re < 0) { S.re = 0.35; if (!S.see || d > 1.8) sendTo(...S.spot); }
    if (!S.see && !S.path.length) { S.lost = (S.lost || 0) + dt; S.yaw += dt * 2.4; if (S.lost > 1.4 || G.sus < 0.4) { S.chase = false; S.lost = 0; G.sus = Math.min(G.sus, 0.4); mark(''); decide(); } } else S.lost = 0;
  } else if (S.wait > 0) {
    S.wait -= dt;
    if (S.goal) face(S.spot[0] - S.x, S.spot[1] - S.y, dt); else S.yaw += Math.sin(G.t * 1.7) * dt * 1.3;
    if (S.wait <= 0) {
      if (S.goal?.closet) {                // looks into the wardrobe
        const c = S.goal.closet; if (c.doors.every(q => !q.want)) for (const q of c.doors) setDoor(q, 1);
        if (closetAt(P.x, P.y) === c) { G.sus = 1; S.goal = null; S.wait = 0.4; return; }
        S.goal = null; decide(); return walk(dt, 1.15);
      }
      if (S.goal?.who && Math.hypot(P.x - S.spot[0], P.y - S.spot[1]) < 0.35 && d < 1.75) { G.sus = 1; S.goal = null; S.wait = 0.3; return; }
      if (S.goal && !S.goal.who && (S.goal.bait || Math.random() < 0.35)) {   // a wrong shot costs the computer a life, too
        v.set(S.x, S.z + 1.05, -S.y); fly(v, w.set(S.goal.x, (S.goal.z || 0) + S.goal.h * 0.5, -S.goal.y)); pop(S.x, S.y); S.lives--; goal(); if (S.goal.bait) { unbait(S.goal); S.goal = null; G.bonus++; hint('+1 pont, bedőlt a csalinak!', 1500); } if (S.lives <= 0) return endHide(true, 'A keresőnek elfogytak az életei.');
      }
      if (S.goal && !S.goal.who) { S.goal.wob = 1; tone(240, 200, 0, 0.12, heard(S.x, S.y).vol); }
      decide();
    }
  } else if (!S.path.length) S.wait = S.goal ? 1.7 : 1.5;
  walk(dt, S.chase ? 1.8 : 1.3);
}
function face(dx, dy, dt) { const a = Math.atan2(-dx, dy); S.yaw += Math.atan2(Math.sin(a - S.yaw), Math.cos(a - S.yaw)) * Math.min(1, dt * 7); }
function opens(x, y) { for (const q of doors) if (!q.cab && !q.want && Math.hypot(q.node.position.x - x, -q.node.position.z - y) < 1.1) setDoor(q, 1); }   // walkers open the room doors in their way
function walk(dt, speed) {
  opens(S.x, S.y);
  let go = speed * dt, moved = false;
  while (go > 0 && S.path.length) {
    const [x, y] = S.path[0], dx = x - S.x, dy = y - S.y, d = Math.hypot(dx, dy);
    if (d <= go) { S.x = x; S.y = y; S.path.shift(); go -= d; } else { S.x += dx / d * go; S.y += dy / d * go; go = 0; face(dx, dy, dt); }
    moved = true;
  }
  aside(S.x, S.y, 0.2);
  S.z += (support(S.x, S.y, S.z, 0.2) - S.z) * Math.min(1, dt * 14);
  pose(S, dt, moved, speed);
}
function pose(S, dt, moved, speed) {       // legs, arms and steps of a figure
  const k0 = Math.floor(S.step / Math.PI); if (moved) S.step += dt * speed * 6; const a = moved ? Math.sin(S.step) * 0.6 : 0;
  if (moved && Math.floor(S.step / Math.PI) !== k0) { const h = heard(S.x, S.y); tone(95, 60, 0, 0.09, h.vol * 1.1, h.pan); }
  S.legL.rotation.x = a; S.legR.rotation.x = -a; S.armL.rotation.x = -a; S.gun.visible = true; S.armR.rotation.x = -1.45;
  S.head.rotation.x = S.goal && S.wait > 0 ? 0.35 : 0;
  S.obj.position.set(S.x, S.z + Math.abs(a) * 0.02, -S.y); S.obj.rotation.y = S.yaw + Math.PI;
}

// ---------- rounds ----------
const G = { t: 0, left: 0, phase: '', sus: 0, stir: 0, level: 1, online: false };
let me = null;
const az = n => (/^[aáeéiíoóöőuúüű]/i.test(n) ? 'az ' : 'a ') + n;
function card(title, text, buttons, solid = false, form = []) {
  hooks.on = true; mode.play = false; G.phase = 'card'; Object.assign(hooks, { move: null, view: null, tap: null, key: null, jumped: null, landed: null, fast: 1 }); showGun(false); $('fire').hidden = $('guns').hidden = true; trigger = false; $('dot').className = ''; $('pick').hidden = true; $('side').style.visibility = '';
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').hidden = true; $('start').hidden = false; $('start').className = solid ? 'solid' : ''; $('go').hidden = true;
  $('title').textContent = title; $('how').textContent = text; $('form').replaceChildren(...form);
  $('menu').replaceChildren(...buttons.map(([label, fn, quiet, on]) => { const b = document.createElement('button'); b.textContent = label; if (quiet) b.className = 'quiet'; if (on !== undefined) b.setAttribute('aria-pressed', on); b.onclick = () => { wake(); fn(); wide(); }; return b; }));
}
function menu() {                          // back to the lobby
  start(); $('game').hidden = true; hooks.on = false;
  Object.assign(P, { x: 2.15, y: -3, z: -1.62, yaw: 0, pitch: 0.1 }); online.open();
}
function start() {                         // common reset before the hiders are placed
  G.tag = false;
  clearExtras(); me = null; S.obj.visible = false; clearDarts(); for (const k of KINDS) { put(k.one, ...k.one.home, 0); for (const t of k.one.parts) t.tried = false; } for (const d of doors) d.want = d.home;
  if (mode.map) setMap(false); if (mode.tiny) $('bTiny').click(); setDark(false);
  Object.assign(G, { lives: LIVES, life: 1, out: false, bonus: 0, cool: 0, song: 0, dash: 0, baits: BAITS, miss: 0, hot: 0, stars: 0, nextStar: 6 }); hooks.fast = 1; for (const i of [...stars.keys()]) unstar(i); baitButton();
}
function hud(phase, secs) {
  G.phase = phase; G.left = secs; hooks.on = true; mode.play = true; mode.intro = false;
  $('start').hidden = true; $('hud').hidden = $('game').hidden = $('dot').hidden = false; $('tools').hidden = $('labels').hidden = $('act').hidden = true;
  $('clock').textContent = secs; $('side').hidden = phase !== 'hide'; $('sus').hidden = phase !== 'survive'; $('bSong').hidden = true; hint(''); hearts();
}
const hidden = () => extras.filter(t => t.who && !t.found);
const hearts = () => { $('lives').hidden = !!G.tag; const [n, max] = me ? [left(G.life, me.kind), tough(me.kind)] : [G.lives, LIVES]; $('lives').textContent = '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, max - n)); $('lives').setAttribute('aria-label', `${n} élet`); };
const goal = () => { $('goal').textContent = G.phase === 'seek' ? `Még ${hidden().length} bújik` : G.phase === 'hide' ? 'Bújj el!' : `A kereső életei: ${S.lives}`; };

function seek(secs) {                      // first person, from the bottom of the stairs
  me = null; climb(); hud('seek', secs); P.eye = EYE; mode.intro = true; $('dot').hidden = true; goal();
  hidden().forEach((t, i, a) => { t.next = 12 + (i + 1) * WHISTLE_S / a.length; t.life = 1; t.roam = rnd(14, 30); });
  Object.assign(hooks, { move: null, view: null, key: null, jumped: null, landed: () => tone(110, 65, 0, 0.09, 0.14), arrived: () => { armed(); if (G.tag) once('fogó', 'Érj hozzá valakihez, és megfogtad!'); else if (acts.pad) once('padKeres', PAD_SEEK); else once('keres', touch ? 'Nyomd a lövés gombot, húzd a célzáshoz!' : 'Kattints: lövés · 1 2 3: lövésmód · E: ajtó, szekrény'); } });
  hooks.tap = tapped; hearts();
}
const told = new Set(), once = (key, text) => { if (!told.has(key)) { told.add(key); hint(text, 4500); } };   // how to play is said once
let gun = 0, trigger = false, bar;
function arm(n) { gun = n; takeGun(n); [...$('guns').children].forEach((b, i) => b.setAttribute('aria-pressed', i === n)); }
function armed() {
  hooks.key = c => { if (G.tag) return false; const n = c.startsWith('Digit') ? +c[5] : 0; if (n > 0 && n < 4) arm(n - 1); return n > 0; };
  trigger = false; arm(gun); showGun(!G.tag); $('guns').hidden = !!G.tag; $('fire').hidden = !touch || !!G.tag; $('dot').className = G.tag ? '' : 'aim'; hooks.tap = tapped;
}
function tapped(nx, ny) {
  if (mode.intro) return true; if (G.tag) return false;
  if (touch && doorAt(nx, ny) && !pointed(nx, ny, REACH)) return false;     // a tap on a door is for the door
  if (document.pointerLockElement !== $('c')) shoot(nx, ny);               // with a captured mouse the button itself is the trigger
  return true;
}
function shoot(nx = 0, ny = 0) {
  if (mode.intro || me || G.out || G.tag || G.cool > 0 || !(G.phase === 'seek' || G.phase === 'oseek')) return;
  const u = GUNS[gun]; G.cool = u.cool; recoil(); pop(P.x, P.y, gun);
  const targets = [...things.filter(t => !t.found).map(t => t.body || t.obj), ...cover, ...ceilings, ...floors], cast = (a, b) => { ray.setFromCamera({ x: a, y: b }, cam); ray.far = 25; const h = ray.intersectObjects(targets, true)[0]; let o = h?.object, t; while (o && !(t = things.find(q => q.obj === o))) o = o.parent; return { h, t }; };
  const from = muzzle(new THREE.Vector3()), ends = [], hits = new Map(); let wrong;
  for (let i = 0; i < u.n; i++) {
    const a = rnd(0, 6.28), r = u.spread * Math.sqrt(Math.random()), x = nx + Math.cos(a) * r / cam.aspect, y = ny + Math.sin(a) * r; let best = cast(x, y);
    if (!best.t && u.n === 1) for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) { const c = cast(x + p * 0.035 / cam.aspect, y + q * 0.035); if (c.t?.eyes?.visible) { best = c; break; } }   // a little help with running targets only
    const to = best.h ? best.h.point.clone() : ray.ray.at(12, new THREE.Vector3()), t = best.t; fly(from, to); ends.push(to);
    if (t?.who || t?.pid !== undefined) hits.set(t, (hits.get(t) || 0) + u.hit); else if (t && !t.tried) wrong ||= t;
  }
  if (G.online) online.shot(from, ends, gun);
  for (const [t, d] of hits) {
    if (t.pid !== undefined) { online.hit(t, d); continue; }
    t.life -= d / tough(t.kind); if (left(t.life, t.kind) <= 0) caught(t); else { struck(t, t.life); flee(t, 2.2); }
  }
  if (wrong && !hits.size) mistake(wrong);     // one shot costs one life at most, and none if it also hit a hider
}
function struck(t, life) {                 // the hunter sees what is left of the target
  t.wob = 1; t.eyes.visible = true; tone(700, 1100, 0, 0.08, 0.15, 0, 'triangle'); $('dot').animate([{ borderColor: '#ff5a3c', transform: 'scale(1.5)' }, {}], 200);
  bar ||= [0x0b1420, 0xff7a5c].map((color, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, transparent: true })); m.renderOrder = 5 + i; m.center.set(0, 0.5); return m; });
  bar.t = t; bar.life = life; bar.show = 1.6; scene.add(...bar);
}
function barTick(dt) {
  if (!bar || !(bar.show > 0)) return; bar.show -= dt; const t = bar.t; if (bar.show <= 0 || t.found) { bar.show = 0; return scene.remove(...bar); }
  const wide = 0.09 * tough(t.kind); v.set(-wide / 2, 0, 0).applyQuaternion(cam.quaternion).add(w.copy(t.obj.position)); v.y += t.h + 0.22;
  bar[0].position.copy(v); bar[1].position.copy(v); bar[0].scale.set(wide, 0.07, 1); bar[1].scale.set(wide * Math.max(0.02, bar.life), 0.05, 1);
}
function mistake(t) {                      // the wrong object: a life is gone
  t.wob = 1; if (t.tried) return;
  t.tried = true; buzz(); buzzPad(60); if (G.online) return online.miss(t);
  G.lives--; G.miss++; hearts(); flash(); hint(t.bait ? 'Csali volt! −1 élet' : 'Hiba! −1 élet', 1200); if (t.bait) unbait(t);
  if (G.lives <= 0) { G.out = true; G.phase = 'won'; setTimeout(() => G.phase === 'won' && endSeek('Elfogytak az életeid'), 1300); }
}
function caught(t) {
  t.found = true; t.path = null; t.eyes.visible = true; t.pop = 1.2; chime(); goal(); hint('Megvan!', 1200);
  if (t.solid) { solids.splice(solids.indexOf(t.solid), 1); t.solid = null; }
  if (!hidden().length) { G.phase = 'won'; setTimeout(() => G.phase === 'won' && endSeek(), 1500); }
}
const flash = () => $('flash').animate([{ opacity: 0.55 }, { opacity: 0 }], 450);
// ---------- computer hiders in the chase: they run, hop and change shape ----------
function flee(t, speed) {
  const s = nook(null, ROUND.filter(r => r !== roomOf(t.x, t.y)), 90) || nook(null, ROUND, 200); if (!s) return;
  const c = closetAt(t.x, t.y), out = c ? [c.f[0] ? (c.f[0] > 0 ? c.o[1] : c.o[0]) + c.f[0] * 0.4 : t.x, c.f[1] ? (c.f[1] > 0 ? c.o[3] : c.o[2]) + c.f[1] * 0.4 : t.y] : null;   // out of a wardrobe through its door
  const path = route(...(out || [t.x, t.y]), s[0], s[1], t); if (!path.length) return; t.wait = 0; if (c) { if (c.doors.some(d => !d.want)) t.wait = 0.7; for (const d of c.doors) setDoor(d, 1); }
  t.path = [...(out ? [out] : []), ...path]; if (fits(s[0], s[1], s[2].foot)) t.path.push([s[0], s[1]]); t.speed = speed; t.then = s[2];
  if (speed < 2 && !t.baited && Math.random() < 0.5) { t.baited = true; drop(1, t.kind, t.x, t.y, t.z || 0, t.obj.rotation.y); }   // slips away unseen and leaves a copy
}
function runner(t, dt) {
  if ((t.next = Math.min(t.next, G.left < 30 ? 10 : 99) - dt) < 0) { t.next = WHISTLE_S; whistle(t); }
  const d = Math.hypot(t.x - P.x, t.y - P.y), seen = d < 7 && (P.x - t.x) * Math.sin(P.yaw) - (P.y - t.y) * Math.cos(P.yaw) > d * 0.6;
  if (!t.path) { if ((t.roam -= dt) < 0) { t.roam = rnd(18, 34); if (!seen || d > 6) { if (Math.random() < 0.35) tune(t, Math.floor(rnd(0, 4))); else flee(t, 1.7); } } return; }
  opens(t.x, t.y); if ((t.wait -= dt) > 0) return; let go = t.speed * dt; 
  while (go > 0 && t.path.length) { const [x, y] = t.path[0], dx = x - t.x, dy = y - t.y, r = Math.hypot(dx, dy); if (r <= go) { t.x = x; t.y = y; t.path.shift(); go -= r; } else { t.x += dx / r * go; t.y += dy / r * go; go = 0; t.obj.rotation.y = Math.atan2(dx, -dy); } }
  t.hop = (t.hop || 0) + dt * 8; t.z = Math.max(support(t.x, t.y, t.z - 0.1, 0.1), t.z - dt * 3.5); aside(t.x, t.y, t.foot, t); t.eyes.visible = true;
  t.obj.position.set(t.x, t.z + Math.abs(Math.sin(t.hop)) * 0.16, -t.y);
  if (!t.path.length) { t.path = null; t.z = support(t.x, t.y, t.z - 0.1, 0.1); t.obj.position.y = t.z; t.eyes.visible = false; if (!(seen && d < 5)) { dress(t, t.then); t.obj.rotation.y = rnd(0, 6.28); } }
}
function joinSeek() {                      // a found hider goes on as a seeker
  const [x, y] = at(near(P.x, P.y)); scene.remove(me.obj); things.splice(things.indexOf(me), 1); extras.splice(extras.indexOf(me), 1); me = null; turning = 0;
  $('pick').hidden = $('side').hidden = true; Object.assign(body, { r: 0.2, h: 1.6 }); Object.assign(P, { x, y, z: 0, vx: 0, vy: 0, vz: 0, pitch: 0, ground: true, seen: 0 });
  Object.assign(hooks, { move: null, view: null, key: null, jumped: null, fast: 1 }); G.lives = 3; hearts(); armed();
}
function soloSeek() {
  start(); const n = Math.min(7, 1 + G.level), rooms = [...ROUND].filter(r => r !== 'Folyosó').sort(() => Math.random() - 0.5);
  for (let i = 0; i < n; i++) place('Bújó', [rooms[i % rooms.length]]) || place('Bújó');
  for (let i = 0; i < 9; i++) place();
  seek(CHASE_S);
}
function endSeek(why = 'Lejárt az idő') {
  const left = hidden(), all = extras.filter(t => t.who), used = Math.round(CHASE_S - G.left);
  const lost = left.map(t => `${t.kind.name} (${NAMES[roomOf(t.x, t.y)]}${closetAt(t.x, t.y) ? ', szekrényben' : ''})`).join(', ');
  if (left.length) card(why, `${all.length} bújóból ${all.length - left.length} lett meg. Rejtve maradt: ${lost}.`, [['Újra', soloSeek], ['Lobbi', menu, true]]);
  else { G.level++; card('Mind megvan!', `${all.length} bújó, ${used} másodperc, ${G.miss} hiba. A következő körben ${Math.min(7, 1 + G.level)} bújik.`, [['Következő kör', soloSeek], ['Lobbi', menu, true]]); }
}

function hide(name, secs, solo) {          // third person, you are the object
  setDark(false); Object.assign(P, { x: 2.2, y: 0.8, z: 0, yaw: 0, pitch: -0.3, eye: 1.6, vx: 0, vy: 0, vz: 0, ground: true, seen: 0 });
  $('bBait').hidden = !!G.tag; hooks.fast = calm(); me = make(pick(KINDS.filter(k => k.r < 0.3)), P.x, P.y, 0, name); wear(); hud('hide', secs); goal(); shapeButton(); $('c').focus();
  Object.assign(hooks, { move: steer, view: behind, tap: become, jumped: () => { me.wob = 0.5; tone(260, 620, 0, 0.16, 0.12); }, landed: () => { me.land = 1; tone(120, 70, 0, 0.1, 0.16); },
    key: c => { if (c === 'KeyE') { if (near1) turnInto(near1); } else if (c === 'KeyQ') choose($('pick').hidden); else if (c === 'KeyR') spin(Math.PI / 6); else if (c === 'KeyF') useDoor(doorAhead()); else if (c === 'KeyM') music(); else if (c === 'KeyC') bait(); else if (c === 'Enter') { if (G.phase === 'hide') $('bDone').click(); } else return false; return true; } });
  if (acts.pad) once('padBújik', PAD_HIDE); else once('bújik', touch ? 'Koppints egy tárgyra, és átváltozol!' : 'Q: átváltozás · E: amire célzol · szóköz: ugrás · F: ajtó, szekrény · C: csali · Enter: kész');
}
const girth = k => Math.max(0.08, Math.min(0.34, k.foot * 1.18)), wear = () => { body.r = girth(me.kind); body.h = me.kind.h; };
let near1 = null;
function pointed(nx, ny, far) {
  ray.setFromCamera({ x: nx, y: ny }, cam); ray.far = far;
  let o = ray.intersectObjects([...things.filter(t => t !== me).map(t => t.obj), ...cover], true)[0]?.object, t;
  while (o && !(t = things.find(q => q.obj === o))) o = o.parent;
  return t;
}
const calm = () => (G.tag ? 0.9 : SLOW);     // nobody shoots in tag, the hunter has to catch up
export function resume({ s, life, baits, gain }) {   // a hider is back after losing the connection or reloading the page
  if (s && KINDS[s[4]]) { Object.assign(P, { x: s[0], y: s[1], z: s[2], seen: s[2] }); dress(me, KINDS[s[4]]); wear(); me.obj.rotation.y = s[3]; }
  Object.assign(G, { life, baits, bonus: gain }); baitButton(); hearts();
}
export function reach(t) {                 // tag: close enough to touch, with no wall between
  const d = Math.hypot(t.x - P.x, t.y - P.y); if (d > t.foot + (t.z > 0.3 ? 0.75 : 0.36) || Math.abs(t.z - P.z) > 1.7) return false;
  v.set(P.x, Math.max(P.z + 0.3, t.z + t.h * 0.6), -P.y); w.set(t.x, t.z + t.h * 0.6, -t.y).sub(v); ray.far = Math.max(0, w.length() - t.foot * 0.7); ray.set(v, w.normalize()); return !ray.intersectObjects(cover, true).length;
}
function shapeButton() {                   // with a mouse: the object aimed at, else the closest one
  if (touch && !acts.pad) return ($('bShape').hidden = true);
  let bd = 1.9; near1 = pointed(0, 0, 7)?.kind; if (near1 === me.kind) near1 = null;
  if (!near1) for (const t of things) if (t !== me && t.kind !== me.kind) { const d = Math.hypot(t.x - P.x, t.y - P.y) - t.r * 0.5; if (d < bd) { bd = d; near1 = t.kind; } }
  $('bShape').hidden = !near1; if (near1) $('bShape').textContent = (acts.pad ? 'B: ' : 'E: ') + near1.name;
}
function turnInto(kind) {
  if (kind === me.kind) return;
  const r = girth(kind), { x, y } = P; collide(r, P.z, kind.h); const off = Math.hypot(P.x - x, P.y - y);
  if (off > 0.3 || !fits(P.x, P.y, r, P.z, kind.h) || roof(P.x, P.y, P.z, r) < kind.h) { P.x = x; P.y = y; return buzz(); }
  dress(me, kind); wear(); hearts(); me.grow = 1; G.stir = 0.6; puff(); tone(400, 900, 0, 0.18, 0.15, 0, 'triangle');
  if (S.chase && !S.see) { S.chase = false; S.goal = null; S.path = []; S.wait = 1.5; S.lost = 0; G.sus = 0.2; mark('?'); }
}
function become(nx, ny) { const t = pointed(nx, ny, 9); if (t) turnInto(t.kind); return true; }
const puffs = [], cloud = dab([0.5, 0.5, [[0, 'rgba(255,246,230,.9)'], [0.5, 'rgba(255,240,215,.45)'], [1, 'rgba(255,240,215,0)']]]);
function puff(x = P.x, y = P.y, z = P.z, h = me.h) {
  for (let i = 0; i < 9; i++) {
    const p = puffs[i] ||= new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false })), a = i * 0.7;
    p.life = 1; p.dir = [Math.cos(a), Math.sin(a)]; p.position.set(x, z + rnd(0.1, 1) * h, -y); scene.add(p);
  }
}
function steer(dt) {
  const go = Math.hypot(P.vx, P.vy) > 0.12 || !P.ground;
  G.stir = go ? 0.35 : G.stir - dt;
  if (Math.hypot(P.vx, P.vy) > 0.3) { const a = Math.atan2(P.vx, -P.vy), r = me.obj.rotation; r.y += Math.atan2(Math.sin(a - r.y), Math.cos(a - r.y)) * Math.min(1, dt * 8); me.hop = P.ground ? (me.hop || 0) + dt * 13 : 0; } else me.hop = 0;
  if (turning) spin(turning * dt * 2.6);
  if (G.dash > 0 && (G.dash -= dt) <= 0) hooks.fast = calm();
  me.x = P.x; me.y = P.y; me.z = P.z; me.obj.position.set(P.x, P.seen + Math.abs(Math.sin(me.hop)) * 0.035, -P.y); me.eyes.visible = G.stir > 0;
  me.shade.position.y = support(P.x, P.y, P.z) - me.obj.position.y + 0.012;
  me.grow = Math.max(0, (me.grow || 0) - dt * 3.2); me.land = Math.max(0, (me.land || 0) - dt * 5);
  const g = 1 - me.grow, up = g < 1 ? 1 + Math.sin(g * 9.4) * 0.35 * me.grow - 0.7 * me.grow ** 3 : 1, flat = Math.sin(me.land * Math.PI) * 0.16 - Math.max(0, P.vz) * 0.025;
  me.body.scale.set(up * (1 + flat * 0.5), up * (1 - flat), up * (1 + flat * 0.5));   // squash and stretch
}
function hurt(life = G.life - 1 / tough(me.kind)) {   // hit by a dart
  G.life = life; hearts(); flash(); buzz(); buzzPad(120); me.wob = 1; G.stir = 1; if (S.obj.visible) { S.chase = true; S.cool = 1.4; }
  if (left(life, me.kind) > 0) { hooks.fast = DASH; G.dash = Math.max(G.dash, 1.8); } else if (!G.online) endHide(false);
}
function music() {                         // risky: points for being heard
  if (!me || G.song > 0 || !(G.phase === 'survive' || G.phase === 'oseek')) return;
  G.song = 8; $('bSong').disabled = true; if (G.online) return online.music();
  const n = Math.floor(rnd(0, 4)), plus = Math.hypot(S.x - P.x, S.y - P.y) < 5 ? 2 : 1; G.bonus += plus; tune(me, n); hint(`+${plus} pont`, 1000); noise(P.x, P.y);
}
let camFar = 1.5;
function behind(dt) {                      // camera behind the object, pulled in at walls
  const tall = Math.min(Math.max(0.35, Math.min(1.1, me.h * 0.85)) + 0.15, Math.max(0.12, roof(P.x, P.y, P.z, 0.03) - 0.1)), far = 1.35 + me.h * 0.75;
  v.set(P.x, P.seen + tall, -P.y); w.set(0, 0, 1).applyQuaternion(cam.quaternion);
  ray.set(v, w); ray.far = far + 0.15; const hit = ray.intersectObjects([...cover, ...ceilings], true)[0], want = Math.max(0.3, Math.min(far, hit ? hit.distance - 0.15 : far));
  camFar = want < camFar ? want : camFar + (want - camFar) * Math.min(1, dt * 5);        // quick in, gentle out
  cam.position.copy(v).addScaledVector(w, camFar); cam.position.y = Math.max(cam.position.y, P.z + 0.12);
}
let turning = 0;
function spin(a) { if (me) { me.obj.rotation.y += a; G.stir = Math.max(G.stir, 0.25); } }

// ---------- picture menu of the shapes ----------
function portraits() {                     // photographed once, all on one sheet
  const n = 132, cols = 6, rows = Math.ceil(KINDS.length / cols), sheet = document.createElement('canvas'), shot = new THREE.PerspectiveCamera(26, 1, 0.1, 30), sky = scene.background, all = new THREE.Group();
  KINDS.forEach((k, i) => { const g = shape(k); g.position.set(i * 40, 60, 0); all.add(g); });
  scene.add(all); scene.background = new THREE.Color('#203349'); renderer.setPixelRatio(1); renderer.setSize(cols * n, rows * n, false); renderer.setScissorTest(true);
  KINDS.forEach((k, i) => {
    const x = i % cols * n, y = (rows - 1 - Math.floor(i / cols)) * n, d = Math.hypot(k.h, k.r * 2) * 2.35;
    renderer.setViewport(x, y, n, n); renderer.setScissor(x, y, n, n);
    shot.position.set(i * 40 + d * 0.5, 60 + k.h / 2 + d * 0.4, d * 0.77); shot.lookAt(i * 40, 60 + k.h / 2, 0); renderer.render(scene, shot);
  });
  sheet.width = cols * n; sheet.height = rows * n; sheet.getContext('2d').drawImage(renderer.domElement, 0, 0);
  renderer.setScissorTest(false); scene.remove(all); scene.background = sky; dispatchEvent(new Event('resize')); renderer.setViewport(0, 0, innerWidth, innerHeight);
  KINDS.forEach((k, i) => {
    const b = k.btn = document.createElement('button'), c = document.createElement('canvas'); c.width = c.height = n;
    c.getContext('2d').drawImage(sheet, i % cols * n, Math.floor(i / cols) * n, n, n, 0, 0, n, n); b.append(c, k.name);
    b.onclick = () => { choose(false); turnInto(k); };
  });
}
function choose(on) {
  $('pick').hidden = !on; $('side').style.visibility = on ? 'hidden' : '';
  if (!on) { $('c').focus(); if (!touch) try { $('c').requestPointerLock()?.catch?.(() => {}); } catch { /* a click captures it again */ } return; }
  if (document.pointerLockElement) document.exitPointerLock();
  const room = roomOf(P.x, P.y), mine = KINDS.filter(k => k.home === room), rest = KINDS.filter(k => k.home !== room);
  $('fit').replaceChildren(...mine.map(k => k.btn)); $('fit').hidden = $('fitName').hidden = !mine.length; $('rest').replaceChildren(...rest.map(k => k.btn)); $('pick').scrollTop = 0;
  for (const k of KINDS) k.btn.setAttribute('aria-pressed', k === me.kind);
}
function settle() {                        // hiding is over for this player
  $('pick').hidden = true; $('side').style.visibility = ''; me.body.scale.setScalar(1); turning = 0;
  if (!P.ground) { P.z = support(P.x, P.y, P.z); P.vz = 0; P.ground = true; } P.seen = me.z = P.z;
  me.eyes.visible = false; me.x = P.x; me.y = P.y; me.obj.position.set(P.x, P.z, -P.y); me.shade.position.y = 0.012;
}
$('bShape').onclick = () => near1 && turnInto(near1);
$('bPick').onclick = () => choose(true); $('bClose').onclick = () => choose(false);
$('bSpin').onpointerdown = e => { e.preventDefault(); spin(0.2); turning = 1; };        // hold to keep turning
for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('bSpin').addEventListener(n, () => (turning = 0));
$('bBait').onclick = () => { bait(); $('c').focus(); };
$('bSong').onclick = () => { music(); $('c').focus(); };
{ const f = $('fire'); let x = 0, y = 0;   // hold to fire, drag to aim
  f.addEventListener('pointerdown', e => { e.preventDefault(); f.setPointerCapture(e.pointerId); x = e.clientX; y = e.clientY; trigger = true; shoot(); });
  f.addEventListener('pointermove', e => { if (!trigger) return; turn(e.clientX - x, e.clientY - y, 0.0068); x = e.clientX; y = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) f.addEventListener(n, () => (trigger = false));
  $('c').addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !me && document.pointerLockElement === $('c')) { trigger = true; shoot(); } }); addEventListener('pointerup', () => (trigger = false)); addEventListener('blur', () => (trigger = false));
  GUNS.forEach((u, i) => { const b = document.createElement('button'); b.textContent = u.name; b.onclick = () => { arm(i); $('c').focus(); }; $('guns').append(b); }); }
addEventListener('wheel', e => { if (!me && !$('guns').hidden) arm((gun + (e.deltaY > 0 ? 1 : 2)) % 3); if (me && mode.play && $('pick').hidden) spin(Math.sign(e.deltaY) * Math.PI / 12); }, { passive: true });
$('bDone').onclick = () => {
  if (G.online) return online.done();
  if (blocksWay({ x: P.x, y: P.y, z: P.z, foot: me.foot })) return hint('Itt elállod az utat. Menj arrébb!', 2500);
  hidingOver();
};
$('bQuit').onclick = $('bMenu').onclick = () => (G.online ? online.leave() : menu());
function hidingOver() {
  settle();
  S.lives = 6; hud('survive', FLEE_S); goal(); $('side').hidden = $('bSong').hidden = false; $('bDone').hidden = true; G.sus = 0; G.stir = 0; G.whistle = WHISTLE_S;
  Object.assign(S, { x: 2.15, y: -3, z: -1.62, yaw: 0, path: [[2.15, 0.5]], wait: 0, goal: null, last: null, chase: false, lost: 0, checks: 2, left: [], see: false, cool: 0.8 }); mark(''); S.obj.visible = true;
  hint('Jön a kereső!', 1500);
}
function soloHide() {
  start(); for (let i = 0; i < 8; i++) place();
  $('bDone').hidden = false; hide('Te', HIDE_S, true);
}
function endHide(won, why = '') {
  const s = Math.round(FLEE_S - G.left); if (won) chime(); else buzz();
  const points = ` Pontjaid: ${(won ? 3 : 0) + G.bonus}${G.bonus ? ` (ebből ${G.bonus} zenéért és csaliért)` : ''}.`;
  card(won ? 'Megúsztad!' : 'Eltaláltak!', (won ? why || `${FLEE_S} másodpercig nem kapott el. Te voltál ${az(me.kind.name)}.` : `${s} másodpercig bírtad. Te voltál ${az(me.kind.name)}, itt: ${NAMES[roomOf(P.x, P.y)]}.`) + points, [['Újra elbújok', soloHide], ['Lobbi', menu, true]]);
}

hooks.trapped = () => {                    // wedged into a gap under the roof? try every way out, else lift to open floor
  if (mode.tiny || P.z < -0.05) return;
  const c = closetAt(P.x, P.y); if (c && c.doors.some(d => !d.want)) { useDoor(c.doors.find(d => !d.want)); return; }
  const was = { ...P }, { jumped, landed } = hooks; let out = false; hooks.jumped = hooks.landed = null;
  for (let d = 0; d < 8 && !out; d++) {
    Object.assign(P, was); const a = P.yaw + Math.PI + d * 0.785;
    for (let i = 0; i < 40 && !out; i++) { if (i % 12 === 0) jump(); move(-Math.sin(a) * 2.1, Math.cos(a) * 2.1, 0.04); out = Math.hypot(P.x - was.x, P.y - was.y) > 0.5; }
  }
  Object.assign(P, was); Object.assign(hooks, { jumped, landed }); if (out) return;
  let best, bd = 1e9; for (const k of free) { const [x, y] = at(k), d = Math.hypot(x - P.x, y - P.y); if (d > 0.45 && d < bd && roomOf(x, y) === roomOf(P.x, P.y) && headroom(x, y, 0) > body.h && fits(x, y, body.r, 0, body.h)) { bd = d; best = [x, y]; } }
  if (best) { Object.assign(P, { x: best[0], y: best[1], z: 0, vx: 0, vy: 0, vz: 0, ground: true, seen: 0 }); }
};
hooks.light = k => { amb.value.copy(AMB).multiplyScalar(k); for (const [m, c] of paints) m.color.copy(c).multiplyScalar(0.12 + 0.88 * k); };
hooks.creak = d => { const p = d.node.position, h = heard(p.x, -p.z); tone(d.want ? 210 : 260, d.want ? 330 : 150, 0, 0.22, h.vol * 0.35, h.pan, 'sawtooth'); };
hooks.tick = dt => {
  tickGun(dt); barTick(dt); G.cool -= dt; if (trigger && GUNS[gun].auto) shoot(); if (G.song > 0 && (G.song -= dt) <= 0) $('bSong').disabled = false;
  for (const p of puffs) if (p.life > 0) { p.life -= dt * 2.2; const k = 1 - p.life; p.position.x += p.dir[0] * dt * 0.9; p.position.z += p.dir[1] * dt * 0.9; p.scale.setScalar(0.25 + k * 0.45); p.material.opacity = Math.max(0, p.life); if (p.life <= 0) scene.remove(p); }
  if (G.online) online.tick(dt);
  if (!hooks.on || mode.map) return;
  G.t += dt;
  for (const t of things) {                // wobble of giggling, poked and found objects
    if (!(t.wob > 0 || t.pop > 0)) continue;
    const o = t.body || t.obj;
    if (t.real) { t.wob = Math.max(0, t.wob - dt * 2); t.y0 ??= t.off[2]; o.position.y = t.y0 + (t.z || 0) + Math.abs(Math.sin(t.wob * 12)) * 0.02 * t.wob; continue; }
    t.wob = Math.max(0, (t.wob || 0) - dt * 1.6); o.rotation.z = Math.sin(t.wob * 26) * 0.07 * t.wob;
    if (t.pop > 0) { t.pop -= dt; t.obj.scale.setScalar(1 + Math.sin(Math.max(0, t.pop) * 9) * 0.12 * t.pop); }
    if (t !== me && !t.found && !t.path) t.eyes.visible = t.wob > 0.35 && !!t.who;
  }
  if (G.phase === 'card' || G.phase === 'won' || mode.intro) return;
  for (const t of extras) if (t.bait && !t.solid && Math.hypot(P.x - t.x, P.y - t.y) > t.r + body.r + 0.05) block(t);   // solid once its owner stepped out of it
  starTick(dt); finale();
  if (!G.online) G.left -= dt; $('clock').textContent = Math.max(0, Math.ceil(G.left));
  if (G.online) { if (me) shapeButton(); return; }
  if (G.phase === 'hide') { shapeButton(); if (G.left <= 0) hidingOver(); }
  else if (G.phase === 'seek') {
    for (const t of hidden()) runner(t, dt);
    if (G.left <= 0) endSeek();
  } else if (G.phase === 'survive') {
    if ((G.whistle = Math.min(G.whistle, G.left < 30 ? 10 : 99) - dt) < 0) { G.whistle = WHISTLE_S; whistle(me); noise(P.x, P.y); }
    shapeButton(); seekerTick(dt); if (G.phase !== 'survive') return;
    $('sus').firstElementChild.style.width = G.sus * 100 + '%'; $('sus').className = G.sus > 0.6 ? 'hot' : '';
    if (G.left <= 0) endHide(true);
  }
};

// ---------- what a controller can do (pad.js) ----------
export const acts = {
  pad: false, choose, bait, music, spin, take: () => near1 && turnInto(near1), swap: d => arm((gun + d) % 3),
  pull: on => { if (on && !trigger) { trigger = true; shoot(); } else if (!on) trigger = false; },
  tell: () => { if (!hooks.on || !mode.play || mode.intro) return; if (me) once('padBújik', PAD_HIDE); else if (!G.tag) once('padKeres', PAD_SEEK); },
};
const PAD_SEEK = 'RT: lövés · LT: pontos célzás · RB: lövésmód · A: ugrás · X: ajtó', PAD_HIDE = 'Y: átváltozás · B: amire célzol · A: ugrás · X: ajtó · RT: csali · LT: zene · LB RB: forgás · Start: kész';
function buzzPad(ms) { navigator.vibrate?.(ms); if (acts.pad) for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: 0.7, weakMagnitude: 0.5 }).catch?.(() => {}); }

export const playable = ready.then(() => {
  if (!mode.play && $('go').disabled) return;       // the model did not load
  cover = [...solids.filter(s => !doors.some(d => d.node === s.node)).map(s => s.node)];
  const kinds = new Set(KINDS.flatMap(k => k.nodes));
  survey(); measure(); cover = cover.filter(o => !kinds.has(o.name)).concat(house.children.filter(o => o.name.endsWith('_Walls')), doors.map(d => d.node));
  floors = house.children.filter(o => /_Floor$|^Stairs_Steps|Rug|Mat/.test(o.name)); initGun(paint);
  buildSeeker(S); portraits();
  Object.assign(window.__game, { self, put, shove, nudge, Ray: THREE.Raycaster, wearKind: k => { dress(me, k); wear(); }, stars, star, bait, arm, tough, left, hurt, aimedAt: (x, y) => pointed(x, y, 9), shoot, music, tapped, placeIn, flee, shut, G, S, KINDS, body, turnInto, choose, placeUp, fits, things, free, card, menu, route, place, blocksWay, me: () => me, hidden, headroom, roomOf, cover, soloHide, soloSeek, online });
  return true;
});
export { G, KINDS, NAMES, me, things, extras, gates, at, near, roomOf, place, make, dress, block, start, card, menu, hud, hide, seek, joinSeek, buildSeeker, pose, puff, chime, buzz, wake, az, soloSeek, soloHide, whistle, tune, pop, fly, hurt, hearts, flash, tough, left, struck, drop, unbait, star, unstar, stars, starSpot, prize, STARS, STAR_S, put, nudge };
