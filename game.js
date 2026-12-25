// Hide and seek as household objects. app.js owns the house, the walking and the input.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hooks, ready, climb, setDark, P, mode, scene, cam, ray, renderer, spots, solids, doors, ceilings, shiny, touch, collide, cells, support, roof, move, jump, headroom, MAP, body, hint, setMap } from './app.js';
export const online = { open: null, tick: null, tag: null, done: null, leave: null, things: null };   // filled in by net.js

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const v = new THREE.Vector3(), w = new THREE.Vector3();
const HIDE_S = 40, SEEK_S = 120, SURVIVE_S = 90, WRONG_S = 5, REACH = 3.2;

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

let house;
function measure() {
  house = scene.children.find(o => o.children.length > 100);
  for (const k of KINDS) {
    k.src = k.nodes.map(n => house.children.find(o => o.name === n));
    const box = new THREE.Box3(); k.src.forEach(o => box.expandByObject(o));
    box.getCenter(k.c = new THREE.Vector3()); box.getSize(v); k.c.y = 0; k.h = v.y; k.r = Math.max(v.x, v.z) / 2;
    k.home = roomOf(k.c.x, -k.c.z);
    const tops = []; cells(k.c.x, -k.c.z, Math.max(0.05, k.r * 0.4), n => tops.push(MAP.top[n])); k.flat = Math.min(k.h, tops.sort((a, b) => a - b)[tops.length >> 1] || k.h);   // seat height: where others can stand on it
    for (const o of k.src) things.push({ obj: o, kind: k, real: true, r: k.r, h: k.h, x: k.c.x, y: -k.c.z, z: 0 });
  }
}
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
  t.obj.clear(); t.kind = kind; t.r = kind.r; t.h = kind.h; t.flat = kind.flat;
  t.body = shape(kind); t.eyes = eyes(Math.min(0.055, 0.03 + kind.h * 0.03)); t.eyes.position.y = kind.h + 0.035; t.eyes.visible = false; t.shade = blob(kind.r);
  t.obj.add(t.body, t.eyes, t.shade);
}
function block(t) { solids.push(t.solid = { node: t.obj, dyn: t }); }   // others bump into it or stand on it
function clearExtras() {
  for (const t of extras) { scene.remove(t.obj); things.splice(things.indexOf(t), 1); if (t.solid) solids.splice(solids.indexOf(t.solid), 1); }
  extras = [];
}

// ---------- where one can stand ----------
const free = new Set(), key = (i, j) => i * 1000 + j, cell = (x, y) => [Math.round(x * 10), Math.round(y * 10)];
const at = k => { const j = ((k + 500) % 1000 + 1000) % 1000 - 500; return [(k - j) / 10000, j / 10]; };
const roomOf = (x, y) => y < -0.05 ? (x < -1.36 ? 'RoomD' : x < 1.36 ? 'Bath' : x < 2.66 ? 'Stairs' : 'RoomB') : x > 4.55 ? 'RoomA' : x > 0 ? 'Hall' : y < 1.24 ? (x < -1.33 ? 'RoomD' : 'Folyosó') : 'RoomC';
const NAMES = { Stairs: 'lépcső', Hall: 'nagy közös tér', Folyosó: 'folyosó', RoomA: 'kétágyas szoba', RoomB: 'dobos szoba', RoomC: 'türkiz szoba', RoomD: 'zöld szoba', Bath: 'fürdő' };
const ROUND = Object.keys(spots).filter(s => s !== 'Stairs');
const gates = [[4.55, 0.55], [3.97, -0.05], [-0.62, 1.25], [-1.35, 0.62], [-0.22, -0.05], [2, 0]];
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
const taken = (x, y, list) => list.some(t => (t.x - x) ** 2 + (t.y - y) ** 2 < (Math.min(t.r, 0.32) + 0.17) ** 2);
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
function blocksWay(list) {                 // would these objects close off a room?
  list = list.filter(low);
  const seen = [...flood(key(24, 10), list).keys()].map(at);
  return ROUND.some(n => !seen.some(([x, y]) => Math.hypot(x - spots[n][0], y - spots[n][1]) < 0.6));
}
function route(x, y, tx, ty) {
  const list = extras.filter(t => t.solid && low(t)), goal = near(tx, ty), go = l => { const p = flood(near(x, y), l); if (!p.has(goal)) return null; const o = []; for (let k = goal; k !== null; k = p.get(k)) o.unshift(at(k)); return o; };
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
    v.set(c[0], 1.5, -c[1]); w.set(x, z + kind.h * 0.7, -y).sub(v); ray.far = w.length() - 0.05; ray.set(v, w.normalize()); if (ray.intersectObjects(cover, true).length) continue;   // must be visible
    const t = make(kind, x, y, rnd(0, 6.28), who, z); block(t); return t;
  }
}
function place(who, rooms = ROUND) {       // put a random object somewhere believable
  if (Math.random() < 0.35) { const t = placeUp(who, rooms); if (t) return t; }
  const all = [...free];
  for (let n = 0; n < 400; n++) {
    const [x, y] = at(pick(all)), kind = pick(KINDS), room = roomOf(x, y);
    if (!rooms.includes(room) || kind.r > 0.36) continue;
    if (gates.some(g => Math.hypot(g[0] - x, g[1] - y) < 0.75) || ROUND.some(s => Math.hypot(spots[s][0] - x, spots[s][1] - y) < 0.5)) continue;
    if (things.some(t => Math.hypot(t.x - x, t.y - y) < t.r + kind.r + 0.06) || !fits(x, y, kind.r) || fits(x, y, kind.r + 0.3)) continue;   // beside something, not mid-floor
    if (headroom(x, y, 0) < kind.h + 0.1 || blocksWay([...extras, { x, y, r: kind.r }])) continue;
    const t = make(kind, x, y, rnd(0, 6.28), who); block(t); return t;
  }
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
function giggle(t) {
  const h = heard(t.x, t.y), b = rnd(620, 900);
  for (let i = 0; i < 5; i++) tone(b * (1.25 - i * 0.06), b * (0.95 - i * 0.06), i * 0.11, 0.09, h.vol, h.pan, 'triangle');
  t.wob = 1;
  const side = h.front > 0.72 ? 'előtted' : h.front < -0.72 ? 'mögötted' : h.pan < 0 ? 'balra' : 'jobbra';
  if (h.d < 8) hint(`Kuncogás ${h.d < 2.5 ? 'egészen közel, ' : ''}${side}`, 2200);
}
const chime = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.09, 0.25, 0.16));
const buzz = () => tone(170, 110, 0, 0.3, 0.2, 0, 'sawtooth');

// ---------- the seeker figure ----------
const S = { x: 2, y: -3, z: -1.62, yaw: 0, path: [], wait: 0, step: 0 };
function buildSeeker(S, color = '#e2483a') {
  const g = new THREE.Group(), box = (x, y, z, px, py, pz, m, r = 0.05) => { const o = new THREE.Mesh(new RoundedBoxGeometry(x, y, z, 3, r), m); o.position.set(px, py, pz); return o; };
  const skin = paint('#f2bf94'), shirt = paint(color), stripe = paint('#fff1dc'), jeans = paint('#33609a'), hair = paint('#6b3a1e'), shoe = paint('#f4f0e6');
  const limb = (x, y, parts) => { const l = new THREE.Group(); l.position.set(x, y, 0); l.add(...parts); g.add(l); return l; };
  S.legL = limb(-0.1, 0.62, [box(0.16, 0.56, 0.18, 0, -0.27, 0, jeans), box(0.17, 0.1, 0.27, 0, -0.57, 0.04, shoe, 0.04)]);
  S.legR = limb(0.1, 0.62, [box(0.16, 0.56, 0.18, 0, -0.27, 0, jeans), box(0.17, 0.1, 0.27, 0, -0.57, 0.04, shoe, 0.04)]);
  g.add(box(0.42, 0.5, 0.26, 0, 0.86, 0, shirt, 0.09), box(0.43, 0.07, 0.27, 0, 0.93, 0, stripe, 0.03), box(0.43, 0.07, 0.27, 0, 0.78, 0, stripe, 0.03));
  S.armL = limb(-0.26, 1.05, [box(0.12, 0.26, 0.14, 0, -0.1, 0, shirt), box(0.1, 0.24, 0.11, 0, -0.32, 0, skin)]);
  S.armR = limb(0.26, 1.05, [box(0.12, 0.26, 0.14, 0, -0.1, 0, shirt), box(0.1, 0.24, 0.11, 0, -0.32, 0, skin)]);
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
function decide() {                        // the seeker's next idea: check an object here, or go to another room
  const room = roomOf(S.x, S.y), here = things.filter(t => roomOf(t.x, t.y) === room && t !== S.last);
  if (here.length && S.checks > 0) {
    S.checks--; const odds = here.map(t => t.who ? (t.kind.home === room ? 0.1 : 0.7) : t.real ? 0.6 : 1), sum = odds.reduce((a, b) => a + b, 0); let r = Math.random() * sum, i = 0; while ((r -= odds[i]) > 0 && i < here.length - 1) i++;
    S.goal = S.last = here[i]; S.spot = [here[i].x, here[i].y]; sendTo(...S.spot); mark('?');
  } else {
    S.left = S.left.length ? S.left : ROUND.filter(n => n !== room).sort(() => Math.random() - 0.5);
    S.goal = null; S.checks = room === 'Folyosó' ? 1 : 2; const n = S.left.shift(); sendTo(spots[n][0], spots[n][1]); mark('');
  }
}
function seekerTick(dt) {
  G.look = (G.look || 0) - dt; if (G.look < 0) { G.look = 0.12; S.see = sees(); }
  const d = Math.hypot(P.x - S.x, P.y - S.y), moving = G.stir > 0;
  if (S.see) G.sus += dt * (moving ? 1.5 / (0.6 + d * 0.35) : d < 1.3 ? 0.1 : 0.02); else G.sus -= dt * (S.chase ? 0.12 : 0.07);
  G.sus = Math.max(0, Math.min(1, G.sus));
  if (G.sus >= 1 && !S.chase) { S.chase = true; S.wait = 0; S.goal = null; mark('!'); tone(300, 900, 0, 0.35, 0.2, 0, 'square'); hint('Rájött! Tűnj el a szeme elől!', 2500); }
  if (S.chase) {
    if (S.see) S.spot = [P.x, P.y];
    if (S.see && (d < 0.8 || (d < 1.7 && !S.path.length && S.re < 0.3))) return endHide(false);   // reaches up onto furniture
    S.re = (S.re || 0) - dt; if (S.re < 0) { S.re = 0.35; sendTo(...S.spot); }
    if (!S.see && !S.path.length) { S.lost = (S.lost || 0) + dt; S.yaw += dt * 2.4; if (S.lost > 2.6 || G.sus < 0.4) { S.chase = false; S.lost = 0; G.sus = Math.min(G.sus, 0.4); mark(''); decide(); } } else S.lost = 0;
  } else if (S.wait > 0) {
    S.wait -= dt;
    if (S.goal) face(S.spot[0] - S.x, S.spot[1] - S.y, dt); else S.yaw += Math.sin(G.t * 1.7) * dt * 1.3;
    if (S.wait <= 0) {
      if (S.goal?.who && Math.hypot(P.x - S.spot[0], P.y - S.spot[1]) < 0.35 && d < 1.75) return endHide(false);
      if (S.goal && !S.goal.who) { S.goal.wob = 1; tone(240, 200, 0, 0.12, heard(S.x, S.y).vol); }
      decide();
    }
  } else if (!S.path.length) S.wait = S.goal ? 1.7 : 1.5;
  walk(dt, S.chase ? 1.85 : 1.15);
}
function face(dx, dy, dt) { const a = Math.atan2(-dx, dy); S.yaw += Math.atan2(Math.sin(a - S.yaw), Math.cos(a - S.yaw)) * Math.min(1, dt * 7); }
function walk(dt, speed) {
  let go = speed * dt, moved = false;
  while (go > 0 && S.path.length) {
    const [x, y] = S.path[0], dx = x - S.x, dy = y - S.y, d = Math.hypot(dx, dy);
    if (d <= go) { S.x = x; S.y = y; S.path.shift(); go -= d; } else { S.x += dx / d * go; S.y += dy / d * go; go = 0; face(dx, dy, dt); }
    moved = true;
  }
  S.z += (support(S.x, S.y, S.z, 0.2) - S.z) * Math.min(1, dt * 14);
  pose(S, dt, moved, speed);
}
function pose(S, dt, moved, speed) {       // legs, arms and steps of a figure
  const k0 = Math.floor(S.step / Math.PI); if (moved) S.step += dt * speed * 6; const a = moved ? Math.sin(S.step) * 0.6 : 0;
  if (moved && Math.floor(S.step / Math.PI) !== k0) { const h = heard(S.x, S.y); tone(95, 60, 0, 0.09, h.vol * 1.1, h.pan); }
  S.legL.rotation.x = a; S.legR.rotation.x = -a; S.armL.rotation.x = -a; S.armR.rotation.x = S.goal && S.wait > 0 ? -1.2 : a;
  S.head.rotation.x = S.goal && S.wait > 0 ? 0.35 : 0;
  S.obj.position.set(S.x, S.z + Math.abs(a) * 0.02, -S.y); S.obj.rotation.y = S.yaw + Math.PI;
}

// ---------- rounds ----------
const G = { t: 0, left: 0, phase: '', sus: 0, stir: 0, level: 1, night: false, players: 0, turn: 0, seeker: 0, score: [] };
let me = null;
const az = n => (/^[aáeéiíoóöőuúüű]/i.test(n) ? 'az ' : 'a ') + n;
const who = i => `${i + 1}. játékos`;
function card(title, text, buttons, solid = false, form = []) {
  hooks.on = true; mode.play = false; G.phase = 'card'; Object.assign(hooks, { move: null, view: null, tap: null, key: null, jumped: null, landed: null }); $('pick').hidden = true; $('side').style.visibility = '';
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').hidden = true; $('start').hidden = false; $('start').className = solid ? 'solid' : ''; $('go').hidden = true;
  $('title').textContent = title; $('how').textContent = text; $('form').replaceChildren(...form);
  $('menu').replaceChildren(...buttons.map(([label, fn, quiet, on]) => { const b = document.createElement('button'); b.textContent = label; if (quiet) b.className = 'quiet'; if (on !== undefined) b.setAttribute('aria-pressed', on); b.onclick = () => { wake(); fn(); }; return b; }));
}
function menu() {
  if (G.online) online.leave();
  clearExtras(); me = null; if (mode.map) setMap(false); if (mode.tiny) $('bTiny').click(); setDark(false); S.obj.visible = false; $('game').hidden = true;
  Object.assign(P, { x: 2, y: -3, z: -1.62, yaw: 0, pitch: 0.1 });
  card('Bújócska a felső szinten', 'Aki bújik, tárggyá változik, és bútorokra is felugorhat. Aki keres, annak ki kell szúrnia, melyik szék, kuka vagy hátizsák nem oda való.', [
    ...(online.open ? [['Külön telefonokon', () => online.open()]] : []), ['Én keresek', () => { G.level = 1; soloSeek(); }], ['Én bújok', soloHide], ['Többen, egy telefonon', crowd],
    [G.night ? 'Sötétben keresünk: igen' : 'Sötétben keresünk: nem', () => { G.night = !G.night; menu(); }, true, G.night]]);
  $('go').hidden = false; hooks.on = false;
}
function start() {                         // common reset before the hiders are placed
  clearExtras(); me = null; S.obj.visible = false; for (const d of doors) d.want = 1;
}
function hud(phase, secs) {
  G.phase = phase; G.left = secs; hooks.on = true; mode.play = true; mode.intro = false;
  $('start').hidden = true; $('hud').hidden = $('game').hidden = $('dot').hidden = false; $('tools').hidden = $('labels').hidden = $('act').hidden = true;
  $('clock').textContent = secs; $('side').hidden = phase !== 'hide'; $('sus').hidden = phase !== 'survive'; hint('');
}
const hidden = () => extras.filter(t => t.who && !t.found);
const goal = () => { $('goal').textContent = G.phase === 'seek' ? `Még ${hidden().length} bújik` : G.phase === 'hide' ? 'Bújj el!' : 'Maradj rejtve!'; };

function seek(secs) {                      // first person, from the bottom of the stairs
  setDark(G.night); me = null; climb(); hud('seek', secs); mode.intro = true; $('dot').hidden = true; goal();
  for (const t of hidden()) t.next = rnd(9, 16);
  Object.assign(hooks, { move: null, view: null, key: null, jumped: null, landed: () => tone(110, 65, 0, 0.09, 0.14), tap: tag, arrived: () => hint(touch ? 'Koppints arra a tárgyra, amelyik gyanús! Nézz fel a bútorokra is.' : 'Célozz a ponttal, és kattints a gyanús tárgyra! Szóköz: ugrás · E: ajtó', 5000) });
}
function tag(nx, ny) {
  ray.setFromCamera({ x: nx, y: ny }, cam); ray.far = REACH;
  const hit = ray.intersectObjects([...things.filter(t => !t.found).map(t => t.body || t.obj), ...cover, ...ceilings], true)[0]; if (!hit) return false;
  let o = hit.object, t; while (o && !(t = things.find(q => q.obj === o))) o = o.parent;
  if (!t || mode.intro) return false;
  if (G.online) { online.tag(t); return true; }
  if (t.who) {
    t.found = true; t.eyes.visible = true; t.pop = 1.2; chime(); goal(); hint(`Megvan! ${t.who}: ${t.kind.name}`, 3000);
    if (t.solid) { solids.splice(solids.indexOf(t.solid), 1); t.solid = null; }
    if (!hidden().length) { G.phase = 'won'; setTimeout(() => G.phase === 'won' && endSeek(), 1500); }
  } else { t.wob = 1; G.left = Math.max(0.5, G.left - WRONG_S); buzz(); hint(`Ez tényleg csak egy ${t.kind.name}. −${WRONG_S} mp`, 2200); $('clock').animate?.([{ color: '#ff5a3c' }, { color: '#fff6e6' }], 700); }
  return true;
}
function joinSeek() {                      // a found hider goes on as a seeker
  const [x, y] = at(near(P.x, P.y)); scene.remove(me.obj); things.splice(things.indexOf(me), 1); extras.splice(extras.indexOf(me), 1); me = null; turning = 0;
  $('pick').hidden = $('side').hidden = true; Object.assign(body, { r: 0.2, h: 1.6 }); Object.assign(P, { x, y, z: 0, vx: 0, vy: 0, vz: 0, pitch: 0, ground: true, seen: 0 });
  Object.assign(hooks, { move: null, view: null, key: null, jumped: null, tap: tag });
}
function soloSeek() {
  start(); G.solo = true; const n = Math.min(7, 2 + G.level), rooms = [...ROUND].filter(r => r !== 'Folyosó').sort(() => Math.random() - 0.5);
  for (let i = 0; i < n; i++) place('Bújó', [rooms[i % rooms.length]]) || place('Bújó');
  for (let i = 0; i < 8; i++) place();
  seek(SEEK_S);
}
function endSeek() {
  const left = hidden(), all = extras.filter(t => t.who), used = Math.round(SEEK_S - G.left);
  if (!G.solo) return endCrowd(left);
  const lost = left.map(t => `${t.kind.name} (${NAMES[roomOf(t.x, t.y)]})`).join(', ');
  if (left.length) card('Lejárt az idő', `${all.length} bújóból ${all.length - left.length} lett meg. Rejtve maradt: ${lost}.`, [['Újra', soloSeek], ['Menü', menu, true]]);
  else { G.level++; card('Mind megvan!', `${all.length} bújó, ${used} másodperc. A következő körben ${Math.min(7, 2 + G.level)} bújik.`, [['Következő kör', soloSeek], ['Menü', menu, true]]); }
}

function hide(name, secs, solo) {          // third person, you are the object
  setDark(false); Object.assign(P, { x: 2, y: 1.4, z: 0, yaw: 0, pitch: -0.3, eye: 1.6, vx: 0, vy: 0, vz: 0, ground: true, seen: 0 });
  me = make(pick(KINDS.filter(k => k.r < 0.3)), P.x, P.y, 0, name); wear(); hud('hide', secs); goal(); shapeButton(); $('c').focus();
  Object.assign(hooks, { move: steer, view: behind, tap: become, jumped: () => { me.wob = 0.5; tone(260, 620, 0, 0.16, 0.12); }, landed: () => { me.land = 1; tone(120, 70, 0, 0.1, 0.16); },
    key: c => { if (c === 'KeyE') { if (near1) turnInto(near1); } else if (c === 'KeyQ') choose($('pick').hidden); else if (c === 'KeyR') spin(Math.PI / 6); else if (c === 'Enter') { if (G.phase === 'hide') $('bDone').click(); } else return false; return true; } });
  hint((touch ? 'Koppints egy tárgyra, vagy nyisd meg az Átváltozást. Ugrással bútorokra is feljutsz.' : 'Q: átváltozás · E: olyan leszel, mint amire célzol · R vagy görgő: forgatás · szóköz: ugrás · Enter: kész') + (solo ? ' Olyan légy, ami illik a szobába!' : ''), 9000);
}
const wear = () => { body.r = Math.min(0.3, me.kind.r * 0.85); body.h = me.kind.h; };
let near1 = null;
function pointed(nx, ny, far) {
  ray.setFromCamera({ x: nx, y: ny }, cam); ray.far = far;
  let o = ray.intersectObjects([...things.filter(t => t !== me).map(t => t.obj), ...cover], true)[0]?.object, t;
  while (o && !(t = things.find(q => q.obj === o))) o = o.parent;
  return t;
}
function shapeButton() {                   // with a mouse: the object aimed at, else the closest one
  if (touch) return ($('bShape').hidden = true);
  let bd = 1.9; near1 = pointed(0, 0, 7)?.kind; if (near1 === me.kind) near1 = null;
  if (!near1) for (const t of things) if (t !== me && t.kind !== me.kind) { const d = Math.hypot(t.x - P.x, t.y - P.y) - t.r * 0.5; if (d < bd) { bd = d; near1 = t.kind; } }
  $('bShape').hidden = !near1; if (near1) $('bShape').textContent = 'E: ' + near1.name;
}
function turnInto(kind) {
  if (kind === me.kind) return;
  const r = Math.min(0.3, kind.r * 0.85), { x, y } = P; collide(r, P.z, kind.h); const off = Math.hypot(P.x - x, P.y - y);
  if (off > 0.3 || !fits(P.x, P.y, r, P.z, kind.h) || roof(P.x, P.y, P.z, r) < kind.h) { P.x = x; P.y = y; buzz(); return hint(`Itt nem fér el ${az(kind.name)}.`, 1800); }
  dress(me, kind); wear(); me.grow = 1; G.stir = 0.6; puff(); tone(400, 900, 0, 0.18, 0.15, 0, 'triangle'); hint(`Most ${kind.name} vagy.`, 1500);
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
  me.x = P.x; me.y = P.y; me.z = P.z; me.obj.position.set(P.x, P.seen + Math.abs(Math.sin(me.hop)) * 0.035, -P.y); me.eyes.visible = G.stir > 0;
  me.shade.position.y = support(P.x, P.y, P.z) - me.obj.position.y + 0.012;
  me.grow = Math.max(0, (me.grow || 0) - dt * 3.2); me.land = Math.max(0, (me.land || 0) - dt * 5);
  const g = 1 - me.grow, up = g < 1 ? 1 + Math.sin(g * 9.4) * 0.35 * me.grow - 0.7 * me.grow ** 3 : 1, flat = Math.sin(me.land * Math.PI) * 0.16 - Math.max(0, P.vz) * 0.025;
  me.body.scale.set(up * (1 + flat * 0.5), up * (1 - flat), up * (1 + flat * 0.5));   // squash and stretch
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
addEventListener('wheel', e => { if (me && mode.play && $('pick').hidden) spin(Math.sign(e.deltaY) * Math.PI / 12); }, { passive: true });
$('bDone').onclick = () => {
  if (G.online) return online.done();
  if (blocksWay([...extras.filter(t => t !== me && t.solid), { x: P.x, y: P.y, z: P.z, r: me.r }])) return hint('Itt elállod az utat. Menj arrébb!', 2500);
  hidingOver();
};
$('bQuit').onclick = $('bMenu').onclick = menu;
function hidingOver() {
  settle();
  if (G.solo) {
    hud('survive', SURVIVE_S); goal(); $('side').hidden = false; $('bDone').hidden = true; G.sus = 0; G.stir = 0;
    Object.assign(S, { x: 2, y: -3, z: -1.62, yaw: 0, path: [[2, 0.5]], wait: 0, goal: null, last: null, chase: false, lost: 0, checks: 2, left: [], see: false }); mark(''); S.obj.visible = true;
    hint('Jön fel a lépcsőn! Ha néz, ne mozdulj, mert kinyílik a szemed.', 5000);
  } else {
    if (!blocksWay([...extras.filter(t => t.solid || t === me)])) block(me);   // never let a hider seal a room
    me = null; G.turn++; nextHider();
  }
}
function soloHide() {
  start(); G.solo = true; for (let i = 0; i < 8; i++) place();
  $('bDone').hidden = false; hide('Te', HIDE_S, true);
}
function endHide(won) {
  const s = Math.round(SURVIVE_S - G.left); if (won) chime(); else buzz();
  card(won ? 'Megúsztad!' : 'Megtalált!', won ? `${SURVIVE_S} másodpercig nem jött rá, hogy te vagy ${az(me.kind.name)}.` : `${s} másodpercig bírtad. Te voltál ${az(me.kind.name)}, itt: ${NAMES[roomOf(P.x, P.y)]}.`, [['Újra elbújok', soloHide], ['Menü', menu, true]]);
}

function crowd() {
  card('Hányan játszotok?', 'Egy telefon elég, körbeadjátok. Mindig egy keres, a többiek bújnak.', [2, 3, 4].map(n => [`${n} játékos`, () => { Object.assign(G, { players: n, seeker: n - 1, score: Array(n).fill(0) }); crowdRound(); }]).concat([['Vissza', menu, true]]));
}
function crowdRound() { start(); G.solo = false; G.turn = 0; for (let i = 0; i < 8; i++) place(); nextHider(); }
function nextHider() {
  const order = [...Array(G.players).keys()].filter(i => i !== G.seeker);
  if (G.turn < order.length) { const i = order[G.turn]; return card(`${who(i)} bújik`, `Add oda neki a telefont. A többiek ne nézzék! ${HIDE_S} másodperce lesz.`, [['Nálam van, kezdem', () => { $('bDone').hidden = false; hide(who(i), HIDE_S); me.n = i; }]], true); }
  card(`${who(G.seeker)} keres`, `Mindenki elbújt. Add oda neki a telefont. ${SEEK_S} másodperce lesz, minden téves tipp ${WRONG_S} másodpercbe kerül.`, [['Nálam van, keresek', () => seek(SEEK_S)]], true);
}
function endCrowd(left) {
  const all = extras.filter(t => t.who); G.score[G.seeker] += all.length - left.length; for (const t of left) G.score[t.n]++;
  const table = G.score.map((s, i) => `${who(i)}: ${s} pont`).join(', '), next = (G.seeker + 1) % G.players;
  card(left.length ? (left.length === all.length ? 'Senkit sem talált meg' : 'Volt, aki rejtve maradt') : 'Mindenki megvan!', `${left.map(t => `${t.who} ${t.kind.name} volt (${NAMES[roomOf(t.x, t.y)]}). `).join('')}${table}.`, [[`Új kör, ${who(next)} keres`, () => { G.seeker = next; crowdRound(); }], ['Menü', menu, true]]);
}

hooks.trapped = () => {                    // wedged into a gap under the roof? try every way out, else lift to open floor
  if (mode.tiny || P.z < -0.05) return;
  const was = { ...P }, { jumped, landed } = hooks; let out = false; hooks.jumped = hooks.landed = null;
  for (let d = 0; d < 8 && !out; d++) {
    Object.assign(P, was); const a = P.yaw + Math.PI + d * 0.785;
    for (let i = 0; i < 40 && !out; i++) { if (i % 12 === 0) jump(); move(-Math.sin(a) * 2.1, Math.cos(a) * 2.1, 0.04); out = Math.hypot(P.x - was.x, P.y - was.y) > 0.5; }
  }
  Object.assign(P, was); Object.assign(hooks, { jumped, landed }); if (out) return;
  let best, bd = 1e9; for (const k of free) { const [x, y] = at(k), d = Math.hypot(x - P.x, y - P.y); if (d > 0.45 && d < bd && headroom(x, y, 0) > body.h && fits(x, y, body.r, 0, body.h)) { bd = d; best = [x, y]; } }
  if (best) { Object.assign(P, { x: best[0], y: best[1], z: 0, vx: 0, vy: 0, vz: 0, ground: true, seen: 0 }); hint('Kihúztalak a résből.', 1800); }
};
hooks.light = k => { amb.value.copy(AMB).multiplyScalar(k); for (const [m, c] of paints) m.color.copy(c).multiplyScalar(0.12 + 0.88 * k); };
hooks.tick = dt => {
  for (const p of puffs) if (p.life > 0) { p.life -= dt * 2.2; const k = 1 - p.life; p.position.x += p.dir[0] * dt * 0.9; p.position.z += p.dir[1] * dt * 0.9; p.scale.setScalar(0.25 + k * 0.45); p.material.opacity = Math.max(0, p.life); if (p.life <= 0) scene.remove(p); }
  if (G.online) online.tick(dt);
  if (!hooks.on || mode.map) return;
  G.t += dt;
  for (const t of things) {                // wobble of giggling, poked and found objects
    if (!(t.wob > 0 || t.pop > 0)) continue;
    const o = t.body || t.obj;
    if (t.real) { t.wob = Math.max(0, t.wob - dt * 2); t.y0 ??= o.position.y; o.position.y = t.y0 + Math.abs(Math.sin(t.wob * 12)) * 0.02 * t.wob; continue; }
    t.wob = Math.max(0, (t.wob || 0) - dt * 1.6); o.rotation.z = Math.sin(t.wob * 26) * 0.07 * t.wob;
    if (t.pop > 0) { t.pop -= dt; t.obj.scale.setScalar(1 + Math.sin(Math.max(0, t.pop) * 9) * 0.12 * t.pop); }
    if (t !== me && !t.found) t.eyes.visible = t.wob > 0.35 && !!t.who;
  }
  if (G.phase === 'card' || G.phase === 'won' || mode.intro) return;
  if (!G.online) G.left -= dt; $('clock').textContent = Math.max(0, Math.ceil(G.left));
  if (G.online) { if (me) shapeButton(); return; }
  if (G.phase === 'hide') { shapeButton(); if (G.left <= 0) hidingOver(); }
  else if (G.phase === 'seek') {
    for (const t of hidden()) if ((t.next -= dt) < 0) { t.next = rnd(11, 18); giggle(t); }
    if (G.left <= 0) endSeek();
  } else if (G.phase === 'survive') {
    shapeButton(); seekerTick(dt); if (G.phase !== 'survive') return;
    $('sus').firstElementChild.style.width = G.sus * 100 + '%'; $('sus').className = G.sus > 0.6 ? 'hot' : '';
    if (G.left <= 0) endHide(true);
  }
};

export const playable = ready.then(() => {
  if (!mode.play && $('go').disabled) return;       // the model did not load
  cover = [...solids.filter(s => !doors.some(d => d.node === s.node)).map(s => s.node)];
  const kinds = new Set(KINDS.flatMap(k => k.nodes));
  measure(); cover = cover.filter(o => !kinds.has(o.name)).concat(house.children.filter(o => o.name.endsWith('_Walls')), doors.map(d => d.node));
  survey(); buildSeeker(S); portraits(); if (!mode.play) menu();
  Object.assign(window.__game, { G, S, KINDS, body, turnInto, choose, placeUp, fits, things, free, tag, card, menu, route, place, blocksWay, me: () => me, hidden, headroom, roomOf, cover, soloHide, crowd, online });
  return true;
});
export { G, KINDS, NAMES, me, things, extras, gates, at, near, roomOf, place, make, dress, block, start, card, menu, hud, hide, seek, joinSeek, buildSeeker, pose, puff, giggle, chime, buzz, wake, az };
