import { nextCursorPage } from '../src/search/visited-pages';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { QueryClient } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ManuscriptAppealInput, ManuscriptAppealRead } from '../src/moderation/manuscript-appeal-read';
import { createAppealResolutionIntent } from '../src/moderation/appeal-resolution/intent';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { manuscriptAppealInput, readManuscriptAppeals, manuscriptAppealReadKey } =
  await import('../src/moderation/manuscript-appeal-read');
const { manuscriptAppealVisit } = await import('../src/moderation/manuscript-appeal-visit');
const { privateReaderFingerprint, privateReaderHeaders } = await import('../src/moderation/private-reader-origin');
const { readModerationAppealPage } = await import('../src/moderation/appeals-read');
const { sendModerationAppealResolution } = await import('../src/moderation/actions');
const { AppealReviewDetail } = await import('../src/moderation/workbench-appeal');
const { ManuscriptAppeals } = await import('../src/moderation/manuscript-appeals');

const documentId = crypto.randomUUID();
const reportId = crypto.randomUUID();
const selection = { id: crypto.randomUUID(), decisionId: crypto.randomUUID() };
const session = { state: 'signed-in', subject: 'reviewer', csrfToken: 'test-csrf' };
const readerOrigin = { subject: session.subject, csrfFingerprint: await privateReaderFingerprint(session.csrfToken) };
const authorization = `Bearer ${btoa('{}')}.${btoa(JSON.stringify({ sub: session.subject, client_id: 'web', authn_epoch: 1 }))}.signature`;
const source = { partition: 0, epoch: 1, position: '8' };
const provenance = {
  actorId: session.subject,
  session: { clientId: 'web', authnEpoch: 1 },
  source,
  sourceObservations: [{ appealId: selection.id, source }],
};
const createdAt = '2026-11-01T00:00:00Z';
const target = { kind: 'manuscript', id: documentId } as const;
const row = {
  ...selection,
  source,
  createdAt,
  canResolve: true,
  decision: { statement: 'Decision evidence', target },
  statement: 'Please reconsider.',
  appellantId: 'private-account',
  appellantIdentity: { state: 'available', kind: 'actor', displayName: 'Reader', handle: null, automated: false },
  targetContext: { state: 'unavailable' },
  resolutionCommand: {
    operationId: 'moderation_appeal.resolve',
    method: 'POST',
    path: `/v1/moderation-appeals/${selection.id}:resolve`,
  },
};
const pending = { appeals: [row], next: 'after', provenance };
const selectedAppeal = { ...row, resolution: null };
const exact = { appeals: [], next: null, selectedAppeal, provenance };
function fixture(body: unknown, requests: Request[] = [], status = 200, token = true) {
  return createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(body, { status, headers: token ? { 'rezics-session-token': 'opaque-original' } : {} });
    },
  });
}
const inspect = (body: unknown) =>
  readManuscriptAppeals(fixture(body), { documentId, selection }, authorization, readerOrigin);

test('the report entry is lazy and a document page offers only exact selection coordinates', async () => {
  expect(renderToStaticMarkup(<ManuscriptAppeals {...{ documentId, reportId }} readerOrigin={null} />)).toBe('');
  const entry = renderToStaticMarkup(<ManuscriptAppeals {...{ documentId, reportId, readerOrigin }} />);
  expect(entry).toContain(m.moderation_appeals_tab());
  expect(entry).not.toContain('href=');
  for (const alias of [
    { boardId: documentId },
    { threadId: documentId },
    { reportId },
    { inspect: selection.id },
    { selection: { id: selection.id } },
  ])
    expect(() => manuscriptAppealInput({ documentId, ...alias })).toThrow();
  const requests: Request[] = [];
  const page = await readManuscriptAppeals(fixture(pending, requests), { documentId }, authorization, readerOrigin);
  expect(page).toEqual({
    documentId,
    cursor: null,
    readerOrigin,
    state: 'ready',
    appeals: [{ ...selection, createdAt }],
    next: 'after',
  });
  const selected = await readManuscriptAppeals(
    fixture(exact, requests),
    { documentId, cursor: 'after', selection },
    authorization,
    readerOrigin,
  );
  expect(selected).toMatchObject({
    state: 'selected',
    nativeSession: 'opaque-original',
    appeal: { ...selection, canResolve: true, statement: row.statement },
  });
  expect(JSON.stringify(selected)).not.toContain(row.appellantId);
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    const url = new URL(request.url);
    expect(url.pathname).toBe('/v1/manuscript-documents/' + documentId + '/appeals');
    expect(Object.fromEntries(url.searchParams)).toEqual(
      request === requests[0] ? { limit: '20' } : { limit: '20', cursor: 'after', inspect: selection.id },
    );
    expect(request.headers.get('authorization')).toBe(authorization);
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
  }
  // The same response cannot supply a discussion queue or its actions.
  for (const input of [{ boardId: documentId }, { boardId: documentId, threadId: documentId }])
    expect(
      (await readModerationAppealPage(fixture(pending), input, authorization, session.subject, readerOrigin)).state,
    ).toBe('unavailable');
});

test('a missing inspection, source, session, document, advice or exact command leaves no evidence', async () => {
  for (const change of [
    { id: reportId },
    { decisionId: reportId },
    { resolution: undefined },
    { canResolve: undefined },
    { decision: { ...row.decision, target: { kind: 'thread', id: documentId } } },
    { decision: { ...row.decision, target: { ...target, id: reportId } } },
    { targetContext: { state: 'available', destination: { kind: 'board', id: documentId } } },
    { source: { ...source, position: '9' } },
    { resolutionCommand: { ...row.resolutionCommand, path: '/v1/moderation-appeals/' + reportId + ':resolve' } },
    { resolution: { outcome: 'reversed', statement: 'Done', resolvedAt: createdAt } },
  ])
    expect(await inspect({ ...exact, selectedAppeal: { ...selectedAppeal, ...change } })).toEqual({
      state: 'unavailable',
      documentId,
      cursor: null,
      readerOrigin,
    });
  for (const bad of [
    pending,
    { ...exact, provenance: { ...provenance, actorId: 'other' } },
    { ...exact, provenance: { ...provenance, sourceObservations: [] } },
  ])
    expect((await inspect(bad)).state).toBe('unavailable');
  for (const body of [
    exact,
    { ...pending, appeals: [row, row] },
    { ...pending, appeals: Array(21).fill(row) },
    { ...pending, provenance: undefined },
  ])
    expect((await readManuscriptAppeals(fixture(body), { documentId }, authorization, readerOrigin)).state).toBe(
      'unavailable',
    );
  expect(
    (
      await readManuscriptAppeals(
        fixture(exact, [], 200, false),
        { documentId, selection },
        authorization,
        readerOrigin,
      )
    ).state,
  ).toBe('unavailable');
  for (const [status, code, state] of [
    [401, '', 'closed'],
    [403, '', 'closed'],
    [404, '', 'closed'],
    [409, 'stale_cursor', 'stale'],
    [400, 'invalid_cursor', 'stale'],
    [503, '', 'unavailable'],
  ] as const) {
    const result = await readManuscriptAppeals(
      fixture({ code }, [], status),
      { documentId, cursor: 'after', selection },
      authorization,
      readerOrigin,
    );
    expect(result).toEqual({ documentId, cursor: 'after', readerOrigin, state });
  }
});

test('only current explicit advice offers resolution and a retained decision never links to a private manuscript', async () => {
  for (const change of [
    {},
    { canResolve: false },
    {
      canResolve: false,
      appellantIdentity: { state: 'deleted' },
      resolution: { outcome: 'reversed', statement: 'Confirmed reversal', resolvedAt: createdAt },
    },
  ]) {
    const page = await inspect({ ...exact, selectedAppeal: { ...selectedAppeal, ...change } });
    if (page.state !== 'selected') throw new Error('Expected exact review');
    const markup = renderToStaticMarkup(
      <AppealReviewDetail
        appeal={page.appeal}
        originalTarget={target}
        nativeSession={page.nativeSession}
        returnControl={<span>Back</span>}
      />,
    );
    expect(markup).toContain(m.decision_manuscript());
    expect(markup).toContain(row.decision.statement);
    expect(markup).toContain(m.moderation_target_unavailable());
    expect(markup).not.toContain('href=');
    expect(markup).not.toContain(row.appellantId);
    expect(markup).not.toContain(page.nativeSession);
    expect(markup.includes('data-resolution-action="reverse"')).toBe(page.appeal.canResolve === true);
    expect(markup.includes(m.moderation_manuscript_appeal_erasure())).toBe(page.appeal.canResolve === true);
    if (page.appeal.resolution) {
      expect(markup).toContain('Confirmed reversal');
      expect(markup).not.toContain(row.statement);
    }
  }
});

test('the exact inspection supplies the original session and retry cannot change the command or accept another receipt', async () => {
  const page = await inspect(exact);
  if (page.state !== 'selected') throw new Error('Expected exact review');
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json({ id: calls.length === 1 ? reportId : selection.id });
    },
  });
  const intent = createAppealResolutionIntent(page.appeal.id, page.nativeSession);
  intent.synchronize(page.appeal.id, 'current', page.appeal.canResolve === true);
  intent.edit('  Reverse this decision.  ');
  const command = intent.begin('reverse', (data) => sendModerationAppealResolution(client, data, authorization))!;
  await expect(intent.send(command)).rejects.toThrow();
  intent.uncertain();
  expect(intent.edit('changed')).toBe(false);
  expect(intent.retry()).toBe(command);
  intent.settle(await intent.send(command));
  expect(intent.result?.state).toBe('resolved');
  expect(calls).toHaveLength(2);
  for (const request of calls) {
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe(row.resolutionCommand.path);
    expect(request.headers.get('rezics-session-token')).toBe('opaque-original');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.idempotencyKey));
    expect(await request.json()).toEqual({ outcome: 'reverse', statement: 'Reverse this decision.' });
  }
});

function startVisit(visit: ReturnType<typeof manuscriptAppealVisit>) {
  const ready = new Promise<void>((resolve) => {
    const stop = visit.subscribe(() => {
      if (visit.snapshot().page.state === 'loading') return;
      stop();
      resolve();
    });
  });
  return { stop: visit.start(), ready };
}
test('an empty page advances automatically and inspection and return use the visible page’s exact cursor', async () => {
  const cache = new QueryClient();
  cache.setQueryData(['session'], session);
  const inputs: ManuscriptAppealInput[] = [];
  const guards: (HeadersInit | undefined)[] = [];
  const locks: boolean[] = [];
  const visit = manuscriptAppealVisit(
    cache,
    { reportId, documentId, readerOrigin, onUnresolvedChange: (locked) => locks.push(locked) },
    async (input, _signal, headers) => {
      inputs.push(input);
      guards.push(headers);
      if (input.selection) return inspect(exact).then((page) => ({ ...page, cursor: input.cursor ?? null }));
      return {
        documentId,
        readerOrigin,
        cursor: input.cursor ?? null,
        state: 'ready',
        appeals: input.cursor ? [{ ...selection, createdAt }] : [],
        next: input.cursor ? null : 'after',
      };
    },
  );
  const { ready, stop } = startVisit(visit);
  await ready;
  expect(visit.snapshot().address).toEqual({ documentId, cursor: 'after' });
  expect(visit.snapshot().pages).toHaveLength(1);
  await visit.inspect(reportId);
  expect(inputs).toHaveLength(2);
  await visit.inspect(selection.id);
  const generation = visit.snapshot().generation;
  expect(visit.canCommand(generation)).toBe(true);
  visit.lock(generation, true);
  await visit.refresh();
  await visit.queue();
  await visit.restart();
  expect(inputs).toHaveLength(3);
  const rejected = { outcome: 'reverse' as const, statement: 'Keep this correction.' };
  await visit.afterConflict(generation, rejected);
  expect(inputs).toHaveLength(3);
  visit.lock(generation, false);
  await visit.afterConflict(generation, rejected);
  expect(guards).toEqual(
    await Promise.all(inputs.map((input) => privateReaderHeaders(readerOrigin, manuscriptAppealReadKey(input)))),
  );
  expect(visit.snapshot().conflict?.attempt).toEqual(rejected);
  expect(visit.snapshot().locked).toBe(true);
  await visit.afterConflict(generation, rejected);
  visit.lock(visit.snapshot().generation, false);
  await visit.queue();
  expect(visit.snapshot().pages.at(-1)?.page).toBe(1);
  expect(inputs).toEqual([
    { documentId },
    { documentId, cursor: 'after' },
    { documentId, cursor: 'after', selection },
    { documentId, cursor: 'after', selection },
    { documentId, cursor: 'after' },
  ]);
  expect(visit.canCommand(generation)).toBe(false);
  visit.lock(generation, true);
  expect(locks).toEqual([true, false, true, false]);
  stop();
});

test('a later expired list address restarts once, without overriding a wait or following the rejected cursor again', async () => {
  for (const mode of ['restart', 'wait', 'repeat']) {
    const cache = new QueryClient();
    cache.setQueryData(['session'], session);
    const cursors: (string | null)[] = [];
    const visit = manuscriptAppealVisit(
      cache,
      { reportId, documentId, readerOrigin },
      async (input, _signal, headers) => {
        expect(headers).toEqual(await privateReaderHeaders(readerOrigin, manuscriptAppealReadKey(input)));
        const cursor = input.cursor ?? null;
        const address = { documentId, readerOrigin, cursor };
        cursors.push(cursor);
        if (cursor) return { ...address, state: 'stale', ...(mode === 'wait' ? { wait: true as const } : {}) };
        const empty = mode === 'repeat' && cursors.length > 1;
        return { ...address, state: 'ready', appeals: empty ? [] : [{ ...selection, createdAt }], next: 'expired' };
      },
    );
    const { ready, stop } = startVisit(visit);
    await ready;
    await visit.turn(visit.snapshot().generation, nextCursorPage(visit.snapshot().pages, 'expired')!);
    expect(cursors).toEqual(mode === 'wait' ? [null, 'expired'] : [null, 'expired', null]);
    expect(visit.snapshot().page.state).toBe(mode === 'restart' ? 'ready' : 'stale');
    expect(!!visit.snapshot().restarted).toBe(mode === 'restart');
    stop();
  }
});

test('replacement closes a selected or delayed review permanently, including the same account returning', async () => {
  for (const delayed of [true, false]) {
    const cache = new QueryClient();
    cache.setQueryData(['session'], session);
    const response = Promise.withResolvers<ManuscriptAppealRead>();
    const locks: boolean[] = [];
    const original = Promise.withResolvers<AbortSignal>();
    const visit = manuscriptAppealVisit(
      cache,
      { reportId, documentId, readerOrigin, onUnresolvedChange: (value) => locks.push(value) },
      async (input, signal) => {
        if (input.selection) {
          original.resolve(signal);
          return response.promise;
        }
        return {
          state: 'ready',
          documentId,
          readerOrigin,
          cursor: null,
          appeals: [{ ...selection, createdAt }],
          next: null,
        };
      },
    );
    const { ready, stop } = startVisit(visit);
    await ready;
    const loading = visit.inspect(selection.id);
    const signal = await original.promise;
    const generation = visit.snapshot().generation;
    if (!delayed) {
      response.resolve(await inspect(exact));
      await loading;
      expect(visit.canCommand(generation)).toBe(true);
      visit.lock(generation, true);
    }
    cache.setQueryData(['session'], { ...session, csrfToken: 'changed' });
    cache.setQueryData(['session'], session);
    expect(signal.aborted).toBe(true);
    if (delayed) response.resolve(await inspect(exact));
    await loading;
    await visit.refresh();
    expect(visit.snapshot().page).toEqual({ state: 'closed' });
    expect(visit.canCommand(generation)).toBe(false);
    expect(locks).toEqual(delayed ? [] : [true, false]);
    stop();
  }
});

test('different prepared origins and missing session authority never enable a command', async () => {
  for (const token of ['changed', null]) {
    const cache = new QueryClient();
    cache.setQueryData(['session'], { ...session, csrfToken: token });
    const origin =
      token === null ? { ...readerOrigin, csrfFingerprint: await privateReaderFingerprint(null) } : readerOrigin;
    const visit = manuscriptAppealVisit(cache, { reportId, documentId, readerOrigin: origin }, async (input) => {
      if (input.selection) return { ...(await inspect(exact)), readerOrigin: origin };
      return {
        state: 'ready',
        documentId,
        readerOrigin: origin,
        cursor: null,
        appeals: [{ ...selection, createdAt }],
        next: null,
      };
    });
    const { ready, stop } = startVisit(visit);
    await ready;
    await visit.inspect(selection.id);
    expect(visit.snapshot().page.state).toBe(token === null ? 'selected' : 'closed');
    expect(visit.canCommand(visit.snapshot().generation)).toBe(false);
    stop();
  }
});
