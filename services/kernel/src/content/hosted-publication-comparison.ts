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
import { readHostedSequenceRanks } from './hosted-version-read-pages.ts';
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
const OUTLINE_WINDOW = 100;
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

type Place = Readonly<{
  occurrenceId: string;
  kind: 'part' | 'chapter';
  ordinal: number;
  title: string;
  parentId: string | null;
  parentTitle: string | null;
  chapter: Chapter | null;
}>;
type OrderChange = Readonly<{ occurrenceId: string; before: Place | null; after: Place | null }>;

/** A temporal row alone does not prove membership. Match ranks in both sealed trees before reading labels. */
async function comparisonWindow(
  client: AccessClient,
  source: Source,
  counterpart: Source | null,
  ordinal: number,
  limit: number,
) {
  const { snapshot } = source;
  const remaining = snapshot.placementCount - BigInt(ordinal);
  if (remaining <= 0n) return [];
  const window = await readHostedSequenceRanks(
    { access: createHostedVersionSequenceReadAccess(client, snapshot, 'preorder'), rootId: snapshot.preorderRootId },
    BigInt(ordinal),
    Number(remaining > BigInt(limit) ? BigInt(limit) : remaining),
    snapshot.placementCount,
  );
  const ids = window.map(({ nodeId }) => nodeId);
  const places = async (version: HostedVersionSnapshot, ranks: readonly (bigint | null)[]) => {
    const keys = ids.filter((_, index) => ranks[index] != null);
    const rows = await readHostedVersionOccurrences<HostedVersionPointValue>(client, version, keys);
    const parents = await readHostedVersionOccurrences<HostedVersionPointValue>(
      client,
      version,
      [...rows.values()].flatMap((row) => (row.parentOccurrenceId ? [row.parentOccurrenceId] : [])),
    );
    const result = new Map<string, Place>();
    for (const [index, occurrenceId] of ids.entries()) {
      const rank = ranks[index];
      if (rank == null) continue;
      const row = rows.get(occurrenceId);
      if (!row || rank < 0n || rank >= BigInt(Number.MAX_SAFE_INTEGER))
        throw new HostedPublicationStagingConflictError('Missing placement at the selected rank');
      const { value, parentOccurrenceId: parentId } = row;
      const parent = parentId ? parents.get(parentId)?.value : null;
      if ((parentId && parent?.kind !== 'part') || (value.kind === 'chapter') !== !!value.target)
        throw new HostedPublicationStagingConflictError('Invalid placement in the selected outline');
      result.set(occurrenceId, {
        occurrenceId,
        kind: value.kind,
        ordinal: Number(rank),
        title: value.title,
        parentId,
        parentTitle: parent?.title ?? null,
        chapter: value.target ? { ...value, occurrenceId, target: value.target } : null,
      });
    }
    return result;
  };
  const current = await places(
    snapshot,
    window.map(({ rank }) => rank),
  );
  if (!counterpart) return ids.map((id) => ({ place: current.get(id)!, oppositePlace: null }));
  const other = counterpart.snapshot;
  const ranks = await rankVersionedOutlineSequenceNodes(
    createHostedVersionSequenceReadAccess(client, other, 'preorder'),
    ids.map((nodeId) => ({ nodeId, rootId: other.preorderRootId })),
  );
  const opposite = await places(other, ranks);
  return ids.map((id) => ({ place: current.get(id)!, oppositePlace: opposite.get(id) ?? null }));
}

/** A language continuation resumes within a placement. Report its order once, at the default body. */
async function deltaPage(client: AccessClient, selected: Source, previous: Source | null, start: Frontier) {
  const items: Delta[] = [];
  const outline: OrderChange[] = [];
  let next: Frontier = start;
  let examined = 0;
  let scanned = 0;
  while (scanned < OUTLINE_WINDOW && examined < LIMIT) {
    const { side }: Frontier = next;
    const source = side === 'selected' ? selected : previous;
    if (!source) throw new InvalidHostedCursorError();
    const counterpart = side === 'selected' ? previous : selected;
    const rows = await comparisonWindow(client, source, counterpart, next.ordinal, OUTLINE_WINDOW - scanned);
    scanned += rows.length;
    for (const { place, oppositePlace } of rows) {
      const { ordinal, after }: Frontier = next;
      const { occurrenceId, chapter } = place;
      const opposite = oppositePlace?.chapter ?? null;
      const changedOrder =
        !after &&
        (!oppositePlace ||
          (side === 'selected' &&
            (place.ordinal !== oppositePlace.ordinal ||
              place.parentId !== oppositePlace.parentId ||
              place.kind !== oppositePlace.kind ||
              (place.kind === 'part' && place.title !== oppositePlace.title))));
      const same =
        !after &&
        !chapter?.bodyLanguages &&
        !opposite?.bodyLanguages &&
        (!chapter || (!!opposite && sameBody(canonical(opposite), canonical(chapter))));
      if (!changedOrder && same) {
        next = { side, ordinal: ordinal + 1, after: null };
        continue;
      }
      if (examined >= LIMIT) break;
      next = { side, ordinal: ordinal + 1, after: null };
      if (after === null) examined++;
      if (changedOrder)
        outline.push({
          occurrenceId,
          before: side === 'selected' ? oppositePlace : place,
          after: side === 'selected' ? place : null,
        });
      if (!chapter || same) continue;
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
    if (BigInt(next.ordinal) < source.snapshot.placementCount) break;
    if (side === 'previous' || !previous?.snapshot.placementCount) return { items, outline, next: null };
    next = { side: 'previous', ordinal: 0, after: null };
  }
  return { items, outline, next };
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
  binding.parameters = {
    ...binding.parameters,
    order: 'preorder',
    stageId,
    candidateGenerationId,
    expectedPublicationId,
  };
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
  const targets = new Map<string, HostedChapterTarget>();
  const observations = new Map<string, boolean>();
  async function observe(occurrenceId: string, language: string | null, body: Body | null, previous: boolean) {
    if (!body) return true;
    if (body.title == null) return false;
    const targetKey = hostedTargetKey(body.target);
    const key = JSON.stringify([occurrenceId, language, previous, targetKey]);
    if (observations.has(key)) return observations.get(key)!;
    const disclosed = previous
      ? expectedPublicationId !== null &&
        (await discloseHostedBookTargetMetadata(
          deps,
          body.target,
          { catalogueId, publicationId: expectedPublicationId, occurrenceId, sourceRevisionId: body.target.revisionId },
          context,
          language,
          owner.consents,
        ))
      : await (await prepareHostedTargetMetadata(deps, body.target, context))?.final();
    observations.set(key, !!disclosed);
    if (!disclosed) return false;
    targets.set(targetKey, body.target);
    anchors.push(disclosed.anchor);
    return true;
  }
  for (const { occurrenceId, language, before, after } of page.value.items) {
    if (
      !(await observe(occurrenceId, language, before, true)) ||
      !(await observe(occurrenceId, language, after, false))
    ) {
      items.push({ occurrenceId, language: null, change: 'unavailable' as const, before: null, after: null });
      continue;
    }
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
  const withheld = new Set<string>();
  for (const { occurrenceId, before, after } of page.value.outline) {
    for (const place of [before, after]) {
      const chapter = place?.chapter;
      if (chapter && !(await observe(occurrenceId, defaultKey(chapter), canonical(chapter), place === before)))
        withheld.add(occurrenceId);
    }
  }
  const final = await owner.finishChapters([...targets.values()], requireCurrent);
  const position = (place: Place | null) => {
    if (!place) return null;
    const { kind, ordinal, title, parentId, parentTitle } = place;
    return { kind, ordinal, title, parentId, parentTitle };
  };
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
      outline: page.value.outline.map(({ occurrenceId, before, after }) => {
        const unavailable =
          withheld.has(occurrenceId) || [before, after].some((p) => p?.chapter && !final.admits(p.chapter.target));
        return {
          occurrenceId,
          unavailable,
          before: unavailable ? null : position(before),
          after: unavailable ? null : position(after),
        };
      }),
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
