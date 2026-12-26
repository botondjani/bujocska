// Everybody on their own phone, all in one lobby. relay.js (a Cloudflare Worker) passes the messages on and says who is
// here and who the host is. The host's phone keeps the clock, the roles and the scores; if it is gone, the next one is host.
import * as THREE from 'three';
import { KEY, P, mode, scene, hooks, doors, setDoor, solids, support, hint } from './app.js';
import './pad.js';
import { online, resume, reach, playable, G, KINDS, NAMES, me, extras, gates, roomOf, place, make, dress, block, start, card, soloSeek, soloHide, hide, seek, joinSeek, buildSeeker, pose, puff, chime, buzz, whistle, tune, pop, fly, hurt, hearts, flash, tough, left, struck, drop, unbait, star, unstar, stars, starSpot, prize, STARS, STAR_S, put, nudge, acts } from './game.js';

const $ = id => document.getElementById(id);
const RELAY = 'wss://bujocska-szoba.botondjani.workers.dev/', V = 6, HIDE_S = 45, CHASE_S = 187, TAG_HIDE_S = 25, TAG_S = 120, LIVES = 5, HELPER = 3, WHISTLE_S = 30, AWAY = 20000, FORGET = 120000, COLORS = ['#e2483a', '#3f7fd0', '#3fa35a', '#e0a02c', '#9a5bc4', '#e0709c', '#2fa7a7', '#8a6a4a'];
const keep = (where, k, v) => { try { if (v === undefined) return where().getItem(k); where().setItem(k, v); } catch { /* private window */ } }, here = () => sessionStorage, always = () => localStorage;
const token = keep(here, 'jel') || Math.random().toString(36).slice(2) + Date.now().toString(36); keep(here, 'jel', token);

let ws = null, name = keep(always, 'nev') || '', my = -1, host = false, role = '', list = [], round = 0, lobbyUp = false, wakeLock;
let any = 0, word = 0, asked = 0, tries = 0, retry = 0;   // when anything was heard, when the host was heard; failed attempts
let conf = { mode: 'gun', swap: true, hand: false };   // how the next round is played, the same on every phone
let H = null, save = null;                 // host only: { players, phase, left, round, over, last }; the others keep a copy of it, to go on if the host is gone
const reps = new Map();                    // how the others look here: id -> { thing, fig, to, hold }
const nameOf = id => list.find(p => p.id === id)?.name || 'Valaki', now = () => performance.now();

// ---------- connection ----------
const roomId = crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY + '/szoba')).then(h => [...new Uint8Array(h).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join(''));   // one lobby per house
async function connect() {
  clearTimeout(retry); hangUp(); const id = await roomId; if (ws || !name) return;
  const s = ws = new WebSocket(`${RELAY}${id}?t=${token}&n=${encodeURIComponent(name)}`); any = word = now(); let inside = false;
  s.onmessage = e => {
    if (s !== ws) return; any = now(); if (e.data === 'pong') return;
    if (host && e.data[0] !== '{') { const i = e.data.indexOf('|'), p = H?.players.find(q => q.id === +e.data.slice(0, i)); if (p && e.data[i + 1] === '{') fromPlayer(p, JSON.parse(e.data.slice(i + 1))); return; }   // (else: from an old host that does not know yet that it is not the host)
    if (e.data[0] !== '{') return; const m = JSON.parse(e.data); if (m.t === 'save') { save = m.h; return; }
    if (m.t === 'full') { hangUp(); return ask('Már nyolcan vannak a lobbiban, több játékos nem fér be.'); }
    if (m.t === 'room') { onRoom(m, !inside); inside = true; tries = 0; } else { word = now(); show(m); }
  };
  s.onclose = e => {
    if (s !== ws) return; ws = null;
    if (e.reason === 'again') return ask('Ezt a játékot egy másik lapon is megnyitottad.');
    tries++; if (lobbyUp) lobbyCard(); else if (G.online) hint('Újra kapcsolódom…', 2000);
    retry = setTimeout(connect, Math.min(5000, 400 * 2 ** tries));
  };
}
function hangUp() { const s = ws; ws = null; if (s) { s.onclose = s.onmessage = null; s.close(1000); } }
setInterval(() => {                        // phones fall asleep without saying goodbye
  if (!ws) return; const t = now();
  if (t - any > 8000) { const s = ws; s.onclose?.({}); s.onclose = s.onmessage = null; s.close(); return; }
  if (ws.readyState !== 1) return; ws.send('ping');
  if (!host && t - word > 6000 && t - asked > 3000) { asked = t; ws.send('silent'); }
  if (my !== -1 && document.visibilityState === 'visible') send({ t: 'a', v: V });   // still looking at the game
}, 2000);
const awake = () => { if (document.visibilityState !== 'visible') return; if (name && !ws && my !== -1) connect(); if (inRound()) stayOn(); };
const stayOn = () => navigator.wakeLock?.request('screen').then(l => (wakeLock = l)).catch(() => {});
function renew(v) {                        // somebody has a newer version of the page
  if (!(v > V) || inRound() || keep(here, 'friss') === String(v)) return; keep(here, 'friss', String(v)); location.reload();
}
addEventListener('visibilitychange', awake); addEventListener('online', awake); addEventListener('pageshow', awake);
function send(m) { if (host) fromPlayer(H.players.find(p => p.id === my), m); else if (ws?.readyState === 1) ws.send(JSON.stringify(m)); }
function to(id, m) { if (id === my) show(m); else if (ws?.readyState === 1) ws.send(id + '|' + JSON.stringify(m)); }
function all(m) { if (ws?.readyState === 1 && H.players.length > 1) ws.send('0|' + JSON.stringify(m)); show(m); }

function onRoom(m, first) {                // who is here, and whose phone runs the game
  my = m.you; host = m.host === my; word = now(); const t = now();
  if (!host) { H = null; if (first) hello(); return; }
  const fresh = !H, back = fresh && inRound() && save?.round === round;
  if (back) H = { ...save, moved: new Map(save.moved), baits: new Map(save.baits), out: new Map(), beat: t, saved: t, players: save.players.map(p => ({ ...p, sung: -1e9, heard: t, gone: 0 })), pulse: 0 };   // the old host is gone, the round goes on here
  H ||= { players: list.map(p => ({ ...p, v: 0, heard: t, s: null })), phase: 'lobby', left: 0, round: 0, over: 0, beat: t }; save = null;
  for (const [id, who] of m.who) {
    const p = H.players.find(q => q.id === id) || H.players.find(q => q.gone && q.name === who); if (!p) { H.players.push({ id, name: who, score: 0, hunted: 0, plan: 'hide', heard: t, s: null }); continue; }
    if (p.id !== id) { all({ t: 'left', id: p.id }); p.id = id; }        // the same person in a new tab
    p.name = who; if (p.gone) { p.gone = 0; p.heard = t; }
  }
  for (const p of [...H.players]) if (!m.who.some(q => q[0] === p.id) && !p.gone) p.gone = t;
  balance(); if (fresh && !back) all({ t: 'over' }); lobby(); over();
}
setInterval(() => host && H && hostBeat(), 100);
const hello = (full = false) => send({ t: 'hello', v: V, n: !full && inRound() ? round : 0, r: role });

// ---------- host: rules ----------
const running = () => H.phase === 'hide' || H.phase === 'seek', off = p => !!p.gone || (p.v > 0 && now() - p.heard > 8000), here_ = () => H.players.filter(p => !off(p));
const table = () => H.players.map(p => ({ id: p.id, name: p.name, score: p.score, plan: p.plan, hunted: p.hunted, off: off(p) })), lobby = () => { H.offs = H.players.filter(off).length; all({ t: 'lobby', v: V, ...conf, players: table() }); };
const seekers = () => H.players.filter(p => p.role === 'seek').map(p => p.id), hiders = () => H.players.filter(p => p.role === 'hide'), beaten = () => H.players.every(p => p.role !== 'seek' || p.lives <= 0);
const longest = (a, b) => a.hunted - b.hunted, tally = () => ({ shot: 0, star: 0, bait: 0, song: 0 });
function balance(just) {                   // there is always somebody to hunt and somebody to hide; just: the one whose role was set by hand
  const a = here_(), rest = a.filter(p => p !== just).sort(longest), n = plan => a.filter(p => p.plan === plan).length; if (a.length < 2) return;
  while (n('seek') < (!conf.hand && a.length > 5 ? 2 : 1)) rest.find(p => p.plan === 'hide').plan = 'seek';
  if (!n('hide')) rest.pop().plan = 'hide';
}
function change() {                        // who hunted the longest ago hunts next
  const a = here_().sort(longest), n = Math.min(a.length - 1, conf.hand ? a.filter(p => p.plan === 'seek').length : a.length > 5 ? 2 : 1); a.forEach((p, i) => (p.plan = i < n ? 'seek' : 'hide'));
}
function quit(p) {
  const i = H.players.indexOf(p); if (i < 0) return; H.players.splice(i, 1); all({ t: 'left', id: p.id, name: p.name }); balance(); lobby(); over();
}
const over = () => { if (running() && (!hiders().length || beaten())) finish(); };
function newRound() {
  if (running() || here_().length < 2) return; balance(); const turn = Math.max(...H.players.map(p => p.hunted)) + 1;
  for (const p of H.players) { Object.assign(p, { role: off(p) ? '' : p.plan, gain: 0, found: false, ready: false, s: null, lives: LIVES, life: 1, sung: -1e9, baits: 2, tally: tally() }); if (p.role === 'seek') p.hunted = turn; }
  hiders().forEach((p, i, a) => { p.next = 12 + (i + 1) * WHISTLE_S / a.length; });
  start(); for (let i = 0; i < 10; i++) place();
  const decoys = extras.map(t => [KINDS.indexOf(t.kind), t.x, t.y, t.z, t.obj.rotation.y].map(v => Math.round(v * 1000) / 1000));
  Object.assign(H, { round: 1 + Math.floor(Math.random() * 1e9), mode: conf.mode, phase: 'hide', left: conf.mode === 'tag' ? TAG_HIDE_S : HIDE_S, over: 0, saved: 0, moved: new Map(), out: new Map(), baits: new Map(), n: 0, star: 6 }); H.last = { t: 'round', n: H.round, mode: H.mode, decoys }; all({ ...H.last, seekers: seekers(), left: H.left });
}
function greet(p, m) {                     // somebody arrived, or came back
  to(p.id, { t: 'lobby', v: V, ...conf, players: table() }); if (!running()) return to(p.id, { t: 'here' });
  if (!p.role) Object.assign(p, { role: H.phase === 'hide' && H.left > 8 ? 'hide' : 'seek', lives: HELPER, life: 1, gain: 0, found: false, ready: false, sung: -1e9, baits: 2, next: WHISTLE_S, tally: tally(), s: null });   // came late: hides if there is time, else helps to hunt
  if (m.n !== H.round || m.r !== p.role) to(p.id, { ...H.last, seekers: seekers(), left: H.left, back: p.role === 'hide' ? { s: p.s, life: p.life, baits: p.baits, gain: p.gain, ready: p.ready } : null });
  to(p.id, { t: 'sync', doors: doors.map(d => d.want), moved: [...H.moved].map(([k, v]) => [k, ...v]), stars: [...stars].map(([i, s]) => [i, s.x, s.y]), baits: extras.filter(t => t.bait).map(t => [t.bait, KINDS.indexOf(t.kind), t.x, t.y, t.z, t.obj.rotation.y]) });
  if (H.phase === 'seek') to(p.id, { t: 'seek', left: H.left, lives: p.lives });
}
function fromPlayer(p, m) {
  if (!p) return; if (document.visibilityState === 'visible' || p.id !== my) p.heard = now();
  if (m.t === 'a') p.v = m.v;
  else if (m.t === 'bye') quit(p);
  else if (m.t === 's') { if (Array.isArray(m.s) && m.s.length === 6 && m.s.every(Number.isFinite)) p.s = m.s; }
  else if (m.t === 'hello') { p.v = m.v || 0; renew(m.v); greet(p, m); }
  else if (m.t === 'set') {
    const q = H.players.find(x => x.id === m.id);
    if (q && (m.plan === 'seek' || m.plan === 'hide')) { q.plan = m.plan; conf.hand = true; balance(q); }
    if (m.mode === 'gun' || m.mode === 'tag') conf.mode = m.mode; if (typeof m.swap === 'boolean') conf.swap = m.swap; lobby();
  }
  else if (m.t === 'go') newRound();
  else if (m.t === 'door') { if (doors[m.i]) all({ t: 'door', i: m.i, want: m.want ? 1 : 0 }); }
  else if (m.t === 'ready' && H.phase === 'hide') { p.ready = true; if (hiders().every(q => q.ready || off(q))) H.left = Math.min(H.left, 2); }
  else if (m.t === 'move') {
    if (!running() || !p.role || !Array.isArray(m.d)) return;
    for (const [k, x, y] of m.d.slice(0, 12)) {
      if (!/^[rdbh]\d{1,6}$/.test(k) || !(Math.abs(x) < 9 && Math.abs(y) < 6)) continue;
      if (k[0] !== 'h') { H.moved.set(k, [x, y]); H.out.set(k, [x, y, p.id]); } else if (hiders().some(q => q.id === +k.slice(1))) to(+k.slice(1), { t: 'nudge', x, y });
    }
  }
  else if (m.t === 'bait') { if (running() && p.role === 'hide' && p.baits > 0 && p.s && KINDS[p.s[4]]) { p.baits--; H.baits.set(++H.n, p.id); all({ t: 'bait', d: [H.n, p.s[4], p.s[0], p.s[1], p.s[2], p.s[3]] }); } }
  else if (H.phase !== 'seek') return;
  else if (m.t === 'star') {
    const s = stars.get(m.i), hunts = p.role === 'seek'; if (!s || !p.s || (hunts && p.lives <= 0) || Math.hypot(p.s[0] - s.x, p.s[1] - s.y) > 1.5) return;
    const far = q => Math.hypot(q.s[0] - s.x, q.s[1] - s.y), h = hunts && hiders().filter(q => q.s).sort((a, b) => far(a) - far(b))[0]; p.tally.star++;
    if (hunts) p.lives = Math.min(LIVES, p.lives + 1); else p.life = Math.min(1, p.life + 1 / tough(KINDS[p.s[4]] || KINDS[0]));
    all({ t: 'took', i: m.i, by: p.id }); to(p.id, { t: 'prize', life: hunts ? p.lives : p.life, spot: h ? [h.s[0], h.s[1]] : null });
  }
  else if (p.role === 'hide') {
    if (m.t === 'music' && performance.now() - p.sung > 7500) {
      const near = H.players.some(q => q.role === 'seek' && q.s && p.s && Math.hypot(q.s[0] - p.s[0], q.s[1] - p.s[1]) < 5), plus = near ? 2 : 1;
      p.sung = performance.now(); p.gain += plus; p.tally.song++; all({ t: 'tune', id: p.id, n: Math.floor(Math.random() * 4), plus });
    }
  } else if (p.lives <= 0) return;
  else if (m.t === 'miss') { const o = H.players.find(q => q.id === H.baits.get(m.i)); if (H.baits.delete(m.i)) { if (o) { o.tally.bait++; o.gain++; } all({ t: 'gone', i: m.i, of: o?.id }); } p.lives--; all({ t: 'miss', by: p.id, lives: p.lives }); if (beaten()) H.over = 1.8; }
  else if (m.t === 'shot') { if (Array.isArray(m.b) && m.b.length < 9 && [m.a, ...m.b].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) all({ t: 'shot', by: p.id, a: m.a, b: m.b, g: [0, 1, 2].includes(m.g) ? m.g : 0 }); }
  else if (m.t === 'hit') {
    const q = H.players.find(x => x.id === m.id); if (!q || q.role !== 'hide') return;
    if (H.mode === 'tag' && !(q.s && p.s && Math.hypot(q.s[0] - p.s[0], q.s[1] - p.s[1]) < 2)) return;
    const k = KINDS[q.s?.[4]] || KINDS[0]; q.life -= H.mode === 'tag' ? 1 : Math.min(2.5, Math.max(0, +m.d || 0)) / tough(k); if (left(q.life, k) > 0) return all({ t: 'hurt', id: q.id, by: p.id, life: q.life });
    q.role = 'seek'; q.lives = HELPER; q.found = true; p.gain++; p.tally.shot++; q.was = q.s; all({ t: 'found', id: q.id, by: p.id }); if (!hiders().length) H.over = 1.8;
  }
}
function finish() {
  for (const p of hiders()) p.gain += H.phase === 'seek' ? 3 : 0; for (const p of H.players) p.score += p.gain || 0;
  const spot = s => s && s[4] >= 0 ? `${KINDS[s[4]]?.name}, ${NAMES[roomOf(s[0], s[1])]}` : '';
  const medal = p => Object.entries({ shot: H.mode === 'tag' ? 'Fogómester' : 'Mesterlövész', star: 'Csillagvadász', bait: 'Csalimester', song: 'Zenész' }).filter(([k]) => p.tally?.[k] && H.players.filter(q => q.tally).sort((a, b) => b.tally[k] - a.tally[k])[0] === p).map(q => q[1]).join(', ');
  const rows = H.players.map(p => ({ medal: medal(p), id: p.id, name: p.name, score: p.score, gain: p.gain || 0, fate: !p.role ? 'nem volt itt' : p.found ? (H.mode === 'tag' ? 'megfogták' : 'eltalálták') : p.role === 'hide' ? 'megúszta' : p.lives > 0 ? 'vadászott' : 'elfogytak az életei', spot: spot(p.found ? p.was : p.role === 'hide' ? p.s : null) }));
  const won = hiders().length; H.phase = 'end'; if (conf.swap) change(); balance();
  all({ t: 'end', won, rows, next: here_().filter(p => p.plan === 'seek').map(p => p.name) }); lobby();
}
const copy = () => ws.send('0|' + JSON.stringify({ t: 'save', h: { ...H, moved: [...H.moved], baits: [...H.baits], out: 0 } }));
function hostBeat() {
  const t = now(), dt = Math.min(1, (t - H.beat) / 1000); if (t - H.beat > 2000) for (const p of H.players) p.heard = t; H.beat = t;   // after sleeping it is not the others who were away
  if (H.players.filter(off).length !== H.offs) { balance(); lobby(); }
  for (const p of [...H.players]) if (p.gone && t - p.gone > FORGET) quit(p); else if (p.role && running() && t - (p.gone || (p.v ? p.heard : t)) > AWAY) { p.role = ''; all({ t: 'left', id: p.id, name: p.name }); over(); }
  if (!running()) { if (H.players.length > 1 && t - (H.pulse || 0) > 2000) { H.pulse = t; all({ t: 'here' }); } return; }
  H.left -= dt;
  if (t - (H.saved || 0) > 500 && ws?.readyState === 1 && H.players.length > 1) { H.saved = t; copy(); }
  all({ t: 'st', n: H.round, go: H.phase === 'seek', r: H.players.filter(p => p.role).map(p => [p.id, p.role]), left: Math.round(H.left * 100) / 100, s: H.players.filter(p => p.s).map(p => [p.id, ...p.s]), ...(H.out.size ? { v: [...H.out].map(([k, v]) => [k, ...v]) } : {}) }); H.out.clear();
  if (H.over > 0 && (H.over -= dt) <= 0) return finish();
  if (H.phase === 'hide' && H.left <= 0) { H.phase = 'seek'; H.left = H.mode === 'tag' ? TAG_S : CHASE_S; all({ t: 'seek', left: H.left }); }
  else if (H.phase === 'seek') {
    if (H.left <= 0 && !H.over) return finish();
    for (const p of hiders()) if ((p.next = Math.min(p.next, H.left < 30 ? 10 : 99) - dt) < 0) { p.next = WHISTLE_S; all({ t: 'whis', id: p.id }); }
    if ((H.star -= dt) < 0) { H.star = STAR_S; const s = stars.size < STARS && starSpot(); if (s) all({ t: 'star', d: [++H.n, ...s] }); }
  }
}

// ---------- everybody: what the host says ----------
const inRound = () => G.phase === 'ohide' || G.phase === 'oseek' || G.phase === 'owait';
function show(m) {
  if (m.t === 'lobby') {
    const more = m.players.find(p => p.id !== my && !list.some(q => q.id === p.id)); list = m.players; conf = { mode: m.mode || 'gun', swap: m.swap !== false, hand: !!m.hand }; renew(m.v);
    if (lobbyUp) lobbyCard(); else if (more && !inRound() && !$('hud').hidden) { $('bQuit').textContent = 'Vissza a lobbiba'; hint(`${more.name} itt van a lobbiban, játszhattok együtt!`, 6000); }
  }
  else if (m.t === 'here' || m.t === 'over') { if (inRound() && !(host && running())) { G.online = false; clearReps(); start(); role = ''; lobbyCard(); $('how').textContent = 'Közben véget ért a kör. Kezdhettek újat!'; } }
  else if (m.t === 'round') onRound(m);
  else if (m.t === 'seek') onSeek(m);
  else if (m.t === 'st') { if (!follows(m)) return; G.left = m.left; if (inRound()) for (const [id, ...s] of m.s) if (id !== my) seen(id, s); if (inRound()) for (const [k, x, y, by] of m.v || []) if (by !== my) { const t = named(k); if (t) glide.set(t, [x, y]); } }
  else if (m.t === 'nudge') { if (me && inRound()) nudge(m.x, m.y); }
  else if (m.t === 'door') { if (doors[m.i]) setDoor(doors[m.i], m.want); }
  else if (m.t === 'whis') { if (id_(m)) { if (me) whistle(me); } else { const t = heardThing(m); if (t) whistle(t); } }
  else if (m.t === 'tune') { if (id_(m)) { if (me) { tune(me, m.n); G.bonus += m.plus; hint(`+${m.plus} pont`, 1000); } } else { const t = heardThing(m); if (t) tune(t, m.n); } }
  else if (m.t === 'shot') { if (m.by !== my && inRound()) { for (const b of m.b) fly(new THREE.Vector3(...m.a), new THREE.Vector3(...b)); pop(m.a[0], -m.a[2], m.g); } }
  else if (m.t === 'hurt') { if (id_(m)) { if (me) hurt(m.life); } else { const t = reps.get(m.id)?.thing; if (t && m.by === my) struck(t, m.life); else if (t) t.wob = 1; } }
  else if (m.t === 'found') onFound(m);
  else if (m.t === 'bait') { if (inRound()) lay(m.d); }
  else if (m.t === 'gone') { const t = extras.find(q => q.bait === m.i); if (t) unbait(t); if (m.of === my && me) { G.bonus++; hint('+1 pont, bedőltek a csalidnak!', 1500); } }
  else if (m.t === 'star') { if (inRound()) star(...m.d); }
  else if (m.t === 'took') unstar(m.i);
  else if (m.t === 'prize') { if (G.phase === 'oseek') prize(m.life, m.spot); }
  else if (m.t === 'sync') { if (!host) { m.doors?.forEach((want, i) => doors[i] && setDoor(doors[i], want)); for (const i of [...stars.keys()]) unstar(i); for (const t of extras.filter(q => q.bait)) unbait(t); m.stars.forEach(d => star(...d)); m.baits.forEach(lay); for (const [k, x, y] of m.moved) { const t = named(k); if (t) put(t, x, y); } } }
  else if (m.t === 'miss') {
    if (!inRound()) return;
    if (m.by !== my) return m.lives > 0 ? undefined : hint(`${nameOf(m.by)} kiesett.`, 2000);
    G.lives = m.lives; hearts(); flash(); if (m.lives <= 0) { G.out = true; hint('Elfogytak az életeid, kiestél.', 3000); }
  }
  else if (m.t === 'left') { forget(m.id); if (inRound() && m.name) hint(`${m.name} kilépett.`, 2500); }
  else if (m.t === 'end') onEnd(m);
}
let odd = 0;
function follows(m) {                      // is this phone in the same round, in the same role as the host says? If not, it asks for everything again
  const mine = m.r?.find(q => q[0] === my)?.[1], t = now(); if (!m.r || (inRound() && m.n === round && mine === role && (G.phase === 'oseek') === m.go)) { odd = 0; return true; }
  const other = !inRound() || m.n !== round; odd ||= t; if (t - odd > (other ? 700 : 2500)) { odd = t + 1500; hello(true); } return !other;
}
const named = k => k[0] === 'r' ? KINDS[+k.slice(1)]?.one : extras.find(t => t.key === k);
const lay = ([i, k, ...at]) => drop(i, KINDS[k], ...at);
const id_ = m => m.id === my, heardThing = m => G.phase === 'oseek' && !mode.intro && reps.get(m.id)?.thing;
function onRound(m) {
  start(); clearReps(); G.online = true; G.tag = m.mode === 'tag'; lobbyUp = false; round = m.n; odd = 0; role = m.seekers.includes(my) ? 'seek' : 'hide'; const secs = G.left = Math.ceil(m.left || HIDE_S), hunters = m.seekers.map(nameOf).join(', ');
  m.decoys.forEach(([k, x, y, z, turn], i) => { const t = make(KINDS[k], x, y, turn, null, z); t.key = 'd' + i; block(t); });
  stayOn();
  if (role === 'seek') { card(G.tag ? 'Te vagy a fogó!' : 'Te vadászol!', 'Hunyj, a többiek most bújnak el.', [], true); G.phase = 'owait'; return; }
  hide(nameOf(my), secs, true); const a = my * 0.8; P.x = 2.2 + Math.cos(a) * 0.7; P.y = 1.8 + Math.sin(a) * 0.7;
  G.phase = 'ohide'; $('bDone').hidden = !!m.back?.ready; $('goal').textContent = `Bújj el! ${G.tag ? 'Fogó' : 'Vadász'}: ${hunters}`; if (m.back) resume(m.back);
}
function onSeek(m) {
  if (G.phase === 'oseek' || !G.online) return; G.phase = 'oseek'; G.left = m.left || CHASE_S;
  if (role === 'seek') { seek(G.left); G.phase = 'oseek'; G.lives = m.lives ?? LIVES; G.out = G.lives <= 0; hearts(); }
  else { $('bDone').hidden = true; $('bSong').hidden = false; hint('Jön a kereső!', 1500); }
}
function onFound(m) {
  const n = G.phase;
  if (m.id === my) { role = 'seek'; if (!me) return; buzz(); me.wob = 1; hint(`${nameOf(m.by)} ${G.tag ? 'megfogott! Mostantól te is fogó vagy' : 'eltalált! Mostantól te is vadászol'}.`, 2500); const was = me; setTimeout(() => { if (me === was && G.phase === 'oseek') { joinSeek(); hideNames(); } }, 1300); return; }
  const r = reps.get(m.id), t = r?.thing; if (n !== 'oseek') return;
  if (t) { t.found = true; t.eyes.visible = true; t.pop = 1.2; loose(t); r.hold = performance.now() + 1500; }
  if (m.by === my) chime(); hint(`${m.by === my ? 'Megvan!' : nameOf(m.by) + (G.tag ? ' megfogta:' : ' eltalálta:')} ${nameOf(m.id)}`, 2000);
}
function onEnd(m) {
  G.online = false; clearReps(); start(); wakeLock?.release?.().catch?.(() => {}); wakeLock = null; const best = [...m.rows].sort((a, b) => b.score - a.score);
  card(m.won ? 'Nyertek a bújók!' : m.rows.some(p => p.fate === 'megfogták') ? 'Nyertek a fogók!' : 'Nyertek a vadászok!', best.map(p => `${p.name}: ${p.score} pont (+${p.gain}), ${p.fate}${p.spot ? ` (${p.spot})` : ''}${p.medal ? ` ★ ${p.medal}` : ''}`).join('\n') + (m.next?.length ? `\nKövetkező ${conf.mode === 'tag' ? 'fogó' : 'vadász'}: ${m.next.join(', ')}` : ''),
    [['Következő kör', () => (present() > 1 ? send({ t: 'go' }) : lobbyCard())], ['Lobbi', lobbyCard, true]], true);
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
const glide = new Map(), pushed = new Map();   // things others push, things pushed here
function moved(t) {
  if (t.pid !== undefined) reps.get(t.pid).push = [t.x, t.y, now() + 350]; else glide.delete(t);
  pushed.set(t.pid !== undefined ? 'h' + t.pid : t.key, [t.x, t.y]);
}
const clearReps = () => { glide.clear(); pushed.clear(); for (const id of [...reps.keys()]) forget(id); };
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
let touchT = 0, since = 0, sent = '', sentAt = 0;
function tick(dt) {
  if (!inRound()) return;
  G.left -= dt;
  if (G.phase === 'owait') $('how').textContent = `Hunyj, a többiek most bújnak el.\n${Math.max(0, Math.ceil(G.left))} másodperc`;
  if (role === 'seek' && G.phase === 'oseek' || G.phase === 'oseek') $('goal').textContent = role === 'hide' ? `Fuss! Pontok: ${G.bonus}` : `Még ${[...reps.values()].filter(r => r.thing && !r.thing.found).length} bújik`;
  for (const r of reps.values()) {
    const s = r.push?.[2] > now() && r.to ? [r.push[0], r.push[1], ...r.to.slice(2)] : r.to, o = r.thing || r.fig; if (!s || !o) continue;
    const far = Math.hypot(s[0] - o.x, s[1] - o.y), k = far > 1.5 ? 1 : Math.min(1, dt * 13);
    o.x += (s[0] - o.x) * k; o.y += (s[1] - o.y) * k; o.z += (s[2] - o.z) * k;
    if (r.thing) {
      o.obj.position.set(o.x, o.z, -o.y); o.obj.rotation.y = toward(o.obj.rotation.y, s[3], k); o.shade.position.y = support(o.x, o.y, o.z, 0.2) - o.z + 0.012;
      if (!(o.wob > 0) && !o.found) o.eyes.visible = !!s[5];
      const open = o.found || gates.some(g => Math.hypot(g[0] - o.x, g[1] - o.y) < 0.6);   // nobody can seal a doorway
      if (open) loose(o); else if (!o.solid) block(o);
    } else { o.yaw = toward(o.yaw, s[3], k); pose(o, dt, far > 0.03, 2); }
  }
  for (const [t, [x, y]] of glide) { const k = Math.min(1, dt * 13), far = Math.hypot(x - t.x, y - t.y); put(t, t.x + (x - t.x) * k, t.y + (y - t.y) * k); if (far < 0.004) glide.delete(t); }
  if (G.tag && role === 'seek' && G.phase === 'oseek' && !mode.intro && !me && (touchT -= dt) < 0) for (const t of extras) if (t.pid !== undefined && !t.found && reach(t)) { touchT = 0.4; hit(t, 9); break; }
  since += dt; if (since < 0.1 || G.phase === 'owait') return; since = 0;
  const q = v => Math.round(v * 1000) / 1000; if (pushed.size) { send({ t: 'move', d: [...pushed].map(([k, v]) => [k, ...v.map(q)]) }); pushed.clear(); }
  const s = [q(P.x), q(P.y), q(P.z), q(me ? me.obj.rotation.y : P.yaw), me ? KINDS.indexOf(me.kind) : -1, me && G.stir > 0 ? 1 : 0], t = now();
  if (s.join() === sent && t - sentAt < 1000) return; sent = s.join(); sentAt = t; send({ t: 's', s });   // standing still costs nothing
}
const bait = () => send({ t: 'bait' }), take = i => send({ t: 'star', i }), hit = (t, d) => send({ t: 'hit', id: t.pid, d }), music = () => send({ t: 'music' });
const shot = (a, ends, g) => { const q = v => v.toArray().map(n => Math.round(n * 100) / 100); send({ t: 'shot', a: q(a), b: ends.map(q), g }); };
function miss(t) { hint(t.bait ? 'Csali volt! −1 élet' : 'Hiba! −1 élet', 1200); send({ t: 'miss', i: t.bait || 0 }); }
function done() { if (G.phase !== 'ohide') return; $('bDone').hidden = true; send({ t: 'ready' }); hint('Várunk a többiekre…', 2000); }

// ---------- screens ----------
function field(text, value, cls, max) { const l = document.createElement('label'), i = document.createElement('input'); i.value = value; i.maxLength = max; i.autocomplete = 'off'; if (cls) i.className = cls; l.append(text, i); return [l, i]; }
function front(...args) { card(...args); $('go').hidden = false; $('game').hidden = true; hooks.on = false; }   // with the house behind it, free to look around
function ask(note = '') {                  // the only question: your name
  lobbyUp = false; const [l, i] = field('Neved', name, '', 14);
  const enter = () => { const n = i.value.trim() || (acts.pad ? 'Játékos' + Math.floor(Math.random() * 90 + 10) : ''); if (!n) { i.focus(); return void ($('how').textContent = 'Előbb írd be a neved!'); } if (n !== name || !ws) { keep(always, 'nev', name = n); connect(); } lobbyCard(); };
  i.onkeydown = e => { if (e.key === 'Enter') enter(); };
  front('Bújócska', note || 'Írd be a neved, és már bent is vagy a lobbiban.', [['Belépek', enter]], false, [l]);
}
async function invite() {
  const url = `${location.origin}${location.pathname}#k=${KEY}`;
  try { if (navigator.share) return await navigator.share({ title: 'Bújócska', text: 'Gyere bújócskázni!', url }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); $('how').textContent = 'A linket a vágólapra másoltam. Küldd el a többieknek!'; }
  catch { const [l, i] = field('Meghívó link', url, '', 999); $('form').append(l); i.select(); }
}
const present = () => list.filter(p => !p.off).length, el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const choice = (label, value, options, set) => el('div', 'set', el('span', '', label), el('div', 'seg', ...options.map(([v, text]) => { const b = el('button', '', text); b.dataset.k = label + v; b.setAttribute('aria-pressed', v === value); b.onclick = () => set(v); return b; })));
let drawn = '';
function lobbyCard() {
  const inside = ws && my !== -1 && tries === 0, n = present(), now = JSON.stringify([inside, tries > 2, my, list, conf]), hunter = conf.mode === 'tag' ? 'Fogó' : 'Vadász';
  if (lobbyUp && now === drawn) return; drawn = now;       // redrawing would swallow a tap
  const at = lobbyUp && document.activeElement?.dataset.k;
  const rows = inside ? [...list].sort((a, b) => a.off - b.off).map(p => {                    // everybody with the role in the next round; a tap changes it
    const row = el('div', 'who' + (p.off ? ' off' : ''), el('b', '', p.name + (p.id === my ? ' (te)' : ''))); if (p.score) row.append(el('i', '', `${p.score} pont`));
    if (p.off) row.append(el('span', '', 'nincs itt')); else if (list.length > 1) { const seeks = p.plan === 'seek', b = el('button', seeks ? 'hunts' : '', seeks ? hunter : 'Bújó'); b.dataset.k = 'p' + p.id; b.setAttribute('aria-label', `${p.name}: ${b.textContent}. Csere`); b.onclick = () => send({ t: 'set', id: p.id, plan: seeks ? 'hide' : 'seek' }); row.append(b); }
    return row;
  }) : [];
  if (inside && list.length > 1) rows.push(el('div', 'sets', choice('Játék', conf.mode, [['gun', 'Bújócska'], ['tag', 'Fogócska']], mode => send({ t: 'set', mode })), choice('Szerepek', conf.swap, [[true, 'Cserélődnek'], [false, 'Maradnak']], swap => send({ t: 'set', swap }))));
  front('Lobbi', !inside ? (tries > 2 ? 'Nem érem el a lobbit. Van internet? Közben is próbálkozom.' : 'Kapcsolódom…') : list.length < 2 ? 'Küldd el a linket! Aki megnyitja, itt jelenik meg.' : n < 2 ? 'A többiek most nincsenek itt.' : conf.mode === 'tag' ? 'A fogónak hozzá kell érnie a bújókhoz. A szerepre koppintva cserélhettek.' : 'A vadász lő, a bújók tárggyá változnak. A szerepre koppintva cserélhettek.',
    [...(inside && n > 1 ? [['Kezdjük!', () => send({ t: 'go' })]] : []), ...(inside ? [['Meghívó küldése', invite, n > 1]] : []), ...((inside && n < 2) || tries > 2 ? [['Egyedül: vadász', solo(soloSeek), true], ['Egyedül: bújó', solo(soloHide), true]] : []), ['Név módosítása', () => ask(), true]], true, rows);
  lobbyUp = true; $('start').classList.add('lobby'); $('bQuit').textContent = 'Kilépés'; if (at) document.querySelector(`[data-k="${at}"]`)?.focus();
}
const solo = fn => () => { lobbyUp = false; G.level = 1; fn(); };
function open() { clearReps(); role = ''; if (name) { if (!ws) connect(); lobbyCard(); } else ask(); }
function leave() {
  if (host && H && ws?.readyState === 1) { H.players = H.players.filter(p => p.id !== my); ws.send('0|' + JSON.stringify({ t: 'left', id: my, name })); ws.send('0|' + JSON.stringify({ t: 'lobby', v: V, ...conf, players: table() })); if (running()) copy(); } else send({ t: 'bye' });
  G.online = false; role = ''; hangUp(); clearTimeout(retry); H = save = null; host = false; my = -1; list = []; clearReps(); start(); ask('Kiléptél a játékból.'); }   // out of a running game
hooks.door = (i, want) => G.online && send({ t: 'door', i, want });
$('go').addEventListener('click', () => (lobbyUp = false));

Object.assign(online, { open, tick, hit, miss, shot, music, bait, star: take, moved, done, leave });
playable.then(ok => ok && open());
