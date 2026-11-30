import { once } from 'node:events';
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { ReleasedTransportBoundary } from './released-discovery-runtime.ts';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type BulkItem = { index: string; id: string };
type BulkRequest = { path: string; bulkItem: BulkItem };
type SearchProxyBoundary = ReleasedTransportBoundary & { bulkItem?: BulkItem; repeat?: true };
const MAX_GATE_BODY_BYTES = 1024 * 1024;
const bulkPath = /^\/_bulk(?:\?|$)/;

function includesBulkItem(items: readonly BulkItem[], match: BulkItem) {
  return items.some(({ index, id }) => index === match.index && id === match.id);
}

async function readGateBody(incoming: IncomingMessage): Promise<{ bytes: Buffer; overflow?: Buffer }> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (size + bytes.length > MAX_GATE_BODY_BYTES) return { bytes: Buffer.concat(chunks, size), overflow: bytes };
    chunks.push(bytes);
    size += bytes.length;
  }
  return { bytes: Buffer.concat(chunks, size) };
}

function ordinaryBulkItems(body: Buffer): BulkItem[] {
  const lines = body.toString().split('\n');
  if (lines.at(-1) === '') lines.pop();
  const items: BulkItem[] = [];
  try {
    for (let line = 0; line < lines.length; line++) {
      const metadata: unknown = JSON.parse(lines[line]!);
      if (!record(metadata)) return [];
      const [operation, extra] = Object.keys(metadata);
      if (!operation || extra || !['index', 'delete', 'create', 'update'].includes(operation)) return [];
      const action = metadata[operation];
      if (!record(action)) return [];
      if (operation !== 'delete') {
        line++;
        if (line === lines.length) return [];
      }
      if (
        (operation === 'index' || operation === 'delete') &&
        typeof action._index === 'string' &&
        typeof action._id === 'string'
      )
        items.push({ index: action._index, id: action._id });
    }
  } catch {
    // Forward invalid NDJSON unchanged so the engine supplies its ordinary response.
    return [];
  }
  return items;
}

/** The proxy retains a stable port across a genuine connectivity outage. */
export async function searchProxy(endpoint: string) {
  const target = new URL(endpoint);
  const forward = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstreams = new Set<ReturnType<typeof httpRequest>>();
  type Gate = SearchProxyBoundary & {
    hit(): void;
    disconnect(): void;
    clients: Set<ServerResponse>;
    wait: Promise<void>;
    release(): void;
    claimed: boolean;
    discarded: boolean;
  };
  const gates = new Set<Gate>();
  const bulkRejections = new Set<BulkRequest>();
  let closed = false;
  let lostAlias: string | undefined;
  let lostAliasResponses = 0;
  const awaiting = (gate: Gate, incoming: IncomingMessage) =>
    (!gate.claimed || gate.repeat) && gate.method === incoming.method && gate.path === incoming.url;
  async function boundary(
    phase: Gate['phase'],
    incoming: IncomingMessage,
    outgoing: ServerResponse,
    items: readonly BulkItem[],
  ) {
    if (incoming.aborted || outgoing.destroyed) return;
    const gate = [...gates].find((gate) => {
      if (!awaiting(gate, incoming) || gate.phase !== phase) return false;
      const match = gate.bulkItem;
      return !match || includesBulkItem(items, match);
    });
    if (!gate) return;
    gate.claimed = true;
    gate.clients.add(outgoing);
    outgoing.once('close', gate.disconnect);
    gate.hit();
    try {
      await gate.wait;
    } finally {
      outgoing.off('close', gate.disconnect);
      gate.clients.delete(outgoing);
    }
  }
  const server = createServer((incoming, outgoing) => {
    void (async () => {
      const candidates = [...gates].filter((gate) => awaiting(gate, incoming));
      const rejections =
        incoming.method === 'POST' ? [...bulkRejections].filter(({ path }) => path === incoming.url) : [];
      const inspectItems = rejections.length > 0 || candidates.some((gate) => gate.bulkItem);
      // Copy each bounded body before a repeating request gate parks concurrent deliveries.
      const buffered =
        Number(incoming.headers['content-length'] ?? 0) <= MAX_GATE_BODY_BYTES &&
        (inspectItems || candidates.some((gate) => gate.repeat && gate.phase === 'request'))
          ? await readGateBody(incoming)
          : undefined;
      const items = inspectItems && buffered && !buffered.overflow ? ordinaryBulkItems(buffered.bytes) : [];
      if (
        candidates.some(
          (gate) =>
            gate.discarded && gate.phase === 'request' && (!gate.bulkItem || includesBulkItem(items, gate.bulkItem)),
        )
      ) {
        outgoing.destroy();
        return;
      }
      const reject = rejections.find((rule) => bulkRejections.has(rule) && includesBulkItem(items, rule.bulkItem));
      if (reject && !incoming.aborted && !outgoing.destroyed) {
        bulkRejections.delete(reject);
        const error = {
          type: 'circuit_breaking_exception',
          reason:
            '[in_flight_requests] Data too large, data for [<http_request>] would exceed the circuit breaker limit',
        };
        // Reject before the request barrier and before creating the upstream request.
        outgoing.writeHead(429, { 'content-type': 'application/json' });
        outgoing.end(JSON.stringify({ error: { ...error, root_cause: [error] }, status: 429 }));
        return;
      }
      await boundary('request', incoming, outgoing, items);
      if (incoming.aborted || (!buffered && incoming.destroyed) || outgoing.destroyed) return;
      const alias = incoming.method === 'POST' && incoming.url === '/_aliases' ? lostAlias : undefined;
      const aliasBody =
        alias === undefined
          ? undefined
          : buffered && !buffered.overflow
            ? Promise.resolve(buffered.bytes)
            : new Promise<Buffer>((resolve, reject) => {
                const chunks = buffered?.overflow ? [buffered.bytes, buffered.overflow] : [];
                incoming.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
                incoming.once('error', reject);
                incoming.once('end', () => resolve(Buffer.concat(chunks)));
              });
      const losesAlias = aliasBody?.then((bytes) => {
        const body = JSON.parse(bytes.toString()) as { actions: { add?: { alias: string } }[] };
        return body.actions.some((action) => action.add?.alias === alias);
      });
      void losesAlias?.catch(() => outgoing.destroy());
      const upstream = forward(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port,
          method: incoming.method,
          path: incoming.url,
          headers: incoming.rawHeaders,
        },
        (response) => {
          // Retain the native stream under Node's backpressure while delivery is paused.
          void boundary('response', incoming, outgoing, items)
            .then(async () => {
              // The actual node has applied this request. Drop only its response to the fixture's read alias.
              if ((await losesAlias) && lostAlias === alias && response.statusCode === 200) {
                lostAlias = undefined;
                lostAliasResponses++;
                outgoing.destroy();
                response.destroy();
                return;
              }
              if (outgoing.destroyed) return response.destroy();
              outgoing.writeHead(response.statusCode!, response.statusMessage, response.rawHeaders);
              response.pipe(outgoing);
            })
            .catch(() => outgoing.destroy());
        },
      );
      upstreams.add(upstream);
      upstream.once('close', () => upstreams.delete(upstream));
      upstream.on('error', () => {
        if (!outgoing.headersSent) outgoing.writeHead(502);
        outgoing.end();
      });
      outgoing.once('close', () => upstream.destroy());
      if (buffered && !buffered.overflow) upstream.end(buffered.bytes);
      else {
        if (buffered?.overflow) {
          upstream.write(buffered.bytes);
          upstream.write(buffered.overflow);
        }
        incoming.pipe(upstream);
      }
    })().catch(() => outgoing.destroy());
  });
  let port = 0;
  async function up() {
    if (server.listening) return;
    server.listen({ host: '127.0.0.1', port });
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Search proxy did not bind');
    port = address.port;
  }
  async function down() {
    for (const upstream of upstreams) upstream.destroy();
    if (!server.listening) return;
    const stopped = new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    server.closeAllConnections();
    await stopped;
  }
  await up();
  return {
    url: `http://127.0.0.1:${port}`,
    loseAliasResponse(alias: string) {
      lostAlias = alias;
    },
    lostAliasResponses: () => lostAliasResponses,
    up,
    down,
    rejectBulkRequestOnce({ path, bulkItem }: BulkRequest): () => void {
      if (closed) throw new Error('Search proxy is closed');
      if (!bulkPath.test(path) || !bulkItem.index || !bulkItem.id)
        throw new Error('Bulk rejection requires a POST bulk path, write alias and original ID');
      const rule = { path, bulkItem: { ...bulkItem } };
      bulkRejections.add(rule);
      return () => {
        bulkRejections.delete(rule);
      };
    },
    barrier(input: SearchProxyBoundary) {
      if (closed) throw new Error('Search proxy is closed');
      if (!['request', 'response'].includes(input.phase) || !input.path.startsWith('/'))
        throw new Error('Search transport barriers require a phase and an exact absolute HTTP path');
      if (
        input.bulkItem &&
        (input.method !== 'POST' || !bulkPath.test(input.path) || !input.bulkItem.index || !input.bulkItem.id)
      )
        throw new Error('Bulk item barriers require a POST bulk path, write alias and original ID');
      if (gates.size >= 16) throw new Error('Search proxy permits at most 16 retained transport barriers');
      let hit!: () => void;
      let disconnect!: () => void;
      let release!: () => void;
      const reached = new Promise<void>((resolve) => (hit = resolve));
      const disconnected = new Promise<void>((resolve) => (disconnect = resolve));
      const wait = new Promise<void>((resolve) => (release = resolve));
      const gate: Gate = {
        ...input,
        hit,
        disconnect,
        clients: new Set(),
        wait,
        claimed: false,
        discarded: false,
        release() {
          gates.delete(gate);
          release();
        },
      };
      gates.add(gate);
      return {
        reached,
        disconnected,
        release: gate.release,
        discard() {
          // A request can still be reading its body when the gate is discarded.
          gate.discarded = true;
          for (const client of gate.clients) client.destroy();
          gate.release();
        },
      };
    },
    releaseBarriers() {
      for (const gate of gates) gate.release();
    },
    async close() {
      closed = true;
      bulkRejections.clear();
      for (const gate of gates) gate.release();
      await down();
    },
  };
}
