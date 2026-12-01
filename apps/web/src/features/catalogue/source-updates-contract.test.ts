import { expect, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isSourceUpdateInput, readSourceUpdates, writeSourceUpdate } from './source-updates-contract';

const subject = '019aa000-0000-7000-8000-000000000001';
const key = '06e7fabd-c2e2-4383-a7f8-d4532a484e6b';
const address = `/v1/subjects/${subject}/source-updates`;
const credential = 'Bearer contributor';
const input = {
  evidenceUrl: 'https://catalogue.example.test/240?revision=19#evidence',
  sourceModifiedOn: '2024-02-29',
};
const receipt = { id: '019aa000-0000-7000-8000-000000000002', recordedAt: '2026-12-01T12:00:00.100Z' };
const report = { ...receipt, ...input };

function transport(handle: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.example.test', {
    headers: { authorization: credential },
    fetch: Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init)), {
      preconnect() {},
    }),
  });
}

test('source update acknowledgement rereads with the native Session and the exact Global operation', async () => {
  let operation = 'subject.report_source_update';
  const calls: string[] = [];
  const client = transport(async (request) => {
    const path = new URL(request.url).pathname;
    calls.push(`${request.method} ${path}`);
    expect(request.headers.get('authorization')).toBe(credential);
    if (path === address && request.method === 'POST') {
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
      expect(await request.json()).toEqual(input);
      return Response.json(receipt, { status: 201, headers: { [SESSION_HEADER]: 'write-session' } });
    }
    if (path === address && request.method === 'GET') {
      expect(request.headers.get(SESSION_HEADER)).toBe('write-session');
      return Response.json({ reports: [report] });
    }
    expect(path).toBe('/v1/viewerActions');
    expect(request.method).toBe('POST');
    expect(await request.json()).toEqual({ resources: [{ type: 'semantic.context', id: PAGE_GLOBAL_CONTEXT }] });
    return Response.json({
      resources: [
        {
          type: 'semantic.context',
          id: PAGE_GLOBAL_CONTEXT,
          viewerActions: [{ action: 'statement:propose', operations: [operation] }],
        },
      ],
    });
  });

  expect(await writeSourceUpdate(client, subject, input, key)).toEqual({
    kind: 'recorded',
    receipt,
    reading: { kind: 'ready', reports: [report], reportAvailability: 'allowed' },
  });
  expect(calls).toEqual([`POST ${address}`, `GET ${address}`, 'POST /v1/viewerActions']);
  operation = 'subject.propose';
  expect(await readSourceUpdates(client, subject, true)).toEqual({
    kind: 'ready',
    reports: [report],
    reportAvailability: 'denied',
  });
});

test('source update transport preserves a receipt after a concealed read and keeps lost delivery unresolved', async () => {
  let loseDelivery = false;
  const methods: string[] = [];
  const client = transport((request) => {
    expect(new URL(request.url).pathname).toBe(address);
    methods.push(request.method);
    if (request.method === 'GET') return Response.json({ code: 'not_found' }, { status: 404 });
    if (loseDelivery) throw new Error('Connection lost');
    return Response.json(receipt, { status: 201 });
  });
  expect(await writeSourceUpdate(client, subject, input, key)).toEqual({
    kind: 'recorded',
    receipt,
    reading: { kind: 'missing' },
  });
  expect(await readSourceUpdates(client, subject, true)).toEqual({ kind: 'missing' });
  loseDelivery = true;
  expect(await writeSourceUpdate(client, subject, input, key)).toEqual({ kind: 'unavailable' });
  expect(methods).toEqual(['POST', 'GET', 'GET', 'POST']);
  expect(isSourceUpdateInput(input)).toBe(true);
  expect(isSourceUpdateInput({ ...input, sourceModifiedOn: '2023-02-29' })).toBe(false);
  expect(isSourceUpdateInput({ ...input, evidenceUrl: 'https://user:secret@catalogue.example.test/240' })).toBe(false);
});
