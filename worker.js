// The co-op relay of the isometric build, on Cloudflare: the same job as iso/serve.js, one Durable Object to each game.
// The files of the game are static assets (see wrangler.toml). Only /ws comes here. ?room= names the game, so many games run side by side.
// Each socket carries a tag: 0 for the host, 1 to 3 for a guest, x for one turned away. The tags outlive hibernation, so the object keeps no state of its own.
// Every message from the host goes to every guest. Every message from a guest goes to the host with the guest's number put in front, so no guest can speak as another.
// What the relay itself tells the host has 0 in front.
export default {
  async fetch(req, env) {
    const url = new URL(req.url), room = url.searchParams.get('room') || '';
    if (url.pathname === '/version') return Response.json({ id: env.VER.id.slice(0, 8), at: env.VER.timestamp }); // which deploy this is, for the corner of the screen
    if (url.pathname !== '/ws') return new Response('Not found', { status: 404 });
    if (!/^[a-z0-9_-]{1,32}$/i.test(room) || req.headers.get('Upgrade') !== 'websocket') return new Response('Bad request', { status: 400 });
    return env.CLAIM.get(env.CLAIM.idFromName(room.toLowerCase())).fetch(req);
  },
};

// ponytail: no backpressure. serve.js drops a browser too slow to keep up; here the runtime buffers for it. Close slow guests if memory ever runs short.
export class Claim {
  constructor(ctx) { this.ctx = ctx; }
  live(tag) { return this.ctx.getWebSockets(tag).filter(w => w.readyState === 1); }
  fetch(req) {
    const isHost = new URL(req.url).searchParams.has('host'), [client, sock] = Object.values(new WebSocketPair());
    const host = this.live('0')[0], id = isHost ? 0 : [1, 2, 3].find(n => !this.live(String(n)).length);
    const why = isHost ? host && 'Someone already hosts a game in this room. Pick another name.' : !host ? 'No one hosts a game here yet.' : !id && 'The claim is full: four miners work it.';
    this.ctx.acceptWebSocket(sock, [why ? 'x' : String(id)]);
    if (why) { sock.send((isHost ? '0' : '') + JSON.stringify({ t: 'no', why })); sock.close(1000, 'no'); }
    else if (!isHost) { sock.send(JSON.stringify({ t: 'id', n: id })); host.send('0' + JSON.stringify({ t: 'hi', n: id })); }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(sock, msg) {
    const tag = this.ctx.getTags(sock)[0];
    if (tag === '0') { for (const n of ['1', '2', '3']) for (const g of this.live(n)) try { g.send(msg); } catch (e) {} }
    else if (tag !== 'x' && typeof msg === 'string') for (const h of this.live('0')) try { h.send(tag + msg); } catch (e) {}
  }
  webSocketClose(sock) {
    try { sock.close(1000, 'bye'); } catch (e) {}
    const tag = this.ctx.getTags(sock)[0];
    if (tag === '0') { for (const n of ['1', '2', '3']) for (const g of this.live(n)) try { g.close(1000, 'The host has left.'); } catch (e) {} }
    else if (tag !== 'x') for (const h of this.live('0')) try { h.send('0' + JSON.stringify({ t: 'bye', n: +tag })); } catch (e) {}
  }
  webSocketError(sock) { this.webSocketClose(sock); }
}
