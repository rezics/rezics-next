import { expect, test } from 'bun:test';
import { createKernelClient, sendBookGiveaway } from '@rezics/client';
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
