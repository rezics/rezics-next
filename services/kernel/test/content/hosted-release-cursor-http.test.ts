import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { listHostedChapterReleases } from '../../src/content/hosted-chapter-releases.ts';
import { restrictManuscript } from '../../src/content/manuscript-protection.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
beforeAll(async () => {
  f = await hostedChaptersFixture();
  await seedGovernanceAuthority(f.native.pool, 0, GLOBAL_CONTEXT, f.native.system.actors.moderator.actor.accountId, [
    'moderation:takedown',
  ]);
});
afterAll(async () => {
  await f?.close();
});

const withheld = 'fr-CA-x-unlisted';
const hiddenTitle = 'Withheld translation';

async function draft(source: 'manuscript' | 'post', count: number) {
  const { native } = f;
  const input = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });
  const opening = await native.command('/v1/manuscripts', input('Opening'));
  const catalogueId: string = opening.catalogueId;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const documents = `/v1/manuscripts/${catalogueId}/documents`;
  const target = await native.command(documents, input('Canonical'));
  const visible = await native.command(documents, input('Readable'));
  const hidden =
    source === 'post' ? f.target(await native.thread('draft')) : await native.command(documents, input(hiddenTitle));
  const newId = () => f.newOccurrenceIdFor(catalogueId);
  const placements = Array.from({ length: count }, (_, position) => ({
    occurrenceId: newId(),
    parentId: null,
    position,
    kind: 'chapter',
    title: `Chapter ${position + 1}`,
    target,
  }));
  const occurrenceId = placements.at(-1)!.occurrenceId;
  const base = `${path}/occurrences/${occurrenceId}`;
  const created = await native.command(
    `${path}:revise`,
    { expectedRevisionId: (await native.call('GET', `${path}?kind=structure`)).value.revisionId, placements },
    200,
  );
  const first = await native.command(
    `${base}:bindLanguage`,
    { expectedRevisionId: created.revisionId, language: withheld, title: hiddenTitle, target: hidden },
    200,
  );
  const second = await native.command(
    `${base}:bindLanguage`,
    { expectedRevisionId: first.revisionId, language: 'de', title: 'Readable', target: visible },
    200,
  );
  await native.command(
    `/v1/manuscripts/${catalogueId}/visibility`,
    { visibility: 'published' },
    200,
    'PUT',
    opening.revisionId,
  );
  const grant = { catalogueId, target: hidden };
  const consent =
    'postId' in hidden ? await native.command(`/v1/posts/${hidden.postId}:issueRevisionDisclosure`, grant, 200) : null;
  async function deny(mode: 'public' | 'hard') {
    if ('postId' in hidden) {
      await native.command(
        `/v1/posts/${hidden.postId}:revokeRevisionDisclosure`,
        { ...grant, disclosureId: consent!.disclosureId },
        200,
      );
      return;
    }
    const { pool, system } = native;
    const deadline = Date.now() + 10_000;
    const moderator = await native.authenticate('moderator', deadline);
    await restrictManuscript(
      { pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() },
      moderator,
      { documentId: hidden.documentId, revisionId: hidden.revisionId, mode, reason: 'Withhold this translation' },
      { idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID(), deadline },
    );
  }
  return { path, newId, base, occurrenceId, head: second.revisionId, visible, deny };
}

function expectConcealed(page: Record<string, unknown>) {
  expect(page.nextCursor).toEqual(expect.any(String));
  const body = Buffer.from(String(page.nextCursor).split('.')[0]!, 'base64url').subarray(2).toString('utf8');
  for (const text of [JSON.stringify(page), body]) {
    expect(text).not.toContain(withheld);
    expect(text).not.toContain(hiddenTitle);
  }
}

for (const source of ['manuscript', 'post'] as const) {
  test(`a withheld ${source} language consumes the first page without revealing its key`, async () => {
    const { path, base, head, occurrenceId, visible, deny } = await draft(source, 1);
    const release = await f.native.command(
      `${path}:publish`,
      { expectedRevisionId: head, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const url = `${base}/languages?kind=publication&revisionId=${release.revisionId}`;
    const read = (limit: number, cursor = '', anonymous = true) =>
      f.native.call('GET', `${url}&limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`, undefined, { anonymous });
    expect((await read(1)).value.items[0].language).toBe(withheld);
    await deny('public');
    const first = await read(1);
    expect(first.status).toBe(200);
    expect(first.value.items).toEqual([]);
    expectConcealed(first.value);
    const cursor = first.value.nextCursor;
    expect((await read(1, cursor, false)).status).toBe(400);
    expect((await read(2, cursor)).status).toBe(400);
    const last = await read(1, cursor);
    expect(last.status).toBe(200);
    expect(last.value.items).toEqual([{ language: 'de', title: 'Readable', isDefault: false, target: visible }]);
    expect(last.value.nextCursor).toBeNull();
  });
}

test('a sealed comparison hides the denied twentieth key and resumes at the next language', async () => {
  // Nineteen canonical chapters leave exactly one language slot in the raw window.
  const { path, newId, head, occurrenceId, visible, deny } = await draft('manuscript', 19);
  const stageId = newId();
  const stage = `${path}/publicationPreparations/${stageId}`;
  let progress = await f.native.command(
    `${path}:prepareRelease`,
    { stageId, expectedRevisionId: head, expectedPublicationId: null, mode: 'whole' },
    202,
  );
  for (let step = 0; !progress.candidate?.coverageComplete; step++) {
    expect(step).toBeLessThan(16);
    progress = await f.native.command(`${stage}:advance`, { stepId: newId() }, 200);
  }
  const sealed = await f.native.command(`${stage}:seal`, {}, 200);
  await deny('hard');
  const url = `${stage}/comparison?candidateGenerationId=${sealed.candidate.generationId}`;
  const first = await f.native.call('GET', url);
  expect(first.status).toBe(200);
  expect(first.value.items).toHaveLength(20);
  expect(first.value.items.at(-1)).toEqual({
    occurrenceId,
    language: null,
    change: 'unavailable',
    before: null,
    after: null,
  });
  expectConcealed(first.value);
  const changed = `${stage}/comparison?candidateGenerationId=${newId()}&cursor=${first.value.nextCursor}`;
  expect((await f.native.call('GET', changed)).status).toBe(400);
  const last = await f.native.call('GET', `${url}&cursor=${first.value.nextCursor}`);
  expect(last.status).toBe(200);
  expect(last.value.items).toEqual([
    {
      occurrenceId,
      language: 'de',
      change: 'added',
      before: null,
      after: { title: 'Readable', target: visible, isDefault: false },
    },
  ]);
  expect(last.value.nextCursor).toBeNull();
});

test('Updated hides the last revoked occurrence in an empty release window without reserving its Work', async () => {
  const { native } = f;
  const { subject } = await native.command('/v1/subjects', { type: 'schema:Book', labels: { en: 'Release order' } });
  const book = await native.thread();
  const catalogueId = book.firstPost.id;
  expect((await native.revise(book.firstPost, { subjectIds: [subject.id] })).status).toBe(200);
  await f.projectSubjectThread(book.id);
  const visible = f.target(await native.thread());
  const hidden = f.target(await native.thread('draft'));
  // One release clock ties all keys. The smallest occurrence sorts last.
  const ids = Array.from({ length: 21 }, () => f.newOccurrenceIdFor(catalogueId)).sort();
  const created = await native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: book.id,
    placements: ids.map((occurrenceId, position) => ({
      occurrenceId,
      position,
      parentId: null,
      kind: 'chapter',
      title: `Chapter ${position + 1}`,
      target: position === 0 ? visible : hidden,
    })),
  });
  const grant = { catalogueId, target: hidden };
  const consent = await native.command(`/v1/posts/${hidden.postId}:issueRevisionDisclosure`, grant, 200);
  await native.command(
    `/v1/hostedCatalogues/${catalogueId}:publish`,
    { expectedRevisionId: created.revisionId, expectedPublicationId: null, occurrenceIds: ids },
    200,
  );
  await native.command(
    `/v1/posts/${hidden.postId}:revokeRevisionDisclosure`,
    { ...grant, disclosureId: consent.disclosureId },
    200,
  );
  const works = [{ workId: subject.id, catalogueId, editionId: null, language: null }];
  const page = async (cursor?: string) =>
    (
      await listHostedChapterReleases(
        { pool: native.pool, access: native.system.access, tokens: native.system.tokenKeys, clock: () => new Date() },
        { source: 'books', works, order: 'updated', limit: 1, ...(cursor ? { cursor } : {}) },
        { actor: { kind: 'anonymous' }, deadline: Date.now() + 60_000 },
      )
    ).value;
  const first = await page();
  expect(first.items).toEqual([]);
  expect(first.nextCursor).toEqual(expect.any(String));
  const envelope = Buffer.from(first.nextCursor!.split('.')[0]!, 'base64url').subarray(2).toString('utf8');
  expect(envelope).not.toContain(ids[1]!);
  expect(envelope).not.toContain(subject.id);
  const last = await page(first.nextCursor!);
  expect(last.items.map((item) => item.occurrenceId)).toEqual([ids[0]!]);
  expect(last.nextCursor).toBeNull();
});
