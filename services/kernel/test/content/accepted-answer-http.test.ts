import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Kernel } from '../../src/http/kernel.ts';
import { routeOf } from '../../src/route/route.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';
import type { ContentCredential } from './support/system.ts';

type Answer = { postId: string; revisionId: string };
type Selection = {
  selectionId: string | null;
  answer: Answer | null;
  canChange?: true;
  writerOpening?: { revisionId: string; securityRevision: string };
  canClear?: true;
};
type ReadingPage = {
  answerSelectionEnabled?: true;
  acceptedAnswer?: Answer;
  currentness: { actions: string };
  actions: {
    state: string;
    references: {
      id: string;
      type: string;
      sourceRevisionId?: string;
      state: string;
      operations: { action: string; operationId: string; state: string }[];
    }[];
  };
  replies: {
    items: (
      | (PublicationPost & { availability: 'available' })
      | {
          id: string;
          threadId: string;
          route: number;
          parentId: string | null;
          availability: 'withheld' | 'erased';
          removed: true;
          body: null;
          sha256: null;
        }
    )[];
  };
};
type ViewerAdvice = {
  resources: { id: string; type: string; viewerActions?: { action: string; operations: string[] }[] }[];
};

const answerOf = ({ id, revisionId }: PublicationPost): Answer => ({ postId: id, revisionId });

async function call(
  kernel: Kernel,
  path: string,
  status: number,
  actor?: ContentCredential,
  body?: object,
  method = body ? 'PUT' : 'GET',
) {
  const headers = new Headers();
  if (actor) headers.set('authorization', `Bearer ${actor.bearer}`);
  if (body) headers.set('content-type', 'application/json');
  if (method === 'PUT') headers.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  const response = await kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const text = await response.text();
  expect(response.status, `${path} ${text}`).toBe(status);
  if (method === 'GET' && path.endsWith('/accepted-answer') && status === 200)
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  return text;
}

test('a Realm manager narrows acceptance without discarding the discussion author or moderator’s exact choice', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { other: author, moderator } = fixture.system.actors;
    const active = fixture.system.kernel;
    const policy = '/v1/publication-places/' + fixture.realm.realmId + '/answer-policy';
    const manager = fixture.author;
    const policyState = async () => JSON.parse(await call(active, policy, 200, manager));
    expect(await policyState()).toEqual({ placeId: fixture.realm.realmId, revision: 0, mode: 'off', canManage: true });
    await call(active, policy, 403, author, { mode: 'discussions', expectedRevision: 0 });
    const question = await fixture.call(
      'POST',
      '/v1/threads',
      {
        title: 'Find the first edition',
        body: fromPlainText('How do I find the first edition?'),
        licence: 'MIT',
        subjectIds: [],
        placeId: fixture.realm.realmId,
        visibility: 'published',
      },
      { other: true },
    );
    expect(question.status, JSON.stringify(question.value)).toBe(201);
    expect(question.value.thread.authorId).toBe(author.actor.accountId);
    expect(question.value.thread.firstPost.authorId).toBe(author.actor.accountId);
    const { id: threadId, firstPost } = question.value.thread as { id: string; firstPost: PublicationPost };
    const first = await fixture.reply(threadId);
    const alternate = await fixture.reply(threadId);
    const endpoint = `/v1/threads/${threadId}/accepted-answer`;
    const readingPage = `/v1/threads/${threadId}/reading-page`;
    const read = async (actor?: ContentCredential): Promise<Selection> =>
      JSON.parse(await call(active, endpoint, 200, actor));
    const decide = (
      actor: ContentCredential | undefined,
      expectedSelectionId: string | null,
      answer: Answer | null,
      status = 204,
    ) => call(active, endpoint, status, actor, { expectedSelectionId, answer });
    const open = async (actor?: ContentCredential): Promise<ReadingPage> =>
      JSON.parse(await call(active, readingPage, 200, actor));
    const shown = (page: ReadingPage, postId: string) => {
      const post = page.replies.items.find(({ id, availability }) => id === postId && availability === 'available');
      if (!post || post.availability !== 'available')
        throw new Error(`Reply ${postId} was absent from the admitted reading page`);
      return answerOf(post);
    };
    const moderationTarget = { type: 'community.realm', id: fixture.realm.realmId };
    const realmOperations = async (actor: ContentCredential) => {
      const advice: ViewerAdvice = JSON.parse(
        await call(active, '/v1/viewerActions', 200, actor, { resources: [moderationTarget] }, 'POST'),
      );
      expect(advice.resources).toHaveLength(1);
      const resource = advice.resources[0]!;
      expect(resource).toMatchObject(moderationTarget);
      expect(resource.viewerActions).toBeArray();
      return resource.viewerActions!.find(({ action }) => action === 'moderation:takedown')?.operations ?? [];
    };
    const revisionOperations = (page: ReadingPage) => {
      expect(page.currentness.actions).toBe('current');
      expect(page.actions.state).toBe('current');
      const resource = page.actions.references.find(({ id, type }) => id === firstPost.id && type === 'content.post');
      expect(resource).toMatchObject({ state: 'current', sourceRevisionId: firstPost.revisionId });
      return resource?.operations.find(
        ({ operationId, action }) => operationId === 'post.revise' && action === 'post:revise',
      );
    };

    const displayed = await open(author);
    const firstAnswer = shown(displayed, first.id);
    const staleAnswer = shown(displayed, alternate.id);
    expect(revisionOperations(displayed)).toMatchObject({ state: 'available' });
    expect(await realmOperations(author)).toEqual([]);

    // The same admitted Thread remains readable with the feature disabled.
    await call(active, endpoint, 404, author);
    await call(active, endpoint, 404, author, { expectedSelectionId: null, answer: firstAnswer });
    expect((await open(author)).answerSelectionEnabled).toBeUndefined();
    await call(active, policy, 204, manager, { mode: 'questions', expectedRevision: 0 });
    await decide(author, null, firstAnswer, 404);
    await call(active, policy, 412, manager, { mode: 'discussions', expectedRevision: 0 });
    await call(active, policy, 204, manager, { mode: 'discussions', expectedRevision: 1 });
    expect((await open(author)).answerSelectionEnabled).toBe(true);
    expect(await read(author)).toMatchObject({ selectionId: null, answer: null });

    // A visitor needs a signed-in account. A signed-in reader still needs answer authority.
    await decide(undefined, null, firstAnswer, 401);
    expect(revisionOperations(await open(moderator))).toMatchObject({ state: 'denied' });
    expect(await realmOperations(moderator)).toEqual([]);
    expect(JSON.parse(await decide(moderator, null, firstAnswer, 403))).toMatchObject({ code: 'forbidden' });

    // The author chooses the first reply and the reading page points to that revision.
    await decide(author, null, firstAnswer);
    const chosen = await read(author);
    expect(chosen).toMatchObject({ selectionId: expect.any(String), answer: firstAnswer });
    expect((await open()).acceptedAnswer).toMatchObject(firstAnswer);
    await call(active, policy, 204, manager, { mode: 'questions', expectedRevision: 2 });
    expect((await open()).acceptedAnswer).toBeUndefined();
    await decide(author, chosen.selectionId, null, 404);
    await call(active, policy, 204, manager, { mode: 'discussions', expectedRevision: 3 });
    expect(await read(author)).toMatchObject(chosen);

    // The reply changes before the author acts on the earlier revision.
    const revised = await fixture.revise(alternate, { body: fromPlainText('Use the revised library reference.') });
    expect(revised.status, JSON.stringify(revised.value)).toBe(200);
    expect(revised.value.post.revisionId).not.toBe(staleAnswer.revisionId);
    expect(JSON.parse(await decide(author, chosen.selectionId, staleAnswer, 404))).toMatchObject({
      code: 'not_found',
    });
    expect(await read(author)).toMatchObject(chosen);

    // Conceal the reply while the first exact selection remains held.
    await fixture.command(`/v1/posts/${first.id}:takeDown`, { reason: 'Withhold the original reply' }, 200);
    const writerOpening = { revisionId: firstPost.revisionId, securityRevision: expect.any(String) };
    const concealed: Selection = {
      selectionId: chosen.selectionId,
      answer: null,
      canChange: true,
      writerOpening,
      canClear: true,
    };
    expect(await read(author)).toEqual(concealed);
    expect(await read(moderator)).toEqual({ selectionId: null, answer: null });
    expect(await read()).toEqual({ selectionId: null, answer: null });
    const concealedPage = await open();
    expect(concealedPage.acceptedAnswer).toBeUndefined();
    expect(concealedPage.replies.items.find(({ id }) => id === first.id)).toEqual({
      id: first.id,
      threadId,
      route: routeOf(first.id)!,
      parentId: null,
      availability: 'withheld',
      removed: true,
      body: null,
      sha256: null,
    });

    // A current Realm moderator replaces the selection using the newly read reply revision.
    await fixture.command('/v1/roleGrants', {
      resource: { route: routeOf(fixture.realm.realmId), id: fixture.realm.realmId },
      subject: { kind: 'account', id: moderator.actor.accountId },
      role: 'community.realm.moderator',
      valid: '(,)',
    });
    expect(await realmOperations(moderator)).toEqual(expect.arrayContaining(['realm.lifecycle', 'realm.remove']));
    const moderatorSelection = await read(moderator);
    expect(moderatorSelection).toEqual(concealed);
    const updated = shown(await open(moderator), alternate.id);
    expect(updated.revisionId).toBe(revised.value.post.revisionId);
    await decide(moderator, moderatorSelection.selectionId, updated);
    const replaced = await read(author);
    expect(replaced).toMatchObject({ selectionId: expect.any(String), answer: updated });
    expect(replaced.selectionId).not.toBe(chosen.selectionId);
    expect((await open()).acceptedAnswer).toMatchObject(updated);

    // A stale selection cannot clear the replacement. Clearing the observed selection removes the card.
    expect(JSON.parse(await decide(author, chosen.selectionId, null, 412))).toMatchObject({
      code: 'precondition_failed',
    });
    expect(await read(author)).toMatchObject(replaced);
    await fixture.command(`/v1/posts/${updated.postId}:takeDown`, { reason: 'Withhold the replacement reply' }, 200);
    expect(await read(author)).toEqual({ ...concealed, selectionId: replaced.selectionId });
    await decide(author, replaced.selectionId, null);
    const cleared = await read(author);
    expect(cleared).toEqual({ selectionId: expect.any(String), answer: null, canChange: true, writerOpening });
    expect(cleared.selectionId).not.toBe(replaced.selectionId);
    expect(await read()).toMatchObject({ selectionId: null, answer: null });
    expect((await open()).acceptedAnswer).toBeUndefined();
  } finally {
    await fixture.close();
  }
}, 240_000);
