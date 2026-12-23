import { DurableObject } from 'cloudflare:workers';
import {
  canReplace,
  channels,
  maxBytes,
  origin,
  path,
  products,
  verifyIndex,
  type Envelope,
  type Index,
  type Product,
  type Track,
} from '@rezics/updater';

type Env = { CHANNELS: DurableObjectNamespace<Channel> };

// The only persistent value for one product and channel is the most recent signed document.
// Synchronous storage keeps the comparison and replacement in a single input gate.
export class Channel extends DurableObject<Env> {
  read() {
    return this.ctx.storage.kv.get<Envelope>('current') ?? null;
  }

  commit(document: Envelope, next: Index) {
    const old = this.read();
    if (old?.payload === document.payload) return true;
    if (old ? !canReplace(JSON.parse(old.payload), next) : next.revision !== 1) return false;
    this.ctx.storage.kv.put('current', document);
    return true;
  }
}

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

function json(value: unknown, status = 200) {
  return Response.json(value, { headers, status });
}
const catalog = {
  schema: 1,
  products: products.map((product) => ({
    product,
    channels: Object.fromEntries(channels.map((channel) => [channel, origin + path(product, channel)])),
  })),
};

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const read = request.method === 'GET' || request.method === 'HEAD';
    if (read && (url.pathname === '/' || url.pathname === '/v1/catalog.json')) return json(catalog);
    const match = /^\/v1\/([a-z-]+)\/([a-z]+)\.json$/.exec(url.pathname);
    const product = match?.[1] as Product,
      channel = match?.[2] as Track;
    if (!products.includes(product) || !channels.includes(channel))
      return json({ error: 'Unknown application or channel' }, 404);
    if (read) {
      const current = await env.CHANNELS.getByName(url.pathname).read();
      if (!current) return json({ error: 'Not initialized' }, 503);
      return json(current);
    }
    if (request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);
    const length = Number(request.headers.get('Content-Length'));
    if (
      !Number.isSafeInteger(length) ||
      length < 1 ||
      length > maxBytes ||
      request.headers.get('Content-Type') !== 'application/json'
    )
      return json({ error: 'Expected a bounded JSON document' }, 400);
    let document: Envelope, next: Index;
    try {
      document = await request.json<Envelope>();
      next = await verifyIndex(document, product, channel);
    } catch {
      return json({ error: 'Invalid signed index' }, 403);
    }
    const { payload, signature } = document;
    const accepted = await env.CHANNELS.getByName(url.pathname).commit({ payload, signature }, next);
    return accepted ? json({ revision: next.revision }) : json({ error: 'Out of order update' }, 409);
  },
} satisfies ExportedHandler<Env>;
