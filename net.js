// Everybody on their own phone. The phone that opens the room is the host: it keeps the clock, the roles and the
// scores, and passes everyone's position around. Connections are direct (WebRTC); PeerJS only introduces the phones.
import * as THREE from 'three';
import { KEY, INVITE, P, mode, scene, hooks, doors, setDoor, solids, support, setDark, hint } from './app.js';
import { online, playable, G, KINDS, NAMES, me, extras, gates, roomOf, place, make, dress, block, start, card, menu, hide, seek, joinSeek, buildSeeker, pose, puff, giggle, chime, buzz, modes, whistle, tune, pop, fly, hurt, hearts, flash, tough, left, struck } from './game.js';

const $ = id => document.getElementById(id);
const HIDE_S = 45, SEEK_S = 157, CHASE_S = 187, LIVES = 5, HELPER = 3, WHISTLE_S = 30, MAX = 8, LETTERS = 'ABCDEFGHJKLMNPRSTUVXYZ', COLORS = ['#e2483a', '#3f7fd0', '#3fa35a', '#e0a02c', '#9a5bc4', '#e0709c', '#2fa7a7', '#8a6a4a'];
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const token = store.get('jel') || Math.random().toString(36).slice(2); store.set('jel', token);

let peer, up, host = false, code = '', my = -1, role = '', list = [], night = false, chase = false, gone = 0, beat = 0, tries = 0, timer = 0, wakeLock;
let H = null;                              // host only: { players, phase, left, round, seq, over }
const reps = new Map();                    // how the others look here: id -> { thing, fig, to, hold }
const nameOf = id => list.find(p => p.id === id)?.name || 'Valaki';

// ---------- connection ----------
async function peerId(c) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY + '/' + c))); return 'fsz-' + [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join(''); }
function drop() { clearInterval(timer); timer = 0; const p = peer; peer = up = H = null; host = false; my = -1; gone = 0; p?.destroy(); wakeLock?.release?.().catch?.(() => {}); wakeLock = null; }
function leave() { if (host) all({ t: 'bye' }, true); drop(); clearReps(); hooks.door = null; G.online = false; role = ''; }
function fail(text, again) { leave(); start(); card('Nem sikerült', text, [...(again ? [['Újra', again]] : []), ['Menü', menu, true]]); }
const WHY = { 'peer-unavailable': 'Nincs ilyen szoba. Ellenőrizd a kódot, és hogy a házigazda telefonján nyitva van-e a játék.', network: 'Nem érem el a kapcsolatot közvetítő szolgáltatást. Van internet?', 'browser-incompatible': 'Ez a böngésző nem tud közvetlenül kapcsolódni. Próbáld Chrome-ban vagy Safariban.' };
function goOnline() { G.online = true; hooks.door = (i, want) => send({ t: 'door', i, want }); }

async function open(name) {                // become the host
  code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  drop(); goOnline(); host = true; my = 0; H = { players: [{ id: 0, name, token, score: 0, s: null }], phase: 'lobby', left: 0, round: 0, seq: 1, chase: G.chase };
  card('Szoba nyitása…', '', [['Mégse', menu, true]]);
  const mine = peer = new Peer(await peerId(code)); let ready = false;
  peer.on('open', () => { if (peer !== mine || ready) return; ready = true; timer = setInterval(hostBeat, 80); beat = performance.now(); lobby(); });
  peer.on('disconnected', () => setTimeout(() => peer === mine && !mine.destroyed && mine.reconnect(), 1500));   // the introducer dropped us; running games are not affected
  peer.on('error', e => { if (peer !== mine) return; if (e.type === 'unavailable-id') open(name); else if (!ready) fail(WHY[e.type] || WHY.network, () => open(name)); });
  peer.on('connection', c => {
    let p;
    c.on('data', m => {
      if (peer !== mine || !m) return;
      if (m.t === 'hello' && !p) {
        p = H.players.find(q => q.token === m.token && q.id);
        if (p) { const old = p.c; p.c = c; if (old !== c) old?.close(); } else {
          if (H.players.length >= MAX) { c.send({ t: 'full' }); return; }
          p = { id: H.seq++, token: String(m.token).slice(0, 40), score: 0, s: null, c }; H.players.push(p);
        }
        p.name = String(m.name).trim().slice(0, 14) || 'Vendég'; p.seen = performance.now(); c.send({ t: 'you', id: p.id }); lobby();
        if (H.phase !== 'lobby' && H.phase !== 'end') {
          p.lives = p.role === 'seek' ? p.lives : HELPER; p.role = 'seek'; c.send({ ...H.last, seekers: seekers() }); doors.forEach((d, i) => d.want !== d.home && c.send({ t: 'door', i, want: d.want }));
          if (H.phase === 'seek') c.send({ t: 'seek', lives: p.lives });
        }   // came late: helps to seek
      } else if (p && p.c === c) { p.seen = performance.now(); fromPlayer(p, m); }
    });
    c.on('close', () => p && p.c === c && quit(p));
  });
}

async function join(c, name) {
  code = c; if (!/^[A-Z]{4}$/.test(c)) return ask('A szobakód négy betű.');
  drop(); goOnline(); card('Csatlakozás…', `Szoba: ${c}`, [['Mégse', menu, true]]);
  const target = await peerId(c), mine = peer = new Peer(); let ok = false;
  const no = why => { if (peer !== mine) return; if (tries > 0 && tries < 5) { tries++; drop(); setTimeout(() => G.online && !peer && join(c, name), 2000); return; } tries = 0; fail(why, () => join(c, name)); };
  setTimeout(() => ok || no('A két telefon nem találja egymást. Legyetek ugyanazon a wifin, és próbáljátok újra.'), 15000);
  peer.on('error', e => ok || no(WHY[e.type] || WHY.network));
  peer.on('open', () => {
    if (peer !== mine || up) return;
    const conn = up = mine.connect(target, { reliable: true, serialization: 'json' });
    conn.on('open', () => conn.send({ t: 'hello', name, token }));
    conn.on('data', m => {
      if (peer !== mine) return; gone = performance.now();
      if (m.t === 'full') return fail(`Ez a szoba megtelt, legfeljebb ${MAX} játékos fér be.`);
      if (m.t === 'you') { ok = true; tries = 0; my = m.id; clearInterval(timer); timer = setInterval(() => { send({ t: 'ping' }); if (performance.now() - gone > 12000) lost(); }, 2500); return; }
      show(m);
    });
    conn.on('close', () => ok && lost());
  });
  function lost() { if (peer !== mine) return; tries = 1; drop(); clearReps(); start(); card('Megszakadt a kapcsolat', 'Újra megpróbálom…', [['Menü', menu, true]]); setTimeout(() => G.online && !peer && join(c, name), 1200); }
}
function send(m) { if (host) fromPlayer(H.players[0], m); else if (up?.open) up.send(m); }
function all(m, others) { for (const p of H.players) if (p.c?.open) p.c.send(m); if (!others) show(m); }

// ---------- host: rules ----------
const seekers = () => H.players.filter(p => p.role === 'seek').map(p => p.id), hiders = () => H.players.filter(p => p.role === 'hide'), beaten = () => H.players.every(p => p.role !== 'seek' || p.lives <= 0);
const lobby = () => all({ t: 'lobby', night: H.night, chase: H.chase, players: H.players.map(({ id, name, score }) => ({ id, name, score })) });
function quit(p) {
  const i = H ? H.players.indexOf(p) : -1; if (i < 0) return; H.players.splice(i, 1); p.c?.close(); all({ t: 'left', id: p.id, name: p.name }); lobby();
  if (H.phase === 'hide' || H.phase === 'seek') { if (!hiders().length || beaten()) finish(); }
}
function round() {
  const n = H.players.length; if (n < 2) return hint('Legalább két játékos kell.', 2000);
  const count = n > 5 ? 2 : 1; H.players.forEach((p, i) => { p.role = (i - H.round * count % n + n) % n < count ? 'seek' : 'hide'; p.gain = 0; p.found = p.ready = false; p.s = null; p.lives = LIVES; p.life = 1; p.sung = 0; p.next = 8 + Math.random() * 8; });
  if (H.chase) hiders().forEach((p, i, a) => { p.next = 12 + (i + 1) * WHISTLE_S / a.length; });
  H.round++; start(); for (let i = 0; i < 10; i++) place();
  const decoys = extras.map(t => [KINDS.indexOf(t.kind), t.x, t.y, t.z, t.obj.rotation.y]);
  Object.assign(H, { phase: 'hide', left: HIDE_S, over: 0 }); H.last = { t: 'round', n: H.round, decoys, night: !!H.night, chase: !!H.chase }; all({ ...H.last, seekers: seekers() });
}
function fromPlayer(p, m) {
  if (m.t === 's') { if (Array.isArray(m.s) && m.s.length === 6 && m.s.every(Number.isFinite)) p.s = m.s; }
  else if (m.t === 'door') { if (doors[m.i]) all({ t: 'door', i: m.i, want: m.want ? 1 : 0 }); }
  else if (m.t === 'ready' && H.phase === 'hide') { p.ready = true; if (hiders().every(q => q.ready)) H.left = Math.min(H.left, 2); }
  else if (H.phase !== 'seek') return;
  else if (p.role === 'hide') {
    if (m.t === 'music' && H.chase && performance.now() - p.sung > 7500) {
      const near = H.players.some(q => q.role === 'seek' && q.s && p.s && Math.hypot(q.s[0] - p.s[0], q.s[1] - p.s[1]) < 5), plus = near ? 2 : 1;
      p.sung = performance.now(); p.gain += plus; all({ t: 'tune', id: p.id, n: Math.floor(Math.random() * 4), plus });
    }
  } else if (p.lives <= 0) return;
  else if (m.t === 'miss') { p.lives--; all({ t: 'miss', by: p.id, lives: p.lives }); if (beaten()) H.over = 1.8; }
  else if (m.t === 'shot') { if (Array.isArray(m.b) && m.b.length < 9 && [m.a, ...m.b].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) all({ t: 'shot', by: p.id, a: m.a, b: m.b, g: [0, 1, 2].includes(m.g) ? m.g : 0 }); }
  else if (m.t === (H.chase ? 'hit' : 'tag')) {
    const q = H.players.find(x => x.id === m.id); if (!q || q.role !== 'hide') return;
    if (H.chase) { const k = KINDS[q.s?.[4]] || KINDS[0]; q.life -= Math.min(2.5, Math.max(0, +m.d || 0)) / tough(k); if (left(q.life, k) > 0) return all({ t: 'hurt', id: q.id, by: p.id, life: q.life }); }
    q.role = 'seek'; q.lives = HELPER; q.found = true; p.gain++; q.was = q.s; all({ t: 'found', id: q.id, by: p.id }); if (!hiders().length) H.over = 1.8;
  }
}
function finish() {
  for (const p of hiders()) p.gain += H.phase === 'seek' ? (H.chase ? 3 : 2) : 0; for (const p of H.players) p.score += p.gain || 0;
  const spot = s => s && s[4] >= 0 ? `${KINDS[s[4]]?.name}, ${NAMES[roomOf(s[0], s[1])]}` : '';
  const rows = H.players.map(p => ({ id: p.id, name: p.name, score: p.score, gain: p.gain || 0, fate: p.found ? 'megtalálták' : p.role === 'hide' ? 'megúszta' : p.lives > 0 ? 'keresett' : 'elfogytak az életei', spot: spot(p.found ? p.was : p.role === 'hide' ? p.s : null) }));
  const won = hiders().length; H.phase = 'end'; all({ t: 'end', won, rows }); lobby();
}
function hostBeat() {
  const now = performance.now(), dt = Math.min(1, (now - beat) / 1000); beat = now;
  for (const p of [...H.players]) if (p.id && now - p.seen > 12000) quit(p);
  if (!H || H.phase === 'lobby' || H.phase === 'end') { if (H && now - (H.pulse || 0) > 2500) { H.pulse = now; all({ t: 'pong' }, true); } return; }
  H.left -= dt;
  all({ t: 'st', left: H.left, s: H.players.filter(p => p.s).map(p => [p.id, ...p.s]) });
  if (H.over > 0 && (H.over -= dt) <= 0) return finish();
  if (H.phase === 'hide' && H.left <= 0) { H.phase = 'seek'; H.left = H.chase ? CHASE_S : SEEK_S; all({ t: 'seek' }); }
  else if (H.phase === 'seek') {
    if (H.left <= 0 && !H.over) return finish();
    for (const p of hiders()) if ((p.next -= dt) < 0) { p.next = H.chase ? WHISTLE_S : 11 + Math.random() * 7; all({ t: H.chase ? 'whis' : 'gig', id: p.id }); }
  }
}

// ---------- everybody: what the host says ----------
const inRound = () => G.phase === 'ohide' || G.phase === 'oseek' || G.phase === 'owait';
function show(m) {
  if (m.t === 'lobby') { list = m.players; night = m.night; chase = m.chase; if (!inRound() && G.phase !== 'oend') lobbyCard(); }
  else if (m.t === 'round') onRound(m);
  else if (m.t === 'seek') onSeek(m);
  else if (m.t === 'st') { G.left = m.left; if (inRound()) for (const [id, ...s] of m.s) if (id !== my) seen(id, s); }
  else if (m.t === 'door') { if (doors[m.i]) setDoor(doors[m.i], m.want); }
  else if (m.t === 'gig') { if (id_(m)) { if (me) { me.wob = 1; } } else { const t = reps.get(m.id)?.thing; if (t && role === 'seek' && G.phase === 'oseek' && !mode.intro) giggle(t); } }
  else if (m.t === 'whis') { if (id_(m)) { if (me) whistle(me); } else { const t = heardThing(m); if (t) whistle(t); } }
  else if (m.t === 'tune') { if (id_(m)) { if (me) { tune(me, m.n); G.bonus += m.plus; hint(`+${m.plus} pont`, 1000); } } else { const t = heardThing(m); if (t) tune(t, m.n); } }
  else if (m.t === 'shot') { if (m.by !== my && inRound()) { for (const b of m.b) fly(new THREE.Vector3(...m.a), new THREE.Vector3(...b)); pop(m.a[0], -m.a[2], m.g); } }
  else if (m.t === 'hurt') { if (id_(m)) { if (me) hurt(m.life); } else { const t = reps.get(m.id)?.thing; if (t && m.by === my) struck(t, m.life); else if (t) t.wob = 1; } }
  else if (m.t === 'found') onFound(m);
  else if (m.t === 'miss') {
    if (!inRound()) return;
    if (m.by !== my) return m.lives > 0 ? undefined : hint(`${nameOf(m.by)} kiesett.`, 2000);
    G.lives = m.lives; hearts(); flash(); if (m.lives <= 0) { G.out = true; hint('Elfogytak az életeid, kiestél.', 3000); }
  }
  else if (m.t === 'left') { forget(m.id); if (inRound()) hint(`${m.name} kilépett.`, 2500); }
  else if (m.t === 'end') onEnd(m);
  else if (m.t === 'bye') { fail('A házigazda bezárta a szobát.'); $('title').textContent = 'Vége a játéknak'; }
}
const id_ = m => m.id === my, heardThing = m => G.phase === 'oseek' && !mode.intro && reps.get(m.id)?.thing;
function onRound(m) {
  start(); clearReps(); G.solo = false; G.night = m.night; G.chase = m.chase; role = m.seekers.includes(my) ? 'seek' : 'hide'; G.left = HIDE_S;
  for (const [k, x, y, z, turn] of m.decoys) block(make(KINDS[k], x, y, turn, null, z));
  navigator.wakeLock?.request('screen').then(l => (wakeLock = l)).catch(() => {});
  if (role === 'seek') { card('Te keresel!', 'Hunyj, a többiek most bújnak el.', [], true); G.phase = 'owait'; return; }
  hide(nameOf(my), HIDE_S, true); const a = my * 0.8; P.x = 2.2 + Math.cos(a) * 0.7; P.y = 1.8 + Math.sin(a) * 0.7;
  G.phase = 'ohide'; $('bDone').hidden = false; $('goal').textContent = 'Bújj el!';
}
function onSeek(m) {
  G.phase = 'oseek'; G.left = G.chase ? CHASE_S : SEEK_S;
  if (role === 'seek') { seek(G.left); G.phase = 'oseek'; G.lives = m.lives ?? LIVES; G.out = G.lives <= 0; hearts(); }
  else { setDark(G.night); $('bDone').hidden = true; $('bSong').hidden = !G.chase; hint('Jön a kereső!', 1500); }
}
function onFound(m) {
  const n = G.phase;
  if (m.id === my) { role = 'seek'; if (!me) return; buzz(); me.wob = 1; hint(`${nameOf(m.by)} ${G.chase ? 'eltalált' : 'megtalált'}! Te is keresel.`, 2500); const was = me; setTimeout(() => { if (me === was && G.phase === 'oseek') { joinSeek(); hideNames(); } }, 1300); return; }
  const r = reps.get(m.id), t = r?.thing; if (n !== 'oseek') return;
  if (t) { t.found = true; t.eyes.visible = true; t.pop = 1.2; loose(t); r.hold = performance.now() + 1500; }
  if (m.by === my) chime(); hint(`${m.by === my ? 'Megvan!' : nameOf(m.by) + ' megtalálta:'} ${nameOf(m.id)}`, 2000);
}
function onEnd(m) {
  clearReps(); start(); list = m.rows; const best = [...m.rows].sort((a, b) => b.score - a.score);
  card(m.won ? 'Nyertek a bújók!' : 'Mindenki megvan!', best.map(p => `${p.name}: ${p.score} pont (+${p.gain}), ${p.fate}${p.spot ? ` (${p.spot})` : ''}`).join('\n') + (host ? '' : `\n\nA következő kört ${nameOf(0)} indítja.`),
    [...(host ? [['Következő kör', round]] : []), ['Kilépés', menu, true]], true);
  G.phase = 'oend'; role = ''; if (m.won) chime();
}

// ---------- the others in the house ----------
function sign(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 256; c.height = 64; g.font = '700 38px Figtree, system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = '#0b1420'; g.fillStyle = '#fff6e6'; g.strokeText(text, 128, 46, 244); g.fillText(text, 128, 46, 244);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(0.72, 0.18, 1); return s;
}
const loose = t => { if (t.solid) { solids.splice(solids.indexOf(t.solid), 1); t.solid = null; } };
function dropThing(r) { if (!r.thing) return; loose(r.thing); scene.remove(r.thing.obj); for (const a of [extras, online.things]) { const i = a.indexOf(r.thing); if (i >= 0) a.splice(i, 1); } r.thing = null; }
function forget(id) { const r = reps.get(id); if (!r) return; dropThing(r); if (r.fig) scene.remove(r.fig.obj); reps.delete(id); }
const clearReps = () => { for (const id of [...reps.keys()]) forget(id); };
const hideNames = () => { for (const r of reps.values()) if (r.sign) r.sign.visible = role === 'hide'; };
function seen(id, s) {                     // s = x, y, z, turn, shape (-1: a person), eyes open
  let r = reps.get(id); if (!r) reps.set(id, r = {});
  r.to = s; const kind = KINDS[s[4]];
  if (kind) {
    if (!r.thing) { const t = r.thing = make(kind, s[0], s[1], s[3], nameOf(id), s[2]); t.pid = id; label(r, id); }
    else if (r.thing.kind !== kind) { dress(r.thing, kind); label(r, id); puff(s[0], s[1], s[2], kind.h); }
  } else {
    if (r.thing && performance.now() < (r.hold || 0)) return;
    dropThing(r);
    if (!r.fig) { r.fig = { x: s[0], y: s[1], z: s[2], yaw: s[3], step: 0, wait: 0 }; buildSeeker(r.fig, COLORS[id % COLORS.length]); const n = sign(nameOf(id)); n.position.y = 1.8; r.fig.obj.add(n); r.fig.obj.visible = true; }
  }
}
function label(r, id) { r.sign = sign(nameOf(id)); r.sign.position.y = r.thing.h + 0.28; r.sign.visible = role === 'hide'; r.thing.obj.add(r.sign); }
const toward = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
let since = 0;
function tick(dt) {
  if (!inRound()) return;
  G.left -= dt;
  if (G.phase === 'owait') $('how').textContent = `Hunyj, a többiek most bújnak el.\n${Math.max(0, Math.ceil(G.left))} másodperc`;
  if (role === 'seek' && G.phase === 'oseek' || G.phase === 'oseek') $('goal').textContent = role === 'hide' ? (G.chase ? `Fuss! Zenepont: ${G.bonus}` : 'Maradj rejtve!') : `Még ${[...reps.values()].filter(r => r.thing && !r.thing.found).length} bújik`;
  for (const r of reps.values()) {
    const s = r.to, o = r.thing || r.fig; if (!s || !o) continue;
    const far = Math.hypot(s[0] - o.x, s[1] - o.y), k = far > 1.5 ? 1 : Math.min(1, dt * 13);
    o.x += (s[0] - o.x) * k; o.y += (s[1] - o.y) * k; o.z += (s[2] - o.z) * k;
    if (r.thing) {
      o.obj.position.set(o.x, o.z, -o.y); o.obj.rotation.y = toward(o.obj.rotation.y, s[3], k); o.shade.position.y = support(o.x, o.y, o.z, 0.2) - o.z + 0.012;
      if (!(o.wob > 0) && !o.found) o.eyes.visible = !!s[5];
      const open = o.found || gates.some(g => Math.hypot(g[0] - o.x, g[1] - o.y) < 0.6);   // nobody can seal a doorway
      if (open) loose(o); else if (!o.solid) block(o);
    } else { o.yaw = toward(o.yaw, s[3], k); pose(o, dt, far > 0.03, 2); }
  }
  since += dt; if (since < 0.08 || G.phase === 'owait') return; since = 0;
  const q = v => Math.round(v * 1000) / 1000;
  send({ t: 's', s: [q(P.x), q(P.y), q(P.z), q(me ? me.obj.rotation.y : P.yaw), me ? KINDS.indexOf(me.kind) : -1, me && G.stir > 0 ? 1 : 0] });
}
const tag = t => send({ t: 'tag', id: t.pid }), hit = (t, d) => send({ t: 'hit', id: t.pid, d }), music = () => send({ t: 'music' });
const shot = (a, ends, g) => { const q = v => v.toArray().map(n => Math.round(n * 100) / 100); send({ t: 'shot', a: q(a), b: ends.map(q), g }); };
function miss(t) { hint('Hiba! −1 élet', 1200); send({ t: 'miss' }); }
function done() { if (G.phase !== 'ohide') return; $('bDone').hidden = true; send({ t: 'ready' }); hint('Várunk a többiekre…', 2000); }

// ---------- screens ----------
function field(text, value, cls, max) { const l = document.createElement('label'), i = document.createElement('input'); i.value = value; i.maxLength = max; i.autocomplete = 'off'; if (cls) i.className = cls; l.append(text, i); return [l, i]; }
function ask(note = '') {
  const [l1, name] = field('Neved', store.get('nev') || '', '', 14), [l2, room] = field('Szobakód', INVITE || code, 'code', 4);
  const go = fn => () => { const n = name.value.trim(); if (!n) { name.focus(); return void ($('how').textContent = 'Előbb írd be a neved!'); } store.set('nev', n); fn(n); };
  const enter = ['Belépek', go(n => join(room.value.trim().toUpperCase(), n))], create = ['Új szobát nyitok', go(open)];
  card('Külön telefonokon', note || (INVITE ? 'Meghívtak egy szobába. Írd be a neved, és lépj be!' : 'Valaki nyit egy szobát, és elküldi a linket a többieknek. Mindenki a saját telefonján játszik.'), [...(INVITE ? [enter, [...create, true]] : [create, enter]), ['Vissza', menu, true]], true, [l1, l2]);
}
async function invite() {
  const url = `${location.origin}${location.pathname}#k=${KEY}&r=${code}`;
  try { if (navigator.share) return await navigator.share({ title: 'Bújócska', text: `Gyere bújócskázni! Szobakód: ${code}`, url }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); $('how').textContent = 'A meghívó linket a vágólapra másoltam. Küldd el a többieknek!'; }
  catch { const [l, i] = field('Meghívó link', url, '', 999); $('form').append(l); i.select(); }
}
function lobbyCard() {
  const big = document.createElement('div'); big.className = 'big'; big.textContent = code;
  const chips = list.map(p => { const d = document.createElement('div'); d.className = 'who'; d.textContent = p.name + (p.id === my ? ' (te)' : ''); if (p.score) { const s = document.createElement('i'); s.textContent = `${p.score} pont`; d.append(s); } return d; });
  const n = list.length, game = chase ? 'Fogócska' : 'Bújócska';
  card('Szoba', host ? (n < 2 ? 'Hívd meg a többieket! Legalább két játékos kell.' : `${n} játékos van itt. Ha mindenki megjött, indíthatod.`) : `Bent vagy! Játék: ${game}. ${nameOf(0)} indítja.`,
    [...(host && n > 1 ? [['Kezdjük!', round]] : []), ['Meghívó küldése', invite, n > 1], ...(host ? [[night ? 'Sötétben keresünk: igen' : 'Sötétben keresünk: nem', () => { H.night = !H.night; lobby(); }, true, !!night]] : []), ['Kilépés', menu, true]], true, [big, ...(host ? [modes(chase, on => { H.chase = on; lobby(); })] : []), ...chips]);
}

Object.assign(online, { open: ask, tick, tag, hit, miss, shot, music, done, leave });
addEventListener('pagehide', () => G.online && leave());
playable.then(ok => { if (!ok) return; menu(); if (INVITE) ask(); });
