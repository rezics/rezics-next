import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import recording from '../src/kernel/recorded/thread.json';
import type { SessionEnv } from '../src/session/client';
import { SESSION_COOKIE } from '../src/session/cookies';
import { changeAcceptedAnswerRequest } from '../src/threads/accepted-answer-request';
import { loadThreadPage, type AcceptedAnswerSelection, type ReadingPage } from '../src/threads/thread-page';

const thread = recording.thread as ReadingPage['thread'];
const opening = recording.thread.firstPost;
const authorId = recording.thread.authorId;
const memberId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b5';
const realmId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b6';
const selected = {
  selectionId: '01a17a3b-09b4-77bf-a24b-1234ebeab5b7',
  answer: {
    postId: '01a17a3b-09b4-77bf-a24b-1234ebeab5b8',
    revisionId: '01a17a3b-09b4-77bf-a24b-1234ebeab5b9',
  },
};
const preview = { ...selected.answer, excerpt: 'The selected answer from an earlier page' };
const verification = { sitekey: '', scriptUrl: '' };
const acceptedAnswerPath = `/v1/threads/${thread.id}/accepted-answer`;
const webOrigin = 'https://web.test';
const sessionCookie = `${SESSION_COOKIE}=${'a'.repeat(43)}`;
const csrfToken = 'A'.repeat(22);

function sessionEnv(subject: string): SessionEnv {
  return {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    SITE_ORIGINS: webOrigin,
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'fixture',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({ status: 'active', subject, accessToken: 'fixture-bearer', csrfToken }),
      }),
    },
  } as unknown as SessionEnv;
}

function fixture({
  viewerId,
  authorAdviceRevision = opening.revisionId,
  selection = selected,
  displayedAnswer = preview,
  boardRealmId = realmId,
  moderator = false,
}: {
  viewerId?: string;
  authorAdviceRevision?: string;
  selection?: AcceptedAnswerSelection | 'disabled';
  displayedAnswer?: typeof preview | null;
  boardRealmId?: string | null;
  moderator?: boolean;
}) {
  const page = authoredReadingPage(thread);
  if (viewerId) page.viewer = { kind: 'account', id: viewerId };
  if (viewerId === authorId) {
    page.actions = {
      state: 'current',
      retryable: false,
      reply: { state: 'available' },
      references: [
        {
          type: 'content.post',
          id: opening.id,
          state: 'current',
          sourceRevisionId: authorAdviceRevision,
          operations: [{ action: 'post:revise', operationId: 'post.revise', state: 'available' }],
        },
      ],
    };
    page.currentness.actions = 'current';
  }

  const paths: string[] = [];
  const adviceRequests: Array<{ type: string; id: string }[]> = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      paths.push(path);
      expect(request.headers.get('authorization')).toBe(viewerId ? 'Bearer fixture-bearer' : null);
      if (path === `/v1/threads/${thread.id}/reading-page`)
        return Response.json({ ...page, acceptedAnswer: displayedAnswer });
      if (path === `/v1/audiences/${thread.boardId}`)
        return Response.json({ board: { id: thread.boardId, realmId: boardRealmId } });
      if (path === `/v1/realms/${realmId}`) return Response.json({});
      if (path === acceptedAnswerPath)
        return selection === 'disabled' ? Response.json({}, { status: 404 }) : Response.json(selection);
      if (path === '/v1/viewerActions') {
        const { resources } = (await request.json()) as { resources: Array<{ type: string; id: string }> };
        adviceRequests.push(resources);
        return Response.json({
          resources: resources.map((resource) => ({
            ...resource,
            viewerActions: moderator
              ? [
                  {
                    action: 'moderation:takedown',
                    operations: [resource.type === 'community.realm' ? 'realm.remove' : 'board.takedown'],
                  },
                ]
              : [],
          })),
        });
      }
      throw new Error(`Unexpected Kernel read: ${path}`);
    },
  });
  const request = new Request(`${webOrigin}/threads/question`, {
    headers: viewerId ? { cookie: sessionCookie } : {},
  });
  return {
    paths,
    adviceRequests,
    read: () => loadThreadPage(client, request, viewerId ? sessionEnv(viewerId) : {}, { id: thread.id }, verification),
  };
}

test('the exact opening author receives the native selection witness with the visible card', async () => {
  const reader = fixture({ viewerId: authorId });
  const page = await reader.read();
  expect(page.viewerId).toBe(authorId);
  expect(page.acceptedAnswer).toEqual(preview);
  expect(page.acceptedAnswerSelection).toEqual(selected);
  expect(reader.paths.filter((path) => path === acceptedAnswerPath)).toHaveLength(1);
  expect(reader.adviceRequests).toEqual([]);

  const priorOpening = fixture({ viewerId: authorId, authorAdviceRevision: selected.answer.revisionId });
  expect((await priorOpening.read()).acceptedAnswerSelection).toBeUndefined();
});

test('the exact opening author receives the hidden selection capability without a visible card', async () => {
  const hidden = { selectionId: selected.selectionId, answer: null, canClear: true } as const;
  const reader = fixture({ viewerId: authorId, selection: hidden, displayedAnswer: null });
  const page = await reader.read();
  expect(page.acceptedAnswer).toBeUndefined();
  expect(page.acceptedAnswerSelection).toEqual(hidden);
  expect(reader.adviceRequests).toEqual([]);

  const member = fixture({ viewerId: memberId, selection: hidden, displayedAnswer: null });
  expect((await member.read()).acceptedAnswerSelection).toBeUndefined();
});

test('Realm and Global Board moderators use only the current configured authority target', async () => {
  const realm = fixture({
    viewerId: memberId,
    selection: { selectionId: selected.selectionId, answer: null },
    displayedAnswer: null,
    moderator: true,
  });
  expect((await realm.read()).acceptedAnswerSelection).toEqual({ selectionId: selected.selectionId, answer: null });
  expect(realm.adviceRequests).toEqual([[{ type: 'community.realm', id: realmId }]]);
  expect(realm.paths.indexOf(acceptedAnswerPath)).toBeLessThan(realm.paths.indexOf('/v1/viewerActions'));

  const global = fixture({ viewerId: memberId, boardRealmId: null, moderator: true });
  expect((await global.read()).acceptedAnswerSelection).toEqual(selected);
  expect(global.adviceRequests).toEqual([[{ type: 'content.board', id: thread.boardId }]]);
});

test('the receiver withholds the witness from ordinary readers and on disabled or mismatched selections', async () => {
  const reader = fixture({ viewerId: memberId });
  const page = await reader.read();
  expect(page.acceptedAnswer).toEqual(preview);
  expect(page.acceptedAnswerSelection).toBeUndefined();
  expect(reader.paths).toContain(acceptedAnswerPath);

  const anonymous = fixture({});
  expect((await anonymous.read()).acceptedAnswer).toEqual(preview);
  expect(anonymous.paths).not.toContain(acceptedAnswerPath);

  const disabled = fixture({ viewerId: memberId, selection: 'disabled', displayedAnswer: null, moderator: true });
  expect((await disabled.read()).acceptedAnswerSelection).toBeUndefined();
  expect(disabled.adviceRequests).toEqual([]);

  const changed = fixture({
    viewerId: authorId,
    selection: { ...selected, answer: { ...selected.answer, revisionId: opening.revisionId } },
  });
  const display = await changed.read();
  expect(display.acceptedAnswer).toEqual(preview);
  expect(display.acceptedAnswerSelection).toBeUndefined();
});

test('the command binds the Website CSRF and account to the exact native selection and reply', async () => {
  const idempotencyKey = crypto.randomUUID();
  const command = {
    threadId: thread.id,
    viewerId: authorId,
    expectedSelectionId: selected.selectionId,
    answer: selected.answer,
    idempotencyKey,
  };
  const calls: { expectedSelectionId: string | null; answer: AcceptedAnswerSelection['answer'] }[] = [];
  let status = 204;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      expect(request.method).toBe('PUT');
      expect(new URL(request.url).pathname).toBe(acceptedAnswerPath);
      expect(request.headers.get('authorization')).toBe('Bearer fixture-bearer');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
      expect(request.cache).toBe('no-store');
      calls.push(await request.json());
      return status === 204 ? new Response(null, { status }) : Response.json({}, { status });
    },
  });
  const request = (token = csrfToken) =>
    new Request(`${webOrigin}/server-fn`, {
      method: 'POST',
      headers: { cookie: sessionCookie, origin: webOrigin, 'x-csrf-token': token },
    });
  const send = (subject = authorId, token = csrfToken, answer: AcceptedAnswerSelection['answer'] = selected.answer) =>
    changeAcceptedAnswerRequest({ ...command, answer }, request(token), sessionEnv(subject), () => client);

  expect(await send(memberId)).toEqual({ state: 'denied' });
  expect(await send(authorId, 'B'.repeat(22))).toEqual({ state: 'denied' });
  expect(calls).toEqual([]);

  expect(await send()).toEqual({ state: 'changed' });
  expect(calls).toEqual([{ expectedSelectionId: selected.selectionId, answer: selected.answer }]);
  expect(await send(authorId, csrfToken, null)).toEqual({ state: 'changed' });
  expect(calls[1]).toEqual({ expectedSelectionId: selected.selectionId, answer: null });

  status = 404;
  expect(await send()).toEqual({ state: 'stale' });
  status = 412;
  expect(await send()).toEqual({ state: 'stale' });
  status = 403;
  expect(await send()).toEqual({ state: 'denied' });
  status = 503;
  expect(await send()).toEqual({ state: 'unavailable' });
});
