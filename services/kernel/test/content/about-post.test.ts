import { expect, test } from 'bun:test';
import { ABOUT_POST } from '@rezics/definitions/about-post';
import { documentText, fromPlainText } from '@rezics/document';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { prepareWorkIntroductions } from '../../src/content/reads.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';

test('a cited Book introduction needs public disclosure, acceptance and one adopted revision per language', async () => {
  const native = await postPublicationFixture();
  try {
    const { kernel, actors } = native.system;
    const global = { id: GLOBAL_CONTEXT, route: 0 };
    const grantor = nativeOperator(native.system);
    await grantAccountActions(kernel, grantor, global, actors.author.actor.accountId, ['statement:propose']);
    await grantAccountActions(kernel, grantor, global, actors.other.actor.accountId, [
      'context:accept',
      'context:adopt',
    ]);
    const { subject } = await native.command('/v1/subjects', { type: 'schema:Book', labels: { en: 'Harbour' } });
    const path = `/v1/subjects/${subject.id}`;
    const propose = (post: PublicationPost, status = 201) => {
      const text = `/posts/${post.id}/revisions/${post.revisionId}`;
      const source = {
        property: { id: 'schema:url' },
        value: { type: 'value', content: 'https://content.test/en' + text },
      };
      const statement = {
        property: { id: ABOUT_POST },
        value: { type: 'value', content: { language: 'en', text } },
        references: [{ parts: [source] }],
      };
      return native.command(`${path}/candidates`, { statement }, status);
    };
    const selected = async () => {
      const answer = await native.call('GET', path, undefined, { anonymous: true });
      expect(answer.status).toBe(200);
      return (answer.value.subject.statements[ABOUT_POST] ?? []).map((row: { id: string }) => row.id);
    };
    const review = async (suffix: string, body: unknown, status = 200) => {
      const answer = await native.call('POST', path + suffix, body, { other: true });
      expect(answer.status, JSON.stringify(answer.value)).toBe(status);
      return answer.value;
    };
    const accept = (id: string) =>
      review(`/candidates/${id}:accept`, { context: GLOBAL_CONTEXT, expected_head: null });
    const adopt = (ids: string[], expected_head: number | null, status = 200) =>
      review(
        ':adopt',
        {
          context: GLOBAL_CONTEXT,
          property: ABOUT_POST,
          mode: 'replace',
          selection: ids.map((candidate) => ({ candidate, rank: 'normal' })),
          expected_head,
        },
        status,
      );

    const unrelated = await native.thread();
    await propose(unrelated.firstPost, 400);
    const { thread } = await native.command('/v1/threads', {
      title: 'Introduction',
      body: fromPlainText('A harbour guide'),
      licence: 'MIT',
      subjectIds: [subject.id],
      placeId: native.realm.realmId,
      visibility: 'draft',
    });
    await propose(thread.firstPost, 400);
    const first = await native.revise(thread.firstPost, {
      visibility: 'published',
      subjectIds: [subject.id],
      body: fromPlainText('A harbour guide'),
    });
    expect(first.status).toBe(200);
    const old = (await propose(first.value.post)).candidate;
    await accept(old);
    expect(await selected()).toEqual([]);
    await adopt([old], null);
    const second = await native.revise(first.value.post, {
      body: fromPlainText('A new route'),
      subjectIds: [subject.id],
    });
    expect(second.status).toBe(200);
    // A recommended work must still read the exact official text after the thread has moved on.
    const introductions = await prepareWorkIntroductions(
      { pool: native.pool, access: realmAwareContentAccess(native.system.access), clock: () => new Date() },
      [first.value.post, unrelated.firstPost].map(({ id, revisionId }) => ({
        subjectId: subject.id,
        postId: id,
        revisionId,
      })),
      { actor: { kind: 'anonymous' }, deadline: Date.now() + 30_000 },
    );
    const bodies = await introductions!();
    expect(documentText(bodies.get(subject.id)!)).toBe('A harbour guide');
    const next = (await propose(second.value.post)).candidate;
    await accept(next);
    expect((await adopt([old, next], 1, 400)).errors).toContainEqual({
      pointer: '/selection/1/candidate',
      code: 'invalid_format',
    });
    expect(await selected()).toEqual([old]);
    await adopt([next], 1);
    expect(await selected()).toEqual([next]);
    await adopt([], 2);
    expect(await selected()).toEqual([]);
  } finally {
    await native.close();
  }
});
