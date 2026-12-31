import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { SourceRecord } from '@rezics/conversion';
import type { BatchCommand, BatchWriteResult, ReviewedGameBinding } from '@rezics/definitions/bulk';
import { createPublicBulkClient, GLOBAL_CONTEXT } from '../../../importer/src/api/public-bulk-client.ts';
import {
  crossMediaAliases,
  emptyCrossMediaPlan,
  seedCrossMedia,
} from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import {
  ShowcaseJournal,
  captureShowcaseCommands,
  publishShowcase,
} from '../../../importer/src/dev-fixtures/showcase/showcase-publication.ts';
import { createSourceRegistration } from '../../../importer/src/providers/source-registry.ts';
import { Importer, type ImporterOptions } from '../../../importer/src/runtime/importer.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { readImportedSubjectClaim } from '../../src/semantic/references.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { openApiObserver } from './api-observer.ts';
import { openApiRuntime } from './api-runtime.ts';
import { fixtureFetch } from './type-helpers.ts';
import '../support/native-history-composition.ts';

// Both Bangumi work pages explicitly identify the VNDB work and the publisher's Steam listing.
// Titles, record revisions and minimal table payloads below are authored test inputs.
// https://bgm.tv/subject/3154 → https://vndb.org/v2002 and https://store.steampowered.com/app/412830/
// https://bgm.tv/subject/13 → https://vndb.org/v4 and https://store.steampowered.com/app/324160/
const examples = [
  { bangumiId: '3154', vndbId: 'v2002', title: 'STEINS;GATE', first: 'bangumi' },
  { bangumiId: '13', vndbId: 'v4', title: 'CLANNAD', first: 'vndb' },
] as const;

function record(pair: (typeof examples)[number], source: 'bangumi' | 'vndb'): SourceRecord {
  const { bangumiId, vndbId: id, title } = pair;
  if (source === 'bangumi')
    return {
      source,
      key: bangumiId,
      revision: null,
      payload: { id: Number(bangumiId), type: 4, platform: 4001, name: title },
    };
  return {
    source,
    key: id,
    revision: '1',
    payload: {
      vn: { id, olang: 'ja', alias: null },
      vn_titles: [{ id, lang: 'ja', official: true, title, latin: null }],
      entry_meta: { id, revision: 1 },
      vn_extlinks: [],
      extlinks: [],
    },
  };
}

async function* records(row: SourceRecord) {
  yield row;
}

test('reviewed work claims share one game in either source order, survive a fresh importer and stop at withdrawal', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65536 });
  const port = runtime.importTransport;
  const importers: Importer[] = [];
  const createImporter = (binding?: ReviewedGameBinding) => {
    const config: ImporterOptions = {
      path: ':memory:',
      destination: { origin: runtime.origin },
      transport: {
        batchWrite: (request) => port.batch(request),
        setSourceRecordMetadata: (request, signal) => port.setSourceRecordMetadata(request, signal),
        readFence: (tuple) =>
          port.fence({
            source: tuple.source,
            externalId: tuple.external_id,
            fieldGroup: tuple.field_group,
          }),
      },
      ...(binding ? { reviewedGameBindings: [binding] } : {}),
    };
    const importer = new Importer(config);
    importers.push(importer);
    return importer;
  };
  try {
    const editor = await openApiObserver(runtime, { reviewedMerge: true });
    const grant = async (actions: string[]) => {
      const result = await editor.http('/v1/grants', {
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: runtime.identity.bulk.accountId },
        actions,
        valid: '(,)',
      });
      expect(result.status).toBe(201);
    };
    await grant(['context:accept', 'context:adopt']);
    let reviewed = false;
    for (const pair of examples) {
      const second = pair.first === 'bangumi' ? 'vndb' : 'bangumi';
      const primary = record(pair, pair.first);
      const secondary = record(pair, second);
      const importer = createImporter();
      const selected = { acquisitionMode: 'selected' as const };
      const first = await importer.runRecords(createSourceRegistration(pair.first), records(primary), selected);
      expect(first.status).toBe('committed');
      const original = importer.session.bindings.claim({ source: pair.first, external_id: primary.key });
      if (original?.state !== 'bound') throw new Error('Missing initial game claim');
      const subjectId = original.subject;
      const property = second === 'vndb' ? 'wdt:P3180' : 'wdt:P5732';
      const binding = { subjectId, bangumiId: pair.bangumiId, vndbId: pair.vndbId };
      const registration = createSourceRegistration(second);
      const proposed = registration.convert(
        {
          external_id: secondary.key,
          record_revision: secondary.revision,
          record: secondary.payload,
        },
        { source: second },
      ).proposals[0];
      if (proposed?.op !== 'create') throw new Error('Expected game bootstrap');
      const bind = async () =>
        (
          await port.batch({
            commands: [{ ...proposed, key: randomUUID(), reviewedGame: binding }],
          })
        ).results[0]!;
      if (!reviewed) {
        expect((await bind()).status).toBe(403);
        await grant(['subject:merge', 'gate:subject_identity']);
        reviewed = true;
      }
      // A same name and an operator-supplied UUID are both insufficient.
      expect((await bind()).status).toBe(409);
      const citation =
        second === 'vndb' ? `https://vndb.org/${secondary.key}` : `https://bgm.tv/subject/${secondary.key}`;
      const evidence: BatchCommand = {
        op: 'propose',
        key: randomUUID(),
        subject: subjectId,
        source: { ...proposed.source, source: 'reviewed_game_identity' },
        statement: {
          property: { id: property },
          value: { type: 'value', content: secondary.key },
          references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: citation } }] }],
        },
      };
      expect((await port.batch({ commands: [evidence] })).results[0]?.status).toBe(201);
      const select = async (property: string, value: string) => {
        const page = await port.reviewedCandidates(subjectId, { property, context: GLOBAL_CONTEXT, limit: 100 });
        const candidate = page.candidates.find(
          (row) => 'statement' in row && row.statement.value.type === 'value' && row.statement.value.content === value,
        );
        if (!candidate || !('statement' in candidate)) throw new Error('Missing cited provider identity');
        await port.acceptReviewedCandidate(
          subjectId,
          candidate.id,
          {
            context: GLOBAL_CONTEXT,
            expected_head: candidate.head ?? null,
          },
          randomUUID(),
        );
        return port.adoptReviewedCandidates(
          subjectId,
          {
            property,
            context: GLOBAL_CONTEXT,
            mode: 'replace',
            expected_head: page.adoption?.head ?? null,
            selection: [{ candidate: candidate.id, rank: 'normal' }],
          },
          randomUUID(),
        );
      };
      await select(pair.first === 'bangumi' ? 'wdt:P5732' : 'wdt:P3180', primary.key);
      // A pending counterpart proposal is still not an established match.
      expect((await bind()).status).toBe(409);
      const selectedPeer = await select(property, secondary.key);
      // The importer driver serializes its writes. Race a second independent HTTP request
      // against it so both commands can observe the same absent tuple.
      const independent = async () => {
        const response = await runtime.request(
          '/v1/subjects:batchWrite',
          {
            commands: [{ ...proposed, key: randomUUID(), reviewedGame: binding }],
          },
          runtime.bulk.bearer,
        );
        expect(response.status).toBe(200);
        return ((await response.json()) as BatchWriteResult).results[0]!;
      };
      const results = await Promise.all([bind(), independent()]);
      for (const response of results) expect(response).toMatchObject({ status: 200, value: { id: subjectId } });
      const secondImporter = createImporter(binding);
      const importPeer = (fresh: Importer) => fresh.runRecords(registration, records(secondary), selected);
      expect((await importPeer(secondImporter)).status).toBe('committed');
      expect((await importPeer(createImporter())).status).toBe('committed');
      const address = {
        source: second,
        externalId: secondary.key,
        routeKey: runtime.identity.routeKey,
        route: tupleRoute(runtime.identity.routeKey, second, secondary.key),
      };
      const live = () => withReadTransaction(runtime.database.pool, (tx) => readImportedSubjectClaim(tx, address));
      expect(await live()).toEqual({ subjectId });
      const claims = await runtime.database.admin.query(
        `SELECT subject_id, reviewed_game_id FROM semantic.external_claim
         WHERE route=$1 AND source=$2 AND external_id=$3`,
        [address.route, second, secondary.key],
      );
      expect(claims.rows).toEqual([{ subject_id: null, reviewed_game_id: subjectId }]);
      const game = await port.readReviewedSubject(subjectId);
      expect(game.subject.type).toBe('schema:VideoGame');
      expect(game.subject.statements?.['schema:genre'] ?? []).toHaveLength(0);
      await port.adoptReviewedCandidates(
        subjectId,
        {
          context: GLOBAL_CONTEXT,
          property,
          mode: 'replace',
          expected_head: selectedPeer.adoption.head,
          selection: [],
        },
        randomUUID(),
      );
      expect((await bind()).status).toBe(409);
      expect((await importPeer(secondImporter)).status).toBe('bulk-failed');
      await expect(live()).rejects.toThrow();
    }

    // The selected development path uses converter proposals and aliases in its own namespace.
    const journal = new ShowcaseJournal(':memory:');
    try {
      const publicClient = createPublicBulkClient({
        origin: runtime.origin,
        fetch: fixtureFetch(async (input) => {
          const url = new URL(String(input));
          return runtime.request(url.pathname + url.search);
        }),
      });
      const plan = emptyCrossMediaPlan();
      for (const provider of ['bangumi', 'vndb'] as const) {
        const row = record(examples[0], provider);
        plan.records[provider].push(row);
        plan.members.push({ source: provider, key: row.key, kind: 'work', membership: 'family' });
      }
      const captured = captureShowcaseCommands(port, journal);
      const result = await seedCrossMedia(
        plan,
        ':memory:',
        captured,
        { origin: runtime.origin },
        {
          showcaseJournal: journal,
          showcaseGameReview: { journal, review: port, publicClient },
        },
      );
      const published = await publishShowcase({
        plan,
        result,
        aliases: crossMediaAliases,
        journal,
        review: port,
        publicClient,
      });
      const works = published.published.filter((row) => row.sourceKey === '3154' || row.sourceKey === 'v2002');
      expect(works).toHaveLength(2);
      expect(new Set(works.map((row) => row.subjectId)).size).toBe(1);
      const read = (await publicClient.readSubject(works[0]!.subjectId)).subject;
      expect(read.type).toBe('schema:VideoGame');
      expect(read.statements['wdt:P5732']).toHaveLength(1);
      expect(read.statements['wdt:P3180']).toHaveLength(1);
      expect(read.statements['schema:genre'] ?? []).toHaveLength(0);
    } finally {
      journal.close();
    }
  } finally {
    for (const importer of importers) await importer.close();
    await runtime.close();
  }
}, 240_000);
