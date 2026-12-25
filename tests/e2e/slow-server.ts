import { createServer, Server, ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import type { AddressInfo } from 'node:net';

// A second server for dist/ with a speed limit and faults. Playwright's network emulation and page.route do not reach
// what a service worker fetches in every case, so the offline tests slow down and break the real server side instead,
// and count the bytes that really left it.

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const PREFIX = '/bolchaal-hindi/';

export type Hit = { path: string; range: string | undefined; status: number; sent: number; size: number; at: number; done: boolean };
export type Fault = { delay?: number; status?: number; cutAfter?: number; stallAfter?: number; body?: (b: Buffer) => Buffer };

export class SlowServer {
  log: Hit[] = [];
  /** bytes per second shared by all media responses; 0 = no limit */
  rate = 0;
  /** the built site to serve */
  root = 'dist';
  /** return a fault for a request, or nothing */
  fault: (path: string, nth: number) => Fault | undefined = () => undefined;
  private server!: Server;
  private active = 0;

  async start() {
    this.server = createServer((req, res) => { void this.handle(req.url!, req.headers.range, res); });
    await new Promise<void>((ok) => this.server.listen(0, 'localhost', ok));
    return this;
  }
  get url() { return `http://localhost:${(this.server.address() as AddressInfo).port}${PREFIX}`; }
  async stop() { this.server.closeAllConnections(); await new Promise((ok) => this.server.close(ok)); }
  hits(part: string) { return this.log.filter((x) => x.path.includes(part)); }
  sent(part: string) { return this.hits(part).reduce((n, x) => n + x.sent, 0); }

  private async handle(url: string, range: string | undefined, res: ServerResponse) {
    const path = decodeURIComponent(url.split('?')[0]).replace(PREFIX, '') || 'index.html';
    const nth = this.log.filter((x) => x.path === path).length;
    const hit: Hit = { path, range, status: 200, sent: 0, size: 0, at: Date.now(), done: false };
    this.log.push(hit);
    const f = this.fault(path, nth) || {};
    if (f.delay) await new Promise((ok) => setTimeout(ok, f.delay));
    const file = join(this.root, normalize(path));
    if (f.status || !existsSync(file) || !statSync(file).isFile()) { hit.status = f.status || 404; res.writeHead(hit.status).end(); return; }
    let body = readFileSync(file);
    if (f.body) body = f.body(body);
    hit.size = body.length;
    const type = TYPES[extname(file)] || 'application/octet-stream';
    const m = range && /bytes=(\d+)-(\d*)/.exec(range);
    const headers: Record<string, string | number> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': path.startsWith('media/') ? 'no-store' : 'no-cache' };
    if (m) {
      const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
      headers['Content-Range'] = `bytes ${start}-${end}/${body.length}`;
      body = body.subarray(start, end + 1);
      hit.status = 206;
    }
    res.writeHead(hit.status, { ...headers, 'Content-Length': body.length });
    const slow = this.rate && path.startsWith('media/');
    const STEP = 50; // ms
    if (slow) this.active++;
    let gone = false;
    res.setMaxListeners(0); // one 'close' listener per wait below
    res.on('close', () => { gone = true; });
    for (let pos = 0; pos < body.length && !gone;) {
      const n = slow && this.rate ? Math.max(512, Math.round((this.rate * STEP) / 1000 / this.active)) : 65536;
      let part = body.subarray(pos, pos + n);
      if (f.cutAfter != null && hit.sent + part.length > f.cutAfter) part = part.subarray(0, f.cutAfter - hit.sent);
      if (f.stallAfter != null && hit.sent >= f.stallAfter) { await new Promise((ok) => res.once('close', ok)); break; } // open, but silent
      const room = part.length ? res.write(part) : true;
      pos += part.length; hit.sent += part.length;
      if (f.cutAfter != null && hit.sent >= f.cutAfter) { setTimeout(() => res.destroy(), 100); gone = true; break; }
      if (!room) await new Promise<void>((ok) => { res.once('drain', ok); res.once('close', ok); });
      if (slow) await new Promise((ok) => setTimeout(ok, STEP));
    }
    if (slow) this.active--;
    if (!gone) { hit.done = true; res.end(); }
  }
}
