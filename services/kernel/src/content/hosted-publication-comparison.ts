import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readHostedReleaseCursor, RELEASE_COMPARISON, writeHostedReleaseCursor } from './hosted-release-cursor.ts';
import { discloseHostedBookTargetMetadata } from './hosted-book-revision-disclosure.ts';
import {
  pageHostedLanguageNamespaceBindings,
  readHostedLanguageNamespaceBinding,
} from './hosted-chapter-language-namespace.ts';
import { hostedCursorBinding } from './hosted-chapters-cursor.ts';
import { hostedTargetKey, prepareHostedTargetMetadata } from './hosted-chapters-disclosure.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedChapterTarget,
  type HostedDependencies,
  type OrderedHostedPlacement,
} from './hosted-chapters-model.ts';
import { selectHostedCatalogue } from './hosted-chapters-reads.ts';
import { readHostedChapterRanks } from './hosted-version-read-pages.ts';
import { rankVersionedOutlineSequenceNodes } from './versioned-outline-sequence.ts';
import type { HostedVersionPointValue } from './hosted-version-draft-write.ts';
import { HostedPublicationStagingConflictError } from './hosted-publication-staging-model.ts';
import { readHostedVersionReleaseCandidateSnapshot } from './hosted-version-release-candidate.ts';
import { resolveHostedVersionRevision } from './hosted-version-revision.ts';
import {
  createHostedVersionSequenceReadAccess,
  readHostedVersionOccurrences,
  readHostedVersionSnapshot,
} from './hosted-version-store.ts';
import type { HostedVersionSnapshot } from './hosted-version-model.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';

const LIMIT = 20;
const CHAPTER_WINDOW = 100;
type Chapter = Pick<
  Extract<OrderedHostedPlacement, { kind: 'chapter' }>,
  'occurrenceId' | 'title' | 'target' | 'bodyLanguages'
>;
type LanguageCursor = Readonly<{ firstVersion: string; language: string }>;
type Frontier = Readonly<{ side: 'selected' | 'previous'; ordinal: number; after: LanguageCursor | null }>;
type Source = Readonly<{ snapshot: HostedVersionSnapshot; state: 'sealed' | 'published' }>;
type Body = Readonly<{ target: HostedChapterTarget; title: string | null; isDefault: boolean }>;
type Delta = Readonly<{
  occurrenceId: string;
  language: string | null;
  before: Body | null;
  after: Body | null;
}>;

const defaultKey = (chapter: Chapter) => chapter.bodyLanguages?.defaultLanguage ?? null;
const canonical = (chapter: Chapter): Body => ({ target: chapter.target, title: chapter.title, isDefault: true });

async function readBody(
  client: AccessClient,
  source: Source | null,
  chapter: Chapter | null,
  language: string | null,
): Promise<Body | null> {
  if (!source || !chapter) return null;
  if (language === defaultKey(chapter)) return canonical(chapter);
  const namespace = chapter.bodyLanguages?.namespaceId;
  if (language === null || namespace === undefined) return null;
  const row = await readHostedLanguageNamespaceBinding(
    client,
    source.snapshot.catalogueId,
    namespace,
    chapter.occurrenceId,
    language,
    source.state,
  );
  return row?.target ? { title: row.title, target: row.target, isDefault: false } : null;
}

function sameBody(before: Body | null, after: Body): boolean {
  return (
    before !== null &&
    before.isDefault === after.isDefault &&
    before.title === after.title &&
    hostedTargetKey(before.target) === hostedTargetKey(after.target)
  );
}

/** The chapter root skips Parts at any depth. Verify membership in the other
 * snapshot in one batch, including when an occurrence is absent from that root. */
async function comparisonWindow(
  client: AccessClient,
  source: Source,
  counterpart: Source | null,
  ordinal: number,
  limit: number,
) {
  const { snapshot } = source;
  const remaining = snapshot.chapterCount - BigInt(ordinal);
  if (remaining <= 0n) return [];
  const window = await readHostedChapterRanks(
    { access: createHostedVersionSequenceReadAccess(client, snapshot, 'chapter'), rootId: snapshot.chapterRootId },
    BigInt(ordinal),
    Number(remaining > BigInt(limit) ? BigInt(limit) : remaining),
    snapshot.chapterCount,
  );
  const ids = window.map(({ nodeId }) => nodeId);
  const chapters = async (version: HostedVersionSnapshot, keys: string[]) => {
    const rows = await readHostedVersionOccurrences<HostedVersionPointValue>(client, version, keys);
    const result = new Map<string, Chapter>();
    for (const occurrenceId of keys) {
      const value = rows.get(occurrenceId)?.value;
      if (value?.kind !== 'chapter' || !value.target)
        throw new HostedPublicationStagingConflictError('Missing chapter at the selected rank');
      result.set(occurrenceId, { ...value, occurrenceId, target: value.target });
    }
    return result;
  };
  const current = await chapters(snapshot, ids);
  if (!counterpart) return ids.map((id) => ({ chapter: current.get(id)!, opposite: null }));
  const other = counterpart.snapshot;
  const ranks = await rankVersionedOutlineSequenceNodes(
    createHostedVersionSequenceReadAccess(client, other, 'chapter'),
    ids.map((nodeId) => ({ nodeId, rootId: other.chapterRootId })),
  );
  const opposite = await chapters(
    other,
    ids.filter((_, index) => ranks[index] !== null),
  );
  return ids.map((id) => ({ chapter: current.get(id)!, opposite: opposite.get(id) ?? null }));
}

/** Compare up to one bounded rank window. Only a proven equal pair with no
 * language selections can skip the detailed comparison and disclosure budget. */
async function deltaPage(client: AccessClient, selected: Source, previous: Source | null, start: Frontier) {
  const items: Delta[] = [];
  let next: Frontier = start;
  let examined = 0;
  let scanned = 0;
  while (scanned < CHAPTER_WINDOW && examined < LIMIT) {
    const { side }: Frontier = next;
    const source = side === 'selected' ? selected : previous;
    if (!source) throw new InvalidHostedCursorError();
    const counterpart = side === 'selected' ? previous : selected;
    const rows = await comparisonWindow(client, source, counterpart, next.ordinal, CHAPTER_WINDOW - scanned);
    scanned += rows.length;
    for (const { chapter, opposite } of rows) {
      const { ordinal, after }: Frontier = next;
      const { occurrenceId } = chapter;
      if (
        !after &&
        !chapter.bodyLanguages &&
        opposite &&
        !opposite.bodyLanguages &&
        sameBody(canonical(opposite), canonical(chapter))
      ) {
        next = { side, ordinal: ordinal + 1, after: null };
        continue;
      }
      if (examined >= LIMIT) break;
      next = { side, ordinal: ordinal + 1, after: null };
      if (after === null) examined++;
      const compare = async (language: string | null, body: Body) => {
        const other = await readBody(client, counterpart, opposite, language);
        if (side === 'selected' && !sameBody(other, body))
          items.push({ occurrenceId, language, before: other, after: body });
        if (side === 'previous' && other === null) items.push({ occurrenceId, language, before: body, after: null });
      };
      if (after === null) await compare(defaultKey(chapter), canonical(chapter));
      const namespace = chapter.bodyLanguages?.namespaceId;
      if (namespace === undefined) continue;
      const room = LIMIT - examined;
      const rows = await pageHostedLanguageNamespaceBindings(
        client,
        source.snapshot.catalogueId,
        namespace,
        occurrenceId,
        after,
        room + 1,
        source.state,
      );
      const window = rows.slice(0, room);
      for (const row of window) {
        if (row.language !== defaultKey(chapter) && row.target)
          await compare(row.language, { title: row.title, target: row.target, isDefault: false });
      }
      examined += window.length;
      if (rows.length > room) {
        const last = window.at(-1);
        next = {
          side,
          ordinal,
          after: last
            ? { firstVersion: last.firstVersion, language: last.language }
            : {
                firstVersion: '0',
                language: '',
              },
        };
        break;
      }
    }
    if (BigInt(next.ordinal) < source.snapshot.chapterCount) break;
    if (side === 'previous' || !previous?.snapshot.chapterCount) return { items, next: null };
    next = { side: 'previous', ordinal: 0, after: null };
  }
  return { items, next };
}

function cursorFrontier(keys: readonly unknown[]): Frontier {
  const [side, ordinal, firstVersion, language] = keys;
  if (
    keys.length !== 4 ||
    (side !== 'selected' && side !== 'previous') ||
    typeof ordinal !== 'number' ||
    !Number.isSafeInteger(ordinal) ||
    ordinal < 0 ||
    typeof firstVersion !== 'string' ||
    typeof language !== 'string'
  )
    throw new InvalidHostedCursorError();
  return { side, ordinal, after: firstVersion === '' ? null : { firstVersion, language } };
}

export async function readHostedPublicationComparison(
  deps: HostedDependencies,
  catalogueId: string,
  stageId: string,
  query: Readonly<{ candidateGenerationId: string; expectedPublicationId?: string; cursor?: string }>,
  context: ReadContext,
) {
  const route = routeOf(catalogueId);
  const { candidateGenerationId } = query;
  const expectedPublicationId = query.expectedPublicationId ?? null;
  if (
    route === null ||
    routeOf(stageId) !== route ||
    routeOf(candidateGenerationId) !== route ||
    (expectedPublicationId !== null && routeOf(expectedPublicationId) !== route)
  )
    throw new InvalidHostedStructureError('Invalid release comparison selector');
  const owner = await selectHostedCatalogue(deps, catalogueId, { kind: 'structure' }, context, true);
  const binding = hostedCursorBinding(catalogueId, {}, context, {
    mode: 'outline',
    occurrenceId: null,
    parentId: null,
    limit: LIMIT,
  });
  binding.operation = RELEASE_COMPARISON;
  binding.parameters = { ...binding.parameters, stageId, candidateGenerationId, expectedPublicationId };
  const now = deps.clock().getTime();
  const decoded = query.cursor === undefined ? null : readHostedReleaseCursor(deps.tokens, binding, query.cursor, now);
  if (decoded && decoded.epoch !== owner.epoch) throw new InvalidHostedCursorError();
  const start = decoded ? cursorFrontier(decoded.after) : ({ side: 'selected', ordinal: 0, after: null } as const);

  const requireCurrent = async (client: AccessClient) => {
    const row = (
      await client.query<{
        initiator_account_id: string;
        owner_epoch: string;
        current: boolean;
      }>(
        `SELECT s.initiator_account_id,s.owner_epoch::text,
         (s.status='sealed' AND s.expires_at>clock_timestamp()
          AND EXISTS (SELECT 1 FROM content.hosted_version_release_candidate candidate
            WHERE candidate.route=s.route AND candidate.catalogue_id=s.catalogue_id AND candidate.stage_id=s.stage_id
              AND candidate.status='sealed' AND candidate.generation_id=$6)
          AND s.expected_head_revision_id=c.head_revision_id AND s.expected_head_revision_id=$4
          AND s.expected_publication_id IS NOT DISTINCT FROM c.publication_id
          AND s.expected_publication_id IS NOT DISTINCT FROM $5::uuid) AS current
       FROM content.hosted_publication_staging s
       JOIN content.hosted_catalogue c USING (route,catalogue_id)
       WHERE s.route=$1 AND s.catalogue_id=$2 AND s.stage_id=$3`,
        [route, catalogueId, stageId, owner.view.revisionId, expectedPublicationId, candidateGenerationId],
      )
    ).rows[0];
    if (
      !row ||
      context.actor.kind !== 'account' ||
      row.initiator_account_id !== context.actor.accountId ||
      row.owner_epoch !== String(context.actor.authnEpoch)
    )
      throw new ContentNotFoundError();
    if (!row.current) throw new HostedPublicationStagingConflictError('The stage is stale or no longer sealed');
  };
  const page = await snapshot(deps, catalogueId, context, async (client) => {
    await requireCurrent(client);
    const candidate = await readHostedVersionReleaseCandidateSnapshot(client, context.actor, { catalogueId, stageId });
    if (!candidate?.checkpoint.sealed || candidate.checkpoint.generationId !== candidateGenerationId)
      throw new HostedPublicationStagingConflictError('The sealed candidate generation changed');
    const selected = { snapshot: candidate.snapshot, state: 'sealed' } as const;
    let previous: Source | null = null;
    if (expectedPublicationId !== null) {
      const version = await resolveHostedVersionRevision(client, catalogueId, expectedPublicationId);
      if (version.kind !== 'ordered' || version.revisionKind !== 'publication')
        throw new HostedPublicationStagingConflictError('The expected publication has no exact ordered snapshot');
      const prior = await readHostedVersionSnapshot(
        client,
        catalogueId,
        version.snapshot.generationId,
        version.snapshot.sequence,
      );
      if (!prior) throw new HostedPublicationStagingConflictError('The expected publication snapshot is unavailable');
      previous = { snapshot: prior, state: 'published' };
    }
    return deltaPage(client, selected, previous, start);
  });
  if (page.anchor.epoch !== owner.epoch) throw new HostedPublicationStagingConflictError();
  const anchors = [page.anchor];
  const items = [];
  for (const { occurrenceId, language, before, after } of page.value.items) {
    const disclosedBefore =
      before?.title != null && expectedPublicationId !== null
        ? await discloseHostedBookTargetMetadata(
            deps,
            before.target,
            {
              catalogueId,
              publicationId: expectedPublicationId,
              occurrenceId,
              sourceRevisionId: before.target.revisionId,
            },
            context,
            language,
            owner.consents,
          )
        : null;
    const disclosedAfter =
      after?.title != null ? await (await prepareHostedTargetMetadata(deps, after.target, context))?.final() : null;
    if ((before && !disclosedBefore) || (after && !disclosedAfter)) {
      items.push({ occurrenceId, language: null, change: 'unavailable' as const, before: null, after: null });
      continue;
    }
    if (disclosedBefore) anchors.push(disclosedBefore.anchor);
    if (disclosedAfter) anchors.push(disclosedAfter.anchor);
    items.push({
      occurrenceId,
      language,
      change: before === null ? ('added' as const) : after === null ? ('removed' as const) : ('replaced' as const),
      before: before as (Body & { title: string }) | null,
      after: after as (Body & { title: string }) | null,
    });
  }
  // A later row can outlive an earlier Post consent or manuscript. Close both sides of the
  // comparison with the stage and opening, without changing the opaque raw-page continuation.
  const targets: HostedChapterTarget[] = [];
  for (const { before, after } of items) {
    if (before) targets.push(before.target);
    if (after) targets.push(after.target);
  }
  const final = await owner.finishChapters(targets, requireCurrent);
  anchors.push(...final.anchors);
  const next = page.value.next;
  const nextCursor =
    next === null
      ? null
      : writeHostedReleaseCursor(deps.tokens, binding, {
          epoch: owner.epoch,
          after: [next.side, next.ordinal, next.after?.firstVersion ?? '', next.after?.language ?? ''],
          issuedAt: decoded?.issuedAt ?? now,
        });
  return {
    anchors,
    value: {
      catalogueId,
      stageId,
      candidateGenerationId,
      expectedPublicationId,
      sourceRevisionId: owner.view.revisionId,
      items: items.map((item) =>
        (item.before && !final.admits(item.before.target)) || (item.after && !final.admits(item.after.target))
          ? {
              occurrenceId: item.occurrenceId,
              language: null,
              change: 'unavailable' as const,
              before: null,
              after: null,
            }
          : item,
      ),
      nextCursor,
    },
  };
}
