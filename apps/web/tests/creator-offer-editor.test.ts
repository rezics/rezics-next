import { describe, expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { EditionApi, EditionMetadata } from '../src/content-editions/edition-api';
import { configuredPriceExample } from '../src/kernel/fake/creator-offers';
import type { MoneySchemaApi } from '../src/checkout/money-schema';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test'),
  setResponseHeader: () => {},
}));
const { loadCreatorEditor, submitCreatorOffer, validateCreatorOfferMutation } =
  await import('../src/checkout/creator-offers');

const id = (n: number) => `019a2100-0000-7000-8000-${String(n).padStart(12, '0')}`;
const metadata: EditionMetadata = {
  editionId: id(1),
  editionRevision: id(2),
  state: 'published',
  targetSubjectId: id(3),
  creatorAccountId: id(4),
  revisionId: id(5),
  sha256: 'a'.repeat(64),
  licence: 'CC-BY-4.0',
};
const create = {
  operation: 'create' as const,
  idempotencyKey: id(6),
  contentEditionId: id(1),
  title: 'Fixed edition',
  currency: 'usd' as const,
  unitAmountMinor: 1299,
  taxCode: 'txcd_10000000',
};
const schemaApi: MoneySchemaApi = {
  async read() {
    return { kind: 'ready', schema: configuredPriceExample };
  },
};
const editionApi = (value: EditionMetadata): EditionApi => ({
  async readMetadata() {
    return { state: 'available', value };
  },
  async readRevision() {
    throw new Error('The editor must not copy protected content');
  },
});
const request = () =>
  new Request('https://site.test/en/creator/offers/new', { headers: { authorization: 'Bearer current-seller' } });

describe('Creator offer publication consumes exact native terms and existing owner writes', () => {
  test('published metadata requires a matching owner, edition, state and price schema', async () => {
    const page = await loadCreatorEditor(
      editionApi(metadata),
      schemaApi,
      'Bearer seller',
      metadata.editionId,
      metadata.creatorAccountId,
    );
    expect(page.kind).toBe('ready');
    if (page.kind === 'ready') expect(page.edition).toEqual(metadata);
    expect(
      await loadCreatorEditor(
        editionApi({ ...metadata, state: 'draft' }),
        schemaApi,
        'Bearer seller',
        metadata.editionId,
        metadata.creatorAccountId,
      ),
    ).toEqual({ kind: 'rejected' });
    expect(
      await loadCreatorEditor(editionApi(metadata), schemaApi, 'Bearer seller', id(8), metadata.creatorAccountId),
    ).toEqual({
      kind: 'unavailable',
    });
    expect(
      await loadCreatorEditor(
        editionApi(metadata),
        { read: async () => ({ kind: 'unavailable' }) },
        'Bearer seller',
        metadata.editionId,
        metadata.creatorAccountId,
      ),
    ).toEqual({ kind: 'price-unavailable', edition: metadata });
    expect(
      await loadCreatorEditor(editionApi(metadata), schemaApi, 'Bearer seller', undefined, metadata.creatorAccountId),
    ).toEqual({
      kind: 'choose-edition',
    });
  });
  test('the seller reads the issued work identity with the current credential and no revision body', async () => {
    const { creatorSaleEditionReader } = await import('../src/content-editions/sale-review');
    const calls: Request[] = [];
    const edition = {
      ...metadata,
      identity: {
        subject: { id: metadata.targetSubjectId, kind: 'available', label: { value: 'Night Train', language: 'en' } },
        revisionCreatedAt: '2026-10-23T17:05:00.000Z',
      },
    };
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        calls.push(new Request(input, init));
        return Response.json(edition);
      }) as typeof fetch,
    });
    const page = await loadCreatorEditor(
      creatorSaleEditionReader(client),
      schemaApi,
      'Bearer seller',
      edition.editionId,
      edition.creatorAccountId,
    );
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url).pathname).toBe(`/v1/contentEditions/${edition.editionId}`);
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer seller');
    expect(calls[0]!.headers.get('rezics-edition-identity')).toBe('true');
    expect(page.kind).toBe('ready');
    if (page.kind === 'ready') expect(page.edition).toEqual(edition);
  });
  test('client input cannot supply royalty, source, subject, creator, benefit or money authority', () => {
    expect(validateCreatorOfferMutation(create)).toEqual(create);
    for (const key of [
      'royaltyBasisPoints',
      'targetSubjectId',
      'creatorAccountId',
      'source',
      'benefit',
      'moneyUnit',
      'taxBehavior',
      'canSell',
    ])
      expect(() => validateCreatorOfferMutation({ ...create, [key]: true })).toThrow();
    expect(validateCreatorOfferMutation({ ...create, unitAmountMinor: 49 })).toEqual({
      ...create,
      unitAmountMinor: 49,
    });
    expect(() => validateCreatorOfferMutation({ ...create, unitAmountMinor: 12.99 })).toThrow();
  });
  test('create forwards only the current native body; uncertain retries retain the exact body and key', async () => {
    const calls: { path: string; key: string | null; body: unknown }[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const call = new Request(input, init);
        expect(call.headers.get('authorization')).toBe('Bearer current-seller');
        calls.push({
          path: new URL(call.url).pathname,
          key: call.headers.get('idempotency-key'),
          body: await call.json(),
        });
        return calls.length === 1
          ? Response.json({ code: 'dependency_unavailable' }, { status: 503 })
          : Response.json({ offer: { id: id(9) } }, { status: 201 });
      }) as typeof fetch,
    });
    expect(await submitCreatorOffer(client, request(), {}, create)).toEqual({ kind: 'retry' });
    expect(await submitCreatorOffer(client, request(), {}, create)).toEqual({ kind: 'saved', id: id(9) });
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]).toEqual({
      path: '/v1/offers',
      key: `"${create.idempotencyKey}"`,
      body: {
        contentEditionId: metadata.editionId,
        title: create.title,
        currency: 'usd',
        unitAmountMinor: 1299,
        taxCode: create.taxCode,
      },
    });
  });
  test('observed own-row changes use PATCH and delist, with no guessed relist or currency change', async () => {
    const calls: Request[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const call = new Request(input, init);
        calls.push(call);
        return Response.json({ offer: { id: id(9) } });
      }) as typeof fetch,
    });
    expect(
      await submitCreatorOffer(
        client,
        request(),
        {},
        { operation: 'reprice', offerId: id(9), expectedRevision: 3, unitAmountMinor: 1299, idempotencyKey: id(10) },
      ),
    ).toEqual({ kind: 'saved', id: id(9) });
    expect(calls[0]!.method).toBe('PATCH');
    expect(await calls[0]!.json()).toEqual({ unitAmountMinor: 1299, expectedRevision: 3 });
    expect(
      await submitCreatorOffer(
        client,
        request(),
        {},
        { operation: 'delist', offerId: id(9), expectedRevision: 3, idempotencyKey: id(11) },
      ),
    ).toEqual({ kind: 'saved', id: id(9) });
    expect(new URL(calls[1]!.url).pathname).toBe(`/v1/offers/${id(9)}:delist`);
    expect(calls[1]!.method).toBe('POST');
    expect(await calls[1]!.json()).toEqual({ expectedRevision: 3 });
    expect(() =>
      validateCreatorOfferMutation({
        operation: 'reprice',
        offerId: id(9),
        expectedRevision: 3,
        unitAmountMinor: 1299,
        idempotencyKey: id(10),
        currency: 'eur',
      }),
    ).toThrow();
  });
});

test('seller changes require reviewed revisions and expose native conflicts for explicit review', async () => {
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () => Response.json({ code: 'offer_revision_conflict' }, { status: 409 })) as typeof fetch,
  });
  for (const operation of ['reprice', 'delist'] as const) {
    const terms = {
      operation,
      offerId: id(9),
      idempotencyKey: id(10),
      ...(operation === 'reprice' ? { unitAmountMinor: 1299 } : {}),
    };
    const change = validateCreatorOfferMutation({ ...terms, expectedRevision: 3 });
    expect(await submitCreatorOffer(client, request(), {}, change)).toEqual({ kind: 'conflict' });
    for (const expectedRevision of [undefined, null, 0, -1, 1.5, '3', Number.MAX_SAFE_INTEGER + 1])
      expect(() => validateCreatorOfferMutation({ ...terms, expectedRevision })).toThrow();
  }
});
