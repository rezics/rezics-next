import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { readModerationAppeals, resolveAppealTargets } = await import('../src/moderation/appeals-read');
const { resolveModerationAppeal } = await import('../src/moderation/actions');
const { ModerationAppealsView } = await import('../src/moderation/appeals-tab');

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;

function appeal(n: number, targetId: string, outcome: 'uphold' | 'reverse' | null = null) {
  return {
    id: id(n),
    decisionId: id(n + 100),
    appellantId: `private-author-${n}`,
    statement: `Author reason ${n}`,
    createdAt: `2026-01-0${n}T12:00:00.000Z`,
    decision: {
      id: id(n + 100),
      targetKind: 'post' as const,
      targetId,
      statement: `Moderator decision ${n}`,
      deciderId: `decider-${n}`,
      appeal: outcome
        ? {
            outcome: outcome === 'uphold' ? ('upheld' as const) : ('reversed' as const),
            statement: `Resolution statement ${n}`,
            resolvedAt: '2026-01-10T12:00:00.000Z',
          }
        : null,
    },
  };
}

test('board appeal pages keep their cursor, show decision and author statements, and resolve repeated targets once', async () => {
  const calls: string[] = [];
  const appeals = [appeal(1, id(50)), appeal(2, id(50)), appeal(3, id(51))];
  const page = await readModerationAppeals(
    {
      boardAppeals: async (boardId, cursor) => {
        calls.push(`board:${boardId}:${cursor ?? ''}`);
        return { appeals, next: 'next+page==' };
      },
      threadAppeals: async () => ({ appeals: [], next: null }),
    },
    { boardId: id(1), cursor: 'current/page==' },
  );
  const targets = await resolveAppealTargets(page.appeals, {
    post: async (targetId) => {
      calls.push(`post:${targetId}`);
      return { post: { body: `Target ${targetId}` } };
    },
    thread: async () => null,
  });
  const markup = renderToStaticMarkup(
    createElement(ModerationAppealsView, { appeals: page.appeals, targets, next: page.next }),
  );

  expect(page.next).toBe('next+page==');
  expect(calls).toEqual([`board:${id(1)}:current/page==`, `post:${id(50)}`, `post:${id(51)}`]);
  expect(markup).toContain('Moderator decision 1');
  expect(markup).toContain('Author reason 1');
  expect(markup).toContain(`Target ${id(50)}`);
  expect(markup).not.toContain('private-author');
});

test('thread filter reads the thread appeals endpoint and returns its page', async () => {
  const calls: string[] = [];
  const page = await readModerationAppeals(
    {
      boardAppeals: async () => {
        calls.push('board');
        return { appeals: [], next: null };
      },
      threadAppeals: async (threadId, cursor) => {
        calls.push(`thread:${threadId}:${cursor ?? ''}`);
        return { appeals: [appeal(1, id(50))], next: 'thread-next' };
      },
    },
    { boardId: id(1), threadId: id(2), cursor: 'thread-cursor' },
  );
  expect(calls).toEqual([`thread:${id(2)}:thread-cursor`]);
  expect(page.next).toBe('thread-next');
});

test('installed appeal HTTP statuses preserve closed, stale and unavailable outcomes and the exact cursor', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { readModerationAppealPage } = await import('../src/moderation/appeals-read');
  for (const [status, code, expected] of [
    [400, 'invalid_cursor', 'stale'],
    [401, 'unauthorized', 'closed'],
    [403, 'forbidden', 'closed'],
    [404, 'not_found', 'closed'],
    [409, 'stale_cursor', 'stale'],
    [503, 'dependency_unavailable', 'unavailable'],
  ] as const) {
    let requested: Request | undefined;
    const detail = `NEVER DISCLOSE ${status}`;
    const client = createKernelClient('https://kernel.test', {
      fetch: Object.assign(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          requested = new Request(input, init);
          return Response.json({ code, detail }, { status });
        },
        { preconnect() {} },
      ),
    });
    const page = await readModerationAppealPage(
      client,
      { boardId: id(1), postId: id(3), cursor: 'opaque+failed/page==' },
      'Bearer reviewer',
      id(900),
    );
    const url = new URL(requested!.url);
    expect(url.pathname).toBe(`/v1/publication-places/${id(1)}/appeals`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      kind: 'discussion',
      limit: '20',
      cursor: 'opaque+failed/page==',
    });
    expect(page.state).toBe(expected);
    expect(page.appeals.length).toBe(0);
    expect(page.next).toBeNull();
    expect(JSON.stringify(page)).not.toContain(detail);
  }
});

test('uphold and reverse post the chosen outcome and moderator statement', async () => {
  const calls: { path: string; body: unknown }[] = [];
  await resolveModerationAppeal(
    async (path, body) => {
      calls.push({ path, body });
      return { ok: true };
    },
    { id: id(1), outcome: 'uphold', statement: 'Keep the decision.' },
  );
  await resolveModerationAppeal(
    async (path, body) => {
      calls.push({ path, body });
      return { ok: true };
    },
    { id: id(2), outcome: 'reverse', statement: 'Restore the post.' },
  );
  expect(calls).toEqual([
    { path: `/v1/moderation-appeals/${id(1)}:resolve`, body: { outcome: 'uphold', statement: 'Keep the decision.' } },
    { path: `/v1/moderation-appeals/${id(2)}:resolve`, body: { outcome: 'reverse', statement: 'Restore the post.' } },
  ]);
});

test('a concealed appeal keeps the statement and admits action only for an independent reviewer', () => {
  const pending = appeal(1, id(50));
  for (const [canResolve, viewerId, advice, allowed] of [
    [true, 'moderator', undefined, true],
    [true, 'decider-1', true, false],
    [false, 'moderator', true, false],
    [true, 'moderator', false, false],
    [undefined, 'moderator', undefined, false],
  ] as const) {
    const markup = renderToStaticMarkup(
      createElement(ModerationAppealsView, {
        appeals: [{ ...pending, ...(canResolve === undefined ? {} : { canResolve }) }],
        viewerId,
        targets: [],
        next: null,
        ...(advice === undefined ? {} : { canResolve: () => advice }),
      }),
    );
    expect(markup).toContain(pending.statement);
    expect(markup).toContain(pending.decision.statement);
    expect(markup).not.toContain(pending.appellantId);
    expect(markup).not.toContain(pending.decision.targetId);
    expect(markup.includes(m.moderation_appeal_uphold_action())).toBe(allowed);
    expect(markup.includes(m.moderation_appeal_reverse_action())).toBe(allowed);
    expect(markup.includes(m.moderation_appeal_other_moderator())).toBe(!allowed);
  }
});

test('workbench defaults to reports and restores the selected appeal with its exact cursor', async () => {
  const { workbenchSearch, workbenchQueueHref } = await import('../src/moderation/workbench-queue/scope');
  const place = id(1);
  expect(workbenchSearch({ place }).queue).toBe('reports');
  const selection = { queue: 'appeals', place, case: id(2), cursor: 'opaque+/cursor==' };
  const url = new URL(workbenchQueueHref(workbenchSearch(selection)), 'https://site.test');
  expect(url.pathname).toBe('/moderation/workbench');
  expect(workbenchSearch(Object.fromEntries(url.searchParams))).toMatchObject(selection);
});

test('a successful resolution returns the outcome and statement rendered on the appeal', async () => {
  const resolution = await resolveModerationAppeal(async () => ({ id: id(1) }), {
    id: id(1),
    outcome: 'reverse',
    statement: 'Restore the post.',
  });
  const resolvedAppeal = {
    ...appeal(1, id(50)),
    decision: {
      ...appeal(1, id(50)).decision,
      appeal: {
        outcome: resolution.outcome === 'uphold' ? ('upheld' as const) : ('reversed' as const),
        statement: resolution.statement,
        resolvedAt: '2026-01-10T12:00:00.000Z',
      },
    },
  };
  const markup = renderToStaticMarkup(
    createElement(ModerationAppealsView, { appeals: [resolvedAppeal], targets: [], next: null }),
  );
  expect(resolution).toEqual({ outcome: 'reverse', statement: 'Restore the post.' });
  expect(markup).toContain('Restore the post.');
  expect(markup).not.toContain(m.moderation_appeal_uphold_action());
});

test('the API decision target shape resolves posts and threads without a decision or permission read', async () => {
  const calls: string[] = [];
  const appeals = [
    {
      ...appeal(1, id(50)),
      decision: { statement: 'Post decision', target: { kind: 'post' as const, id: id(50) } },
      canResolve: true,
    },
    {
      ...appeal(2, id(51)),
      decision: { statement: 'Thread decision', target: { kind: 'thread' as const, id: id(51) } },
      canResolve: false,
    },
  ];
  const targets = await resolveAppealTargets(appeals, {
    post: async (targetId) => {
      calls.push(`post:${targetId}`);
      return { post: { body: 'Post target' } };
    },
    thread: async (targetId) => {
      calls.push(`thread:${targetId}`);
      return { thread: { title: 'Thread target' } };
    },
  });
  expect(calls).toEqual([`post:${id(50)}`, `thread:${id(51)}`]);
  const markup = renderToStaticMarkup(createElement(ModerationAppealsView, { appeals, targets, next: null }));
  expect(markup).toContain('Post target');
  expect(markup).toContain('Thread target');
  expect(markup.split(m.moderation_appeal_uphold_action())).toHaveLength(2);
  expect(markup).toContain(m.moderation_appeal_other_moderator());
});

test('resolution keeps forbidden, duplicate and retryable failures distinct', async () => {
  const { submitModerationAppealResolution } = await import('../src/moderation/actions');
  const input = { id: id(1), outcome: 'reverse' as const, statement: 'Independent review.' };
  for (const [status, state] of [
    [403, 'forbidden'],
    [409, 'conflict'],
  ] as const) {
    let commands = 0;
    const result = await submitModerationAppealResolution(async () => {
      commands++;
      throw Object.assign(new Error('Native refusal'), { status });
    }, input);
    expect(result).toEqual({ state });
    expect(commands).toBe(1);
  }
  expect(await submitModerationAppealResolution(async () => ({ id: id(1) }), input)).toEqual({
    state: 'resolved',
    outcome: 'reverse',
    statement: 'Independent review.',
  });
  await expect(
    submitModerationAppealResolution(async () => {
      throw Object.assign(new Error('Unavailable'), { status: 503 });
    }, input),
  ).rejects.toThrow('Unavailable');
});
