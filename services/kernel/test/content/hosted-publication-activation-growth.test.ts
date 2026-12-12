import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { decodeJwt } from 'jose';
import type { HostedChapterTarget, HostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import type { HostedPublicationActivationProgress } from '../../src/content/hosted-publication-activation.ts';
import type { HostedPublicationPreparationProgress } from '../../src/content/hosted-publication-preparation.ts';
import { HOSTED_PUBLICATION_STAGING_STEP_LIMIT } from '../../src/content/hosted-publication-staging-model.ts';
import { routeOf } from '../../src/route/route.ts';
import type { CostFoldedCapture } from '../support/growth-cost-fold.ts';
import { captureWithFoldedCost, openGrowthDatabase } from '../support/growth.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { closeNativeContentPhases } from './support/native-system-cleanup.ts';
import type { PublicationPost } from './support/post-publication-fixture.ts';

const targetScales = [41, 81, 161] as const;
const placementCount = targetScales.at(-1)!;
const authorityPageSize = 20;

function measureTargetStatements(capture: CostFoldedCapture, matches: (sql: string) => boolean) {
  const occurrences = new Map(capture.foregroundOccurrences.map((occurrence) => [occurrence.index, occurrence]));
  const examinedRows = capture.statements.flatMap((sql, index) => {
    if (!matches(sql)) return [];
    const occurrence = occurrences.get(index);
    if (!occurrence?.plans.length) throw new Error('A measured activation target statement has no native plan');
    return [occurrence.rows];
  });
  return { statements: examinedRows.length, examinedRows };
}

test('sealed activation growth separates target censuses from bounded authority pages', async () => {
  const f = await hostedChaptersFixture();
  try {
    const { native, catalogueId, threadId } = f;
    const growth = await openGrowthDatabase(native.pool.options.connectionString);
    try {
      const kernel = native.system.createKernelForPool(growth.pool);
      const path = `/v1/hostedCatalogues/${catalogueId}`;
      const route = routeOf(catalogueId)!;
      let author = native.author;

      async function keepAuthorCurrent() {
        const { exp } = decodeJwt(author.bearer);
        if (exp === undefined) throw new Error('Ordinary Auth bearer lacks expiry');
        if (exp * 1_000 - Date.now() > TEST_REQUEST_DEADLINE_MS) return;
        const { accountId, clientId, authnEpoch, scopes } = author.actor;
        author = await native.system.auth.issue({ accountId, clientId, scopes });
        expect(author.actor).toMatchObject({ accountId, clientId, authnEpoch });
      }

      async function post<Value>(
        target: string,
        body: unknown,
        status = 200,
        options: { measure?: true; head?: string } = {},
      ): Promise<Value> {
        const response = await (options.measure ? kernel : native.system.kernel).handle(
          new Request(`https://content.test${target}`, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${author.bearer}`,
              'idempotency-key': JSON.stringify(crypto.randomUUID()),
              'content-type': 'application/json',
              ...(options.head === undefined ? {} : { 'if-match': JSON.stringify(options.head) }),
            },
            body: JSON.stringify(body),
          }),
        );
        const value: unknown = await response.json();
        expect(response.status, `${target}: ${JSON.stringify(value)}`).toBe(status);
        return value as Value;
      }

      async function command<Value>(target: string, body: unknown, status = 200, head?: string) {
        await keepAuthorCurrent();
        return post<Value>(target, body, status, head === undefined ? {} : { head });
      }

      async function measured(
        distinctTargets: number,
        phase: 'start' | 'first page' | 'late full page' | 'reset and first page',
        endpoint: string,
      ) {
        await keepAuthorCurrent();
        const { value, capture } = await captureWithFoldedCost(growth, () =>
          post<HostedPublicationActivationProgress>(endpoint, {}, 200, { measure: true }),
        );
        expect(capture.cost.plans).toBeGreaterThan(0);
        const stagingTargets = 'FROM content.hosted_publication_staging_target';
        const census = measureTargetStatements(
          capture,
          (sql) => sql.includes(stagingTargets) && sql.includes('AS target_count'),
        );
        const targetPages = measureTargetStatements(
          capture,
          (sql) => sql.includes(stagingTargets) && sql.includes('LIMIT'),
        );
        if (phase === 'start') expect(targetPages.statements).toBe(0);
        else expect(targetPages.statements).toBeGreaterThan(0);
        console.info(
          'Hosted activation target growth',
          JSON.stringify({
            distinctTargets,
            authorityTargets: distinctTargets + 1,
            placements: placementCount,
            phase,
            candidateGenerationId: value.candidateGenerationId,
            passId: value.passId,
            checkedTargetCount: value.checkedTargetCount,
            examinedRows: capture.cost.rows,
            statements: capture.cost.statements,
            controlStatements: capture.cost.controlStatements,
            census,
            targetPages,
            limitations: capture.cost.limitations,
          }),
        );
        return value;
      }

      async function publicPointer() {
        const result = await native.pool.query<{ publication_id: string | null }>(
          'SELECT publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2',
          [route, catalogueId],
        );
        return result.rows[0]?.publication_id;
      }

      const originalBody = fromPlainText('Exact chapter body 000');
      const source = await native.thread('published', originalBody);
      const policy = await native.pool.query<{ board_id: string }>(
        'SELECT board_id FROM content.thread WHERE (route,thread_id)=($1,$2)',
        [routeOf(source.id), source.id],
      );
      const policyId = policy.rows[0]!.board_id;
      let sourceHead = source.firstPost;
      const exactTargets: HostedChapterTarget[] = [f.target(source)];
      for (let index = 1; index < placementCount; index++) {
        const { post: revision } = await command<{ post: PublicationPost & { sha256: string } }>(
          `/v1/posts/${sourceHead.id}/revisions`,
          { body: fromPlainText(`Exact chapter body ${String(index).padStart(3, '0')}`) },
          200,
          sourceHead.revisionId,
        );
        exactTargets.push(f.target({ id: source.id, firstPost: revision }));
        sourceHead = revision;
      }
      expect(new Set(exactTargets.map(({ revisionId }) => revisionId)).size).toBe(placementCount);
      expect(new Set(exactTargets.map(({ sha256 }) => sha256)).size).toBe(placementCount);

      // Hold the catalogue, placements, source Post and authority homes fixed.
      const chapters: HostedPlacement[] = Array.from({ length: placementCount }, (_, position) => ({
        occurrenceId: f.newOccurrenceId(),
        parentId: null,
        position,
        title: `Chapter ${position + 1}`,
        kind: 'chapter',
        target: exactTargets[0]!,
      }));
      let { revisionId: head } = await command<{ revisionId: string }>(
        '/v1/hostedCatalogues',
        { postId: catalogueId, threadId, placements: [chapters[0]] },
        201,
      );
      let { revisionId: current } = await command<{ revisionId: string }>(`${path}:publish`, {
        expectedRevisionId: head,
        expectedPublicationId: null,
        occurrenceIds: [chapters[0]!.occurrenceId],
      });

      for (const distinctTargets of targetScales) {
        const draft = await command<{ revisionId: string }>(`${path}:revise`, {
          expectedRevisionId: head,
          placements: chapters.map((chapter, position) => ({
            ...chapter,
            target: exactTargets[position % distinctTargets],
          })),
        });
        head = draft.revisionId;
        const stageId = f.newOccurrenceId();
        const stage = `${path}/publicationPreparations/${stageId}`;
        let preparation = await command<HostedPublicationPreparationProgress>(
          `${path}:prepareRelease`,
          { stageId, expectedRevisionId: head, expectedPublicationId: current, mode: 'whole' },
          202,
        );
        let advances = 0;
        while (!preparation.candidate?.coverageComplete) {
          expect(++advances).toBeLessThanOrEqual(
            Math.ceil(placementCount / HOSTED_PUBLICATION_STAGING_STEP_LIMIT) * 2 + 10,
          );
          preparation = await command<HostedPublicationPreparationProgress>(`${stage}:advance`, {
            stepId: f.newOccurrenceId(),
          });
        }
        const { candidate } = await command<HostedPublicationPreparationProgress>(`${stage}:seal`, {});
        expect(candidate).toMatchObject({
          sealed: true,
          chapterCount: String(placementCount),
          placementCount: String(placementCount),
        });
        if (!candidate) throw new Error('The growth fixture needs a sealed candidate');
        const { generationId } = candidate;

        const stageCount = await native.pool.query<{ target_count: string }>(
          `SELECT target_observation_count::text AS target_count FROM content.hosted_publication_staging
           WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND status='sealed'`,
          [route, catalogueId, stageId],
        );
        expect(stageCount.rows).toEqual([{ target_count: String(distinctTargets) }]);

        const total = distinctTargets + 1;
        const pages = Math.ceil(total / authorityPageSize);
        const start = await measured(distinctTargets, 'start', `${stage}:startActivation`);
        expect(start).toMatchObject({
          state: 'checking',
          checkedTargetCount: '0',
          totalTargetCount: String(total),
          candidateGenerationId: generationId,
        });
        const advance = `${stage}:advanceActivation`;
        const activate = `${stage}:activate`;
        function expectPage(progress: HostedPublicationActivationProgress, page: number, passId: string) {
          expect(progress).toMatchObject({
            state: page === pages ? 'ready' : 'checking',
            checkedTargetCount: String(Math.min(page * authorityPageSize, total)),
            totalTargetCount: String(total),
            candidateGenerationId: generationId,
            passId,
            restartRequired: false,
          });
        }
        expectPage(await measured(distinctTargets, 'first page', advance), 1, start.passId);
        for (let page = 2; page <= pages; page++) {
          // Each scale has a two-target tail. Sample the full page just before it to expose cursor work.
          const progress =
            page === pages - 1
              ? await measured(distinctTargets, 'late full page', advance)
              : await command<HostedPublicationActivationProgress>(advance, {});
          expectPage(progress, page, start.passId);
        }

        // The publication policy trigger invalidates the retained vector while all targets remain readable.
        const invalidated = await native.pool.query(
          'UPDATE content.publication_policy SET security_revision=security_revision+1 WHERE route=$1 AND board_id=$2',
          [routeOf(policyId), policyId],
        );
        expect(invalidated.rowCount).toBe(1);
        const stale = await command<HostedPublicationActivationProgress>(activate, {});
        expect(stale).toMatchObject({
          state: 'restart',
          restartRequired: true,
          passId: start.passId,
          candidateGenerationId: generationId,
        });
        expect(await publicPointer()).toBe(current);
        const restarted = await measured(distinctTargets, 'reset and first page', advance);
        expect(restarted.passId).not.toBe(start.passId);
        expectPage(restarted, 1, restarted.passId);
        expect(await publicPointer()).toBe(current);
        for (let page = 2; page <= pages; page++)
          expectPage(await command<HostedPublicationActivationProgress>(advance, {}), page, restarted.passId);

        const result = await command<HostedPublicationActivationProgress>(activate, {});
        expect(result).toMatchObject({ state: 'activated', candidateGenerationId: generationId });
        if (result.publicationId === null) throw new Error('Activation returned no exact publication');
        expect(result.publicationId).not.toBe(current);
        current = result.publicationId;
        expect(await publicPointer()).toBe(current);
        const opened = await native.call(
          'GET',
          `${path}/occurrences/${chapters[0]!.occurrenceId}/body?kind=publication&revisionId=${current}`,
          undefined,
          { anonymous: true },
        );
        expect(opened.status).toBe(200);
        expect(opened.value.occurrence.target).toEqual(exactTargets[0]);
        expect(opened.value.document.canonicalBytes).toBe(
          Buffer.from(serializeDocument(originalBody), 'utf8').toString('base64'),
        );
      }
    } finally {
      await closeNativeContentPhases([['growth database close', () => growth.close()]], (phase, state) =>
        console.info(`Hosted activation target growth teardown: ${state} ${phase}`),
      );
    }
  } finally {
    await f.close((phase, state) => console.info(`Hosted activation target growth teardown: ${state} ${phase}`));
  }
}, 360_000);
