import { expect, test } from 'bun:test';
import { createKernelClient, sendBookGiveaway } from '@rezics/client';
import { requestGiveaway } from '../src/economy/giveaways/native';
import { readEconomy, readEconomyMenuDestinations } from '../src/economy/native';

const subject = '019b557a-f0e1-7000-a77c-000000000001';
const directory = '/v1/bookGiveaways';
const viewer = (handle: (request: Request) => Response | Promise<Response>) =>
  createKernelClient('https://kernel.invalid', {
    headers: { authorization: 'Bearer fixture' },
    fetch: (async (input, init) => handle(new Request(input, init))) as typeof fetch,
  });

test('a free giveaway is discoverable without Wallet and cannot borrow the other directory’s approval', async () => {
  let selling = 200;
  const calls: string[] = [];
  const client = viewer((request) => {
    const url = new URL(request.url);
    if (url.pathname === '/v1/viewerActions')
      return Response.json({
        resources: [
          {
            id: subject,
            type: 'access.account',
            viewerActions: [
              { action: 'book_giveaway:read', operations: ['book_giveaways.browse'] },
              { action: 'book_giveaway:host', operations: ['book_giveaways.stock', 'book_giveaways.publish'] },
            ],
          },
        ],
      });
    if (url.pathname === '/v1/openapi.json') {
      const operationId = url.searchParams.get('operationId');
      if (operationId === 'book_giveaways.browse')
        return Response.json({ paths: { [directory]: { get: { operationId } } } });
      if (selling === 503) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      return Response.json({ paths: {} });
    }
    calls.push(url.pathname);
    return Response.json({ items: [], next: null });
  });
  const browse = { kind: 'giveaways', search: {} } as const;
  const host = { kind: 'giveaways', search: { view: 'host' } } as const;
  expect(await readEconomyMenuDestinations(client, subject)).toEqual([browse]);
  expect(await readEconomy(client, subject, host)).toEqual({ kind: 'denied' });
  expect(calls).toEqual([]);
  selling = 503;
  expect(await readEconomy(client, subject, host)).toEqual({ kind: 'unavailable' });
  expect(await readEconomy(client, subject, browse)).toMatchObject({
    kind: 'giveaways',
    host: false,
    admission: { giveaways: { browse: true, publish: false } },
  });
  expect(calls).toEqual([directory]);
});

test('an empty allocation page advances once, but checking a claim stays at its served cursor and directory', async () => {
  const after = 'ab'.repeat(32);
  const calls: (string | null)[] = [];
  let admit = true;
  const client = viewer((request) => {
    const url = new URL(request.url);
    if (url.pathname === '/v1/viewerActions')
      return Response.json({
        resources: [
          {
            id: subject,
            type: 'access.account',
            viewerActions: [
              {
                action: 'book_giveaway:host',
                operations: ['book_giveaways.stock', ...(admit ? ['book_giveaways.browse'] : [])],
              },
            ],
          },
        ],
      });
    if (url.pathname === '/v1/openapi.json') {
      const operationId = url.searchParams.get('operationId');
      const path = operationId === 'book_giveaways.stock' ? directory + '/stock' : directory;
      return Response.json({ paths: { [path]: { get: { operationId } } } });
    }
    const cursor = url.searchParams.get('after');
    calls.push(cursor);
    return Response.json({ items: [], next: cursor ? null : after });
  });
  const review = { host: false, signal: new AbortController().signal };
  const browse = { kind: 'giveaways', search: {} } as const;
  expect(await readEconomy(client, subject, browse)).toMatchObject({ kind: 'giveaways', after });
  expect(calls).toEqual([null, after]);
  expect(await readEconomy(client, subject, browse, review)).toMatchObject({
    kind: 'giveaways',
    data: { next: after },
  });
  admit = false;
  expect(await readEconomy(client, subject, browse, review)).toEqual({ kind: 'denied' });
  expect(calls).toEqual([null, after, null]);
});

test('a deferred giveaway request does not trigger the immediate read for lost claims', async () => {
  const client = viewer(() => Response.json({}, { status: 503, headers: { 'Retry-After': '60' } }));
  const command = {
    kind: 'claim',
    id: 'quay',
    review: 'ab'.repeat(32),
    confirm: true,
    key: crypto.randomUUID(),
    ticket: crypto.randomUUID(),
  } as const;
  expect(await requestGiveaway(client, command, new AbortController().signal)).toEqual({ kind: 'deferred' });
});

test('a personal agent retries the identical reviewed ticket without sending the account or key in the body', async () => {
  const attempts: unknown[] = [];
  const client = viewer(async (request) => {
    attempts.push([new URL(request.url).pathname, request.headers.get('idempotency-key'), await request.json()]);
    return attempts.length === 1
      ? Response.json({ code: 'dependency_unavailable' }, { status: 503 })
      : Response.json({ id: 'quay', kind: 'claim' });
  });
  const review = { id: 'quay', review: 'ab'.repeat(32), ticket: crypto.randomUUID(), confirm: true } as const;
  const command = { ...review, kind: 'claim', key: crypto.randomUUID() } as const;
  expect((await sendBookGiveaway(client, command)).status).toBe(503);
  expect((await sendBookGiveaway(client, command)).status).toBe(200);
  const exact = [directory + '/claim', JSON.stringify(command.key), review];
  expect(attempts).toEqual([exact, exact]);
});
