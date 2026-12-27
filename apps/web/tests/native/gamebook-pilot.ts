import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument, mapDefinition, type DocumentSnapshot } from '@rezics/document';
import type { AtlasResult } from '@rezics/document/atlas';
import {
  stormChapter,
  stormHarbor,
  stormOption,
  stormScenes,
  stormSource,
  type StormLanguage,
  type StormScene,
} from '@rezics/narrata/storm-ledger';
import type { Page } from 'playwright';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import type { ManuscriptReceipt } from '../../src/studio/manuscript-contract.ts';
import type { NativeWebStack } from './stack.ts';
import { createJourneyPost, nativeKernelClient } from './hosted-book-journey-fixture.ts';

type Revision = { revisionId: string; gamebookEntryId?: string };
type Selection = { scene: StormScene; language: StormLanguage; edition: 1 | 2 };

export function authorCommand(stack: NativeWebStack) {
  return async function command<T>(endpoint: string, input: unknown, status = 200, revision?: string): Promise<T> {
    const response = await stack.kernel(
      endpoint,
      {
        method: revision ? 'PUT' : 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          ...(revision && { 'if-match': JSON.stringify(revision) }),
        },
        body: JSON.stringify(input),
      },
      'alice',
    );
    const result = (await response.json()) as { code?: string };
    expect(response.status, endpoint + ' ' + (result.code ?? '')).toBe(status);
    return result as T;
  };
}

async function publishMap(stack: NativeWebStack, quay: string) {
  const { map, draft } = stormHarbor('en', quay);
  const occurrenceId = 'pier-plan';
  const body: DocumentSnapshot = {
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'extensionBlock',
          attrs: {
            id: occurrenceId,
            definition: mapDefinition,
            version: '1',
            fallback: map.title,
            payload: map,
          },
        },
      ],
    },
  };
  expect(checkDocument(body)).toBe(true);
  const { postId, revisionId } = await createJourneyPost(
    nativeKernelClient(stack, 'alice'),
    PAGE_GLOBAL_CONTEXT,
    null,
    map.title,
    body,
    'published',
  );
  const publish = authorCommand(stack);
  const { id, revision, version } = await publish<AtlasResult>('/v1/atlases', {
    action: 'create',
    draft: draft({ postId, revisionId, occurrenceId }),
  });
  await publish('/v1/atlases', { action: 'publish', visibility: 'public', id, version, revision });
  return { id, revision };
}

/** Supply the manuscript through Studio's native author commands after creating the empty Book.
 * Every chapter body and placement belongs to this run's home route. No preloaded publication. */
export async function writePilot(stack: NativeWebStack, catalogueId: string) {
  const path = '/v1/hostedCatalogues/' + catalogueId;
  const documents = '/v1/manuscripts/' + catalogueId + '/documents';
  const addresses = new Map<StormScene, string>();
  for (const scene of stormScenes) addresses.set(scene, await hostedOccurrenceId(catalogueId, crypto.randomUUID()));
  const occurrence = (scene: StormScene) => addresses.get(scene)!;
  const gamebookEntryId = occurrence('quay');
  const atlas = await publishMap(stack, gamebookEntryId);
  const occurrenceIds = stormScenes.map(occurrence);

  const command = authorCommand(stack);
  async function read(published: boolean) {
    const response = await stack.kernel(
      path + (published ? '' : '?kind=structure'),
      {},
      published ? 'anonymous' : 'alice',
    );
    expect(response.status, 'Read ' + (published ? 'release' : 'draft')).toBe(200);
    return (await response.json()) as Revision;
  }
  let draft = await read(false);
  const sources = new Map<string, ManuscriptReceipt>();
  const sourceKey = (scene: StormScene, language: StormLanguage) => stormSource(scene) + '/' + language;
  async function save({ scene, language, edition }: Selection) {
    const { document, title } = stormChapter(scene, { occurrence, language, edition, atlas });
    const key = sourceKey(scene, language);
    const previous = sources.get(key);
    if (previous && edition === 1) return { target: previous, title };
    expect(checkDocument(document), 'Valid ' + scene + ' ' + language).toBe(true);
    const input = { title, body: document, licence: 'CC0-1.0', subjectIds: [] };
    const target = previous
      ? await command<ManuscriptReceipt>(documents + '/' + previous.documentId, input, 200, previous.revisionId)
      : await command<ManuscriptReceipt>(documents, input, 201);
    sources.set(key, target);
    return { target, title };
  }
  async function bind(scene: StormScene, language: StormLanguage, target: ManuscriptReceipt, title: string) {
    draft = await command<Revision>(path + '/occurrences/' + occurrence(scene) + ':bindLanguage', {
      expectedRevisionId: draft.revisionId,
      title,
      target,
      language,
      ...(language === 'en' && { makeDefault: true }),
    });
  }
  async function place(scene: StormScene, edition: 1 | 2) {
    const { target, title } = await save({ scene, language: 'en', edition });
    const translated = await save({ scene, language: 'zh-Hans', edition });
    draft = await command<Revision>(path + (edition === 1 ? ':appendRootChapter' : ':updateDraftPoint'), {
      expectedRevisionId: draft.revisionId,
      occurrenceId: occurrence(scene),
      title,
      target,
    });
    if (edition === 1) await bind(scene, 'en', target, title);
    return translated;
  }
  for (const scene of stormScenes) {
    const zh = await place(scene, 1);
    await bind(scene, 'zh-Hans', zh.target, zh.title);
  }
  expect(sources.size).toBe((stormScenes.length - 1) * 2);
  expect((await stack.kernel(path, {}, 'anonymous')).status, 'A private draft is not playable').toBe(404);
  return {
    gamebookEntryId,
    occurrence,
    read,
    async correct(first: string) {
      // The second edition changes one condition in both body languages and corrects a sentence.
      const publish = (status = 200) =>
        command<Revision & { gamebook?: unknown }>(
          path + ':publish',
          {
            expectedPublicationId: first,
            expectedRevisionId: draft.revisionId,
            gamebookEntryId,
            occurrenceIds,
          },
          status,
        );
      const zh = await place('desk', 2);
      const mismatch = await publish(400);
      expect(mismatch.gamebook).toMatchObject({
        reason: 'translation_mismatch',
        occurrenceId: occurrence('desk'),
        language: 'zh-Hans',
        optionId: stormOption(13),
        ruleGroup: 'enabledIf',
        ruleRow: 1,
        rulePart: 'key',
      });
      expect((await read(true)).revisionId).toBe(first);
      await bind('desk', 'zh-Hans', zh.target, zh.title);
      const ending = await place('arrival', 2);
      await bind('arrival', 'zh-Hans', ending.target, ending.title);
      const updated = await publish();
      expect(await read(true)).toMatchObject({ revisionId: updated.revisionId, gamebookEntryId });
      expect(updated.revisionId).not.toBe(first);
      return updated.revisionId;
    },
    async readingOnly(previous: string) {
      const ordinary = await command<Revision>(path + ':publish', {
        expectedPublicationId: previous,
        expectedRevisionId: draft.revisionId,
        occurrenceIds,
      });
      const release = await read(true);
      expect(release.revisionId).toBe(ordinary.revisionId);
      expect(release).not.toHaveProperty('gamebookEntryId');
      return ordinary.revisionId;
    },
  };
}

export async function reviewStory(
  page: Page,
  stack: NativeWebStack,
  entry: string,
  book: { first: string; count: number; omit?: { number: number; title: string } },
) {
  const region = page.getByRole('region', { name: 'Prepare and publish', exact: true });
  await region.getByRole('button', { name: 'Prepare and publish', exact: true }).click();
  await region.getByRole('checkbox', { name: 'All chapters', exact: true }).check();
  const selected = (n: number) => region.getByText(n + ' of ' + book.count + ' chapters selected', { exact: true });
  await selected(book.count).waitFor();
  await region.getByRole('combobox', { name: 'Gamebook starting chapter', exact: true }).click();
  const opening = page.getByRole('option', { name: '1. ' + book.first, exact: true });
  expect(await opening.getAttribute('data-value')).toBe(entry);
  await opening.click();
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
  await region
    .getByText('Review checks the starting choice, destinations and translations without publishing.', { exact: true })
    .waitFor();
  const review = region.getByRole('button', { name: 'Review publication…', exact: true });
  const before = (await stack.sampleKernelRequests()).length;
  const inspect = async () =>
    (await stack.sampleKernelRequests())
      .slice(before)
      .filter((r) => !r.fixtureRequest && new URL(r.url, 'https://reader.invalid').pathname.endsWith(':reviewGamebook'))
      .map((r) => ({
        status: r.responseStatus ?? r.failure?.status,
        unavailable: r.failure?.body.match(
          /"code"\s*:\s*"(deadline_exceeded|overloaded|partition_unavailable|transaction_retry_exhausted|dependency_unavailable)"/,
        )?.[1],
        missing: r.failure?.body.includes('"missing_destination"') ?? false,
      }));
  try {
    if (book.omit) {
      // Check the author's repair in the book they just wrote, independently of the reader's published pilot.
      const { number, title } = book.omit;
      await region.getByRole('checkbox', { name: 'Include ' + title + ' in the next release', exact: true }).uncheck();
      await selected(book.count - 1).waitFor();
      await review.click();
      const repair = region.getByRole('button', {
        name: 'Include ' + number + '. ' + title + ' in the next release',
        exact: true,
      });
      await repair.waitFor({ timeout: 35_000 });
      expect(await region.getByRole('button', { name: 'Publish reviewed chapters', exact: true }).count()).toBe(0);
      await repair.click();
      await selected(book.count).waitFor();
    }
    await review.click();
    // The native Kernel has a 30-second deadline. Observe a refusal even if it lands after the browser action timeout.
    await region.getByRole('heading', { name: 'Review this release', exact: true }).waitFor({ timeout: 35_000 });
  } catch (cause) {
    const response = await inspect();
    const alerts = await page.getByRole('alert').evaluateAll((nodes) =>
      nodes.map((node) => {
        const text = node.textContent ?? '';
        if (text.includes('The saved version changed')) return 'stale';
        if (text.includes('Your current role')) return 'denied';
        if (text.includes('This operation is unavailable')) return 'unavailable';
        if (text.includes('The response did not match')) return 'invalid';
        if (text.includes('Include the destination chapter')) return 'destination';
        return 'other';
      }),
    );
    const offered = await region.getByRole('button', { name: 'Publish reviewed chapters', exact: true }).count();
    throw new Error('Gamebook review ' + JSON.stringify({ response, alerts, offered }), { cause });
  }
  return region;
}
