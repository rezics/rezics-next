import { AsyncLocalStorage } from 'node:async_hooks';

type Publication = { etag: string; retain: (encoded: string) => void };
type Observation = { request: Request; publication?: Publication; closed?: boolean };
const observations = new AsyncLocalStorage<Observation>();
const maxBodyBytes = 65_536;

/** Register a candidate from the route. Only a successful, normalized GET
 * on this invocation can supply the bytes. Never re-run the route codec. */
export function observePublicBody(request: Request, etag: string, retain: Publication['retain']) {
  const current = observations.getStore();
  if (!current || current.request !== request || current.closed) return;
  if (current.publication) {
    current.closed = true;
    return;
  }
  current.publication = { etag, retain };
}

async function recordBody(request: Request, response: Response, publication: Publication) {
  if (
    request.signal.aborted ||
    response.status !== 200 ||
    !response.body ||
    response.bodyUsed ||
    response.headers.get('etag') !== publication.etag ||
    response.headers.get('cache-control') !== 'no-cache' ||
    response.headers.has('set-cookie') ||
    response.headers.has('content-encoding') ||
    response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json' ||
    Number(response.headers.get('content-length')) > maxBodyBytes
  )
    return;
  const reader = response.clone().body!.getReader();
  const text = new TextDecoder('utf-8', { fatal: true });
  let encoded = '';
  let size = 0;
  try {
    while (!request.signal.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        if (size && !request.signal.aborted) publication.retain(encoded + text.decode());
        return;
      }
      size += value.byteLength;
      if (size > maxBodyBytes) return;
      encoded += text.decode(value, { stream: true });
    }
  } finally {
    // Cancelling one side of a tee can wait for the client to consume the other.
    void reader.cancel().catch(() => {});
  }
}

export async function withPublicBodyObservation(request: Request, dispatch: () => Promise<Response>) {
  const current: Observation = { request };
  try {
    const response = await observations.run(current, dispatch);
    const publication = current.closed ? undefined : current.publication;
    current.closed = true;
    if (publication) {
      try {
        await recordBody(request, response, publication);
      } catch {
        /* A failed optional capture cannot change the native response. */
      }
    }
    return response;
  } finally {
    current.closed = true;
    delete current.publication;
  }
}

export type PublicRepresentation<Proof> = Readonly<{
  proof: Proof;
  encoded: string;
  expiresAtMs: number;
}>;

type Entry<Proof> = {
  value: PublicRepresentation<Proof>;
  openedAtMs: number;
  bytes: number;
  expiry: ReturnType<typeof setTimeout>;
};

/** Route-owned, process-local public bytes and their immutable input identities.
 * No principals, decisions, request headers, private fields or session envelopes.
 * A lookup is provisional. The caller must prove its own current release, exact
 * inputs and permissions at disclosure, even when a request supplies an ETag. */
export class PublicRepresentations<Proof> {
  private readonly entries = new Map<string, Entry<Proof>>();
  private readonly limits: Readonly<{ maxEntries: number; maxBytes: number; maxEntryBytes: number; ttlMs: number }>;
  private size = 0;

  constructor(limits: PublicRepresentations<Proof>['limits']) {
    if (
      Object.values(limits).some((n) => !Number.isSafeInteger(n) || n < 1) ||
      limits.maxEntryBytes > limits.maxBytes ||
      limits.ttlMs > 2_147_483_647
    )
      throw new RangeError('Invalid public representation limits');
    this.limits = { ...limits };
  }

  get(key: string): PublicRepresentation<Proof> | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    const now = Date.now();
    if (now >= entry.openedAtMs && now < entry.value.expiresAtMs) return entry.value;
    this.drop(key, entry.value);
  }

  drop(key: string, expected: PublicRepresentation<Proof>) {
    const old = this.entries.get(key);
    if (!old || old.value !== expected) return;
    this.entries.delete(key);
    this.size -= old.bytes;
    clearTimeout(old.expiry);
  }

  /** Transfer ownership of immutable proof. Include all retained proof bytes in the bound. */
  set(
    key: string,
    proof: Proof,
    encoded: string,
    {
      openedAtMs = Date.now(),
      proofBytes = Buffer.byteLength(JSON.stringify(proof)),
    }: {
      openedAtMs?: number;
      proofBytes?: number;
    } = {},
  ): PublicRepresentation<Proof> | undefined {
    const now = Date.now();
    const expiresAtMs = openedAtMs + this.limits.ttlMs;
    const bytes = Buffer.byteLength(key) + Buffer.byteLength(encoded) + proofBytes;
    if (
      !Number.isSafeInteger(proofBytes) ||
      proofBytes < 0 ||
      !Number.isSafeInteger(openedAtMs) ||
      openedAtMs > now ||
      expiresAtMs <= now ||
      bytes > this.limits.maxEntryBytes
    )
      return;
    const prior = this.entries.get(key);
    if (prior && prior.openedAtMs > openedAtMs && prior.openedAtMs <= now) return;
    if (prior) this.drop(key, prior.value);
    while (this.entries.size >= this.limits.maxEntries || this.size + bytes > this.limits.maxBytes) {
      const [oldest, old] = this.entries.entries().next().value!;
      this.drop(oldest, old.value);
    }
    const value = Object.freeze({ proof, encoded, expiresAtMs });
    const expiry = setTimeout(() => this.drop(key, value), expiresAtMs - now);
    expiry.unref();
    this.entries.set(key, { value, openedAtMs, bytes, expiry });
    this.size += bytes;
    return value;
  }
}
