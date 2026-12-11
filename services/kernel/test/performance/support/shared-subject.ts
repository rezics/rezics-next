import { expect } from 'bun:test';
import { documentParagraphs, fromPlainText, serializeDocument } from '@rezics/document';
import classics from '../../../../../fixtures/literature/classics.json';
import type { Account, Command, CommunityDriver, Fixture, Realm } from '../../../../../specs/community-driver.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { queryCommunityDatabase } from '../../community/community-driver.ts';
import { characterRequest, createCharacterWork } from '../../community/character-journey.ts';

type Post = { id: string; revisionId: string; sha256: string };
type Thread = { id: string; firstPost: Post };
type Revision = { revisionId: string };

// Only the effects and links cursors and their user work must drain between phases.
// Ordinary scheduled maintenance keeps running. Count it independently, including failures.
export async function settleJourneyEffects() {
  const until = Date.now() + 90_000;
  for (;;) {
    const [status] = await queryCommunityDatabase<{
      behind: number;
      pending: number;
      maintenance: number;
      failed: number;
    }>(`WITH outstanding AS (
      SELECT status, queue_name FROM dbos.workflow_status WHERE status <> 'SUCCESS'
    )
    SELECT (
      SELECT count(*)::integer FROM core.partition p
      CROSS JOIN (VALUES ('effects'::text), ('semantic_links'::text)) AS c(name)
      LEFT JOIN core.consumer_checkpoint k ON k.partition_no=p.partition_no AND k.consumer=c.name
      WHERE p.position > COALESCE(k.position,0)
    ) AS behind,
    count(*) FILTER (WHERE queue_name IS DISTINCT FROM 'maintenance' AND status <> 'DELAYED')::integer AS pending,
    count(*) FILTER (WHERE queue_name = 'maintenance')::integer AS maintenance,
    count(*) FILTER (WHERE status IN ('ERROR','MAX_RECOVERY_ATTEMPTS_EXCEEDED','CANCELLED'))::integer AS failed
    FROM outstanding`);
    if (status && !status.failed && !status.behind && !status.pending) return status;
    if (status?.failed || Date.now() >= until) throw new Error(`Unsettled journey work ${JSON.stringify(status)}`);
    await Bun.sleep(100);
  }
}

export function sharedSubjectClient(driver: CommunityDriver, people: Fixture) {
  const { owner, member, subjectOwner } = people;
  const send = <T>(command: Command, status = 200) => characterRequest<T>(driver, command, status);
  const get = <T>(path: string, actor: Account | null = null) => send<T>({ actor, method: 'GET', path });
  const author = <T>(path: string, body: unknown, status = 201) =>
    send<T>({ actor: owner, method: 'POST', path, body }, status);

  async function realm(title: string) {
    const { realm } = await author<{ realm: Realm }>('/v1/realms', {
      contextId: GLOBAL_CONTEXT,
      title,
      visibility: 'public',
    });
    return realm.realmId;
  }

  async function thread(
    placeId: string,
    subjectIds: string[],
    title: string,
    body = fromPlainText(title),
    visibility = 'published',
  ) {
    return (
      await author<{ thread: Thread }>('/v1/threads', {
        placeId,
        subjectIds,
        title,
        body,
        visibility,
        licence: 'CC0-1.0',
      })
    ).thread;
  }

  async function prepareChapter(placeId: string, subjectId: string, title: string) {
    const catalogue = await thread(placeId, [subjectId], title);
    const catalogueId = catalogue.firstPost.id;
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    // A synthetic editorial note on the public-domain work. The saved position is an actual middle paragraph.
    const body = fromPlainText(
      [
        title,
        ...Array.from(
          { length: 12 },
          (_, i) => `Reading group note ${i + 1}. Compare the opening with the character list.`,
        ),
      ].join('\n'),
    );
    const expected = Buffer.from(serializeDocument(body)).toString('base64');
    const position = { blockId: documentParagraphs(body)[6]!.id, offset: 0 };
    const chapter = await thread(placeId, [], title, body, 'draft');
    const { id: postId, revisionId, sha256 } = chapter.firstPost;
    const target = { postId, revisionId, sha256, threadId: chapter.id };
    const occurrenceId = newId(routeOf(catalogueId)!);
    const draft = await author<Revision>('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: catalogue.id,
      placements: [{ kind: 'chapter', occurrenceId, parentId: null, position: 0, title, target }],
    });
    const occurrence = `${path}/occurrences/${occurrenceId}`;
    const source = await author<Revision>(
      `${occurrence}:bindLanguage`,
      {
        expectedRevisionId: draft.revisionId,
        language: 'en',
        title,
        target,
        makeDefault: true,
      },
      200,
    );
    const { disclosureId } = await author<{ disclosureId: string }>(
      `/v1/posts/${postId}:issueRevisionDisclosure`,
      { catalogueId, target },
      200,
    );

    async function publish() {
      const publication = await author<Revision>(
        `${path}:publish`,
        {
          expectedRevisionId: source.revisionId,
          expectedPublicationId: null,
          occurrenceIds: [occurrenceId],
        },
        200,
      );
      const address = {
        catalogueId,
        publicationRevisionId: publication.revisionId,
        occurrenceId,
        bodyLanguage: 'en',
        targetPostId: postId,
        targetRevisionId: revisionId,
        targetSha256: sha256,
        documentPosition: position,
      };
      const checkpoint = `/v1/libraryHostedReading?subjectId=${subjectId}`;
      const chapterPath = `${occurrence}/body?kind=publication&revisionId=${publication.revisionId}&language=en`;
      const document = { sha256, canonicalBytes: expected };
      const read = async () => {
        const visible = await get<{ items: { catalogueId: string; revisionId: string }[] }>(
          `/v1/subjects/${subjectId}/hostedCatalogues`,
        );
        expect(visible.items).toContainEqual(
          expect.objectContaining({ catalogueId, revisionId: publication.revisionId, kind: 'publication' }),
        );
        expect(await get(chapterPath)).toMatchObject({ selectedLanguage: 'en', occurrence: { target }, document });
      };
      const save = async () => {
        const command = {
          method: 'PUT' as const,
          path: '/v1/libraryHostedReading',
          actor: member,
          key: JSON.stringify(crypto.randomUUID()),
          body: { subjectId, ...address, expectedRevision: null },
        };
        const saved = await send<{ address: typeof address }>(command);
        expect(saved.address).toEqual(address);
        expect(await send(command)).toEqual(saved);
        expect(await get(checkpoint, owner)).toEqual({ state: 'none', subjectId });
      };
      const resume = async () => {
        expect(await get(checkpoint, member)).toMatchObject({
          state: 'saved',
          address,
          resume: { availability: 'available', bodyLanguage: 'en', target, document },
        });
      };
      const withdraw = async () => {
        await author(`/v1/posts/${postId}:revokeRevisionDisclosure`, { disclosureId, catalogueId, target }, 200);
        const hidden = await get<{ resume: object }>(checkpoint, member);
        expect(hidden).toMatchObject({
          state: 'saved',
          address,
          resume: { availability: 'unavailable', occurrenceId },
        });
        expect(hidden.resume).not.toHaveProperty('document');
      };
      return { read, save, resume, withdraw };
    }
    return { publish };
  }

  async function prepare() {
    await send({ actor: subjectOwner, method: 'POST', path: '/v1/platform/exposure/reading_progress:open' });
    const primary = await createCharacterWork(driver, subjectOwner);
    const other = await createCharacterWork(driver, subjectOwner, 1);
    const separate = classics.works.find((work) => work.key === 'les-miserables')!;
    const { subject } = await send<{ subject: { id: string } }>(
      {
        actor: subjectOwner,
        method: 'POST',
        path: '/v1/subjects',
        body: {
          type: 'schema:Book',
          labels: separate.title,
          descriptions: separate.synopsis,
        },
      },
      201,
    );
    const discussion = await realm('Novel discussion');
    const editorial = await realm('Reading group');
    await author(`/v1/realms/${discussion}/publications`, { subjectId: primary.characterId });
    await send({ method: 'PUT', path: `/v1/follows/${discussion}`, actor: member });
    console.info('shared-subject-ready', 'cited entries, Realm association and follow');
    const topics = [primary.workId, primary.characterId];
    const article = await thread(discussion, topics, 'The opening chapter');
    // Each release starts with an opening and no replies. Posting to one cannot lengthen the other.
    const parallel = await thread(discussion, topics, 'The opening chapter');
    const foreign = await thread(editorial, [people.subject.id], 'The opening chapter');
    const chapter = await prepareChapter(editorial, primary.workId, 'First reading');
    const next = await prepareChapter(editorial, primary.workId, 'Second reading');
    const split = await prepareChapter(editorial, subject.id, 'First reading');
    const unrelated = await prepareChapter(editorial, subject.id, 'Second reading');
    await settleJourneyEffects();
    console.info('shared-subject-ready', 'four undisclosed drafts with authorized release targets');
    const first = await chapter.publish();
    await first.read();
    await first.save();
    await first.resume();
    const separateReading = await split.publish();
    await separateReading.read();
    await separateReading.save();
    await separateReading.resume();
    return { primary, other, article, parallel, foreign, discussion, first, next, unrelated, separateReading };
  }
  return { prepare, get, send, author };
}
