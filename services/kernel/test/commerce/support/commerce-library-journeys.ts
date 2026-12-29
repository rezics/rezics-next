/**
 * Commerce and Library scenario catalog and native walk helpers.
 * The seeded page walk in apps/web/tests/native/commerce-library-journeys.walk.ts
 * uses these 26 scenarios. Public availability is defined in docs/products/scope.md.
 */
import { isDeepStrictEqual } from 'node:util';
import { routeOf } from '../../../src/route/contract.ts';
import { fromPlainText } from '@rezics/document';

export const GLOBAL_CONTEXT = '00000000-0000-8000-8000-000000000000';
export const STANDARD_QUESTION = '00000000-0000-7000-8000-000000000001';
export const FIRST_PUBLIC_JOURNEYS = [
  {
    id: 'offer-management',
    title: 'Offer management',
    pages: ['/creator/offers', '/creator/offers/new'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'purchase',
    title: 'Purchase',
    pages: ['/offers/:id'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'owned-use',
    title: 'Owned use',
    pages: ['/orders/:id', '/orders'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'payment-repair',
    title: 'Payment repair',
    pages: ['/orders/:id'],
    personas: ['owner', 'repair'],
  },
  {
    id: 'creator-money',
    title: 'Creator money',
    pages: ['/creator/sales', '/creator/statements'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'financial-lifecycle',
    title: 'Financial lifecycle',
    pages: ['/orders', '/entitlements'],
    personas: ['owner', 'suspended/terminal'],
  },
  {
    id: 'entry-facts',
    title: 'Entry facts',
    pages: ['/library'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'profiles',
    title: 'Profiles',
    pages: ['/settings'],
    personas: ['owner', 'other'],
  },
  {
    id: 'labels',
    title: 'Labels',
    pages: ['/library/labels'],
    personas: ['owner', 'other'],
  },
  {
    id: 'progress',
    title: 'Progress',
    pages: ['/library/progress', '/library/progress/:id'],
    personas: ['owner'],
  },
  {
    id: 'sessions',
    title: 'Sessions',
    pages: ['/library/progress/:id', '/library/history'],
    personas: ['owner'],
  },
  {
    id: 'copies-and-loans',
    title: 'Copies and loans',
    pages: ['/library/copies'],
    personas: ['owner'],
  },
  {
    id: 'everything-and-filters',
    title: 'Everything and filters',
    pages: ['/library'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'liked-and-score',
    title: 'Liked and score',
    pages: ['/library', '/library/ratings'],
    personas: ['owner'],
  },
  {
    id: 'continue',
    title: 'Continue',
    pages: ['/library/continue'],
    personas: ['owner', 'anonymous'],
  },
  {
    id: 'curated-collections',
    title: 'Curated Collections',
    pages: ['/library/collections', '/collections/new'],
    personas: ['owner'],
  },
  {
    id: 'collection-reading',
    title: 'Collection reading',
    pages: ['/collections/:id'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'collection-publication',
    title: 'Collection publication',
    pages: ['/collections/:id'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'pins-and-return',
    title: 'Pins and return',
    pages: ['/library', '/collections/:id'],
    personas: ['owner'],
  },
  {
    id: 'undo-and-archive',
    title: 'Undo and archive',
    pages: ['/library'],
    personas: ['owner'],
  },
  {
    id: 'personal-history',
    title: 'Personal history',
    pages: ['/library/history', '/library/logs'],
    personas: ['owner', 'anonymous'],
  },
  {
    id: 'published-logs',
    title: 'Published Logs',
    pages: ['/logs/:id', '/library/logs'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'library-lifecycle',
    title: 'Library lifecycle',
    pages: ['/library'],
    personas: ['owner', 'anonymous'],
  },
  {
    id: 'follow-edges',
    title: 'Follow edges',
    pages: ['/library/following'],
    personas: ['owner', 'other'],
  },
  {
    id: 'following',
    title: 'Following',
    pages: ['/library/following'],
    personas: ['owner', 'other', 'anonymous'],
  },
  {
    id: 'follower-counts',
    title: 'Follower counts',
    pages: ['/library/follow-counts'],
    personas: ['owner', 'other', 'anonymous'],
  },
] as const;

export type JourneyId = (typeof FIRST_PUBLIC_JOURNEYS)[number]['id'];
export type Json = Record<string, unknown>;
export type PersonaKind = 'owner' | 'other' | 'anonymous' | 'repair' | 'suspended/terminal';

export type KernelCall = {
  method: string;
  path: string;
  status: number;
  value: Json;
  command: string;
  headers: Record<string, string>;
};

export type NativeStep = {
  name: string;
  command: string;
  ok: boolean;
  status?: number;
  observed?: unknown;
  expected?: string;
  error?: string;
};

export type JourneyWalkRow = {
  journey: JourneyId;
  title: string;
  result: 'PASS' | 'FAIL';
  revision: string;
  utc: string;
  elapsedSeconds: number;
  persona: string;
  firstDiffering?: { command: string; expected: string; observed: string };
  evidence: string;
  steps: NativeStep[];
  pages: string[];
};

export type WalkReport = {
  revision: string;
  utc: string;
  passing: number;
  total: 26;
  slowestFailing: JourneyWalkRow | null;
  rows: JourneyWalkRow[];
};

export type WalkAccount = { bearer: string; accountId: string };

export type WalkIdentities = {
  workId: string;
  collectionId?: string;
  offer?: Awaited<ReturnType<typeof createEditionOffer>>;
  orderId?: string;
  entitlementId?: string;
  sessionId?: string;
  copyId?: string;
  ownedCollectionId?: string;
  ownedCollectionTitle?: string;
  ownedCollectionRevision?: number;
  publishedLogId?: string;
};

export type WalkCallOptions = {
  bearer?: string | undefined;
  body?: unknown;
  query?: Record<string, string>;
  headers?: Record<string, string>;
};

export type WalkKernel = {
  origin: string;
  call(method: string, path: string, options?: WalkCallOptions): Promise<KernelCall>;
};

export type JourneyContext = {
  kernel: WalkKernel;
  revision: string;
  owner: WalkAccount;
  other: WalkAccount;
  identities: WalkIdentities;
};

if (FIRST_PUBLIC_JOURNEYS.length !== 26) throw new Error(`first-public catalog has ${FIRST_PUBLIC_JOURNEYS.length}`);

export function requireId(value: unknown, label: string): string {
  if (typeof value !== 'string' || routeOf(value) === null) throw new Error(`${label} is not a native identity`);
  return value;
}

export function publicFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, 32).map(publicFields);
  if (!value || typeof value !== 'object') return value;
  const output: Json = {};
  for (const [key, field] of Object.entries(value as Json)) {
    if (/token|password|cookie|authorization|secret|credential|checkoutUrl|^body$|^text$/i.test(key)) continue;
    output[key] = publicFields(field);
  }
  return output;
}

export function createWalkKernel(origin: string, timeoutMs = 30_000): WalkKernel {
  const base = new URL(origin).origin;
  return {
    origin: base,
    async call(method, path, options = {}) {
      const url = new URL(path, base);
      for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value);
      const headers: Record<string, string> = {
        'accept-language': 'en',
        ...(options.headers ?? {}),
      };
      if (options.body !== undefined) headers['content-type'] = 'application/json';
      if (method !== 'GET' && method !== 'HEAD' && !headers['idempotency-key'])
        headers['idempotency-key'] = JSON.stringify(crypto.randomUUID());
      if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
      const response = await fetch(url, {
        method,
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
        redirect: 'error',
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
      const text = await response.text();
      let value: Json = {};
      if (text) {
        try {
          value = JSON.parse(text) as Json;
        } catch {
          value = { text: text.slice(0, 400) };
        }
      }
      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((headerValue, name) => {
        responseHeaders[name.toLowerCase()] = headerValue;
      });
      return {
        method,
        path: `${url.pathname}${url.search}`,
        status: response.status,
        value,
        command: `${method} ${url.pathname}`,
        headers: responseHeaders,
      };
    },
  };
}

export function checkoutSessionIdFromUrl(checkoutUrl: string): string | undefined {
  try {
    const url = new URL(checkoutUrl);
    if (url.origin !== 'https://checkout.stripe.com' || url.username || url.password) return undefined;
    const match = /^\/c\/pay\/(cs_(?:test_)?[A-Za-z0-9]+)$/.exec(url.pathname);
    return match?.[1];
  } catch {
    return undefined;
  }
}

export function walkStripeOrigin(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const host = env.STRIPE_API_HOST;
  if (!host) return undefined;
  try {
    const url = new URL(host);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== '/') return undefined;
    if (url.username || url.password || url.search || url.hash) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function nested(value: Json, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (!current || typeof current !== 'object') return undefined;
    return (current as Json)[key];
  }, value);
}

function asRecord(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

class JourneyFailure extends Error {
  constructor(
    readonly command: string,
    readonly expected: string,
    readonly observed: string,
    readonly steps: NativeStep[] = [],
  ) {
    super(`${command}: expected ${expected}, observed ${observed}`);
    this.name = 'JourneyFailure';
  }
}

class Recorder {
  readonly steps: NativeStep[] = [];
  constructor(
    readonly kernel: WalkKernel,
    readonly bearer: string,
  ) {}

  async expect(
    name: string,
    method: string,
    path: string,
    allowed: readonly number[],
    options: WalkCallOptions = {},
  ): Promise<KernelCall> {
    // An explicit undefined is the anonymous persona.
    const call = await this.kernel.call(method, path, { bearer: this.bearer, ...options });
    const ok = allowed.includes(call.status);
    this.steps.push({
      name,
      command: call.command,
      ok,
      status: call.status,
      observed: publicFields(call.value),
      expected: `HTTP ${allowed.join('|')}`,
    });
    if (!ok)
      throw new JourneyFailure(
        call.command,
        `HTTP ${allowed.join('|')}`,
        `HTTP ${call.status} ${JSON.stringify(publicFields(call.value)).slice(0, 400)}`,
        this.steps,
      );
    return call;
  }

  async id(
    name: string,
    method: string,
    path: string,
    allowed: readonly number[],
    field: string,
    options: WalkCallOptions = {},
  ): Promise<{ call: KernelCall; id: string }> {
    const call = await this.expect(name, method, path, allowed, options);
    const id = requireId(nested(call.value, field), `${name} ${field}`);
    return { call, id };
  }

  check(call: KernelCall, matches: boolean, expected: string) {
    if (matches) return;
    const evidence = publicFields(call.value);
    this.steps.push({ name: expected, command: call.command, ok: false, expected, observed: evidence });
    throw new JourneyFailure(call.command, expected, JSON.stringify(evidence).slice(0, 400), this.steps);
  }

  async waitFor(name: string, path: string, matches: (value: Json) => boolean, options: WalkCallOptions = {}) {
    const deadline = Date.now() + 90_000;
    for (;;) {
      const call = await this.kernel.call('GET', path, { bearer: this.bearer, ...options });
      const ok = call.status === 200 && matches(call.value);
      if (ok || call.status !== 200 || Date.now() >= deadline) {
        const observed = publicFields(call.value);
        this.steps.push({ name, command: call.command, ok, status: call.status, observed });
        if (ok) return call;
        const detail = JSON.stringify(observed).slice(0, 400);
        throw new JourneyFailure(call.command, name, `HTTP ${call.status} ${detail}`, this.steps);
      }
      await Bun.sleep(500);
    }
  }
}

export async function settleWalkCheckout(kernel: WalkKernel, checkoutUrl: string, stripeOrigin: string): Promise<void> {
  const sessionId = checkoutSessionIdFromUrl(checkoutUrl);
  if (!sessionId) throw new JourneyFailure('POST /v1/orders', 'hosted Checkout session', 'invalid checkout URL');
  const pay = await fetch(`${stripeOrigin}/walk/pay`, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  if (!pay.ok) throw new JourneyFailure('POST /walk/pay', 'signed fixture pay', `HTTP ${pay.status}`);
  const signed = await fetch(`${stripeOrigin}/walk/event`, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'checkout.session.completed', objectId: sessionId }),
  });
  if (!signed.ok)
    throw new JourneyFailure('POST /walk/event', 'signed checkout.session.completed', `HTTP ${signed.status}`);
  const payload = (await signed.json()) as { bytes?: unknown; headers?: unknown };
  const bytes = typeof payload.bytes === 'string' ? payload.bytes : undefined;
  const headers =
    payload.headers && typeof payload.headers === 'object' ? (payload.headers as Record<string, string>) : undefined;
  const signature = headers?.['stripe-signature'];
  if (!bytes || !signature)
    throw new JourneyFailure('POST /walk/event', 'signed webhook bytes', 'invalid fixture response');
  const webhook = await fetch(`${kernel.origin}/v1/webhooks/stripe`, {
    method: 'POST',
    redirect: 'error',
    headers: { 'stripe-signature': signature },
    body: bytes,
  });
  if (!webhook.ok) throw new JourneyFailure('POST /v1/webhooks/stripe', 'HTTP 200 received', `HTTP ${webhook.status}`);
}

async function createEditionOffer(
  rec: Recorder,
  seller: string,
  home: { schemeId: string; placeId: string },
  title: string,
) {
  const subject = await rec.id('edition subject', 'POST', '/v1/subjects', [201], 'subject.id', {
    body: {
      type: 'skos:Concept',
      labels: { en: title },
      statements: {
        'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: home.schemeId } }],
      },
    },
  });
  const text = `Walk edition body ${crypto.randomUUID()}`;
  const thread = await rec.id('protected source', 'POST', '/v1/threads', [201], 'thread.id', {
    body: {
      title,
      body: fromPlainText(text),
      licence: 'CC0-1.0',
      subjectIds: [subject.id],
      placeId: home.placeId,
      visibility: 'protected',
    },
  });
  const source = asRecord(thread.call.value.thread);
  const firstPost = asRecord(source.firstPost);
  const postId = requireId(firstPost.id, 'edition post');
  const revisionId = requireId(firstPost.revisionId, 'edition revision');
  const sha256 = firstPost.sha256;
  rec.check(
    thread.call,
    source.placeId === home.placeId &&
      source.visibility === 'protected' &&
      firstPost.authorId === seller &&
      typeof sha256 === 'string' &&
      /^[a-f0-9]{64}$/.test(sha256),
    'seller-authored protected revision in the selected Realm',
  );
  const edition = await rec.id('content edition', 'POST', '/v1/contentEditions', [201], 'editionId', {
    body: { postId, revisionId, targetSubjectId: subject.id },
  });
  const published = await rec.expect('publish edition', 'POST', `/v1/contentEditions/${edition.id}:publish`, [200], {
    headers: { 'if-match': JSON.stringify(edition.call.value.editionRevision) },
    body: {},
  });
  rec.check(published, published.value.editionId === edition.id, 'exact draft published');
  const body = {
    contentEditionId: edition.id,
    title,
    currency: 'usd',
    unitAmountMinor: 1200,
    taxCode: 'txcd_10302000',
  };
  const created = await rec.id('create offer', 'POST', '/v1/offers', [201], 'offer.id', { body });
  const saleTermsReference = nested(created.call.value, 'offer.contentEdition.saleTermsReference');
  rec.check(created.call, typeof saleTermsReference === 'string' && !!saleTermsReference, 'captured sale terms');
  const terms = {
    creatorAccountId: seller,
    targetSubjectId: subject.id,
    benefit: {
      kind: 'content-edition',
      resourceType: 'content.edition',
      resource: { id: edition.id, route: routeOf(edition.id) },
      version: { revisionId, sha256 },
      action: 'edition:read',
    },
    source: { licence: 'CC0-1.0' },
    saleTermsReference,
    delivery: 'fixed-content-edition',
    acquisition: 'one-time-account-bound',
    quantity: 1,
  };
  const read = await rec.expect('public offer', 'GET', `/v1/offers/${created.id}`, [200], { bearer: undefined });
  const offer = asRecord(read.value.offer);
  const revision = offer.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)
    throw new JourneyFailure(read.command, 'positive public offer revision', 'missing or invalid revision', rec.steps);
  rec.check(
    read,
    offer.id === created.id &&
      offer.state === 'active' &&
      offer.targetSubjectId === subject.id &&
      offer.currency === body.currency &&
      offer.unitAmountMinor === body.unitAmountMinor &&
      isDeepStrictEqual(offer.contentEdition, terms) &&
      !JSON.stringify(offer).includes(text),
    'public fixed edition and price without protected source',
  );
  return { id: created.id, revision, body, terms, text, threadId: thread.id, postId };
}

type Runner = (ctx: JourneyContext) => Promise<{ persona: string; steps: NativeStep[]; pages: string[] }>;

const offerManagement: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('owner offer list', 'GET', '/v1/offers', [200]);
  await rec.expect('anonymous offer list', 'GET', '/v1/offers', [401, 403], { bearer: undefined });
  const suffix = crypto.randomUUID();
  const scheme = await rec.id('edition scheme', 'POST', '/v1/subjects', [201], 'subject.id', {
    body: { type: 'skos:ConceptScheme', labels: { en: `Walk edition scheme ${suffix}` } },
  });
  const realm = await rec.id('edition Realm', 'POST', '/v1/realms', [201], 'realm.realmId', {
    body: { title: `Walk editions ${suffix}`, visibility: 'public', contextId: GLOBAL_CONTEXT },
  });
  const home = { schemeId: scheme.id, placeId: realm.id };
  const first = await createEditionOffer(rec, ctx.owner.accountId, home, 'Walk first-public offer');
  const path = `/v1/offers/${first.id}`;
  await rec.expect('revise price', 'PATCH', path, [200], {
    body: { unitAmountMinor: 1500, expectedRevision: first.revision },
  });
  // The write response omits the revision. Re-read the exact terms before delisting.
  const current = await rec.expect('revised public price', 'GET', path, [200], { bearer: undefined });
  const revised = asRecord(current.value.offer);
  rec.check(
    current,
    revised.revision === first.revision + 1 &&
      revised.currency === first.body.currency &&
      revised.unitAmountMinor === 1500 &&
      isDeepStrictEqual(revised.contentEdition, first.terms),
    'same edition at revised price',
  );
  await rec.expect('delist offer', 'POST', `${path}:delist`, [200], { body: { expectedRevision: revised.revision } });
  await rec.expect('delisted public read', 'GET', path, [404], { bearer: undefined });
  const live = await createEditionOffer(rec, ctx.owner.accountId, home, 'Walk live offer');
  await rec.expect('other cannot create', 'POST', '/v1/offers', [403], {
    bearer: ctx.other.bearer,
    body: { ...live.body, title: 'Other offer' },
  });
  // Parent visibility allows checking the delivery chain. No Post or edition grant is supplied.
  await rec.expect('buyer can read the parent thread', 'POST', '/v1/grants', [201], {
    body: {
      resource: { route: routeOf(live.threadId), id: live.threadId },
      subject: { kind: 'account', id: ctx.other.accountId },
      actions: ['thread:read'],
      valid: '(,)',
    },
  });
  ctx.identities.offer = live;
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: ['/creator/offers', '/creator/offers/new', `/offers/${live.id}`],
  };
};

const purchase: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const offer = ctx.identities.offer;
  if (!offer) throw new JourneyFailure('POST /v1/orders', 'live offer from Offer management', 'offer identity missing');
  const { targetSubjectId, benefit } = offer.terms;
  const matches = (item: Json) =>
    item.id === offer.id &&
    item.revision === offer.revision &&
    item.targetSubjectId === targetSubjectId &&
    item.unitAmountMinor === offer.body.unitAmountMinor &&
    item.currency === offer.body.currency &&
    isDeepStrictEqual(item.contentEdition, offer.terms);
  await rec.waitFor(
    'subject lists the live offer',
    `/v1/subjects/${targetSubjectId}/offers`,
    ({ offers }) => Array.isArray(offers) && offers.some(matches),
    { bearer: undefined },
  );
  const detail = await rec.expect('public offer page data', 'GET', `/v1/offers/${offer.id}`, [200], {
    bearer: undefined,
  });
  rec.check(detail, matches(asRecord(detail.value.offer)), 'same public price and revision as discovery');
  const revision = `/v1/contentEditions/${benefit.resource.id}/revision`;
  await rec.expect('unpaid reader', 'GET', revision, [404]);
  await rec.expect('anonymous reader', 'GET', revision, [401], { bearer: undefined });
  const body = { offerId: offer.id, expectedOfferRevision: offer.revision };
  await rec.expect('anonymous cannot buy', 'POST', '/v1/orders', [401, 403], { bearer: undefined, body });
  const order = await rec.id('create order', 'POST', '/v1/orders', [201], 'order.id', { body });
  const created = asRecord(order.call.value.order);
  rec.check(
    order.call,
    created.offerId === offer.id &&
      created.entitlementId === null &&
      isDeepStrictEqual(created.contentEdition, offer.terms),
    'checkout reserves the advertised edition without granting access',
  );
  const checkout = created.checkoutUrl;
  if (typeof checkout !== 'string' || !checkout)
    throw new JourneyFailure(order.call.command, 'hosted checkout URL', 'missing', rec.steps);
  const stripeOrigin = walkStripeOrigin();
  if (!stripeOrigin)
    throw new JourneyFailure(order.call.command, 'signed walk Stripe origin', 'STRIPE_API_HOST missing', rec.steps);
  await settleWalkCheckout(ctx.kernel, checkout, stripeOrigin);
  const paid = await rec.waitFor('paid order', `/v1/orders/${order.id}`, (value) => {
    const receipt = asRecord(value.order);
    return receipt.settlement === 'paid' && typeof receipt.entitlementId === 'string';
  });
  const receipt = asRecord(paid.value.order);
  rec.check(
    paid,
    receipt.id === order.id &&
      receipt.offerId === offer.id &&
      receipt.targetSubjectId === targetSubjectId &&
      receipt.currency === offer.body.currency &&
      receipt.unitAmountMinor === offer.body.unitAmountMinor &&
      receipt.taxCode === offer.body.taxCode &&
      isDeepStrictEqual(receipt.contentEdition, offer.terms),
    'receipt retains paid edition, subject, currency, amount and tax code',
  );
  ctx.identities.orderId = order.id;
  ctx.identities.entitlementId = requireId(receipt.entitlementId, 'entitlement');
  return { persona: 'owner', steps: rec.steps, pages: [`/offers/${offer.id}`, `/orders/${order.id}`] };
};

const ownedUse: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const { orderId, entitlementId, offer } = ctx.identities;
  if (!orderId || !entitlementId || !offer)
    throw new JourneyFailure('GET /v1/orders/:id', 'paid order from Purchase', 'receipt identity missing');
  const order = await rec.expect('owner order', 'GET', `/v1/orders/${orderId}`, [200]);
  const receipt = asRecord(order.value.order);
  rec.check(order, receipt.settlement === 'paid' && receipt.entitlementId === entitlementId, 'paid receipt reopens');
  const access = await rec.expect('owner entitlement', 'GET', `/v1/entitlements/${entitlementId}`, [200]);
  const entitlement = asRecord(access.value.entitlement);
  rec.check(
    access,
    entitlement.id === entitlementId &&
      entitlement.orderId === orderId &&
      entitlement.offerId === offer.id &&
      entitlement.active === true &&
      entitlement.targetSubjectId === offer.terms.targetSubjectId &&
      isDeepStrictEqual(entitlement.contentEdition, offer.terms),
    'active entitlement bound to this receipt and fixed edition',
  );
  const { resource, version } = offer.terms.benefit;
  const revision = `/v1/contentEditions/${resource.id}/revision`;
  const read = await rec.expect('purchased edition', 'GET', revision, [200]);
  rec.check(
    read,
    read.value.editionId === resource.id &&
      read.value.revisionId === version.revisionId &&
      read.value.sha256 === version.sha256 &&
      isDeepStrictEqual(read.value.body, fromPlainText(offer.text)),
    'exact captured edition bytes',
  );
  const source = `/v1/posts/${offer.postId}/revisions/${version.revisionId}`;
  await rec.expect('protected source remains private', 'GET', source, [404]);
  await rec.expect('order list', 'GET', '/v1/orders', [200]);
  await rec.expect('anonymous order', 'GET', `/v1/orders/${orderId}`, [401, 403, 404], { bearer: undefined });
  const other = { bearer: ctx.other.bearer };
  await rec.expect('other-account order', 'GET', `/v1/orders/${orderId}`, [404], other);
  await rec.expect('other-account entitlement', 'GET', `/v1/entitlements/${entitlementId}`, [404], other);
  await rec.expect('other-account edition', 'GET', revision, [404], other);
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: [`/orders/${orderId}`, '/orders', `/entitlements/${entitlementId}`, '/entitlements'],
  };
};

const paymentRepair: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const { orderId } = ctx.identities;
  if (!orderId)
    throw new JourneyFailure('POST /v1/orders/:id:reconcile', 'order from Purchase', 'order identity missing');
  await rec.expect('other cannot request repair', 'POST', `/v1/orders/${orderId}:reconcile`, [404], {
    bearer: ctx.other.bearer,
    body: {},
  });
  await rec.expect('order before repair', 'GET', `/v1/orders/${orderId}`, [200]);
  const repair = await rec.expect('reconcile', 'POST', `/v1/orders/${orderId}:reconcile`, [202], { body: {} });
  rec.check(repair, repair.value.orderId === orderId && repair.value.reconciliation === 'queued', 'repair queued');
  return { persona: 'repair', steps: rec.steps, pages: [`/orders/${orderId}`] };
};

const creatorMoney: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const { offer, orderId } = ctx.identities;
  if (!offer || !orderId) throw new JourneyFailure('GET /v1/commerceSales', 'paid order', 'missing');
  await rec.expect('seller cannot use buyer receipt', 'GET', `/v1/orders/${orderId}`, [404]);
  await rec.waitFor(
    'creator sale for the paid order',
    '/v1/commerceSales',
    ({ sales }) =>
      Array.isArray(sales) &&
      sales.some(
        (sale) =>
          sale.orderId === orderId &&
          sale.offerId === offer.id &&
          sale.settlement === 'paid' &&
          sale.currency === offer.body.currency &&
          sale.unitAmountMinor === offer.body.unitAmountMinor,
      ),
  );
  await rec.expect('creator statements', 'GET', '/v1/payoutStatements', [200]);
  await rec.expect('anonymous sales', 'GET', '/v1/commerceSales', [401, 403], { bearer: undefined });
  const other = await rec.expect('other sales', 'GET', '/v1/commerceSales', [200, 403], { bearer: ctx.other.bearer });
  rec.check(other, !JSON.stringify(other.value).includes(orderId), 'sale excluded from a different ledger');
  return { persona: 'owner', steps: rec.steps, pages: ['/creator/sales', '/creator/statements'] };
};

const financialLifecycle: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const { orderId, entitlementId, offer } = ctx.identities;
  if (!orderId || !entitlementId || !offer || offer.terms.creatorAccountId !== ctx.other.accountId)
    throw new JourneyFailure('GET /v1/orders/:id', 'paid order and its seller', 'missing');
  const path = `/v1/orders/${orderId}`;
  await rec.expect('retained order while living', 'GET', path, [200]);
  await rec.expect('private orders', 'GET', '/v1/orders', [200]);
  await rec.expect('anonymous orders', 'GET', '/v1/orders', [401, 403], { bearer: undefined });
  const suspend = `/v1/accounts/${ctx.owner.accountId}:suspend`;
  const suspended = await rec.expect('suspend walk buyer', 'POST', suspend, [200], {
    bearer: ctx.other.bearer,
    body: { reason: 'Commerce walk buyer access after suspension' },
  });
  const result = asRecord(suspended.value.suspension);
  rec.check(
    suspended,
    result.accountId === ctx.owner.accountId && result.state === 'suspended',
    'suspension of the registered buyer',
  );
  for (const resource of [
    path,
    `/v1/entitlements/${entitlementId}`,
    `/v1/contentEditions/${offer.body.contentEditionId}/revision`,
  ]) {
    const denied = await rec.expect('former buyer credential refused', 'GET', resource, [401]);
    rec.check(
      denied,
      denied.value.code === 'invalid_credentials' &&
        denied.headers['www-authenticate'] === 'Bearer error="invalid_token"',
      'former credential loses access after suspension',
    );
  }
  return { persona: 'suspended/terminal', steps: rec.steps, pages: ['/orders', '/entitlements'] };
};

const entryFacts: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const path = `/v1/libraryEntries/${ctx.identities.workId}`;
  const state = 'in_progress';
  const written = await rec.expect('record state', 'PUT', path, [201], { body: { state } });
  const personal = await rec.expect('personal facts', 'GET', `${path}/personal`, [200]);
  await rec.expect('set note and priority', 'PUT', `${path}/annotations`, [200], {
    body: {
      revision: nested(personal.value, 'personalEntry.annotationRevision'),
      note: { op: 'set', value: 'Walk note' },
      priority: { op: 'set', value: 2 },
    },
  });
  const afterNote = await rec.expect('read note', 'GET', `${path}/personal`, [200]);
  const annotation = asRecord(afterNote.value.personalEntry);
  rec.check(afterNote, annotation.note === 'Walk note' && annotation.priority === 2, 'private note and priority');
  const cleared = await rec.expect('clear note', 'PUT', `${path}/annotations`, [200], {
    body: {
      revision: annotation.annotationRevision,
      note: { op: 'clear' },
      priority: { op: 'unchanged' },
    },
  });
  const remaining = asRecord(cleared.value.personalEntry);
  rec.check(cleared, remaining.note === null && remaining.priority === 2, 'only note was cleared');
  const entry = await rec.expect('independent remaining facts', 'GET', path, [200]);
  rec.check(
    entry,
    nested(entry.value, 'libraryEntry.state') === state &&
      nested(entry.value, 'libraryEntry.revision') === nested(written.value, 'libraryEntry.revision'),
    'unchanged entry after note clear',
  );
  await rec.expect('library list', 'GET', '/v1/libraryEntries', [200]);
  await rec.expect('anonymous private library', 'GET', '/v1/libraryEntries', [401, 403], { bearer: undefined });
  await rec.expect('other cannot read owner entry', 'GET', path, [403, 404], { bearer: ctx.other.bearer });
  return { persona: 'owner', steps: rec.steps, pages: [`/subjects/${ctx.identities.workId}`, '/library'] };
};

const profiles: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const path = `/v1/libraryEntries/${ctx.identities.workId}/state-history`;
  const history = await rec.expect('Library profile at entry creation', 'GET', path, [200]);
  const changes = history.value.changes;
  rec.check(
    history,
    Array.isArray(changes) &&
      changes.some(
        (change) =>
          change.afterState === 'in_progress' &&
          change.afterProfilePin.provenance === 'profile' &&
          change.afterProfilePin.profileId === 'visual-novel.reading',
      ),
    'entry pinned to the Visual Novel profile',
  );
  await rec.expect('other reader has no entry history', 'GET', path, [404], { bearer: ctx.other.bearer });
  const listed = await rec.expect('active presentation', 'GET', '/v1/presentation/active', [200, 404]);
  const digest = typeof listed.value.digest === 'string' ? listed.value.digest : undefined;
  if (digest) {
    const profile = await rec.expect('read active presentation', 'GET', `/v1/presentation/profiles/${digest}`, [200]);
    rec.check(profile, profile.value.digest === digest, 'same active presentation');
  }
  return { persona: 'owner', steps: rec.steps, pages: [`/subjects/${ctx.identities.workId}`, '/settings'] };
};

const labels: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const created = await rec.id('create label', 'POST', '/v1/libraryLabels', [201], 'label.id', {
    body: { name: `Walk ${crypto.randomUUID().slice(0, 8)}` },
  });
  const name = `Walk renamed ${crypto.randomUUID().slice(0, 8)}`;
  await rec.expect('rename label', 'PATCH', `/v1/libraryLabels/${created.id}`, [200], {
    body: { name, revision: nested(created.call.value, 'label.revision') },
  });
  await rec.expect('assign label', 'POST', `/v1/libraryLabels/${created.id}:assign`, [200], {
    body: { subjectId: ctx.identities.workId },
  });
  const own = await rec.expect('list labels', 'GET', '/v1/libraryLabels', [200]);
  const labels = own.value.labels;
  rec.check(
    own,
    Array.isArray(labels) && labels.some((row) => row.id === created.id && row.name === name),
    'renamed label',
  );
  const other = await rec.expect('other labels', 'GET', '/v1/libraryLabels', [200], { bearer: ctx.other.bearer });
  rec.check(other, !JSON.stringify(other.value).includes(created.id), 'label private to its owner');
  return { persona: 'owner', steps: rec.steps, pages: ['/library/labels', '/library'] };
};

const progress: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const started = await rec.expect('start session', 'POST', '/v1/progressSessions', [201], {
    body: { subjectId: ctx.identities.workId, mode: 'scalar_amount', unit: 'percent' },
  });
  const session = asRecord(started.value.progressSession);
  const sessionId = requireId(session.id, 'progress session');
  ctx.identities.sessionId = sessionId;
  await rec.expect('record amount', 'POST', `/v1/progressSessions/${sessionId}:record`, [200], {
    body: { revision: session.revision, amount: '5' },
  });
  const read = await rec.expect('read session', 'GET', `/v1/progressSessions/${sessionId}`, [200]);
  const progress = asRecord(read.value.progressSession);
  rec.check(read, progress.amount === '5' && progress.unit === 'percent', 'saved Visual Novel progress');
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: ['/library/progress', `/library/progress/${sessionId}`],
  };
};

const sessions: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  if (!ctx.identities.sessionId)
    throw new JourneyFailure(
      'POST /v1/progressSessions/:id:record',
      'session from Progress',
      'session identity missing',
    );
  const current = await rec.expect('current session', 'GET', `/v1/progressSessions/${ctx.identities.sessionId}`, [200]);
  const revision = asRecord(current.value.progressSession).revision as number;
  const recorded = await rec.expect(
    'reread amount',
    'POST',
    `/v1/progressSessions/${ctx.identities.sessionId}:record`,
    [200],
    { body: { revision, amount: '8' } },
  );
  rec.check(recorded, nested(recorded.value, 'progressSession.amount') === '8', 'updated progress');
  await rec.expect('history', 'GET', '/v1/progressSessions', [200]);
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: [`/library/progress/${ctx.identities.sessionId}`, '/library/history'],
  };
};

const copiesAndLoans: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const created = await rec.expect('create copy', 'POST', '/v1/copies', [201], {
    body: { subjectId: ctx.identities.workId, kind: 'physical', status: 'owned' },
  });
  const copy = asRecord(created.value.copy);
  const copyId = requireId(copy.id, 'copy');
  ctx.identities.copyId = copyId;
  const loan = await rec.expect('lend copy', 'POST', '/v1/copy-loans', [201], {
    body: {
      copyId,
      copyRevision: copy.revision,
      direction: 'lent',
      counterparty: { kind: 'name', name: 'Walk borrower' },
      startedOn: '2026-11-07',
      dueOn: '2026-11-21',
    },
  });
  const loanId = requireId(nested(loan.value, 'loan.id'), 'loan');
  const loanRevision = nested(loan.value, 'loan.revision');
  const returned = await rec.expect('return copy', 'POST', `/v1/copy-loans/${loanId}/return`, [200], {
    body: { revision: loanRevision, returnedOn: '2026-11-08' },
  });
  rec.check(returned, nested(returned.value, 'loan.state') === 'returned', 'loan closed');
  const held = await rec.expect('copy remains', 'GET', `/v1/copies/${copyId}`, [200]);
  rec.check(held, nested(held.value, 'copy.status') === 'owned', 'copy still owned');
  await rec.expect('entry remains', 'GET', `/v1/libraryEntries/${ctx.identities.workId}`, [200]);
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: ['/library/copies', `/library/copies/${copyId}`, `/library/loans/${loanId}`],
  };
};

const everythingAndFilters: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('everything', 'GET', '/v1/libraryEntries', [200], { query: { limit: '20' } });
  const shelf = await rec.expect('shelf summary', 'GET', '/v1/libraryShelfSummary', [200]);
  rec.check(shelf, nested(shelf.value, 'tabs.in_progress.total') === 1, 'one work in progress');
  await rec.expect('anonymous library', 'GET', '/v1/libraryEntries', [401, 403], { bearer: undefined });
  return { persona: 'owner', steps: rec.steps, pages: ['/library'] };
};

const likedAndScore: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const path = `/v1/subjects/${ctx.identities.workId}/ratings/${STANDARD_QUESTION}/vote`;
  await rec.expect('rate', 'PUT', path, [200], { body: { units: 14 } });
  const own = await rec.expect('read score', 'GET', path, [200]);
  rec.check(own, own.value.units === 14, 'saved score');
  await rec.expect('clear score', 'DELETE', path, [204]);
  await rec.expect('score cleared', 'GET', path, [404]);
  return { persona: 'owner', steps: rec.steps, pages: ['/library', '/library/ratings'] };
};

const continueJourney: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('continue', 'GET', '/v1/libraryContinue', [200]);
  await rec.expect('anonymous continue', 'GET', '/v1/libraryContinue', [401, 403], { bearer: undefined });
  return { persona: 'owner', steps: rec.steps, pages: ['/library/continue'] };
};

const curatedCollections: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const title = `Walk collection ${crypto.randomUUID().slice(0, 8)}`;
  const created = await rec.id('create collection', 'POST', '/v1/collections', [201], 'collection.id', {
    body: { title, visibility: 'private' },
  });
  ctx.identities.ownedCollectionId = created.id;
  ctx.identities.ownedCollectionTitle = title;
  await rec.expect('add member', 'POST', `/v1/collections/${created.id}/members`, [201], {
    body: { subjectId: ctx.identities.workId, note: 'First occurrence' },
  });
  await rec.expect('duplicate occurrence', 'POST', `/v1/collections/${created.id}/members`, [201], {
    body: { subjectId: ctx.identities.workId, note: 'Second occurrence' },
  });
  const current = await rec.expect('reopen collection', 'GET', `/v1/collections/${created.id}`, [200]);
  ctx.identities.ownedCollectionRevision = asRecord(current.value.collection).revision as number;
  const listed = await rec.expect('members', 'GET', `/v1/collections/${created.id}/members`, [200]);
  const members = listed.value.members;
  rec.check(
    listed,
    Array.isArray(members) &&
      members.length === 2 &&
      members.every((member) => member.subjectId === ctx.identities.workId) &&
      members[0].id !== members[1].id,
    'two distinct occurrences of the same work',
  );
  return {
    persona: 'owner',
    steps: rec.steps,
    pages: ['/library/collections', `/collections/${created.id}`],
  };
};

const collectionReading: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const id = ctx.identities.ownedCollectionId ?? ctx.identities.collectionId;
  if (!id) throw new JourneyFailure('GET /v1/collections/:id', 'collection identity', 'missing');
  await rec.expect('owner collection', 'GET', `/v1/collections/${id}`, [200]);
  await rec.expect('owner members', 'GET', `/v1/collections/${id}/members`, [200]);
  const publicSeed = id === ctx.identities.collectionId && id !== ctx.identities.ownedCollectionId;
  await rec.expect('anonymous collection', 'GET', `/v1/collections/${id}`, publicSeed ? [200] : [401, 403, 404], {
    bearer: undefined,
  });
  await rec.expect('other collection', 'GET', `/v1/collections/${id}`, publicSeed ? [200] : [403, 404], {
    bearer: ctx.other.bearer,
  });
  return { persona: 'owner', steps: rec.steps, pages: [`/collections/${id}`] };
};

const collectionPublication: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const id = ctx.identities.ownedCollectionId;
  if (!id || ctx.identities.ownedCollectionRevision === undefined)
    throw new JourneyFailure('PATCH /v1/collections/:id', 'owned collection', 'missing');
  const published = await rec.expect('publish collection', 'PATCH', `/v1/collections/${id}`, [200], {
    body: { revision: ctx.identities.ownedCollectionRevision, visibility: 'public' },
  });
  ctx.identities.ownedCollectionRevision = asRecord(published.value.collection).revision as number;
  await rec.expect('anonymous public read', 'GET', `/v1/collections/${id}`, [200], { bearer: undefined });
  await rec.expect('other public read', 'GET', `/v1/collections/${id}`, [200], { bearer: ctx.other.bearer });
  const retracted = await rec.expect('retract collection', 'PATCH', `/v1/collections/${id}`, [200], {
    body: { revision: ctx.identities.ownedCollectionRevision, visibility: 'private' },
  });
  rec.check(retracted, nested(retracted.value, 'collection.visibility') === 'private', 'collection private again');
  await rec.expect('anonymous retracted', 'GET', `/v1/collections/${id}`, [401, 403, 404], { bearer: undefined });
  await rec.expect('other retracted', 'GET', `/v1/collections/${id}`, [403, 404], { bearer: ctx.other.bearer });
  return { persona: 'owner', steps: rec.steps, pages: [`/collections/${id}`] };
};

const pinsAndReturn: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const id = ctx.identities.ownedCollectionId ?? ctx.identities.collectionId;
  if (!id) throw new JourneyFailure('PUT /v1/libraryPins/:id', 'collection identity', 'missing');
  const before = await rec.expect('current pins', 'GET', '/v1/libraryPins', [200]);
  await rec.expect('pin collection', 'PUT', `/v1/libraryPins/${id}`, [200], {
    body: { revision: before.value.revision, after: null },
  });
  const after = await rec.expect('list pins', 'GET', '/v1/libraryPins', [200]);
  const pins = after.value.pins;
  rec.check(after, Array.isArray(pins) && pins.some((pin) => pin.collectionId === id), 'restored pin destination');
  return { persona: 'owner', steps: rec.steps, pages: ['/library', `/collections/${id}`] };
};

const undoAndArchive: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const current = await rec.expect('current entry', 'GET', `/v1/libraryEntries/${ctx.identities.workId}`, [200]);
  const entry = asRecord(current.value.libraryEntry);
  const deleted = await rec.expect('clear entry', 'DELETE', `/v1/libraryEntries/${ctx.identities.workId}`, [204], {
    query: { revision: String(entry.revision), incarnationId: requireId(entry.incarnationId, 'entry incarnation') },
  });
  const deletionId = requireId(deleted.headers['library-entry-deletion-id'], 'entry deletion');
  const deletionRevision = deleted.headers['library-entry-deletion-revision'];
  await rec.expect('entry cleared', 'GET', `/v1/libraryEntries/${ctx.identities.workId}`, [404]);
  await rec.expect('restore entry', 'POST', `/v1/libraryEntries/${ctx.identities.workId}:restore`, [200], {
    body: {
      deletionId,
      revision: Number(deletionRevision),
    },
  });
  const restored = await rec.expect('entry after undo', 'GET', `/v1/libraryEntries/${ctx.identities.workId}`, [200]);
  rec.check(restored, nested(restored.value, 'libraryEntry.state') === entry.state, 'entry state restored');
  return { persona: 'owner', steps: rec.steps, pages: ['/library'] };
};

const personalHistory: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('history', 'GET', '/v1/progressSessions', [200]);
  const summary = await rec.expect('consumption summary', 'GET', '/v1/libraryConsumptionSummary', [200]);
  rec.check(
    summary,
    summary.value.scope === 'retained_native_sessions' && summary.value.completedOccurrences === '0',
    'partial progress does not count as a completion',
  );
  await rec.expect('anonymous history', 'GET', '/v1/progressSessions', [401, 403], { bearer: undefined });
  return { persona: 'owner', steps: rec.steps, pages: ['/library/history', '/library/logs'] };
};

const publishedLogs: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  if (!ctx.identities.sessionId)
    throw new JourneyFailure('POST /v1/publishedLogs', 'session from Progress', 'session identity missing');
  const made = await rec.expect('publish log', 'POST', '/v1/publishedLogs', [201], {
    body: { sessionId: ctx.identities.sessionId, note: 'Walk public log' },
  });
  const log = asRecord(made.value.publishedLog);
  const logId = requireId(log.id, 'published log');
  ctx.identities.publishedLogId = logId;
  rec.check(made, log.accountId === ctx.owner.accountId && log.subjectId === ctx.identities.workId, 'owned log');
  for (const [viewer, bearer] of [
    ['anonymous', undefined],
    ['other', ctx.other.bearer],
  ] as const) {
    const publicLog = await rec.expect(`${viewer} log`, 'GET', `/v1/publishedLogs/${logId}`, [200], { bearer });
    rec.check(publicLog, isDeepStrictEqual(publicLog.value.publishedLog, log), 'same disclosed log');
  }
  return { persona: 'owner', steps: rec.steps, pages: [`/logs/${logId}`, '/library/logs'] };
};

const libraryLifecycle: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('private library still open', 'GET', '/v1/libraryEntries', [200]);
  await rec.expect('anonymous private library', 'GET', '/v1/libraryEntries', [401, 403], { bearer: undefined });
  if (ctx.identities.copyId) await rec.expect('owned copy', 'GET', `/v1/copies/${ctx.identities.copyId}`, [200]);
  return { persona: 'owner', steps: rec.steps, pages: ['/library'] };
};

const followEdges: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const key = JSON.stringify(crypto.randomUUID());
  const first = await rec.expect('follow', 'PUT', `/v1/follows/${ctx.identities.workId}`, [200], {
    headers: { 'idempotency-key': key },
  });
  const replay = await rec.expect('exact retry', 'PUT', `/v1/follows/${ctx.identities.workId}`, [200], {
    headers: { 'idempotency-key': key },
  });
  rec.check(replay, isDeepStrictEqual(replay.value, first.value), 'same follow result on exact retry');
  await rec.expect('read follow', 'GET', `/v1/follows/${ctx.identities.workId}`, [200]);
  const removed = await rec.expect('unfollow', 'DELETE', `/v1/follows/${ctx.identities.workId}`, [200]);
  rec.check(removed, nested(removed.value, 'follow.state') === 'unfollowed', 'explicit unfollow');
  await rec.expect('follow again', 'PUT', `/v1/follows/${ctx.identities.workId}`, [200]);
  return { persona: 'owner', steps: rec.steps, pages: ['/library/following'] };
};

const following: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  await rec.expect('following list', 'GET', '/v1/follows', [200]);
  await rec.expect('anonymous following', 'GET', '/v1/follows', [401, 403], { bearer: undefined });
  await rec.expect('other following', 'GET', '/v1/follows', [200], { bearer: ctx.other.bearer });
  return { persona: 'owner', steps: rec.steps, pages: ['/library/following'] };
};

const followerCounts: Runner = async (ctx) => {
  const rec = new Recorder(ctx.kernel, ctx.owner.bearer);
  const counts = await rec.expect('outgoing counts', 'GET', '/v1/followCounts/outgoing', [200]);
  rec.check(counts, counts.value.followingCount === 1, 'one explicitly followed Subject after retry and refollow');
  await rec.expect('subject counts', 'GET', `/v1/followCounts/subject/${ctx.identities.workId}`, [200, 403, 404]);
  await rec.expect('anonymous counts', 'GET', '/v1/followCounts/outgoing', [401, 403], { bearer: undefined });
  const other = await rec.expect('other outgoing counts', 'GET', '/v1/followCounts/outgoing', [200], {
    bearer: ctx.other.bearer,
  });
  rec.check(other, other.value.followingCount === 0, 'other reader has no follows');
  return { persona: 'owner', steps: rec.steps, pages: ['/library/follow-counts'] };
};

export const JOURNEY_RUNNERS: Record<JourneyId, Runner> = {
  'offer-management': offerManagement,
  purchase,
  'owned-use': ownedUse,
  'payment-repair': paymentRepair,
  'creator-money': creatorMoney,
  'financial-lifecycle': financialLifecycle,
  'entry-facts': entryFacts,
  profiles,
  labels,
  progress,
  sessions,
  'copies-and-loans': copiesAndLoans,
  'everything-and-filters': everythingAndFilters,
  'liked-and-score': likedAndScore,
  continue: continueJourney,
  'curated-collections': curatedCollections,
  'collection-reading': collectionReading,
  'collection-publication': collectionPublication,
  'pins-and-return': pinsAndReturn,
  'undo-and-archive': undoAndArchive,
  'personal-history': personalHistory,
  'published-logs': publishedLogs,
  'library-lifecycle': libraryLifecycle,
  'follow-edges': followEdges,
  following,
  'follower-counts': followerCounts,
};

export async function runJourney(ctx: JourneyContext, id: JourneyId): Promise<Omit<JourneyWalkRow, 'evidence'>> {
  const spec = FIRST_PUBLIC_JOURNEYS.find((row) => row.id === id)!;
  const started = Date.now();
  const utc = new Date().toISOString();
  try {
    const result = await JOURNEY_RUNNERS[id](ctx);
    return {
      journey: id,
      title: spec.title,
      result: 'PASS',
      revision: ctx.revision,
      utc,
      elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
      persona: result.persona,
      steps: result.steps,
      pages: result.pages,
    };
  } catch (error) {
    const failure = error instanceof JourneyFailure ? error : undefined;
    const command = failure?.command ?? 'native walk';
    const expected = failure?.expected ?? 'journey completes';
    const observed = failure?.observed ?? (error instanceof Error ? error.message : String(error));
    return {
      journey: id,
      title: spec.title,
      result: 'FAIL',
      revision: ctx.revision,
      utc,
      elapsedSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
      persona: spec.personas[0],
      firstDiffering: { command, expected, observed },
      steps: failure?.steps ?? [],
      pages: [...spec.pages],
    };
  }
}

export function summarizeWalk(revision: string, rows: JourneyWalkRow[]): WalkReport {
  const failing = rows.filter((row) => row.result === 'FAIL');
  const slowestFailing = failing.reduce<JourneyWalkRow | null>((slowest, row) => {
    if (!slowest || row.elapsedSeconds > slowest.elapsedSeconds) return row;
    return slowest;
  }, null);
  return {
    revision,
    utc: new Date().toISOString(),
    passing: rows.filter((row) => row.result === 'PASS').length,
    total: 26,
    slowestFailing,
    rows,
  };
}
