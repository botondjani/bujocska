import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Plan coordinates: x = east, y = north (metres), z = up. Three.js: (x, z, -y).
const $ = id => document.getElementById(id);
const LM_SCALE = 4;                       // light maps store value / 4
const GLB_BYTES = 9745336;
const ROOMS = [                           // [id, name, x0, x1, y0, y1, probe height]
  ['Stairs', 'Lépcső', 1.36, 2.66, -3.6, 0, 0.6],
  ['Hall', 'Nagy közös tér', 0, 4.5, 0, 5.1, 1.5],
  ['Hall', 'Folyosó', -1.36, 0, 0, 1.26, 1.5],
  ['RoomA', 'Kétágyas szoba', 4.5, 8.9, -0.1, 5.1, 1.4],
  ['RoomB', 'Dobos szoba', 2.66, 5.6, -3.6, 0, 1.4],
  ['RoomC', 'Türkiz szoba', -3.75, 0, 1.26, 5.1, 1.4],
  ['RoomD', 'Zöld szoba', -3.75, -1.36, -3.5, 1.26, 1.4],
  ['Bath', 'Fürdő', -1.36, 1.36, -3.5, 0, 1.4],
];
const roomAt = (x, y) => ROOMS.find(r => x >= r[2] && x <= r[3] && y >= r[4] && y <= r[5]);
// The game (game.js) fills these in while a round is on.
export const hooks = { on: false, move: null, tick: null, view: null, tap: null, key: null, light: null, arrived: null, jumped: null, landed: null, door: null, creak: null, push: null, pad: null, fast: 1 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio, 2);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b1420');
const cam = new THREE.PerspectiveCamera(70, 1, 0.03, 60);
cam.rotation.order = 'YXZ';
scene.add(cam);
const torch = new THREE.SpotLight('#ffe9c4', 0, 14, 0.5, 0.55, 1.4);
torch.position.set(0.12, -0.12, 0);
torch.target.position.set(0, -0.05, -3);
torch.castShadow = true;
torch.shadow.mapSize.set(1024, 1024);
torch.shadow.camera.near = 0.1;
torch.shadow.bias = -0.002;
torch.shadow.normalBias = 0.02;
cam.add(torch, torch.target);

// ---------- model ----------
let walls = [], closets = [], doors = [], solids = [], ceilings = [], hideInMap = [];
const lit = [], glow = [], shiny = [];
const cubes = {};

// Furniture height map (height.png, 4 cm cells): top = where one can stand, low = free height underneath.
const MAP = { x0: -3.8, y0: -3.6, c: 0.04, w: 0, h: 0, top: null, low: null };
async function loadHeights() {
  const img = await createImageBitmap(new Blob([await bytes('height.png')], { type: 'image/png' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = MAP.w = img.width; c.height = MAP.h = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data, n = img.width * img.height;
  MAP.top = new Float32Array(n); MAP.low = new Float32Array(n);
  for (let i = 0; i < n; i++) { MAP.top[i] = d[i * 4] / 100; MAP.low[i] = d[i * 4 + 1] === 255 ? 9 : d[i * 4 + 1] / 100; }
}

// The house files are encrypted (AES-GCM); the key travels only in the link, after the #.
const link = new URLSearchParams(location.hash.slice(1));
const saved = (() => { try { return localStorage.getItem('kulcs'); } catch { return null; } })();
export const KEY = link.get('k') || saved || '';
addEventListener('hashchange', () => location.reload());
let secret;
async function bytes(url, total, onProgress) {
  const res = await fetch(url + '.enc' + (url === 'height.png' ? '?v=5' : ''));
  if (!res.ok) throw new Error(url + ' ' + res.status);
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; onProgress?.(Math.min(1, n / total));
  }
  const buf = await new Blob(parts).arrayBuffer();
  secret ||= crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY)).then(h => crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['decrypt']));
  try { return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, await secret, buf.slice(12)); } catch { throw new Error('kulcs'); }
}
function askKey(wrong) {                   // no key, or a wrong one
  $('bar').hidden = $('go').hidden = true; $('title').textContent = 'Zárt ház'; $('how').textContent = (wrong ? 'Ez a kulcs nem jó. ' : '') + 'Nyisd meg a meghívó linket, vagy illeszd be ide.';
  const i = document.createElement('input'), b = document.createElement('button'); i.setAttribute('aria-label', 'Meghívó link'); i.placeholder = 'Meghívó link'; b.textContent = 'Belépek';
  b.onclick = () => { const k = new URLSearchParams(i.value.split('#')[1] || 'k=' + i.value.trim()); if (k.get('k')) { location.hash = k; location.reload(); } };
  $('form').replaceChildren(i); $('menu').replaceChildren(b);
}

function convert(src, room, lm) {          // GLB material -> cheap baked-light material
  const base = { map: src.map, vertexColors: true, name: src.name };
  const kind = src.name;
  if (kind === 'leaf' || kind === 'emit') {
    const m = new THREE.MeshBasicMaterial({ ...base, side: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide });
    m.color.setScalar(kind === 'emit' ? 1.5 : 1.15); glow.push([m, m.color.r]); return m;
  }
  if (kind === 'glass') {
    const m = new THREE.MeshBasicMaterial({ color: '#0a1220', envMap: cubes[room].texture, reflectivity: 0.42, combine: THREE.MixOperation });
    shiny.push([m, 0.42]); return m;
  }
  if (kind === 'showerglass') {
    const m = new THREE.MeshBasicMaterial({ color: '#b9d2d6', transparent: true, opacity: 0.16, depthWrite: false });
    glow.push([m, 1]); return m;
  }
  const refl = { gloss: 0.1, metal: 0.55, mirror: 0.95, bathfloor: 0.05, tile: 0.05, bluetile: 0.08, geo: 0.05 }[kind];
  const m = new THREE.MeshLambertMaterial({ ...base, lightMap: lm, lightMapIntensity: Math.PI * LM_SCALE });
  if (refl) { m.envMap = cubes[room].texture; m.reflectivity = refl; m.combine = refl > 0.3 ? THREE.MixOperation : THREE.AddOperation; shiny.push([m, refl]); }
  lit.push(m); return m;
}

async function load() {
  const ids = [...new Set(ROOMS.map(r => r[0]))], maps = {};
  const tl = new THREE.TextureLoader();
  let glbPart = 0, lmPart = 0;
  const show = () => { const p = Math.round((glbPart * 0.8 + lmPart * 0.2) * 100); $('bar').firstElementChild.style.width = p + '%'; $('go').textContent = `Betöltés… ${p}%`; };
  await loadHeights();                     // small, so a wrong key shows at once
  try { localStorage.setItem('kulcs', KEY); } catch { /* private window: the link still works */ }
  const [buf] = await Promise.all([
    bytes('house.glb', GLB_BYTES, p => { glbPart = p; show(); }),
    ...ids.map(async id => {
      const src = URL.createObjectURL(new Blob([await bytes(`lm/${id}.jpg`)], { type: 'image/jpeg' })), t = await tl.loadAsync(src); URL.revokeObjectURL(src);
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1; t.anisotropy = 2;
      maps[id] = t; lmPart += 1 / ids.length; show();
    }),
  ]);
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  const root = gltf.scene;
  walls = JSON.parse(root.userData.walls || gltf.parser.json.scenes[0].extras.walls);
  closets = JSON.parse(gltf.parser.json.scenes[0].extras.closets);   // wardrobes one can climb into: i = inside, o = outside [x0,x1,y0,y1], z = [floor, lid, top]
  for (const id of ids) cubes[id] = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cache = new Map();
  let mirror;
  root.updateMatrixWorld(true);
  for (const node of [...root.children]) {
    const u = node.userData, name = node.name, room = u.room;
    const box = new THREE.Box3();
    node.traverse(o => {
      if (!o.isMesh) return;
      const key = room + '|' + o.material.name;
      if (!cache.has(key)) {
        if (o.material.map) o.material.map.anisotropy = 4;
        cache.set(key, convert(o.material, room, maps[room]));
      }
      o.material = cache.get(key);
      o.castShadow = o.receiveShadow = !/leaf|emit|glass/.test(o.material.name || 'glass');
      o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox);
    });
    if (name.endsWith('_Ceiling')) ceilings.push(node); if (name.endsWith('_Walls')) lintels.push(node);
    if (/_Ceiling|StringLights|Lamp$|_Lamp_|CeilingLamp|SkyPoster/.test(name) && !/Leather/.test(name)) hideInMap.push(node);
    if (!u.door && u.solid && box.max.y > 0.2) solids.push({ node, box, inv: new THREE.Matrix4() });
    if (u.door) {
      node.rotation.setFromQuaternion(node.quaternion, 'YXZ');   // keeps the hinge angle in .y beyond 90 degrees
      const open = node.rotation.y; const a = THREE.MathUtils.degToRad(u.door), shut = u.cab && !u.ajar;     // wardrobes start closed, a few stood ajar
      const d = { node, cab: u.cab, home: shut ? 0 : 1, open: shut ? open + a : open, closed: shut ? open : open - a, t: shut ? 0 : 1, want: shut ? 0 : 1, mid: box.getCenter(new THREE.Vector3()), low: box.min.y, high: box.max.y };
      doors.push(d); for (const c of closets) if (u.cab?.startsWith(c.n)) (c.doors ||= []).push(d);
    }
    if (u.door) solids.push({ node, box, door: doors.at(-1), inv: new THREE.Matrix4() });
    if (name === 'Bath_Mirror_Surface') mirror = node;
  }
  scene.add(root);
  for (const s of solids) s.inv.copy(s.node.matrixWorld).invert();
  if (mirror) mirror.visible = false;
  reflections(); renderer.domElement.addEventListener('webglcontextrestored', reflections);   // a phone may take the graphics away in the background
  if (mirror) {                            // the bathroom mirror is a real one
    const r = new Reflector(new THREE.PlaneGeometry(1.19, 0.94), { textureWidth: 512, textureHeight: 512, color: 0xb9bdbd });
    r.position.set(-1.2855, 1.595, 1.38); r.rotation.y = Math.PI / 2; r.name = 'Tükör'; scene.add(r); hideInMap.push(r);
  }
}

function reflections() {                   // one snapshot per room
  const strengths = shiny.map(q => q[0].reflectivity), tone = renderer.toneMapping;
  shiny.forEach(q => (q[0].reflectivity = 0)); renderer.toneMapping = THREE.NoToneMapping;
  for (const id in cubes) {
    const [, , x0, x1, y0, y1, h] = ROOMS.find(q => q[0] === id), cc = new THREE.CubeCamera(0.05, 30, cubes[id]);
    cc.position.set((x0 + x1) / 2, h, -(y0 + y1) / 2); scene.add(cc); cc.update(renderer, scene); scene.remove(cc);
  }
  shiny.forEach((q, i) => (q[0].reflectivity = strengths[i])); renderer.toneMapping = tone;
}

// ---------- player ----------
const P = { x: 2.0, y: -3.0, z: -1.62, yaw: 0, pitch: 0.1, eye: 1.6, bob: 0, vx: 0, vy: 0, vz: 0, ground: true, air: 0, jump: 0, seen: -1.62, ax: 0, ay: 0, held: 0 };
const body = { r: 0.2, h: 1.6 };             // the game swaps this for the shape of the object
const mode = { play: false, intro: false, map: false, dark: false, tiny: false };
const ray = new THREE.Raycaster(), v3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const floorZ = (x, y) => {
  if (y >= 0 || x < 1.42 || x > 2.6) return 0;
  if (mode.tiny) return -0.18 * Math.min(9, Math.ceil(-y / 0.28));
  return Math.max(-1.62, y / 0.28 * 0.18);
};
const GRAVITY = 12, size = () => mode.tiny ? { r: 0.03, h: 0.05, step: 0.02, jump: 3.4 } : { ...body, step: 0.12, jump: 4.8 };
function headroom(x, y, z) {               // from height z up to the ceiling
  const from = Math.min(z, 0) + 0.2; ray.set(v3.set(x, from, -y), UP); ray.far = 5;
  const h = ray.intersectObjects(ceilings, true)[0];
  return (h ? from + h.distance : 2.65) - z;
}
function cells(x, y, rad, fn) {
  const { x0, y0, c, w, h } = MAP, i1 = Math.min(w - 1, Math.floor((x + rad - x0) / c)), j1 = Math.min(h - 1, Math.floor((y + rad - y0) / c));
  for (let j = Math.max(0, Math.floor((y - rad - y0) / c)); j <= j1; j++) for (let i = Math.max(0, Math.floor((x - rad - x0) / c)); i <= i1; i++) {
    const cx = Math.max(x0 + i * c, Math.min(x, x0 + (i + 1) * c)), cy = Math.max(y0 + j * c, Math.min(y, y0 + (j + 1) * c));
    if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) fn(j * w + i, x0 + i * c, y0 + j * c);
  }
}
const over = (r, x, y, m = 0) => x > r[0] - m && x < r[1] + m && y > r[2] - m && y < r[3] + m;
const closetAt = (x, y) => closets.find(c => over(c.i, x, y, 0.06));
export const self = { not: null };          // a thing being pushed must not bump into itself
function support(x, y, z, rad = size().r) { // height of what is under the feet
  const step = size().step; let s = floorZ(x, y);
  cells(x, y, rad * 0.6, k => { const t = MAP.top[k]; if (t > s && t <= z + step) s = t; });
  for (const { dyn: t } of solids) if (t && t !== self.not && t.z + t.flat <= z + step && Math.hypot(t.x - x, t.y - y) < t.foot + rad * 0.5) s = Math.max(s, t.z + t.flat);
  for (const c of closets) if (c.z[2] <= z + step && over(c.o, x, y, rad * 0.5)) s = Math.max(s, c.z[2]);
  return s;
}
function roof(x, y, z, rad = size().r) {   // free height above z: ceiling or the underside of a table
  const step = size().step; let top = z + headroom(x, y, z);
  cells(x, y, rad, k => { if (MAP.top[k] > z + step && MAP.low[k] > z + 0.01) top = Math.min(top, MAP.low[k]); });
  for (const c of closets) if (c.z[1] > z + 0.01 && over(c.o, x, y)) top = Math.min(top, c.z[1]);
  return top - z;
}
function pushOut(x0, x1, y0, y1, rad) {
  const cx = Math.max(x0, Math.min(P.x, x1)), cy = Math.max(y0, Math.min(P.y, y1)), dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy);
  if (d >= rad) return;
  if (d > 1e-6) { P.x += dx / d * (rad - d); P.y += dy / d * (rad - d); }
  else { const a = [P.x - x0, x1 - P.x, P.y - y0, y1 - P.y], i = a.indexOf(Math.min(...a)); if (i < 2) P.x = i ? x1 + rad : x0 - rad; else P.y = i > 2 ? y1 + rad : y0 - rad; }
}
function collide(rad, z = P.z, h = size().h) {
  const step = size().step, c = MAP.c;
  for (let k = 0; k < 4; k++) {
    for (const [x0, x1, y0, y1] of walls) pushOut(x0, x1, y0, y1, rad);
    let near = 1e9, nx, ny;                // the closest cell first: no snagging along straight edges
    cells(P.x, P.y, rad, (n, x, y) => { if (MAP.top[n] <= z + step || MAP.low[n] >= z + h - 0.02) return; const d = Math.hypot(P.x - Math.max(x, Math.min(P.x, x + c)), P.y - Math.max(y, Math.min(P.y, y + c))) + Math.hypot(P.x - x - c / 2, P.y - y - c / 2) * 1e-3; if (d < near) { near = d; nx = x; ny = y; } });
    if (near < 1e9) pushOut(nx, nx + c, ny, ny + c, rad);
    for (const q of closets) if ((h > 1.5 || z + h - 0.02 > q.z[1]) && z + step < q.z[2]) pushOut(...q.o, rad);   // people and tall objects stay out
    for (const s of solids) {
      if (s.dyn) {
        const t = s.dyn; if (t === self.not) continue; const R = t.foot + rad, dx = P.x - t.x, dy = P.y - t.y, d = Math.hypot(dx, dy) || 1e-3;
        if (d < R && t.z + t.flat > z + step && t.z < z + h) { P.x = t.x + dx / d * R; P.y = t.y + dy / d * R; }
        continue;
      }
      if (!s.door) continue;
      if (z + step > s.node.position.y + s.door.high || z + h < s.node.position.y + s.door.low) continue;
      const b = s.box; v3.set(P.x, s.node.position.y, -P.y).applyMatrix4(s.inv);
      const cx = Math.max(b.min.x, Math.min(v3.x, b.max.x)), cz = Math.max(b.min.z, Math.min(v3.z, b.max.z));
      let dx = v3.x - cx, dz = v3.z - cz, d = Math.hypot(dx, dz);
      if (d >= rad) continue;
      if (d < 1e-6) { const a = [v3.x - b.min.x, b.max.x - v3.x, v3.z - b.min.z, b.max.z - v3.z], i = a.indexOf(Math.min(...a)); v3.x += [-1, 1, 0, 0][i] * (a[i] + rad); v3.z += [0, 0, -1, 1][i] * (a[i] + rad); }
      else { v3.x += dx / d * (rad - d); v3.z += dz / d * (rad - d); }
      v3.applyMatrix4(s.node.matrixWorld); P.x = v3.x; P.y = -v3.z;
    }
  }
}
function lean(rad, share) {                // walking into something loose moves it
  const { step, h } = size();
  for (const { dyn: t } of solids) {
    if (!t) continue; const R = t.foot + rad, dx = t.x - P.x, dy = t.y - P.y, d = Math.hypot(dx, dy) || 1e-3;
    if (d < R && t.z + t.flat > P.z + step && t.z < P.z + h) hooks.push(t, dx / d * (R - d) * share, dy / d * (R - d) * share);
  }
}
function buried(x, y, z, h) {              // is this point inside furniture?
  const { x0, y0, c, w } = MAP, k = Math.floor((y - y0) / c) * w + Math.floor((x - x0) / c); return MAP.top[k] > z + size().step && MAP.low[k] < z + h - 0.02;
}
const lintels = [];                        // the walls themselves: above the doors only they are in the way
function above(x, y, r, h) {               // too high for a doorway
  if (P.z + h < 1.95) return false; const dx = P.x - x, dy = P.y - y, d = Math.hypot(dx, dy); if (d < 1e-5) return false;
  ray.set(v3.set(x, P.z + h - 0.04, -y), new THREE.Vector3(dx / d, 0, -dy / d)); ray.far = d + r; return ray.intersectObjects(lintels, true).length > 0;
}
const inWall = rad => walls.some(([x0, x1, y0, y1]) => Math.hypot(P.x - Math.max(x0, Math.min(P.x, x1)), P.y - Math.max(y0, Math.min(P.y, y1))) < rad);
function move(wx, wy, dt) {                // walk, slide along things, jump, land
  const b = size(), quick = Math.min(1, dt * (P.ground ? 13 : 6)); P.vx += (wx - P.vx) * quick; P.vy += (wy - P.vy) * quick;
  const n = Math.max(1, Math.ceil(Math.hypot(P.vx, P.vy) * dt / Math.min(0.07, b.r / 2))), low = hooks.move ? b.h : Math.min(b.h, 0.6);   // people duck, objects cannot
  let room = headroom(P.x, P.y, P.z);
  // pushing on without getting anywhere: the game may lift the player out of a gap
  if (Math.hypot(P.x - P.ax, P.y - P.ay) < 0.35) { if (wx || wy) P.held += dt; if (P.held > 2.5) { P.held = 0; hooks.trapped?.(); } } else { P.held = 0; P.ax = P.x; P.ay = P.y; }
  for (let i = 0; i < n; i++) {
    const x = P.x, y = P.y; P.x += P.vx * dt / n; P.y += P.vy * dt / n; if (hooks.push && !mode.tiny) lean(b.r, hooks.move ? 0.45 : 0.75); collide(b.r);
    if (Math.hypot(P.x - x, P.y - y) > 0.12 || inWall(b.r * 0.7)) { P.x = x; P.y = y; collide(b.r); if (inWall(b.r * 0.7) || Math.hypot(P.x - x, P.y - y) > 0.12) { P.x = x; P.y = y; } }   // never squeezed through a wall
    if ((buried(P.x, P.y, P.z, b.h) && !buried(x, y, P.z, b.h)) || above(x, y, b.r, b.h)) { P.x = x; P.y = y; }
    const now = headroom(P.x, P.y, P.z);
    if ((now < low && now < room) || floorZ(P.x, P.y) > P.z + b.step + 0.02) { P.x = x; P.y = y; } else room = now;
  }
  P.jump -= dt; P.air = P.ground ? 0 : P.air + dt;
  if (P.jump > 0 && P.air < 0.12 && P.vz <= 0) { P.vz = b.jump; P.ground = false; P.jump = 0; P.air = 1; hooks.jumped?.(); }
  const s = support(P.x, P.y, P.z);
  if (P.ground && P.z - s < (mode.tiny ? 0.03 : 0.16) && P.vz <= 0) { P.z = s; return; }   // small steps and the stairs
  P.vz -= GRAVITY * dt; P.z += P.vz * dt;
  const over = roof(P.x, P.y, P.z); if (P.vz > 0 && over < low) { P.vz = 0; P.z -= low - over; }
  const g = support(P.x, P.y, P.z + Math.max(0, -P.vz * dt)); P.ground = P.z <= g && P.vz <= 0;
  if (P.ground) { if (P.vz < -2) hooks.landed?.(); P.z = g; P.vz = 0; }
}
const jump = () => { P.jump = 0.14; };

// ---------- input ----------
const keys = {}, stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null };
const touch = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', touch);
addEventListener('keydown', e => {
  if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
  keys[e.code] = true;
  if (!mode.play) return;
  if (/Arrow|Space/.test(e.code)) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) return jump();
  if (hooks.key?.(e.code)) return;
  if (e.code === 'KeyE' || (hooks.on && e.code === 'KeyF')) useDoor(doorAhead());
  if (hooks.on) return;
  if (e.code === 'KeyM') $('bMap').click();
  if (e.code === 'KeyF') $('bDark').click();
  if (e.code === 'KeyT') $('bTiny').click();
});
addEventListener('keyup', e => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const canvas = $('c');
const turn = (dx, dy, s) => { P.yaw -= dx * s; P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - dy * s)); };
canvas.addEventListener('pointerdown', e => {
  if (!mode.play || mode.map) return;
  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement !== canvas) { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* drag to look instead */ } }
  } else if (e.clientX < innerWidth * 0.5 && stick.id === null) {
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, x: 0, y: 0 });
    $('stick').className = 'held'; $('stick').style.left = e.clientX + 'px'; $('stick').style.top = e.clientY + 'px';
    canvas.setPointerCapture(e.pointerId); return;
  }
  Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, fresh: e.pointerType === 'mouse' && document.pointerLockElement !== canvas });
  if (!document.pointerLockElement) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!mode.play || mode.map) return;
  if (document.pointerLockElement === canvas) return turn(e.movementX, e.movementY, 0.0022);
  if (e.pointerId === stick.id) {
    const dx = (e.clientX - stick.ox) / 46, dy = (e.clientY - stick.oy) / 46, far = Math.hypot(dx, dy), d = Math.max(1, far);
    stick.run = far > 1.7; const dead = far < 0.14 ? 0 : 1;   // pushed well past the rim: run
    stick.x = dx / d * dead; stick.y = dy / d * dead; $('stick').firstElementChild.style.transform = `translate(${dx / d * 40}px,${dy / d * 40}px)`;
    $('stick').classList.toggle('run', stick.run);
  } else if (e.pointerId === look.id) { turn(e.clientX - look.x, e.clientY - look.y, 0.0068); look.x = e.clientX; look.y = e.clientY; }
});
const lift = e => {
  const lock = document.pointerLockElement === canvas, side = e.pointerId === stick.id ? stick : e.pointerId === look.id ? look : null;
  if (!side) return;
  side.id = null;
  if (side === stick) { stick.x = stick.y = 0; stick.run = false; const s = $('stick'); s.className = s.style.left = s.style.top = s.firstElementChild.style.transform = ''; }
  if (e.type !== 'pointerup' || e.timeStamp - side.t > 300 || Math.hypot(e.clientX - side.sx, e.clientY - side.sy) > 10) return;
  if (lock && side.fresh) return;          // this click only captured the mouse
  const nx = lock ? 0 : e.clientX / innerWidth * 2 - 1, ny = lock ? 0 : 1 - e.clientY / innerHeight * 2;
  if (!hooks.tap?.(nx, ny)) useDoor(doorAt(nx, ny));
};
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);

function doorAt(nx, ny) {
  ray.setFromCamera({ x: nx, y: ny }, cam); ray.far = 2.6;
  const h = ray.intersectObjects(doors.map(d => d.node), true)[0];
  return h && doors.find(d => d.node === h.object || d.node === h.object.parent);
}
function doorAhead() {                     // the door looked at, else the nearest one in front (an object just needs to be near)
  const prop = !!hooks.move, hit = !prop && doorAt(0, 0); if (hit) return hit;
  let best, bd = prop ? 1.15 : 1.5;
  for (const d of doors) {
    v3.copy(d.mid).applyMatrix4(d.node.matrixWorld); const dx = v3.x - P.x, dy = -v3.z - P.y, r = Math.hypot(dx, dy) || 0.01;
    if (r < bd && (prop || (dx * -Math.sin(P.yaw) + dy * Math.cos(P.yaw)) / r > 0.35)) { best = d; bd = r; }
  }
  return best;
}
function setDoor(d, want) { if (d.want === want) return; d.want = want; hooks.creak?.(d); }
function useDoor(d) {                      // both wings of a wardrobe move together
  if (!d) return; const want = d.want ? 0 : 1;
  for (const q of doors) if (q === d || (d.cab && q.cab === d.cab)) { setDoor(q, want); hooks.door?.(doors.indexOf(q), want); }
}

// ---------- modes ----------
let dim = 1;                               // 1 = lamps on, 0 = off
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
export function setDark(on) { mode.dark = on; press('bDark', mode.dark); $('bDark').textContent = mode.dark ? 'Villany fel' : 'Villany le'; }
$('bDark').onclick = () => setDark(!mode.dark);
$('bTiny').onclick = () => {
  mode.tiny = !mode.tiny; press('bTiny', mode.tiny); $('bTiny').textContent = mode.tiny ? 'Emberméret' : 'Játékfigura-méret';
  if (mode.map) setMap(false);
};
$('bMap').onclick = () => setMap(!mode.map);
$('jump').addEventListener('pointerdown', e => { e.preventDefault(); jump(); });
$('act').onclick = () => { useDoor(doorAhead()); canvas.focus(); };
function setMap(on) {
  mode.map = on; press('bMap', on); $('bMap').textContent = on ? 'Vissza' : 'Alaprajz';
  for (const n of hideInMap) n.visible = !on;
  $('labels').hidden = !on; $('dot').hidden = on; $('act').hidden = true;
  if (on && document.pointerLockElement) document.exitPointerLock();
  hint(on ? 'Koppints egy szobára, és odaugrasz.' : '');
  resize();
}
const spots = { Stairs: [2, -2.6, 0], Hall: [2.4, 1.0, 0], Folyosó: [-0.5, 0.6, 1.57], RoomA: [5.6, 1.35, -1.2], RoomB: [4.1, -0.95, Math.PI], RoomC: [-0.75, 1.9, 0.7], RoomD: [-1.95, 0.4, 2.4], Bath: [-0.3, -0.8, Math.PI] };
for (const r of ROOMS) {
  const b = document.createElement('button'); b.className = 'lab'; b.textContent = r[1];
  b.onclick = () => { const s = spots[r[1]] || spots[r[0]]; P.x = s[0]; P.y = s[1]; P.yaw = s[2]; P.pitch = 0; P.z = floorZ(P.x, P.y); P.vx = P.vy = P.vz = 0; setMap(false); };
  r.label = b; $('labels').append(b);
}
let hintTimer;
function hint(t, ms) { const h = $('hint'); clearTimeout(hintTimer); h.textContent = t; h.style.opacity = t ? 1 : 0; if (ms) hintTimer = setTimeout(() => (h.style.opacity = 0), ms); }

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  cam.aspect = w / h; cam.fov = w < h ? 78 : Math.min(66, 2 * Math.atan(1.19 / cam.aspect) * 180 / Math.PI);   // at most 100 degrees across, wide phones would look stretched
  if (mode.map) {                          // fit the 12.6 x 8.8 m plan, turned on tall screens
    const tall = w < h; cam.fov = 40; const t = Math.tan(cam.fov * Math.PI / 360), [bw, bh] = tall ? [10.4, 14.4] : [17.4, 10.4], mx = tall ? 2.58 : 3.6;
    const d = Math.max(bh / 2 / t, bw / 2 / t / cam.aspect) + 1.3;
    cam.position.set(mx, d, -0.75); cam.up.set(tall ? 1 : 0, 0, tall ? 0 : -1); cam.lookAt(mx, 0, -0.75);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    for (const r of ROOMS) { v3.set((r[2] + r[3]) / 2, 0, -(r[4] + r[5]) / 2).project(cam); r.label.style.left = (v3.x + 1) / 2 * w + 'px'; r.label.style.top = (1 - v3.y) / 2 * h + 'px'; }
  } else cam.up.set(0, 1, 0);
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- loop ----------
let last = 0, slow = 0, introT = 0, doorTick = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; hooks.pad?.(dt);
  if (mode.play && raw < 0.5) { slow = slow * 0.97 + raw * 0.03; if (slow > 0.034 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); slow = 0.02; resize(); } }

  for (const d of doors) if (d.t !== d.want) {
    d.t = d.want > d.t ? Math.min(1, d.t + dt * 1.6) : Math.max(0, d.t - dt * 1.6);
    const k = d.t * d.t * (3 - 2 * d.t); d.node.rotation.y = d.closed + (d.open - d.closed) * k; d.node.updateMatrixWorld(true);
    const s = solids.find(q => q.node === d.node); if (s) s.inv.copy(d.node.matrixWorld).invert();
  }
  const goal = mode.dark ? 0 : 1;
  if (dim !== goal) {
    dim = Math.abs(goal - dim) < 0.01 ? goal : dim + (goal - dim) * Math.min(1, dt * 9);
    const k = 0.02 + 0.98 * dim;
    for (const m of lit) m.lightMapIntensity = Math.PI * LM_SCALE * k;
    for (const [m, c] of glow) m.color.setScalar(c * (0.03 + 0.97 * dim));
    for (const [m, r] of shiny) m.reflectivity = r * dim;
    torch.intensity = 26 * (1 - dim); hooks.light?.(k);
  }

  if (mode.map) { $('jump').hidden = $('stick').hidden = true; return renderer.render(scene, cam); }
  const eyeH = mode.tiny ? 0.045 : hooks.on ? EYE : 1.6, sc = mode.tiny ? 0.16 : 1;
  let moving = 0;
  if (mode.intro) {                        // the opening: somebody walks up the stairs
    introT += dt; const t = Math.min(1, introT / 6.5), e = t < 0.12 ? t * t / 0.24 : t - 0.06, y0 = -3.0;
    P.y = y0 + (e / 0.94) * 3.75; P.x = 2.0; moving = t < 1 ? 1 : 0;
    P.pitch += ((t < 0.55 ? 0.08 : -0.04) - P.pitch) * dt * 2; P.yaw += (0 - P.yaw) * dt * 3;
    if (t >= 1) { mode.intro = false; $('dot').hidden = false;
      if (hooks.on) hooks.arrived?.(); else $('tools').hidden = false, hint(touch ? 'Bal oldalt húzva mész, messzebb húzva futsz. Jobb oldalt húzva nézel körül. Ajtóra koppints.' : 'W A S D: séta · Shift: futás · szóköz: ugrás · E: ajtó', 9000); }
  } else if (mode.play) {
    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stick.x;
    if (keys.ArrowLeft) P.yaw += dt * 2; if (keys.ArrowRight) P.yaw -= dt * 2;
    const n = Math.max(1, Math.hypot(f, s)), run = keys.ShiftLeft || keys.ShiftRight || stick.run, v = (run ? 3.4 : 2.1) * sc * hooks.fast; f *= v / n; s *= v / n;
    move(-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s, Math.cos(P.yaw) * f + Math.sin(P.yaw) * s, dt); moving = P.ground ? Math.hypot(f, s) / v : 0;
    hooks.move?.(dt);
  }
  if (!mode.play || mode.intro) P.z += (floorZ(P.x, P.y) - P.z) * Math.min(1, dt * 14);
  P.seen = P.ground ? P.seen + (P.z - P.seen) * Math.min(1, dt * 16) : P.z;   // smooths small steps
  const eye = mode.tiny ? eyeH : Math.max(0.45, Math.min(eyeH, headroom(P.x, P.y, P.z) - 0.13));   // ducks under the slopes
  P.eye += (eye - P.eye) * Math.min(1, dt * 7);
  P.bob += moving * dt * 9; const bob = calm ? 0 : Math.sin(P.bob) * 0.018 * sc * moving;
  const near = P.eye < 0.4 ? 0.004 : 0.03; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
  cam.position.set(P.x, P.seen + P.eye + bob, -P.y); cam.rotation.set(P.pitch, P.yaw, 0);
  hooks.view?.(dt); hooks.tick?.(dt, now);
  const pad = touch && mode.play && !mode.intro; if ($('jump').hidden === pad) $('jump').hidden = $('stick').hidden = !pad;
  if (mode.play && now - doorTick > 200) {
    doorTick = now; const r = roomAt(P.x, P.y); if (r && $('room').textContent !== r[1]) $('room').textContent = r[1];
    const d = !mode.intro && doorAhead(); $('act').hidden = !d; if (d) $('act').textContent = d.want ? 'Becsukás' : 'Kinyitás';
  }
  renderer.render(scene, cam);
}

export const EYE = 1.3;                     // the hunter's eyes, as high as those of the figure the others see
export function wide() {                    // phones play in full screen, lying down; needs a tap, and not every browser allows it
  const e = document.documentElement; if (!touch || document.fullscreenElement || !e.requestFullscreen) return false;
  e.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation.lock('landscape')).catch(() => {}); return true;
}
canvas.addEventListener('pointerup', () => mode.play && wide());
$('turn').onclick = () => wide() || $('turn').remove();
export function climb() {                   // start from the bottom of the stairs
  $('start').hidden = true; $('hud').hidden = false; $('labels').hidden = true; $('tools').hidden = $('dot').hidden = true;
  Object.assign(P, { x: 2, y: -3, z: -1.62, yaw: 0, pitch: 0.1, eye: 1.6, vx: 0, vy: 0, vz: 0, ground: true, seen: -1.62 }); Object.assign(body, { r: 0.2, h: 1.6 });
  mode.play = mode.intro = true; introT = 0; canvas.focus();
}
$('go').onclick = () => { climb(); wide(); };
resize();
export const ready = (KEY ? load() : Promise.reject(new Error('kulcs'))).then(() => {
  $('bar').hidden = true; $('go').textContent = 'Csak körbenézek'; $('go').disabled = false;
  requestAnimationFrame(frame);
  window.__game = { solids, hooks, stick, keys, P, MAP, support, roof, jump, move, floorZ, closets, closetAt, doorAhead, mode, setMap, collide, spots, doors, useDoor, scene, cam, renderer };
}).catch(e => { if (e.message === 'kulcs') return askKey(!!KEY); $('go').textContent = 'Nem sikerült betölteni'; $('how').textContent = 'A modell betöltése megszakadt. Frissítsd az oldalt. (' + e.message + ')'; });

export { stick, turn, closets, closetAt, doorAt, doorAhead, useDoor, setDoor, P, MAP, body, mode, scene, cam, ray, keys, renderer, spots, solids, doors, ceilings, shiny, touch, collide, cells, support, roof, move, jump, headroom, floorZ, hint, setMap };
