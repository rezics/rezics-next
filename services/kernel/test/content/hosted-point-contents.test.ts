import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import type { HostedChapterTarget, HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import readOccurrences from '../../src/content/hosted-version-read-occurrences.sql';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(240_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
beforeAll(async () => {
  f = await hostedChaptersFixture();
});
afterAll(async () => {
  await f?.close();
});

const manuscript = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });

function exactPin(target: HostedChapterTarget) {
  const source = 'documentId' in target ? `targetDocumentId=${target.documentId}` : `targetPostId=${target.postId}`;
  return `${source}&targetRevisionId=${target.revisionId}&targetSha256=${target.sha256}`;
}

async function activate(path: string, newId: () => string, expectedRevisionId: string): Promise<string> {
  const stageId = newId();
  const stage = `${path}/publicationPreparations/${stageId}`;
  let progress = await f.native.command(
    `${path}:prepareRelease`,
    {
      stageId,
      expectedRevisionId,
      expectedPublicationId: null,
      mode: 'whole',
    },
    202,
  );
  for (let step = 0; !progress.candidate?.coverageComplete; step++) {
    expect(step).toBeLessThan(16);
    progress = await f.native.command(`${stage}:advance`, { stepId: newId() }, 200);
  }
  await f.native.command(`${stage}:seal`, {}, 200);
  progress = await f.native.command(`${stage}:startActivation`, {}, 200);
  for (let step = 0; progress.state !== 'ready'; step++) {
    expect(step).toBeLessThan(4);
    progress = await f.native.command(`${stage}:advanceActivation`, {}, 200);
  }
  const result = await f.native.command(`${stage}:activate`, {}, 200);
  expect(result.publicationId).toEqual(expect.any(String));
  return result.publicationId;
}

for (const baseline of ['direct', 'activated'] as const) {
  test(`${baseline} release contents follow manuscript, Post and language-only point replacements at each exact snapshot`, async () => {
    const opening = (await f.native.command('/v1/manuscripts', manuscript('A novel'))) as HostedDocumentTarget;
    const { catalogueId } = opening;
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const author = `/v1/manuscripts/${catalogueId}`;
    const newId = () => f.newOccurrenceIdFor(catalogueId);
    const command = (suffix: string, input: unknown) => f.native.command(path + suffix, input, 200);
    const read = async (suffix: string) => {
      const response = await f.native.call('GET', path + suffix, undefined, { anonymous: true });
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      return response.value;
    };
    const create = async (text: string) =>
      (await f.native.command(`${author}/documents`, manuscript(text))) as HostedDocumentTarget;
    const edit = async (source: HostedDocumentTarget, text: string) =>
      (await f.native.command(
        `${author}/documents/${source.documentId}`,
        manuscript(text),
        200,
        'PUT',
        source.revisionId,
      )) as HostedDocumentTarget;
    const original = await create('Original');
    const translation = await create('Translation');
    const discussion = await f.native.thread('published', fromPlainText('Old Post'));
    const post = f.target(discussion);
    const first = newId(),
      second = newId(),
      third = newId();
    const ids = [first, second, third];
    const empty = await f.native.call('GET', path + '?kind=structure');
    expect(empty.status).toBe(200);
    const draft = await command(':revise', {
      expectedRevisionId: empty.value.revisionId,
      placements: ids.map((occurrenceId, position) => ({
        occurrenceId,
        position,
        parentId: null,
        kind: 'chapter',
        title: `Chapter ${position + 1}`,
        target: position === 2 ? post : original,
      })),
    });
    const bind = (expectedRevisionId: string, target: HostedDocumentTarget, title: string) =>
      command(`/occurrences/${second}:bindLanguage`, { expectedRevisionId, language: 'fr', target, title });
    const bound = await bind(draft.revisionId, translation, 'First translation');
    await f.native.command(`${author}/visibility`, { visibility: 'published' }, 200, 'PUT', opening.revisionId);
    const initial: string =
      baseline === 'direct'
        ? (
            await command(':publish', {
              expectedRevisionId: bound.revisionId,
              expectedPublicationId: null,
              occurrenceIds: ids,
            })
          ).revisionId
        : await activate(path, newId, bound.revisionId);
    const before = await read('/children?limit=1');
    expect(before.nextCursor).toEqual(expect.any(String));

    const replace = async (
      expectedRevisionId: string,
      expectedPublicationId: string,
      occurrenceId: string,
      target: HostedChapterTarget,
    ) =>
      (await command(':replacePublishedChapter', { expectedRevisionId, expectedPublicationId, occurrenceId, target }))
        .revisionId as string;
    const corrected = await edit(original, 'Corrected original');
    const repin = await command(':updateDraftPoint', {
      expectedRevisionId: bound.revisionId,
      occurrenceId: second,
      target: corrected,
      title: 'Private draft title',
    });
    const afterManuscript = await replace(repin.revisionId, initial, second, corrected);
    const revised = await f.native.revise(discussion.firstPost, { body: fromPlainText('Corrected Post') });
    expect(revised.status).toBe(200);
    const correctedPost = { ...post, revisionId: revised.value.post.revisionId, sha256: revised.value.post.sha256 };
    const postDraft = await command(':updateDraftPoint', {
      expectedRevisionId: repin.revisionId,
      occurrenceId: third,
      target: correctedPost,
      title: 'Another private title',
    });
    const afterPost = await replace(postDraft.revisionId, afterManuscript, third, correctedPost);
    const correctedTranslation = await edit(translation, 'Corrected translation');
    const languageDraft = await bind(postDraft.revisionId, correctedTranslation, 'Second translation');
    const afterLanguage = await replace(languageDraft.revisionId, afterPost, second, corrected);

    const continued = await read(`/children?limit=1&cursor=${encodeURIComponent(before.nextCursor)}`);
    expect(continued.revisionId).toBe(initial);
    expect(continued.items[0]).toMatchObject({ occurrenceId: second, position: 1, target: original });

    async function check(revisionId: string, position: 1 | 2, target: HostedChapterTarget, languageTitle?: string) {
      const occurrenceId = ids[position]!;
      const query = `kind=publication&revisionId=${revisionId}${languageTitle ? '&language=fr' : ''}`;
      const firstPage = await read(`/children?${query}&limit=${position}`);
      expect(firstPage.nextCursor).toEqual(expect.any(String));
      const next = await read(
        `/children?${query}&limit=${position}&cursor=${encodeURIComponent(firstPage.nextCursor)}`,
      );
      const child = next.items[0];
      expect(child).toMatchObject({
        availability: 'available',
        occurrenceId,
        position,
        target,
        title: languageTitle ?? `Chapter ${position + 1}`,
        ...(languageTitle ? { selectedLanguage: 'fr' } : {}),
      });
      const navigation = await read(`/occurrences/${ids[position - 1]}/navigation?${query}&direction=next&limit=1`);
      expect(navigation.items[0]).toEqual(child);
      const address = `${query}&${exactPin(target)}`;
      const metadata = await read(`/occurrences/${occurrenceId}/metadata?${address}`);
      expect(metadata.occurrence).toEqual(child);
      const opened = await read(`/occurrences/${occurrenceId}/body?${address}`);
      expect(opened.occurrence).toEqual(child);
      expect(opened.document.sha256).toBe(target.sha256);
      const bytes = Buffer.from(opened.document.canonicalBytes, 'base64');
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(target.sha256);
    }

    await check(initial, 1, original);
    await check(afterManuscript, 1, corrected);
    await check(afterManuscript, 2, post);
    await check(afterPost, 2, correctedPost);
    await check(afterPost, 1, translation, 'First translation');
    await check(afterLanguage, 1, correctedTranslation, 'Second translation');

    for (const [revisionId, occurrenceId, stale] of [
      [afterManuscript, second, exactPin(original)],
      [afterPost, third, exactPin(post)],
      [afterLanguage, second, `language=fr&${exactPin(translation)}`],
    ] as const) {
      const denied = await read(`/occurrences/${occurrenceId}/body?kind=publication&revisionId=${revisionId}&${stale}`);
      expect(denied.occurrence.availability).toBe('unavailable');
      expect(denied.document).toBeNull();
    }

    const observer = observeSql(f.native.pool);
    try {
      const page = await read('/children?limit=2');
      expect(page.items.map((item: { target: HostedChapterTarget }) => item.target)).toEqual([original, corrected]);
      expect(page.nextCursor).toEqual(expect.any(String));
      const batches = observer.records.filter(({ statement }) => statement === readOccurrences.sql);
      expect(batches.map(({ parameters }) => parameters[3])).toEqual([[first, second]]);
    } finally {
      await observer.close();
    }
  });
}
