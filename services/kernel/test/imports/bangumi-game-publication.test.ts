import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { converter_revision } from '../../../../packages/conversion/src/bangumi.ts';
import { crossMediaBangumiRevision } from '../../../importer/src/providers/source-registry.ts';
import {
  crossMediaAliases,
  emptyCrossMediaPlan,
  seedCrossMedia,
} from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { createPublicBulkClient } from '../../../importer/src/api/public-bulk-client.ts';
import {
  captureShowcaseCommands,
  publishShowcase,
  ShowcaseJournal,
} from '../../../importer/src/dev-fixtures/showcase/showcase-publication.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openApiObserver } from './api-observer.ts';
import { openApiRuntime } from './api-runtime.ts';

const gameId = 94002;
const recordUrl = `https://bgm.tv/subject/${gameId}`;
const expectedDate = {
  time: '+2006-04-00T00:00:00Z',
  precision: 10,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
};
type ReadStatement = {
  value: { content: unknown };
  references?: { parts: { property: { id: string }; value: { content: unknown } }[] }[];
};

function selectedPlan(releaseDate: string) {
  const plan = emptyCrossMediaPlan();
  plan.records.bangumi.push({
    source: 'bangumi',
    key: String(gameId),
    revision: null,
    payload: {
      id: gameId,
      type: 4,
      platform: 4001,
      name: 'Clockwork Orchard',
      date: '1999-12-31',
      infobox: `{{Infobox Game\n|发行日期=${releaseDate}\n}}`,
    },
  });
  plan.members.push({
    source: 'bangumi',
    key: String(gameId),
    kind: 'work',
    membership: 'family',
    franchise: 'steins-gate',
  });
  return plan;
}

test('selected Bangumi Game date is independently adopted, read at source precision, refreshed on the same UUID and fenced', async () => {
  expect(converter_revision).toBe('bangumi@18');
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'bangumi-game-publication-native-'));
  const importPath = join(directory, 'import.sqlite');
  const journalPath = join(directory, 'showcase.sqlite');
  let journal = new ShowcaseJournal(journalPath);
  try {
    const editor = await openApiObserver(runtime);
    expect(
      (
        await editor.http('/v1/grants', {
          resource: { route: 0, id: GLOBAL_CONTEXT },
          subject: { kind: 'account', id: runtime.identity.governance.accountId },
          actions: ['context:accept', 'context:adopt'],
          valid: '(,)',
        })
      ).status,
    ).toBe(201);
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: (async (input) => {
        const url = new URL(String(input));
        return runtime.request(`${url.pathname}${url.search}`);
      }) as typeof fetch,
    });
    const importSelected = async (releaseDate: string) => {
      const plan = selectedPlan(releaseDate);
      let result = await seedCrossMedia(
        plan,
        importPath,
        captureShowcaseCommands(runtime.importTransport, journal),
        { origin: runtime.origin },
        { providers: ['bangumi'] },
      );
      const created = journal
        .acknowledgedCommands()
        .find((entry) => entry.command.op === 'create' && entry.command.source.external_id === String(gameId));
      const id = created?.subjectId;
      if (!id) throw new Error('Selected Bangumi Game has no acknowledged native identity');
      if (!result.readings.some((reading) => reading.externalId === String(gameId))) {
        // A source claim locates the proposal; only a separately adopted provider
        // identifier admits its independently read public Game identity.
        const identity = await runtime.importTransport.reviewedCandidates(id, {
          property: 'wdt:P5732',
          context: GLOBAL_CONTEXT,
          limit: 100,
        });
        const candidate = identity.candidates.find(
          (item) =>
            'statement' in item &&
            item.statement.value.type === 'value' &&
            item.statement.value.content === String(gameId),
        );
        if (!candidate || !('statement' in candidate))
          throw new Error('Selected Bangumi Game identity proposal is missing');
        expect(
          (
            await editor.http(`/v1/subjects/${id}/candidates/${candidate.id}:accept`, {
              context: GLOBAL_CONTEXT,
              expected_head: candidate.head,
            })
          ).status,
        ).toBe(200);
        expect(
          (
            await editor.http(`/v1/subjects/${id}:adopt`, {
              context: GLOBAL_CONTEXT,
              property: 'wdt:P5732',
              mode: 'replace',
              expected_head: identity.adoption?.head ?? null,
              selection: [{ candidate: candidate.id, rank: 'normal' }],
            })
          ).status,
        ).toBe(200);
        result = await seedCrossMedia(
          plan,
          importPath,
          captureShowcaseCommands(runtime.importTransport, journal),
          { origin: runtime.origin },
          { providers: ['bangumi'] },
        );
      }
      expect(result.readings.find((reading) => reading.externalId === String(gameId))?.subject.subject?.id).toBe(id);
      return { plan, result, id };
    };
    const candidatePage = (id: string) =>
      runtime.importTransport.reviewedCandidates(id, {
        property: 'schema:datePublished',
        context: GLOBAL_CONTEXT,
        limit: 100,
      });
    const malformed = await importSelected('Japanese edition 2006-04-15');
    expect((await candidatePage(malformed.id)).candidates).toEqual([]);

    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const corrected = await importSelected('2006-04');
    expect(corrected.id).toBe(malformed.id);
    const candidates = (await candidatePage(corrected.id)).candidates;
    const dateCandidate = candidates.find(
      (candidate) =>
        'source' in candidate &&
        candidate.source &&
        'external_id' in candidate.source &&
        candidate.source.external_id === String(gameId),
    );
    if (!dateCandidate || !('statement' in dateCandidate) || dateCandidate.statement.value.type !== 'value')
      throw new Error('Corrected Game date candidate was not acknowledged');
    expect(dateCandidate.statement.value.content).toEqual(expectedDate);
    expect(dateCandidate.source).toMatchObject({
      source: crossMediaAliases.bangumi,
      external_id: String(gameId),
      record_revision: 'unversioned',
      converter_revision: crossMediaBangumiRevision,
    });
    expect(
      dateCandidate.statement.references?.some((reference) =>
        reference.parts.some(
          (part) =>
            part.property.id === 'schema:url' && part.value.type === 'value' && part.value.content === recordUrl,
        ),
      ),
    ).toBe(true);
    expect(
      (
        await publicClient
          .readSubject(corrected.id)
          .then((read) => read.subject as { statements: Record<string, unknown[]> })
      ).statements['schema:datePublished'],
    ).toBeUndefined();

    expect(
      (
        await publishShowcase({
          plan: corrected.plan,
          result: corrected.result,
          aliases: crossMediaAliases,
          journal,
          review: runtime.importTransport,
          publicClient,
        })
      ).status,
    ).toBe('incomplete');
    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: GLOBAL_CONTEXT },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);
    expect(
      (
        await publishShowcase({
          plan: corrected.plan,
          result: corrected.result,
          aliases: crossMediaAliases,
          journal,
          review: runtime.importTransport,
          publicClient,
        })
      ).status,
    ).toBe('published');
    const adopted = await candidatePage(corrected.id);
    expect(adopted.adoption?.mode).toBe('replace');
    const current = await publicClient.readSubject(corrected.id);
    const currentDates = (current.subject as { statements: Record<string, ReadStatement[]> }).statements[
      'schema:datePublished'
    ];
    expect(currentDates?.[0]?.value.content).toEqual(expectedDate);
    expect(
      currentDates?.[0]?.references?.some((reference) =>
        reference.parts.some((part) => part.property.id === 'schema:url' && part.value.content === recordUrl),
      ),
    ).toBe(true);

    const fence = await editor.http('/v1/sourceFences:takedown', {
      source: crossMediaAliases.bangumi,
      externalId: String(gameId),
      fieldGroup: 'facts',
      reason: 'Current Game facts fence',
    });
    expect(fence.status).toBe(200);
    const fenced = await importSelected('2006-05');
    expect(fenced.id).toBe(corrected.id);
    const afterFence = (await candidatePage(fenced.id)).candidates;
    expect(
      afterFence.some(
        (candidate) =>
          'statement' in candidate &&
          candidate.statement.value.type === 'value' &&
          JSON.stringify(candidate.statement.value.content).includes('+2006-05'),
      ),
    ).toBe(false);
    const after = await publicClient.readSubject(fenced.id);
    expect(
      (after.subject as { statements: Record<string, { value: { content: unknown } }[]> }).statements[
        'schema:datePublished'
      ]?.[0]?.value.content,
    ).toEqual(expectedDate);
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 600_000);
