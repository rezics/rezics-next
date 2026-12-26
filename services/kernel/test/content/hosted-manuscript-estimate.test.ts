import { expect, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import type { HostedPublicationActivationProgress } from '../../src/content/hosted-publication-activation.ts';
import type { HostedPublicationPreparationProgress } from '../../src/content/hosted-publication-preparation.ts';
import {
  advanceHostedVersionCandidateCleanup,
  HOSTED_VERSION_CANDIDATE_CLEANUP_STEP_LIMIT,
} from '../../src/content/hosted-version-candidate-cleanup.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';

test('a prepared replacement counts repeated canonical revisions across pages, holds and point corrections', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const { catalogueId, path } = book;
    const pool = f.system.database.pool;
    const { moderator, other } = f.system.actors;
    for (const reviewer of [moderator, other])
      await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, reviewer.actor.accountId, [
        'moderation:takedown',
        'moderation:read_reports',
        'report:create',
      ]);

    const first = await book.chapter(manuscript('AA'));
    const document = book.documentPath(first.documentId);
    const { value: second } = await f.request<HostedDocumentTarget>('PUT', document, manuscript('春风雨'), {
      ifMatch: JSON.stringify(first.revisionId),
    });
    const [low, high] = first.revisionId < second.revisionId ? ([first, second] as const) : ([second, first] as const);
    const repeated = await book.chapter(manuscript('B'));
    const total = (winner: HostedDocumentTarget) =>
      winner === first ? { chapterCount: 2, characterCount: 3, wordCount: 2 } : { chapterCount: 2, characterCount: 4 };
    const read = () => f.get(`${path}?kind=publication&includeEstimates=1`, guest);

    // High arrives on page one. The lower UUID wins on page two and is used again on the final page.
    const placements = Array.from({ length: 512 }, (_, position) => ({
      kind: 'chapter',
      occurrenceId: f.id(),
      parentId: null,
      position,
      title: `Passage ${position + 1}`,
      target: position === 0 ? high : position === 21 ? low : repeated,
    }));
    const full = await f.post(`${path}:revise`, { expectedRevisionId: book.structure.revisionId, placements });
    const last = f.id();
    const draft = await book.append(full.revisionId, last, low);
    const early = placements[21]!.occurrenceId;
    await book.visibility(book.opening, 'published');
    const previous = await f.post(`${path}:publish`, {
      expectedRevisionId: draft.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [early],
    });
    const live = await read();
    expect(live.estimates).toMatchObject({ chapterCount: 1 });

    const stageId = f.id();
    const stage = `${path}/publicationPreparations/${stageId}`;
    let progress = await f.post<HostedPublicationPreparationProgress>(
      `${path}:prepareRelease`,
      {
        stageId,
        expectedRevisionId: draft.revisionId,
        expectedPublicationId: previous.revisionId,
        mode: 'whole',
      },
      { status: 202 },
    );
    let replayed = false;
    for (let page = 0; !progress.candidate?.coverageComplete; page++) {
      if (page === 80) throw new Error('Incomplete 513-placement candidate');
      const step = { stepId: f.id() };
      progress = await f.post<HostedPublicationPreparationProgress>(`${stage}:advance`, step);
      if (progress.candidate?.placementCount === '40') {
        expect(await f.post(`${stage}:advance`, step)).toEqual(progress);
        expect(await read()).toMatchObject({ revisionId: previous.revisionId, estimates: live.estimates });
        replayed = true;
      }
    }
    expect(replayed).toBe(true);
    expect(progress.candidate?.chapterCount).toBe('513');
    await f.post(`${stage}:seal`, {});
    await f.post(`${stage}:startActivation`, {});
    const check = () => f.post<HostedPublicationActivationProgress>(`${stage}:advanceActivation`, {});
    expect((await check()).state).toBe('ready');
    // A new private head changes the authority epoch. It cannot replace a pinned contribution.
    await f.request('PUT', document, manuscript('A much longer private draft'), {
      ifMatch: JSON.stringify(second.revisionId),
    });
    expect(await f.post(`${stage}:activate`, {})).toMatchObject({ state: 'restart', publicationId: null });
    expect(await read()).toMatchObject({ revisionId: previous.revisionId, estimates: live.estimates });
    expect((await check()).state).toBe('ready');
    const key = crypto.randomUUID();
    const activate = () => f.post<HostedPublicationActivationProgress>(`${stage}:activate`, {}, { key });
    const activated = await activate();
    expect(activated.state).toBe('activated');
    expect((await read()).estimates).toEqual(total(low));

    const replace = async (expectedRevisionId: string, expectedPublicationId: string, occurrenceId: string) => {
      const pin = await book.pin(expectedRevisionId, occurrenceId, high);
      const result = await f.post(`${path}:replacePublishedChapter`, {
        expectedRevisionId: pin.revisionId,
        expectedPublicationId,
        occurrenceId,
        target: high,
      });
      return { draft: pin.revisionId, publication: result.revisionId };
    };
    const once = await replace(draft.revisionId, activated.publicationId!, early);
    expect((await read()).estimates).toEqual(total(low));

    const decision = await f.post<{ securityRevision: string }>(
      `/v1/manuscript-documents/${low.documentId}:restrictRevision`,
      { reason: 'Review the exact published text', revisionId: low.revisionId, mode: 'public' },
      { as: moderator },
    );
    const held = await read();
    expect(held.revisionId).toBe(once.publication);
    expect(held.estimates).toEqual(total(high));
    const { rows } = await pool.query<{ decision_id: string }>(
      `SELECT decision_id FROM content.moderation_decision
       WHERE route=$1 AND manuscript_id=$2 AND manuscript_revision_id=$3 AND security_revision=$4`,
      [routeOf(catalogueId), low.documentId, low.revisionId, decision.securityRevision],
    );
    const appeal = await f.post<{ id: string }>(
      `/v1/moderation-decisions/${rows[0]!.decision_id}:appeal`,
      { statement: 'Review the original text' },
      { status: 201 },
    );
    await f.post(
      `/v1/moderation-appeals/${appeal.id}:resolve`,
      { outcome: 'reverse', statement: 'The text is eligible' },
      { as: other },
    );
    const restored = await read();
    expect(restored.revisionId).toBe(once.publication);
    expect(restored.estimates).toEqual(total(low));
    const twice = await replace(once.draft, once.publication, last);
    expect(await activate()).toEqual(activated);
    const current = await read();
    expect(current.revisionId).toBe(twice.publication);
    expect(current.estimates).toEqual(total(high));
  });
}, 360_000);

test('retiring a sealed sibling removes only its private pins and counters', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const target = await book.chapter(manuscript('B'));
    const draft = await book.append(book.structure.revisionId, f.id(), target);
    await book.visibility(book.opening, 'published');
    const abandoned = await book.prepare(draft.revisionId);
    const { stageId, candidateGenerationId } = await f.post<HostedPublicationActivationProgress>(
      `${abandoned}:advanceActivation`,
      {},
    );
    const publication = await book.activate(await book.prepare(draft.revisionId));
    const { catalogueId } = book;
    const route = routeOf(catalogueId)!;
    const pool = f.system.database.pool;
    const privateRows = async () =>
      (
        await pool.query(
          `SELECT
         EXISTS(SELECT FROM content.hosted_manuscript_pin
           WHERE route=$1 AND catalogue_id=$2 AND selection_id=$3) AS pin,
         EXISTS(SELECT FROM content.hosted_manuscript_candidate
           WHERE route=$1 AND catalogue_id=$2 AND generation_id=$3) AS summary`,
          [route, catalogueId, candidateGenerationId],
        )
      ).rows[0];
    expect(await privateRows()).toEqual({ pin: true, summary: true });

    // Record the same terminal transition as the candidate retention fixture.
    await pool.query(
      `UPDATE content.hosted_publication_staging SET status='expired'
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND status='sealed'`,
      [route, catalogueId, stageId],
    );
    const tx = await pool.connect();
    try {
      for (let step = 0; ; step++) {
        if (step === 4) throw new Error('Single-chapter retirement did not finish');
        await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const result = await advanceHostedVersionCandidateCleanup(
          tx,
          f.system.actors.author.actor,
          { catalogueId, stageId },
          f.id(),
        );
        await tx.query('COMMIT');
        expect(result.deletedRows).toBeLessThanOrEqual(HOSTED_VERSION_CANDIDATE_CLEANUP_STEP_LIMIT);
        if (result.progress.completed) break;
      }
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    } finally {
      tx.release();
    }
    expect(await privateRows()).toEqual({ pin: false, summary: false });
    expect(await f.get(`${book.path}?kind=publication&includeEstimates=1`, guest)).toMatchObject({
      revisionId: publication,
      estimates: { chapterCount: 1, characterCount: 1, wordCount: 1 },
    });
  });
}, 180_000);
