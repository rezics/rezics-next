import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { type OpenSearch, OpenSearchError, SearchUnavailableError } from './opensearch.ts';

export type BookRankReceiverKeys = Readonly<{ request: Uint8Array; receipt: Uint8Array }>;
export type BookRankReceiverContext = Readonly<{ deadline: number; signal?: AbortSignal | undefined }>;

/** The receiver proved this operation never entered native ranking. */
export class BookRankCapacityError extends Error {
  constructor() {
    super('Book rank capacity exhausted before dispatch');
    this.name = 'BookRankCapacityError';
  }
}

/** A sealed grant or its drained predecessor refused this unspent attempt before dispatch. */
export class BookRankGrantChangedError extends Error {
  constructor() {
    super('Book rank grant changed before dispatch');
    this.name = 'BookRankGrantChangedError';
  }
}

/** The exact guarded reader refused this window before releasing the scoring query. */
export class BookRankWindowError extends Error {
  constructor() {
    super('Book rank window refused before scoring');
    this.name = 'BookRankWindowError';
  }
}

/** The captured physical reader changed before this scoring query was released. */
export class BookRankReaderChangedError extends BookRankWindowError {
  constructor() {
    super();
    this.message = 'Book rank reader changed before scoring';
    this.name = 'BookRankReaderChangedError';
  }
}
export type BookRankGrant = Readonly<{
  id: string;
  epoch: number;
  index: string;
  index_uuid: string;
  allocation: string;
  boot: string;
  cut: string;
  reader: string;
  slots: number;
  active: number;
  expires: number;
}>;

export type StockBookReaderStamp = Readonly<{
  boot: string;
  reader: string;
  index: string;
  indexUuid: string;
  history: string;
}>;
type Capture = StockBookReaderStamp &
  Readonly<{
    lifetime?: string;
    receipt: Readonly<{ claims: string; mac: string }>;
  }>;
type RankPermit = Pick<BookRankGrant, 'boot' | 'id' | 'epoch' | 'index' | 'expires'> &
  Readonly<{ attempt: string; payload: string }>;
type SignedBookRankReceipt<Operation, Mode> = Readonly<{
  operation: Operation;
  mode: Mode;
  claims: string;
  mac: string;
}>;
export type BookRankReceiver = Readonly<{
  capture(
    target: Readonly<{ index: string; indexUuid: string }>,
    context: BookRankReceiverContext,
  ): Promise<Capture | undefined>;
  activate(
    grant: BookRankGrant,
    context: BookRankReceiverContext,
  ): Promise<
    | (SignedBookRankReceipt<'activation', 'active' | 'drained'> & Readonly<{ spent: number; inFlight: number }>)
    | undefined
  >;
  fence(
    grant: BookRankGrant,
    fence: string,
    context: BookRankReceiverContext,
  ): Promise<SignedBookRankReceipt<'fence', 'pending' | 'drained'> | undefined>;
  fenceTerminated(
    grant: BookRankGrant,
    fence: string,
    predecessorCapture: unknown,
    context: BookRankReceiverContext,
  ): Promise<SignedBookRankReceipt<'termination', 'drained'> | undefined>;
  /** One signed operation. Retain the original grant and attempt after an uncertain response. */
  rank(
    permit: RankPermit,
    context: BookRankReceiverContext,
  ): Promise<Readonly<{ body: unknown; requestDigest: string }>>;
}>;
export type StockBookReaderReceiver = Readonly<{
  captureStockPit(
    target: Readonly<{ index: string; indexUuid: string; pit: string }>,
    context: BookRankReceiverContext,
  ): Promise<StockBookReaderStamp | undefined>;
  stockReaderCurrent(stamp: StockBookReaderStamp, context: BookRankReceiverContext): Promise<boolean>;
}>;

const prefix = '/_rezics_book_rank/';
const indexName = /^[a-z0-9][a-z0-9-]{0,124}-discovery-g[1-9][0-9]{0,14}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const historyUuid = /^[A-Za-z0-9_-]{1,128}$/;
const lifetimeDomain = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}:(?:0|[1-9][0-9]{0,19}):[1-9][0-9]{0,19}$/;

export function isBookRankLifetime(value: unknown): value is string {
  return typeof value === 'string' && lifetimeDomain.test(value);
}
const captureFields = ['boot', 'index', 'index_uuid', 'nonce', 'reader', 'history_uuid'] as const;
const boundCaptureFields = [...captureFields, 'lifetime'] as const;
const stockPitCaptureFields = [...captureFields, 'pit_digest'] as const;
const maxControlBytes = 32 * 1024;
const maxRankBytes = 128 * 1024;

function fields(value: unknown, names: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function label(value: unknown, max = 160): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max && value.isWellFormed();
}

function bounded(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function sameMac(expected: Buffer, received: unknown): received is string {
  return (
    typeof received === 'string' &&
    /^[0-9a-f]{64}$/.test(received) &&
    timingSafeEqual(expected, Buffer.from(received, 'hex'))
  );
}

function timeLeft({ deadline, signal }: BookRankReceiverContext) {
  const remaining = deadline - Date.now();
  if (!Number.isFinite(deadline) || remaining <= 0 || signal?.aborted) throw new SearchUnavailableError();
  return Math.min(Math.ceil(remaining), 2_147_483_647);
}

// Copy only the immutable native grant fields before transport. Issuer rows can carry additional custody metadata.
function wireGrant({
  id,
  epoch,
  index,
  index_uuid,
  allocation,
  boot,
  cut,
  reader,
  slots,
  active,
  expires,
}: BookRankGrant) {
  if (
    !label(id) ||
    !bounded(epoch, 1) ||
    !indexName.test(index) ||
    !label(index_uuid) ||
    !label(allocation) ||
    !uuid.test(boot) ||
    !label(cut) ||
    !uuid.test(reader) ||
    !bounded(slots, 1, 64) ||
    !bounded(active, 1, 4) ||
    !bounded(expires, 1)
  )
    throw new SearchUnavailableError();
  return { id, epoch, index, index_uuid, allocation, boot, cut, reader, slots, active, expires };
}

function receiptMode(value: unknown, { active: limit, ...identity }: BookRankGrant, fence: string | null) {
  const state = ['limit', 'fence', 'mode', 'spent', 'active', 'readers', 'waiting', 'uncertain'];
  if (
    !fields(value, [...Object.keys(identity), ...state]) ||
    !Object.entries(identity).every(([field, expected]) => value[field] === expected) ||
    value.limit !== limit ||
    value.fence !== fence ||
    !bounded(value.spent, 0, identity.slots) ||
    !bounded(value.active, 0, Math.min(limit, value.spent)) ||
    !bounded(value.readers, 0, value.active) ||
    !bounded(value.uncertain, 0, value.active) ||
    value.waiting !== 0
  )
    return;
  if (
    (value.mode === 'drained' && value.active === 0) ||
    (value.mode === 'pending' && value.active > 0) ||
    (value.mode === 'active' && value.uncertain === 0)
  )
    return { mode: value.mode, spent: value.spent, inFlight: value.active };
}

export function createBookRankReceiver(
  engine: Pick<OpenSearch, 'request'>,
  keys: BookRankReceiverKeys,
): BookRankReceiver & StockBookReaderReceiver {
  if (
    !(keys.request instanceof Uint8Array) ||
    keys.request.byteLength !== 32 ||
    !(keys.receipt instanceof Uint8Array) ||
    keys.receipt.byteLength !== 32 ||
    timingSafeEqual(keys.request, keys.receipt)
  )
    throw new TypeError('Book rank requires independent 32-byte signing keys');
  const requestKey = Buffer.from(keys.request);
  const receiptKey = Buffer.from(keys.receipt);

  function sign(purpose: string, value: object) {
    const claims = JSON.stringify(value);
    return {
      claims,
      mac: createHmac('sha256', requestKey)
        .update(purpose + '\n')
        .update(claims)
        .digest('hex'),
    };
  }

  function verifyEnvelope(envelope: unknown, receipt: string) {
    if (!fields(envelope, ['claims', 'mac']) || !label(envelope.claims, maxControlBytes)) return;
    const mac = createHmac('sha256', receiptKey)
      .update(receipt + '\n')
      .update(envelope.claims)
      .digest();
    if (!sameMac(mac, envelope.mac)) return;
    const { claims, mac: signature } = envelope;
    return { claims, mac: signature, parsed: JSON.parse(claims) as unknown };
  }

  async function receiverBoot(context: BookRankReceiverContext) {
    const response = await engine.request('GET', prefix + 'boot', undefined, {
      timeoutMs: timeLeft(context),
      ...(context.signal && { signal: context.signal }),
      maxResponseBytes: maxControlBytes,
    });
    if (response.status !== 200 || !fields(response.body, ['boot'])) return;
    const { boot } = response.body;
    if (typeof boot === 'string' && uuid.test(boot)) return boot;
  }

  async function control(purpose: string, receipt: string, value: object, context: BookRankReceiverContext) {
    const response = await engine.request('POST', prefix + purpose, sign(purpose, value), {
      timeoutMs: timeLeft(context),
      ...(context.signal && { signal: context.signal }),
      maxResponseBytes: maxControlBytes,
    });
    timeLeft(context);
    if (response.status === 200) return verifyEnvelope(response.body, receipt);
  }

  return {
    async capture({ index, indexUuid }, context) {
      if (!indexName.test(index) || !label(indexUuid)) return;
      try {
        const boot = await receiverBoot(context);
        if (!boot) return;
        const nonce = randomUUID();
        const receipt = await control(
          'capture_reader',
          'reader_capture',
          { boot, index, index_uuid: indexUuid, nonce },
          context,
        );
        const captured = receipt?.parsed;
        if (
          receipt &&
          (fields(captured, captureFields) || fields(captured, boundCaptureFields)) &&
          captured.boot === boot &&
          captured.index === index &&
          captured.index_uuid === indexUuid &&
          captured.nonce === nonce &&
          typeof captured.reader === 'string' &&
          uuid.test(captured.reader) &&
          typeof captured.history_uuid === 'string' &&
          historyUuid.test(captured.history_uuid) &&
          (!('lifetime' in captured) || isBookRankLifetime(captured.lifetime))
        )
          return {
            boot,
            reader: captured.reader,
            index,
            indexUuid,
            history: captured.history_uuid,
            ...(typeof captured.lifetime === 'string' && { lifetime: captured.lifetime }),
            receipt: { claims: receipt.claims, mac: receipt.mac },
          };
      } catch {
        return;
      }
    },
    async captureStockPit({ index, indexUuid, pit }, context) {
      if (!indexName.test(index) || !label(indexUuid) || !label(pit, 4096)) return;
      try {
        const boot = await receiverBoot(context);
        if (!boot) return;
        const nonce = randomUUID();
        const receipt = await control(
          'stock_pit_reader',
          'stock_pit_reader_receipt',
          { boot, index, index_uuid: indexUuid, nonce, pit },
          context,
        );
        const captured = receipt?.parsed;
        if (
          fields(captured, stockPitCaptureFields) &&
          captured.boot === boot &&
          captured.index === index &&
          captured.index_uuid === indexUuid &&
          captured.nonce === nonce &&
          captured.pit_digest === createHash('sha256').update(pit).digest('hex') &&
          typeof captured.reader === 'string' &&
          uuid.test(captured.reader) &&
          typeof captured.history_uuid === 'string' &&
          historyUuid.test(captured.history_uuid)
        )
          return { boot, reader: captured.reader, index, indexUuid, history: captured.history_uuid };
      } catch {
        return;
      }
    },
    async stockReaderCurrent({ boot, index, indexUuid, reader, history }, context) {
      if (
        !uuid.test(boot) ||
        !indexName.test(index) ||
        !label(indexUuid) ||
        !uuid.test(reader) ||
        !historyUuid.test(history)
      )
        return false;
      const query = { boot, index, index_uuid: indexUuid, nonce: randomUUID() };
      try {
        const receipt = await control('stock_current_reader', 'stock_current_reader_receipt', query, context);
        const captured = receipt?.parsed;
        return (
          fields(captured, captureFields) &&
          Object.entries(query).every(([key, value]) => captured[key] === value) &&
          captured.reader === reader &&
          captured.history_uuid === history
        );
      } catch {
        return false;
      }
    },
    async activate(value, context) {
      try {
        const grant = wireGrant(value);
        const receipt = await control('activate_reserved', 'activation_receipt', grant, context);
        if (!receipt) return;
        const { parsed, claims, mac } = receipt;
        const state = receiptMode(parsed, grant, null);
        // Activation never acknowledges a stable retirement token.
        if (state?.mode === 'drained' || (state?.mode === 'active' && Date.now() < grant.expires))
          return { ...state, operation: 'activation', mode: state.mode, claims, mac };
      } catch {
        return;
      }
    },
    async fence(value, token, context) {
      if (!label(token)) return;
      try {
        const grant = wireGrant(value);
        const receipt = await control('fence_reserved', 'fence_receipt', { ...grant, fence: token }, context);
        if (!receipt) return;
        const { parsed, claims, mac } = receipt;
        const mode = receiptMode(parsed, grant, token)?.mode;
        if (mode === 'drained' || mode === 'pending') return { operation: 'fence', mode, claims, mac };
      } catch {
        return;
      }
    },
    async fenceTerminated(value, fence, predecessorCapture, context) {
      if (!uuid.test(fence)) return;
      try {
        const grant = wireGrant(value);
        const capture = verifyEnvelope(predecessorCapture, 'reader_capture');
        const previous = capture?.parsed;
        if (
          !capture ||
          !fields(previous, boundCaptureFields) ||
          previous.boot !== grant.boot ||
          previous.index !== grant.index ||
          previous.index_uuid !== grant.index_uuid ||
          previous.reader !== grant.reader ||
          !isBookRankLifetime(previous.lifetime)
        )
          return;
        const boot = await receiverBoot(context);
        if (!boot || boot === grant.boot) return;
        const nonce = randomUUID();
        const receipt = await control(
          'fence_terminated',
          'termination_receipt',
          {
            ...grant,
            previous_boot: grant.boot,
            boot,
            fence,
            nonce,
            capture_claims: capture.claims,
            capture_mac: capture.mac,
          },
          context,
        );
        if (!receipt) return;
        const { active: limit, ...identity } = grant;
        const expected = {
          ...identity,
          limit,
          fence,
          mode: 'drained',
          active: 0,
          readers: 0,
          waiting: 0,
          uncertain: 0,
          successor_boot: boot,
          lifetime: previous.lifetime,
          nonce,
        };
        const { parsed, claims, mac } = receipt;
        if (
          fields(parsed, Object.keys(expected)) &&
          Object.entries(expected).every(([key, val]) => parsed[key] === val)
        )
          return { operation: 'termination', mode: 'drained', claims, mac };
      } catch {
        return;
      }
    },
    async rank({ boot, id, epoch, index, attempt, expires, payload }, context) {
      const now = Date.now();
      if (
        !uuid.test(boot) ||
        !label(id) ||
        !bounded(epoch, 1) ||
        !indexName.test(index) ||
        typeof attempt !== 'string' ||
        !uuid.test(attempt) ||
        !bounded(expires, now + 1, now + 15_000) ||
        !label(payload, 60_000)
      )
        throw new SearchUnavailableError();
      const digest = createHash('sha256').update(payload).digest('hex');
      const envelope = sign('search_signed', { boot, id, epoch, index, attempt, expires, payload, digest });
      const requestDigest = createHash('sha256').update(envelope.claims).digest('hex');
      let verified = false;
      const response = await engine
        .request('POST', prefix + 'search_signed', envelope, {
          timeoutMs: timeLeft(context),
          ...(context.signal && { signal: context.signal }),
          maxResponseBytes: maxRankBytes,
          verifySuccessfulResponse(headers, body) {
            const expected = createHmac('sha256', receiptKey)
              .update('rezics-book-rank-response-v1\n' + requestDigest + '\n200\n')
              .update(body)
              .digest();
            if (
              !body.length ||
              body.length > maxRankBytes ||
              !sameMac(expected, headers.get('x-rezics-book-rank-receipt'))
            )
              throw new SearchUnavailableError();
            verified = true;
          },
        })
        .catch((error: unknown) => {
          if (error instanceof OpenSearchError && error.status === 429) {
            const refusal = verifyEnvelope(error.body, 'rank_capacity_receipt')?.parsed;
            if (fields(refusal, ['request']) && refusal.request === requestDigest) {
              timeLeft(context);
              throw new BookRankCapacityError();
            }
          }
          if (error instanceof OpenSearchError && error.status === 409) {
            const grant = verifyEnvelope(error.body, 'rank_grant_changed_receipt')?.parsed;
            if (fields(grant, ['request']) && grant.request === requestDigest) {
              timeLeft(context);
              throw new BookRankGrantChangedError();
            }
            const reader = verifyEnvelope(error.body, 'rank_reader_refusal_receipt')?.parsed;
            if (fields(reader, ['request']) && reader.request === requestDigest) {
              timeLeft(context);
              throw new BookRankReaderChangedError();
            }
            const refusal = verifyEnvelope(error.body, 'rank_window_receipt')?.parsed;
            if (fields(refusal, ['request']) && refusal.request === requestDigest) {
              timeLeft(context);
              throw new BookRankWindowError();
            }
          }
          throw error;
        });
      timeLeft(context);
      if (!verified || response.status !== 200) throw new SearchUnavailableError();
      return { body: response.body, requestDigest };
    },
  };
}
