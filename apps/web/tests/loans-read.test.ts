import { expect, test } from 'bun:test';
import { createKernelClient, type KernelClient, type LoanMutation } from '@rezics/client';
import { extendLoan, loadExactLoan, loadLoansPage, returnLoan, submitLoan, voidLoan } from '../src/library/loans-read';

const client = {} as KernelClient;
const request = new Request('https://site.test/en/library/loans');
const authorized = new Request('https://site.test/en/library/loans', {
  headers: { authorization: 'Bearer owner' },
});
const mutation = {
  loan: {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
    copyId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
    direction: 'lent',
    counterparty: { kind: 'name', name: 'Ada' },
    startedOn: '2026-11-01',
    dueOn: '2026-11-08',
    returnedOn: '2026-11-06',
    revision: 2,
    state: 'returned',
    viewer: { state: 'owner' },
    actions: {
      extend: { allowed: false, reason: 'returned' },
      return: { allowed: false, reason: 'returned' },
    },
  },
  boundary: { calendar: 'gregorian', zone: 'UTC', today: '2026-11-06' },
} satisfies LoanMutation;

test('loan writes validate copy identity, calendar days and named counterparties at the boundary', async () => {
  const copyId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
  const loanId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const key = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  expect(await submitLoan(client, request, {}, null)).toEqual({ ok: false, reason: 'invalid' });
  expect(
    await submitLoan(
      client,
      request,
      {},
      {
        copyId,
        copyRevision: 1,
        direction: 'lent',
        counterparty: { kind: 'name', name: '   ' },
        startedOn: '2026-11-06',
        idempotencyKey: key,
      },
    ),
  ).toEqual({ ok: false, reason: 'invalid' });
  expect(
    await submitLoan(
      client,
      request,
      {},
      {
        copyId,
        copyRevision: 1,
        direction: 'lent',
        counterparty: { kind: 'name', name: 'Ada' },
        startedOn: '2026-02-30',
        idempotencyKey: key,
      },
    ),
  ).toEqual({ ok: false, reason: 'invalid' });
  expect(
    await extendLoan(client, request, {}, { loanId, revision: 1, dueOn: '2026-13-01', idempotencyKey: key }),
  ).toEqual({ ok: false, reason: 'invalid' });
  expect(
    await returnLoan(client, request, {}, { loanId, revision: 0, returnedOn: '2026-11-06', idempotencyKey: key }),
  ).toEqual({ ok: false, reason: 'invalid' });
});

test('loan return posts the mounted copy-loans return path rather than an AIP-136 colon method', async () => {
  const loanId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const paths: string[] = [];
  const kernel = {
    'copy-loans': Object.assign(
      (params: { loanId: string }) => ({
        patch: async () => {
          throw new Error(`unexpected patch for ${params.loanId}`);
        },
        return: {
          post: async (body: { revision: number; returnedOn: string }) => {
            paths.push(`POST /v1/copy-loans/${params.loanId}/return`);
            expect(body).toEqual({ revision: 1, returnedOn: '2026-11-06' });
            return {
              data: mutation,
              error: null,
              status: 200,
              headers: new Headers(),
              response: new Response(),
            };
          },
        },
      }),
      {
        get: async () => {
          throw new Error('unexpected list');
        },
        post: async () => {
          throw new Error('unexpected create');
        },
      },
    ),
  } as KernelClient;
  const result = await returnLoan(
    kernel,
    authorized,
    {},
    {
      loanId,
      revision: 1,
      returnedOn: '2026-11-06',
      idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
    },
  );
  expect(paths).toEqual([`POST /v1/copy-loans/${loanId}/return`]);
  expect(result).toEqual({ ok: true, loan: mutation.loan, boundary: mutation.boundary });
});

test('loan void sends only the exact revision and accepts only its matching void receipt', async () => {
  const loanId = mutation.loan.id;
  const idempotencyKey = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  const terminal = { allowed: false, reason: 'voided' } as const;
  const voided = {
    ...mutation.loan,
    returnedOn: null,
    state: 'voided',
    voidedOn: mutation.boundary.today,
    actions: { extend: terminal, return: terminal, void: terminal },
  } satisfies LoanMutation['loan'];
  let reply: LoanMutation['loan'] = voided;
  let requests = 0;
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      requests++;
      const actual = new Request(input, init);
      expect(actual.method).toBe('POST');
      expect(new URL(actual.url).pathname).toBe(`/v1/copy-loans/${loanId}/void`);
      expect(actual.headers.get('authorization')).toBe('Bearer owner');
      expect(actual.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
      expect(await actual.json()).toEqual({ revision: 1 });
      return Response.json({ loan: reply, boundary: mutation.boundary });
    }) as typeof fetch,
  });
  const input = { loanId, revision: 1, idempotencyKey };
  expect(await voidLoan(kernel, authorized, {}, { ...input, revision: 0 })).toEqual({
    ok: false,
    reason: 'invalid',
  });
  expect(await voidLoan(kernel, authorized, {}, input)).toEqual({
    ok: true,
    loan: voided,
    boundary: mutation.boundary,
  });
  reply = { ...voided, revision: 3 };
  expect(await voidLoan(kernel, authorized, {}, input)).toEqual({ ok: false, reason: 'unavailable' });
  reply = { ...mutation.loan, returnedOn: null, state: 'voided' };
  expect(await voidLoan(kernel, authorized, {}, input)).toEqual({ ok: false, reason: 'unavailable' });
  expect(requests).toBe(3);
});

test('the private loader admits a voided loan only in History', async () => {
  const loan = { ...mutation.loan, state: 'voided', returnedOn: null, voidedOn: mutation.boundary.today };
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const filter = new URL(request.url).searchParams.get('filter');
      return Response.json({
        filter,
        boundary: mutation.boundary,
        generation: 3,
        items: [
          {
            loan,
            copy: {
              id: loan.copyId,
              state: 'missing',
              revision: null,
              kind: null,
              status: null,
              context: { state: 'missing' },
            },
          },
        ],
        nextCursor: null,
      });
    }) as typeof fetch,
  });
  const open = await loadLoansPage(kernel, authorized, {}, { filter: 'open' });
  expect(open).toMatchObject({ inventoryState: 'unavailable', items: [] });
  const history = await loadLoansPage(kernel, authorized, {}, { filter: 'history' });
  expect(history.items.map((item) => item.loan)).toEqual([loan]);
});

test('the exact loan client reads a private point, accepts terminal history and conceals a missing loan', async () => {
  const id = mutation.loan.id;
  const item = {
    loan: mutation.loan,
    copy: {
      id: mutation.loan.copyId,
      state: 'deleted',
      revision: null,
      kind: null,
      status: null,
      context: { state: 'missing' },
    },
  } as const;
  let response: { item: { loan: LoanMutation['loan']; copy: typeof item.copy }; boundary: LoanMutation['boundary'] } = {
    item,
    boundary: mutation.boundary,
  };
  let status = 200;
  let requests = 0;
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const sent = new Request(input, init);
      requests++;
      expect(sent.method).toBe('GET');
      expect(new URL(sent.url).pathname).toBe(`/v1/copy-loans/${id}`);
      expect(new URL(sent.url).search).toBe('');
      expect(sent.headers.get('authorization')).toBe('Bearer owner');
      expect(sent.cache).toBe('no-store');
      expect(sent.redirect).toBe('manual');
      return Response.json(response, { status });
    }) as typeof fetch,
  });
  expect(await loadExactLoan(kernel, authorized, {}, id + '\n')).toEqual({ state: 'unavailable' });
  expect(await loadExactLoan(kernel, request, {}, id)).toEqual({ state: 'forbidden' });
  expect(requests).toBe(0);
  expect(await loadExactLoan(kernel, authorized, {}, id.toUpperCase())).toEqual({
    state: 'ready',
    item,
    boundary: mutation.boundary,
  });
  response = { ...response, item: { ...item, loan: { ...item.loan, id: mutation.loan.copyId } } };
  expect(await loadExactLoan(kernel, authorized, {}, id)).toEqual({ state: 'unavailable' });
  response = {
    ...response,
    item: { ...item, loan: { ...item.loan, actions: { ...item.loan.actions, return: { allowed: true } } } },
  };
  expect(await loadExactLoan(kernel, authorized, {}, id)).toEqual({ state: 'unavailable' });
  status = 404;
  expect(await loadExactLoan(kernel, authorized, {}, id)).toEqual({ state: 'forbidden' });
  status = 409;
  expect(await loadExactLoan(kernel, authorized, {}, id)).toEqual({ state: 'unavailable' });
  expect(requests).toBe(5);
});
