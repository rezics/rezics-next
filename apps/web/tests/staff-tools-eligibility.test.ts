import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readStaffDuties, type StaffDuty } from '../src/staff/directory/eligibility';

const globalContext = { type: 'semantic.context', id: PAGE_GLOBAL_CONTEXT };
const readOnlyExposure = {
  viewer: { accountId: 'private-governor', clientId: 'private-client' },
  actions: { open: false, close: false },
  exposureGroups: [{ group: 'private_gate', open: true, grantOnly: false, at: '2026-11-20T14:00:00Z' }],
  next: 'private_exposure_cursor',
};

test('staff eligibility uses bounded native reads and preserves independent permission outcomes', async () => {
  for (const [directory, catalogue, verification, expected] of [
    ['open', 403, 403, { moderation: 'permitted', catalogue: 'denied', verification: 'denied' }],
    ['open', 200, 403, { moderation: 'permitted', catalogue: 'permitted', verification: 'denied' }],
    ['denied', 403, 403, { moderation: 'denied', catalogue: 'denied', verification: 'denied' }],
    ['unavailable', 403, 403, { moderation: 'unavailable', catalogue: 'denied', verification: 'denied' }],
    ['both', 403, 403, { moderation: 'permitted', catalogue: 'permitted', verification: 'denied' }],
    ['empty', 403, 200, { moderation: 'denied', catalogue: 'denied', verification: 'permitted' }],
    ['empty', 403, 404, { moderation: 'denied', catalogue: 'denied', verification: 'denied' }],
    ['sparse', 200, 503, { moderation: 'permitted', catalogue: 'permitted', verification: 'unavailable' }],
    ['preparing', 403, 200, { moderation: 'unavailable', catalogue: 'denied', verification: 'permitted' }],
    ['preparing', 200, 403, { moderation: 'unavailable', catalogue: 'permitted', verification: 'denied' }],
    ['expired', 403, 200, { moderation: 'unavailable', catalogue: 'denied', verification: 'permitted' }],
    ['empty', 503, 200, { moderation: 'denied', catalogue: 'unavailable', verification: 'permitted' }],
  ] as const) {
    const calls = new Set<string>();
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (url, init) => {
        const request = new Request(url, init);
        const path = new URL(request.url);
        expect(request.method).toBe(path.pathname === '/v1/viewerActions' ? 'POST' : 'GET');
        expect(request.headers.get('authorization')).toBe('Bearer eligible-viewer');
        expect(request.cache).toBe('no-store');
        expect(calls.has(path.pathname)).toBe(false);
        calls.add(path.pathname);
        if (path.pathname === '/v1/viewerActions')
          return Response.json({ resources: [{ ...globalContext, viewerActions: [] }] });
        if (path.pathname === '/v1/platform/exposure/management')
          return Response.json({ status: 403 }, { status: 403 });
        if (path.pathname === '/v1/me/moderation-directory') {
          expect(path.searchParams.get('limit')).toBe('20');
          if (directory === 'preparing') return Response.json({ state: 'preparing', items: [], next: null });
          return Response.json({
            state: 'ready',
            source: 'native-observation',
            validUntil: new Date(Date.now() + (directory === 'expired' ? -1_000 : 10_000)).toISOString(),
            next: directory === 'sparse' ? 'retained-cursor' : null,
            items:
              directory !== 'empty' && directory !== 'sparse'
                ? [
                    {
                      scope: { kind: 'publication', id: 'private-realm-id' },
                      viewer: { open: directory === 'denied' || directory === 'unavailable' ? directory : 'permitted' },
                      label: 'private-realm-label',
                      queues: ['reports', 'appeals', 'resolved'],
                      parent: { id: 'private-realm-id', label: 'private-realm-label' },
                    },
                    ...(directory === 'both'
                      ? [
                          {
                            scope: { kind: 'catalogue' },
                            viewer: { open: 'permitted' },
                            label: 'Catalogue',
                            queues: ['reports'],
                            parent: null,
                          },
                        ]
                      : []),
                  ]
                : [],
          });
        }
        if (path.pathname === '/v1/catalogue/reports') {
          expect(Object.fromEntries(path.searchParams)).toEqual({ limit: '1', targetKind: 'subject' });
          return Response.json(
            catalogue === 200
              ? { reports: [{ evidence: 'private-catalogue-evidence' }], next: 'retained-catalogue-cursor' }
              : { status: catalogue },
            { status: catalogue },
          );
        }
        if (path.pathname === '/v1/grants') {
          expect(path.searchParams.get('resourceId')).toBe(PAGE_GLOBAL_CONTEXT);
          return Response.json({}, { status: 403 });
        }
        if (path.pathname === '/v1/platform/staff/audit') {
          expect(path.searchParams.get('limit')).toBe('1');
          return Response.json({}, { status: 403 });
        }
        expect(path.pathname).toBe('/v1/verification-requests');
        expect(Object.fromEntries(path.searchParams)).toEqual({ state: 'pending', limit: '10' });
        return Response.json(
          verification === 200
            ? { verificationRequests: [{ reason: 'private-evidence' }], next: 'retained-request-cursor' }
            : { status: verification },
          { status: verification },
        );
      }) as typeof fetch,
    });
    const result = await readStaffDuties(client, 'Bearer eligible-viewer', new AbortController().signal);
    expect({
      moderation: result.moderation.state,
      catalogue: result.catalogue.state,
      verification: result.verification.state,
    }).toEqual(expected);
    if (directory === 'open' || directory === 'both')
      expect(result.moderation).toMatchObject({ destination: 'workbench' });
    if (directory === 'sparse') expect(result.moderation).toMatchObject({ destination: 'directory' });
    expect(JSON.stringify(result)).not.toMatch(/private|cursor|native-observation/);
    if (verification === 200) {
      expect(result.verification).toMatchObject({ pending: 1, more: true });
      expect(result.accounts.state).toBe('permitted');
    }
    expect(result.permissions.state).toBe('denied');
    expect(result.audit.state).toBe('denied');
    expect(calls.size).toBe(directory === 'both' ? 6 : 7);
  }
});

test('staff uses exact Global advice and the exposure management read without carrying private data', async () => {
  const review = { action: 'context:accept', operations: ['subject.accept_candidate', 'private-operation'] };
  const publish = { action: 'definitions:publish', operations: ['definitions.import'] };
  const activate = { action: 'definitions:activate', operations: ['definitions.activate'] };
  for (const { resources, viewerStatus = 200, exposureStatus, expected } of [
    {
      resources: [{ ...globalContext, viewerActions: [review] }],
      exposureStatus: 403,
      expected: ['permitted', 'denied', 'denied'],
    },
    {
      resources: [{ ...globalContext, viewerActions: [publish, activate] }],
      exposureStatus: 503,
      expected: ['denied', 'permitted', 'unavailable'],
    },
    {
      resources: [{ ...globalContext, viewerActions: [activate, { ...review, action: 'context:adopt' }] }],
      exposureStatus: 200,
      expected: ['denied', 'denied', 'permitted'],
    },
    {
      resources: [{ ...globalContext, viewerActions: [review, publish] }],
      exposureStatus: 200,
      expected: ['permitted', 'permitted', 'permitted'],
    },
    {
      resources: [{ ...globalContext, id: 'private-context', viewerActions: [review, publish] }],
      exposureStatus: 200,
      expected: ['unavailable', 'unavailable', 'permitted'],
    },
    {
      resources: [{ ...globalContext, error: 'not_found' }],
      exposureStatus: 401,
      expected: ['denied', 'denied', 'denied'],
    },
    {
      resources: [globalContext],
      exposureStatus: 503,
      expected: ['unavailable', 'unavailable', 'unavailable'],
    },
    {
      resources: [],
      viewerStatus: 503,
      exposureStatus: 200,
      expected: ['unavailable', 'unavailable', 'permitted'],
    },
  ] satisfies {
    resources: unknown[];
    viewerStatus?: number;
    exposureStatus: number;
    expected: StaffDuty['state'][];
  }[]) {
    const visited: string[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (url, init) => {
        const request = new Request(url, init);
        const path = new URL(request.url);
        visited.push(path.pathname);
        expect(request.headers.get('authorization')).toBe('Bearer eligible-viewer');
        expect(request.cache).toBe('no-store');
        if (path.pathname === '/v1/viewerActions') {
          expect(request.method).toBe('POST');
          expect(await request.json()).toEqual({ resources: [globalContext] });
          return Response.json({ resources }, { status: viewerStatus });
        }
        if (path.pathname === '/v1/platform/exposure/management') {
          expect(request.method).toBe('GET');
          expect(Object.fromEntries(path.searchParams)).toEqual({ limit: '1' });
          return Response.json(exposureStatus === 200 ? readOnlyExposure : {}, { status: exposureStatus });
        }
        if (path.pathname === '/v1/me/moderation-directory')
          return Response.json({ state: 'unavailable', items: [], next: null });
        expect([
          '/v1/catalogue/reports',
          '/v1/verification-requests',
          '/v1/platform/staff/audit',
          '/v1/grants',
        ]).toContain(path.pathname);
        return Response.json({}, { status: 403 });
      }) as typeof fetch,
    });
    const started = Date.now();
    const { imports, publication, exposure, verification, moderation } = await readStaffDuties(
      client,
      'Bearer eligible-viewer',
      new AbortController().signal,
    );
    expect([imports.state, publication.state, exposure.state]).toEqual(expected);
    expect(moderation.state).toBe('unavailable');
    expect(verification.state).toBe('denied');
    for (const [duty, destination] of [
      [imports, 'imports'],
      [publication, 'publication'],
      [exposure, 'exposure'],
    ] as const) {
      if (duty.state !== 'permitted') continue;
      expect(duty.destination).toBe(destination);
      expect(duty.validUntil).toBeGreaterThan(started);
      expect(duty.validUntil).toBeLessThanOrEqual(Date.now() + 30_000);
    }
    expect(JSON.stringify({ imports, publication, exposure })).not.toMatch(/private|cursor|operations/);
    expect(visited.length).toBe(7);
    expect(new Set(visited).size).toBe(7);
  }
});

test('cancelling staff eligibility aborts the ongoing exposure owner read', async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      const request = new Request(url, init);
      if (new URL(request.url).pathname !== '/v1/platform/exposure/management')
        return Response.json({}, { status: 403 });
      started.resolve(request.signal);
      return new Promise<Response>((_, reject) => {
        request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
      });
    }) as typeof fetch,
  });
  const controller = new AbortController();
  const reading = readStaffDuties(client, 'Bearer eligible-viewer', controller.signal);
  const requestSignal = await started.promise;
  controller.abort();
  expect(requestSignal.aborted).toBe(true);
  expect((await reading).exposure).toEqual({ state: 'unavailable' });
});
