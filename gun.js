// The foam-dart blaster: what is seen of it. Who hits whom is decided in game.js and net.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, cam } from './app.js';

export const GUNS = [                      // hit: how much one dart takes; n darts in a shot; spread on the screen
  { name: 'Egyes', cool: 0.42, hit: 1, n: 1, spread: 0, kick: 0.8 },
  { name: 'Sorozat', cool: 0.12, hit: 0.25, n: 1, spread: 0.02, kick: 0.4, auto: true },
  { name: 'Szórt', cool: 1.1, hit: 0.3, n: 7, spread: 0.075, kick: 1.5 }];
let view, now = 0, kick = 0, lit = 0, flare, dartGeo, tipGeo, foam, tip, note;
const darts = [], notes = [], v = new THREE.Vector3(), AHEAD = new THREE.Vector3(0, 0, -1), NEAR = 0.4;
const STEEL = '#7d868e', DARK = '#454b52', GRIP = '#5a6168', WOOD = '#a86a3c', SAFE = '#ff7a1a', GLOVE = '#6a7a80', SLEEVE = '#b23a2e';
function build(paint, n, hands) {          // points along -z, real size in metres; one mesh per colour
  const parts = new Map(), g = new THREE.Group();
  const add = (geo, c, x, y, z, rx = 0, rz = 0) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.rotateX(rx).rotateZ(rz).translate(x, y, z); if (!parts.has(c)) parts.set(c, []); parts.get(c).push(geo); };
  const box = (c, w, h, d, x, y, z, rx = 0, r = 0.004) => add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), c, x, y, z, rx);
  const tube = (c, r, len, y, z, x = 0, r2 = r) => add(new THREE.CylinderGeometry(r, r2, len, 18), c, x, y, z, -Math.PI / 2);
  const guard = (y, z) => add(new THREE.TorusGeometry(0.02, 0.0028, 6, 16).rotateY(Math.PI / 2), STEEL, 0, y, z);
  const hand = (x, y, z, rx, left) => {    // a gloved fist and a sleeve running back to the player
    box(GLOVE, 0.052, 0.062, 0.06, x, y, z, rx, 0.022); for (let i = 0; i < 4; i++) box(GLOVE, 0.02, 0.017, 0.05, x + (left ? 0.026 : -0.022), y + 0.024 - i * 0.016, z - 0.012, rx, 0.008);
    const a = new THREE.CapsuleGeometry(0.036, 0.26, 4, 12), b = new THREE.CylinderGeometry(0.041, 0.041, 0.03, 14); for (const [q, c, d] of [[a, SLEEVE, 0.2], [b, DARK, 0.05]]) { q.translate(0, -d, 0); q.rotateX(-1.05).rotateY(left ? -0.75 : 0.2); add(q, c, x, y - 0.01, z + 0.01); }
  };
  if (n === 0) {                           // pistol
    box(STEEL, 0.03, 0.034, 0.2, 0, 0.012, -0.04); box(GRIP, 0.027, 0.022, 0.17, 0, -0.014, -0.03); tube(DARK, 0.0085, 0.02, 0.014, -0.145); tube(SAFE, 0.0125, 0.012, 0.014, -0.152);
    for (let i = 0; i < 6; i++) box(DARK, 0.032, 0.024, 0.0028, 0, 0.013, 0.025 + i * 0.006, 0.15, 0.001);
    box(DARK, 0.032, 0.012, 0.045, 0, 0.018, -0.045); box(GRIP, 0.03, 0.105, 0.046, 0, -0.066, 0.04, 0.26, 0.01); guard(-0.036, -0.005); box(DARK, 0.005, 0.02, 0.006, 0, -0.034, -0.002, -0.2);
    box(DARK, 0.005, 0.009, 0.008, 0, 0.033, -0.13); for (const x of [-0.009, 0.009]) box(DARK, 0.007, 0.01, 0.009, x, 0.033, 0.05);
    if (hands) { hand(0.004, -0.062, 0.04, 0.26); hand(-0.02, -0.075, 0.025, 0.26, true); }
  } else if (n === 1) {                    // carbine
    box(STEEL, 0.038, 0.05, 0.21, 0, 0.012, 0); box(GRIP, 0.034, 0.034, 0.16, 0, -0.024, 0.02); box(GRIP, 0.042, 0.046, 0.2, 0, 0.012, -0.2, 0, 0.01);
    for (const x of [-0.0205, 0.0205]) for (let i = 0; i < 5; i++) box(DARK, 0.004, 0.012, 0.022, x, 0.014, -0.125 - i * 0.034);
    for (let i = 0; i < 22; i++) box(DARK, 0.021, 0.006, 0.008, 0, 0.041, 0.085 - i * 0.0165, 0, 0.001);
    tube(STEEL, 0.0085, 0.12, 0.014, -0.35); tube(DARK, 0.0135, 0.04, 0.014, -0.41); tube(SAFE, 0.0145, 0.012, 0.014, -0.434); box(DARK, 0.006, 0.034, 0.012, 0, 0.05, -0.285);
    for (let i = 0; i < 4; i++) box(DARK, 0.023, 0.036, 0.05, 0, -0.052 - i * 0.03, -0.045 - i * i * 0.0035, -0.08 - i * 0.09, 0.003);
    box(GRIP, 0.03, 0.09, 0.042, 0, -0.075, 0.075, 0.38, 0.01); guard(-0.05, 0.03); box(DARK, 0.005, 0.02, 0.006, 0, -0.045, 0.033, -0.2);
    tube(STEEL, 0.014, 0.12, 0.012, 0.16); box(GRIP, 0.034, 0.05, 0.1, 0, 0.006, 0.23, 0, 0.008); box(DARK, 0.036, 0.1, 0.02, 0, -0.014, 0.285, 0, 0.006); box(GRIP, 0.03, 0.03, 0.08, 0, -0.03, 0.245, -0.4, 0.006);
    box(DARK, 0.034, 0.012, 0.06, 0, 0.05, -0.02); for (const x of [-0.018, 0.018]) box(DARK, 0.005, 0.038, 0.034, x, 0.073, -0.02); box(DARK, 0.041, 0.005, 0.034, 0, 0.092, -0.02); box(DARK, 0.004, 0.012, 0.05, 0.021, 0.02, 0.03);
    if (hands) { hand(0.004, -0.07, 0.078, 0.38); hand(-0.012, -0.016, -0.2, 0, true); }
  } else {                                 // pump gun
    box(STEEL, 0.038, 0.062, 0.18, 0, -0.002, 0.01, 0, 0.008); tube(STEEL, 0.013, 0.42, 0.018, -0.27); tube(DARK, 0.0145, 0.32, -0.014, -0.23); tube(SAFE, 0.0155, 0.014, 0.018, -0.476); box(DARK, 0.036, 0.05, 0.014, 0, 0.002, -0.36);
    box(WOOD, 0.046, 0.044, 0.15, 0, -0.016, -0.23, 0, 0.014); for (let i = 0; i < 7; i++) box(DARK, 0.0475, 0.03, 0.004, 0, -0.018, -0.175 - i * 0.018, 0, 0.001);
    box(DARK, 0.004, 0.018, 0.06, 0.019, 0.008, 0); guard(-0.05, 0.05); box(DARK, 0.005, 0.02, 0.006, 0, -0.045, 0.053, -0.2); box(DARK, 0.006, 0.008, 0.008, 0, 0.034, -0.465);
    box(WOOD, 0.034, 0.05, 0.1, 0, -0.03, 0.13, 0.42, 0.014); box(WOOD, 0.038, 0.08, 0.17, 0, -0.056, 0.24, 0.1, 0.014); box(DARK, 0.038, 0.105, 0.016, 0, -0.064, 0.325, 0.05, 0.006);
    if (hands) { hand(0.004, -0.045, 0.115, 0.6); hand(-0.012, -0.036, -0.23, 0, true); }
  }
  for (const [c, geos] of parts) g.add(new THREE.Mesh(mergeGeometries(geos), paint(c)));
  g.userData.tip = [[0, 0.014, -0.16], [0, 0.014, -0.445], [0, 0.018, -0.485]][n]; g.userData.at = [[0.1, -0.1, -0.36], [0.1, -0.12, -0.36], [0.1, -0.115, -0.36]][n];
  return g;
}
export function initGun(paint) {
  view = new THREE.Group(); view.visible = false; view.scale.setScalar(NEAR); cam.add(view);   // small and close, so it does not poke into walls
  for (let n = 0; n < 3; n++) { const g = build(paint, n, true); g.visible = n === 0; view.add(g); }
  dartGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.065, 8).rotateX(Math.PI / 2); tipGeo = new THREE.SphereGeometry(0.0105, 8, 6); foam = paint('#ff8a1f'); tip = paint('#2f7fd6');
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = 64; return [c, c.getContext('2d')]; }, tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  let [c, g] = canvas(); g.font = '700 54px system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#0b1420'; g.fillStyle = '#ffc46b'; g.strokeText('♪', 32, 50); g.fillText('♪', 32, 50); note = tex(c);
  [c, g] = canvas(); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,250,225,1)'); r.addColorStop(0.3, 'rgba(255,190,90,.8)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); flare.visible = false; view.add(flare);
}
export const handGun = (arm, paint) => { const g = build(paint, 1, false); g.rotation.x = -Math.PI / 2; g.rotation.y = Math.PI; g.position.set(0, -0.46, 0.06); arm.add(g); g.visible = false; return g; };
export const showGun = on => { if (view) view.visible = on; };
export function takeGun(n) { now = n; view.children.slice(0, 3).forEach((g, i) => (g.visible = i === n)); flare.position.set(...view.children[n].userData.tip); kick = 0.6; }
export function muzzle(out) { return view.children[now].localToWorld(out.set(...view.children[now].userData.tip)); }
export function recoil() { kick = Math.min(1.6, kick + GUNS[now].kick); lit = 0.05; flare.scale.setScalar(0.1 + Math.random() * 0.08); flare.material.rotation = Math.random() * 6; }
export function fly(from, to) {            // a dart on its way; it stays where it lands for a while
  let d = darts.find(q => q.life <= 0) || (darts.length < 40 ? null : darts.reduce((a, b) => (a.life < b.life ? a : b)));
  if (!d) { d = { obj: new THREE.Group() }; const t = new THREE.Mesh(tipGeo, tip); t.position.z = -0.034; d.obj.add(new THREE.Mesh(dartGeo, foam), t); darts.push(d); }
  d.obj.position.copy(from); d.to = to.clone(); d.obj.quaternion.setFromUnitVectors(AHEAD, v.copy(to).sub(from).normalize()); d.life = 5; scene.add(d.obj);
}
export function sing(x, y, z) {            // notes rising from whoever plays music
  for (let i = 0; i < 4; i++) {
    const s = notes.find(q => q.life <= 0) || new THREE.Sprite(new THREE.SpriteMaterial({ map: note, transparent: true, depthWrite: false })); if (!notes.includes(s)) notes.push(s);
    s.life = 1 + i * 0.35; s.scale.setScalar(0.16); s.position.set(x + (Math.random() - 0.5) * 0.3, z + 0.1, -y + (Math.random() - 0.5) * 0.3); scene.add(s);
  }
}
export function tickGun(dt) {
  if (view?.visible) {                     // sits in the lower right corner on any screen, sways a little, kicks back
    kick = Math.max(0, kick - dt * 7); lit -= dt; flare.visible = lit > 0; const [x, y, z] = view.children[now].userData.at, wide = Math.min(1, cam.aspect / 1.3), s = performance.now() / 1000;
    view.scale.setScalar(NEAR * (0.72 + 0.28 * wide)); view.position.set((x * (0.35 + 0.65 * wide) + Math.sin(s * 1.1) * 0.0015) * NEAR, (y + Math.sin(s * 1.7) * 0.0015) * NEAR, (z + kick * 0.035) * NEAR); view.rotation.set(0.03 + kick * 0.07, 0.07, 0);
  }
  for (const d of darts) if (d.life > 0) { d.life -= dt; v.copy(d.to).sub(d.obj.position); const far = v.length(), go = 45 * dt; if (far > 0.03) d.obj.position.addScaledVector(v, Math.min(1, go / far)); if (d.life <= 0) scene.remove(d.obj); }
  for (const s of notes) if (s.life > 0) { s.life -= dt; s.position.y += dt * 0.55; s.material.opacity = Math.min(1, s.life * 2); if (s.life <= 0) scene.remove(s); }
}
export function clearDarts() { for (const d of darts) { d.life = 0; scene.remove(d.obj); } }
