import { expect, setDefaultTimeout, test } from 'bun:test';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { fromPlainText } from '@rezics/document';
import { contentPostBenefitForPost, type AuthenticatedContentBenefit } from '../../src/access/authenticated-benefit.ts';
import { createNativeWorkProgrammeReader } from '../../src/commerce/work-programme-assignment.ts';
import { withEditionReadTime } from '../../src/content/edition-store.ts';
import { createHostedChapterPurchaseReader } from '../../src/content/hosted-chapter-purchase-evidence.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';

setDefaultTimeout(180_000);

test('current Hosted purchase evidence pins public Post and fixed Edition translations to one chapter', async () => {
  const f = await hostedChaptersFixture();
  try {
    const { native, catalogueId } = f;
    const { pool, system } = native;
    const creatorAccountId = native.author.actor.accountId;
    const { subject } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Chapter credit fixture' },
    });
    const workId: string = subject.id;
    const workRoute = routeOf(workId)!;
    const programmeId = newId(workRoute);
    const chapterId = newId(workRoute);
    const occurrenceId = f.newOccurrenceId();
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    async function source(title: string) {
      const { thread } = await native.command('/v1/threads', {
        title,
        body: fromPlainText(title),
        licence: 'CC0-1.0',
        subjectIds: [workId],
        placeId: native.realm.realmId,
        visibility: 'published',
      });
      await f.projectSubjectThread(thread.id);
      return f.target(thread);
    }
    const original = await source('Original purchased Post');
    const translation = await source('Traduction achetée');
    const edition = await native.command('/v1/contentEditions', {
      postId: translation.postId,
      revisionId: translation.revisionId,
      targetSubjectId: workId,
    });
    await native.command(`/v1/contentEditions/${edition.editionId}:publish`, {}, 200, 'POST', edition.editionRevision);

    const draft = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Chapter', kind: 'chapter', target: original }],
    });
    const bindPath = `${path}/occurrences/${occurrenceId}:bindLanguage`;
    const english = await native.command(
      bindPath,
      {
        expectedRevisionId: draft.revisionId,
        language: 'en',
        title: 'Chapter',
        target: original,
        makeDefault: true,
      },
      200,
    );
    const french = await native.command(
      bindPath,
      {
        expectedRevisionId: english.revisionId,
        language: 'fr',
        title: 'Chapitre',
        target: translation,
      },
      200,
    );
    const publish = (expectedPublicationId: string | null) =>
      native.command(
        `${path}:publish`,
        {
          expectedRevisionId: french.revisionId,
          expectedPublicationId,
          occurrenceIds: [occurrenceId],
        },
        200,
      );
    const { revisionId: publicationId } = await publish(null);

    const postBenefit = contentPostBenefitForPost(original.postId);
    const editionBenefit = {
      kind: 'content-edition',
      resourceType: 'content.edition',
      resource: { route: routeOf(edition.editionId)!, id: edition.editionId },
      version: { revisionId: translation.revisionId, sha256: translation.sha256 },
      action: 'edition:read',
    } as const;
    async function programme(publication: string, language: string, target: typeof original) {
      const publisher = newId(workRoute);
      const assignment = newId(workRoute);
      const exact = [
        workRoute,
        workId,
        programmeId,
        catalogueId,
        publication,
        occurrenceId,
        language,
        target.postId,
        target.revisionId,
        target.sha256,
      ];
      await pool.query(
        `INSERT INTO commerce.work_programme_publisher_authority
         (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
          target_post_id,target_revision_id,target_sha256,authority_id,state,revision)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'authorized',1)`,
        [...exact, publisher],
      );
      await pool.query(
        `INSERT INTO commerce.work_programme_assignment
         (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
          target_post_id,target_revision_id,target_sha256,assignment_id,state,revision,
          publisher_authority_id,publisher_authority_revision)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'eligible',1,$12,1)`,
        [...exact, assignment, publisher],
      );
      return assignment;
    }
    async function provision(benefit: AuthenticatedContentBenefit, language: string, target: typeof original) {
      const { id, route } = benefit.resource;
      await pool.query(
        `INSERT INTO content.hosted_chapter_purchase_binding
         (route,benefit_id,benefit_kind,chapter_id,creator_account_id,work_id,programme_id,catalogue_id,
          publication_revision_id,occurrence_id,body_language,thread_id,post_id,body_revision_id,body_sha256)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,decode($15,'hex'))`,
        [
          route,
          id,
          benefit.kind,
          chapterId,
          creatorAccountId,
          workId,
          programmeId,
          catalogueId,
          publicationId,
          occurrenceId,
          language,
          target.threadId,
          target.postId,
          target.revisionId,
          target.sha256,
        ],
      );
      return programme(publicationId, language, target);
    }
    const postAssignment = await provision(postBenefit, 'en', original);
    await provision(editionBenefit, 'fr', translation);
    const consent = createCurrentConsentReader({ database: system.database.authPool });
    const deps = {
      pool,
      access: system.access,
      tokens: system.tokenKeys,
      clock: () => new Date(),
      readConsent: ({ actorAccountId, clientId }: { actorAccountId: string; clientId: string }) =>
        consent.readCurrentConsent({ actorAccountId, clientId }),
    };
    const readPurchase = createHostedChapterPurchaseReader(deps, createNativeWorkProgrammeReader(pool));
    const read = (benefit: AuthenticatedContentBenefit, seller = creatorAccountId) => {
      const deadline = Date.now() + 12_000;
      return withEditionReadTime(deps, { deadline }, (time) =>
        readPurchase({
          benefit,
          workId,
          programmeId,
          creatorAccountId: seller,
          targetSubjectId: workId,
          time,
          deadline,
        }),
      );
    };
    const post = await read(postBenefit);
    expect(post).toMatchObject({ benefit: postBenefit, chapterId, creatorAccountId, workId, programmeId });
    expect(await read(postBenefit)).toEqual(post);
    expect(await read(editionBenefit)).toMatchObject({ benefit: editionBenefit, chapterId });
    expect(
      await read({ ...editionBenefit, version: { ...editionBenefit.version, sha256: '0'.repeat(64) } }),
    ).toBeNull();
    expect(await read(postBenefit, system.actors.other.actor.accountId)).toBeNull();

    const setAssignment = (state: 'eligible' | 'revoked') =>
      pool.query(
        `UPDATE commerce.work_programme_assignment SET state=$3,revision=revision+1 WHERE route=$1 AND assignment_id=$2`,
        [workRoute, postAssignment, state],
      );
    await setAssignment('revoked');
    expect(await read(postBenefit)).toBeNull();
    await setAssignment('eligible');
    const restarted = await read(postBenefit);
    expect(restarted).toMatchObject({ chapterId });
    expect(restarted?.revision).not.toBe(post?.revision);

    const setWithdrawal = (withdrawn: boolean) =>
      pool.query(
        `UPDATE content.hosted_chapter_purchase_binding SET withdrawn=$3,revision=revision+1
       WHERE route=$1 AND benefit_id=$2`,
        [postBenefit.resource.route, postBenefit.resource.id, withdrawn],
      );
    await setWithdrawal(true);
    expect(await read(postBenefit)).toBeNull();
    await setWithdrawal(false);
    const resumed = await read(postBenefit);
    expect(resumed).toMatchObject({ chapterId });
    expect(resumed?.revision).not.toBe(restarted?.revision);

    const { revisionId: nextPublicationId } = await publish(publicationId);
    expect(nextPublicationId).not.toBe(publicationId);
    expect(await read(postBenefit)).toBeNull();
    expect(await read(editionBenefit)).toBeNull();
    await programme(nextPublicationId, 'en', original);
    await pool.query(
      `UPDATE content.hosted_chapter_purchase_binding SET publication_revision_id=$3,revision=revision+1
       WHERE route=$1 AND benefit_id=$2`,
      [postBenefit.resource.route, postBenefit.resource.id, nextPublicationId],
    );
    const rebound = await read(postBenefit);
    expect(rebound).toMatchObject({ chapterId });
    expect(rebound?.revision).not.toBe(resumed?.revision);
  } finally {
    await f.close();
  }
});
