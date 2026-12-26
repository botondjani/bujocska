// The meeting point: a Cloudflare Worker that passes messages between the phones of one room. It knows no rules and
// keeps nothing but who is here. One of the phones (the host) runs the game; if it disappears, the next one takes over.
import { DurableObject } from 'cloudflare:workers';

const MAX = 8, SILENT = 5000, ORIGINS = /^(https:\/\/botondjani\.github\.io|http:\/\/localhost:\d+)$/;
export default {
  fetch(req, env) {
    const room = new URL(req.url).pathname.slice(1);
    if (req.headers.get('Upgrade') !== 'websocket' || !/^[0-9a-f]{24}$/.test(room) || !ORIGINS.test(req.headers.get('Origin') || '')) return new Response('Bújócska', { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req);
  },
};
export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.heard = Date.now(); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  who(not) { return this.ctx.getWebSockets().filter(w => w !== not && w.readyState === 1).map(w => [w, w.deserializeAttachment()]).filter(([, a]) => a && !a.out).sort((a, b) => a[1].since - b[1].since); }
  async fetch(req) {
    const q = new URL(req.url).searchParams, token = (q.get('t') || '').slice(0, 40), name = (q.get('n') || '').trim().slice(0, 14) || 'Vendég', [mine, ws] = Object.values(new WebSocketPair());
    let here = this.who(); const old = here.find(([, a]) => a.token === token), full = !old && here.length >= MAX;
    this.ctx.acceptWebSocket(ws);
    if (full || !token) { ws.serializeAttachment({ out: true }); ws.send('{"t":"full"}'); ws.close(4001, 'full'); return new Response(null, { status: 101, webSocket: mine }); }
    const kept = await this.ctx.storage.get('ids') || {}, ids = here.length || Object.keys(kept).length < 200 ? kept : {};   // everybody keeps the number, even if all dropped out for a moment
    ids[token] ??= Math.max(0, ...Object.values(ids)) + 1; await this.ctx.storage.put('ids', ids);
    if (old) this.drop(old[0], 'again');
    here = this.who(ws); ws.serializeAttachment({ id: ids[token], token, name, since: Date.now(), host: !here.some(([, a]) => a.host) });
    if (!here.length) this.heard = Date.now();
    this.tell(); return new Response(null, { status: 101, webSocket: mine });
  }
  drop(ws, why) { ws.serializeAttachment({ out: true }); try { ws.close(4000, why); } catch { /* already gone */ } }
  tell(not) {                              // everybody learns who is here and who the host is
    const here = this.who(not); if (!here.length) return;
    if (!here.some(([, a]) => a.host)) { const [w, a] = here[0]; a.host = true; w.serializeAttachment(a); this.heard = Date.now(); }
    const host = here.find(([, a]) => a.host)[1].id, who = here.map(([, a]) => [a.id, a.name]);
    for (const [w, a] of here) w.send(JSON.stringify({ t: 'room', you: a.id, host, who }));
  }
  webSocketMessage(ws, text) {
    const me = ws.deserializeAttachment(); if (typeof text !== 'string' || text.length > 16384 || !me || me.out) return;
    if (me.host) {                         // "id|message", id 0: to all the others
      this.heard = Date.now(); const i = text.indexOf('|'), to = +text.slice(0, i), m = text.slice(i + 1);
      for (const [w, a] of this.who(ws)) if (!to || a.id === to) w.send(m);
    } else if (text === 'silent') {        // a guest hears nothing from the host: asleep or gone?
      const host = this.who().find(([, a]) => a.host); if (host && Date.now() - this.heard > SILENT) { this.drop(host[0], 'silent'); this.tell(); }
    } else this.who().find(([, a]) => a.host)?.[0].send(`${me.id}|${text}`);
  }
  webSocketClose(ws, code) { const a = ws.deserializeAttachment(); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed */ } if (a && !a.out) { ws.serializeAttachment({ out: true }); this.tell(ws); } }
  webSocketError(ws) { this.webSocketClose(ws, 1000); }
}
