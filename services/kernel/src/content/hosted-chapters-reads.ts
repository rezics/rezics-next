import { accessCheck } from './access-port.ts';
import type { AccessClient } from '../request/access.ts';
import { boundedReadWindow } from '../database/pool.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { routeOf } from '../route/route.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';
import { prepareManuscriptOpening, readManuscriptChapterSources } from './manuscript-disclosure.ts';
import { validateHostedTarget } from './hosted-target.ts';
import { RevisionPreconditionError } from './commands.ts';
import {
  discloseHostedTargetMetadata,
  hostedTargetKey,
  prepareHostedPostOpening,
  prepareHostedTarget,
  prepareHostedTargetMetadata,
} from './hosted-chapters-disclosure.ts';
import {
  closeHostedPostConsents,
  discloseHostedBookTargetMetadata,
  prepareHostedBookTargetMetadata,
  readHostedBookTarget,
  type HostedPostConsents,
} from './hosted-book-revision-disclosure.ts';
import type { RevisionDisclosureMembership } from './revision-disclosure.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { readHostedDraftPointSnapshot, snapshotForDescriptor } from './hosted-version-draft-write.ts';
import type { HostedPointSelectionReads } from './hosted-publication-point-selection.ts';
import { collectHostedPartPath } from './hosted-part-path.ts';
import { measurePartPath, partTrial } from './hosted-part-trial.ts';
import { resolveHostedVersionRevision } from './hosted-version-revision.ts';
import { readHostedVersionSnapshot } from './hosted-version-store.ts';
import type { HostedVersionSnapshot } from './hosted-version-model.ts';
import {
  pageVersionedHostedPlacements,
  readVersionedHostedPartPath,
  readVersionedHostedPlacement,
} from './hosted-chapters-version-reads.ts';
import {
  selectHostedChapterBody,
  hostedLanguageQuery,
  type HostedBodyLanguageQuery,
} from './hosted-chapter-languages.ts';
import { hostedCursorBinding, readHostedCursor, writeHostedCursor } from './hosted-chapters-cursor.ts';
import {
  HOSTED_PAGE_LIMIT,
  InvalidHostedStructureError,
  InvalidHostedCursorError,
  type HostedChapterTarget,
  type HostedDependencies,
  type HostedReadSelection,
  type HostedChildrenInput,
  type HostedNavigationInput,
  type HostedRevisionView,
  type HostedOccurrenceView,
  type OrderedHostedPlacement,
  type HostedPageView,
  type HostedResolutionView,
} from './hosted-chapters-model.ts';

function identity(catalogueId: string, revisionId?: string): number {
  const route = routeOf(catalogueId);
  if (route === null || (revisionId !== undefined && routeOf(revisionId) !== route))
    throw new InvalidHostedStructureError('Invalid catalogue selector');
  return route;
}

type HostedCatalogueReadSelection = HostedReadSelection & HostedBodyLanguageQuery & Readonly<{
  includeTitle?: '1';
  ifReleaseId?: string;
  occurrenceId?: string;
}>;

export function selectHostedCatalogue(
  deps: HostedDependencies,
  catalogueId: string,
  selection: HostedReadSelection,
  context: ReadContext,
  requireRevise = false,
) {
  return prepareCatalogue(deps, catalogueId, selection, context, requireRevise ? 'revise' : 'read');
}

async function prepareCatalogue(
  deps: HostedDependencies,
  catalogueId: string,
  selection: HostedReadSelection,
  context: ReadContext,
  purpose: 'read' | 'revise' | 'description' | { occurrenceId: string },
  requireCurrentPublication = false,
) {
  const route = identity(catalogueId, selection.revisionId);
  if (selection.kind !== undefined && selection.kind !== 'structure' && selection.kind !== 'publication')
    throw new InvalidHostedStructureError('Invalid revision kind');
  const initial = await snapshot(deps, catalogueId, context, (client) => hostedCatalogue(client, catalogueId));
  if (!initial.value) throw new ContentNotFoundError();
  const catalogue = initial.value;
  const post =
    catalogue.thread_id === null
      ? null
      : await prepareHostedPostOpening(deps, catalogueId, catalogue.thread_id, context);
  if (post && post.anchor.epoch !== initial.anchor.epoch) throw new ContentNotFoundError();
  const revisionId =
    selection.revisionId ?? (selection.kind === 'structure' ? catalogue.head_revision_id : catalogue.publication_id);
  if (!revisionId) throw new ContentNotFoundError();
  const published = post?.value.visibility === 'published';
  const selected = await snapshot(deps, catalogueId, context, async (client) => {
    const revision = await resolveHostedVersionRevision(client, catalogueId, revisionId);
    if (revision.kind !== 'ordered' || (selection.kind && selection.kind !== revision.revisionKind))
      throw new ContentNotFoundError();
    const view: HostedRevisionView = {
      catalogueId,
      revisionId,
      kind: revision.revisionKind,
      sourceRevisionId: revision.sourceRevisionId,
    };
    // A published Post is already disclosed. Select its immutable release and exact point together.
    // Drafts and non-public Posts still require the separate authority round before a placement probe.
    if (!published || view.kind !== 'publication' || typeof purpose === 'string') return { view };
    if (routeOf(purpose.occurrenceId) !== route) throw new InvalidHostedStructureError('Invalid occurrence');
    const { generationId, generationKind, sequence } = revision.snapshot;
    const versioned = await snapshotForDescriptor(client, catalogueId, generationId, generationKind, sequence);
    const point = await readVersionedHostedPlacement(client, versioned, purpose.occurrenceId);
    if (!point) throw new ContentNotFoundError();
    return { view, point };
  });
  if (selected.anchor.epoch !== initial.anchor.epoch) throw new ContentNotFoundError();
  const { view, point } = selected.value;
  const privateRead = purpose === 'revise' || view.kind === 'structure';
  const opening = post ?? (await prepareManuscriptOpening(deps, catalogueId, context, privateRead));
  if (!post && opening.anchor.epoch !== initial.anchor.epoch) throw new ContentNotFoundError();
  const revise =
    post && privateRead
      ? await accessCheck(
          deps.access,
          context.actor,
          'post:revise',
          { route, id: catalogueId },
          { pool: deps.pool, deadline: context.deadline },
        )
      : null;
  const finish = async (verify?: (client: AccessClient) => Promise<void>) => {
    let publicationChanged = false;
    const result = await opening.current(async (client) => {
      if (revise && !(await revise(client))) throw new ContentNotFoundError();
      const row = await hostedCatalogue(client, catalogueId);
      if (!row || row.thread_id !== catalogue.thread_id) throw new ContentNotFoundError();
      if (requireCurrentPublication && row.publication_id !== revisionId) {
        if (!row.publication_id) throw new ContentNotFoundError();
        publicationChanged = true;
      }
      await verify?.(client);
    });
    if (!result.value || result.anchor.epoch !== initial.anchor.epoch) throw new ContentNotFoundError();
    // Report a changed public head only after the retained opening still admits this viewer.
    if (publicationChanged) throw new RevisionPreconditionError();
    return { anchor: result.anchor, opening: result.value };
  };
  const consents: HostedPostConsents = new Map();
  // Consent can be revoked or a manuscript erased while the opening stays public.
  // Only narrow the already admitted results, in the same snapshot as the final opening check.
  const finishChapters = async (
    targets: readonly HostedChapterTarget[],
    verify?: (client: AccessClient) => Promise<void>,
  ) => {
    const manuscripts = targets.filter((target) => 'documentId' in target);
    const current = new Set<string>();
    let posts: Awaited<ReturnType<typeof closeHostedPostConsents>>;
    const { anchor } = await finish(async (client) => {
      await verify?.(client);
      posts = await closeHostedPostConsents(client, catalogueId, consents);
      if (!manuscripts.length) return;
      const authorId = opening.value?.authorId;
      if (post || !authorId) throw new ContentNotFoundError();
      const sources = await readManuscriptChapterSources(
        client,
        catalogueId,
        manuscripts,
        authorId,
        view.kind === 'structure',
      );
      for (const key of sources.keys()) current.add(key);
    });
    return {
      anchors: [...posts!.anchors, anchor],
      admits: (target: HostedChapterTarget) =>
        'postId' in target ? !posts.withheld.has(target) : current.has(hostedTargetKey(target)),
    };
  };
  const finishOccurrences = async (items: readonly HostedOccurrenceView[]) => {
    const final = await finishChapters(
      items.flatMap((item) => (item.availability === 'available' && item.kind === 'chapter' ? [item.target] : [])),
    );
    return {
      anchors: final.anchors,
      items: items.map((item) =>
        item.availability === 'available' && item.kind === 'chapter' && !final.admits(item.target)
          ? unavailable(item)
          : item,
      ),
    };
  };
  // A public Post description has no page work after revision selection. Its caller
  // closes the retained opening immediately, before taking the title or anchor.
  const description = purpose === 'description' && published && view.kind === 'publication';
  if (!point && !description) await finish();
  return {
    route,
    epoch: initial.anchor.epoch,
    view,
    finish,
    consents,
    finishChapters,
    finishOccurrences,
    point: point && { value: point, anchor: selected.anchor },
  };
}

async function selectResolutionPoint(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection,
  context: ReadContext,
) {
  const selected = await prepareCatalogue(deps, catalogueId, selection, context, { occurrenceId });
  return pointAtSelection(deps, catalogueId, occurrenceId, context, selected);
}

async function pointAtSelection(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  context: ReadContext,
  selected: Awaited<ReturnType<typeof prepareCatalogue>>,
) {
  const found =
    selected.point ?? (await placementAt(deps, catalogueId, selected.view.revisionId, occurrenceId, context));
  if (!found.value || found.anchor.epoch !== selected.epoch) throw new ContentNotFoundError();
  return { selected, placement: found.value, anchor: found.anchor };
}

type Slot = Pick<OrderedHostedPlacement, 'occurrenceId' | 'parentId' | 'position' | 'kind'>;

function slot(placement: Slot) {
  return {
    occurrenceId: placement.occurrenceId,
    parentId: placement.parentId,
    position: placement.position,
    kind: placement.kind,
  };
}
function available(placement: OrderedHostedPlacement & { selectedLanguage?: string | null }): HostedOccurrenceView {
  return placement.kind === 'chapter'
    ? {
        ...slot(placement),
        kind: 'chapter',
        availability: 'available',
        title: placement.title,
        target: placement.target,
        ...(placement.selectedLanguage != null ? { selectedLanguage: placement.selectedLanguage } : {}),
      }
    : { ...slot(placement), kind: 'part', availability: 'available', title: placement.title, target: null };
}
function unavailable(placement: Slot): HostedOccurrenceView {
  return { ...slot(placement), availability: 'unavailable' };
}

export async function readHostedCatalogue(
  deps: HostedDependencies,
  catalogueId: string,
  selection: HostedCatalogueReadSelection,
  context: ReadContext,
  releaseAuthor?: string,
) {
  const { ifReleaseId, occurrenceId } = selection;
  if (ifReleaseId !== undefined) identity(catalogueId, ifReleaseId);
  if (
    ifReleaseId !== undefined &&
    (selection.kind !== 'publication' || selection.revisionId !== undefined || selection.includeTitle !== '1' ||
      releaseAuthor !== undefined || !occurrenceId || !hostedLanguageQuery(selection).exact)
  )
    throw new InvalidHostedStructureError('A chapter entry requires the current title and one exact target');
  const selected = await prepareCatalogue(
    deps,
    catalogueId,
    selection,
    context,
    selection.kind === 'publication' && releaseAuthor === undefined ? 'description' : 'read',
    selection.revisionId === undefined && selection.kind !== 'structure',
  );
  const stampRequested =
    context.actor.kind === 'anonymous' &&
    releaseAuthor !== undefined &&
    routeOf(releaseAuthor) !== null &&
    selection.includeTitle === '1' &&
    selected.view.kind === 'publication';
  let releasedAt: string | undefined;
  const final = await selected.finish(
    stampRequested
      ? async (client) => {
          const stamp = await client.query<{ released_at: string }>(
            `SELECT to_char(r.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS released_at
             FROM content.hosted_catalogue c
             JOIN content.hosted_structure_revision r
               ON (r.route,r.catalogue_id,r.revision_id)=(c.route,c.catalogue_id,c.publication_id)
             JOIN content.hosted_version_revision v
               ON (v.route,v.catalogue_id,v.revision_id)=(r.route,r.catalogue_id,r.revision_id)
             JOIN content.hosted_tree_snapshot_version s
               ON (s.route,s.catalogue_id,s.generation_id,s.sequence)=(v.route,v.catalogue_id,v.generation_id,v.sequence)
             WHERE (c.route,c.catalogue_id,c.publication_id)=($1,$2,$3)
               AND r.kind='publication' AND v.revision_kind='publication'
               AND v.generation_kind='candidate' AND s.placement_count>0`,
            [selected.route, catalogueId, selected.view.revisionId],
          );
          releasedAt = stamp.rows[0]?.released_at;
        }
      : undefined,
  );
  const title =
    selection.includeTitle === '1' &&
    selected.view.kind === 'publication' &&
    final.opening.visibility === 'published' &&
    (!('documentKind' in final.opening) || final.opening.documentKind === 'opening')
      ? final.opening.title
      : null;
  const currentReleaseAt = title !== null && final.opening.authorId === releaseAuthor ? releasedAt : undefined;
  // Close the current description before probing a pinned occurrence. If the
  // head differs, return only the ordinary title and leave historical admission
  // to its independent reads. Never look up the occurrence on the other release.
  let entry: HostedOccurrenceView | undefined;
  const anchors = [final.anchor];
  if (ifReleaseId === selected.view.revisionId && occurrenceId !== undefined) {
    const point = await pointAtSelection(deps, catalogueId, occurrenceId, context, selected);
    const admitted = await metadataAtPoint(deps, catalogueId, occurrenceId, selection, context, point);
    entry = admitted.value.occurrence;
    anchors.push(...admitted.anchors);
  }
  return {
    value: { ...selected.view, ...(title === null ? {} : { title }), ...(entry && { entry }) },
    anchors,
    ...(title !== null && !('documentKind' in final.opening) ? { openingRevisionId: final.opening.revisionId } : {}),
    ...(currentReleaseAt ? { currentReleaseAt } : {}),
  };
}

async function placementAt(
  deps: HostedDependencies,
  catalogueId: string,
  revisionId: string,
  occurrenceId: string,
  context: ReadContext,
) {
  if (routeOf(occurrenceId) !== routeOf(catalogueId)) throw new InvalidHostedStructureError('Invalid occurrence');
  return snapshot(deps, catalogueId, context, async (client) => {
    const versioned = await readHostedDraftPointSnapshot(client, catalogueId, revisionId);
    if (!versioned) throw new ContentNotFoundError();
    return readVersionedHostedPlacement(client, versioned, occurrenceId);
  });
}

/**
 * Read the inclusive Part path of an exact retained release. The owner selects
 * the catalogue once, reads all placements in one ordered snapshot, and closes
 * against its original native catalogue disclosure before returning the path.
 */
export async function readHostedPublicationPartPath(
  deps: HostedDependencies,
  catalogueId: string,
  revisionId: string,
  firstPartId: string,
  context: ReadContext,
) {
  if (!revisionId) throw new InvalidHostedStructureError('Exact publication revision is required');
  const selected = await selectHostedCatalogue(deps, catalogueId, { kind: 'publication', revisionId }, context);
  const checkRoute = (id: string) => {
    if (routeOf(id) !== selected.route) throw new InvalidHostedStructureError('Invalid occurrence');
  };
  checkRoute(firstPartId);
  const trial = partTrial.getStore();
  const found = await snapshot(deps, catalogueId, context, async (client) => {
    const versioned = await readHostedDraftPointSnapshot(client, catalogueId, selected.view.revisionId);
    if (!versioned) throw new ContentNotFoundError();
    const scalar = (source: AccessClient) => collectHostedPartPath(firstPartId, (id) => {
      checkRoute(id);
      return readVersionedHostedPlacement(source, versioned, id);
    });
    if (!trial) return scalar(client);
    return measurePartPath(trial, client, (metered) => trial.arm === 'batch'
      ? readVersionedHostedPartPath(metered, versioned, firstPartId, checkRoute)
      : scalar(metered));
  });
  if (found.anchor.epoch !== selected.epoch || found.value.state === 'not-found') throw new ContentNotFoundError();
  const final = await selected.finish();
  if (trial && found.value.state === 'available') trial.closed++;
  return { value: { ...selected.view, ...found.value }, anchors: [found.anchor, final.anchor] };
}

/** Shared catalogue/occurrence admission for language metadata and body resolution. */
export async function readHostedOccurrenceSelection(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection,
  context: ReadContext,
) {
  const selected = await selectHostedCatalogue(deps, catalogueId, selection, context);
  const found = await placementAt(deps, catalogueId, selected.view.revisionId, occurrenceId, context);
  if (!found.value || found.anchor.epoch !== selected.epoch) throw new ContentNotFoundError();
  return { selected, placement: found.value, anchor: found.anchor };
}

/** Snapshot-bound readers for one publication point command. Each lookup names
 * only its expected immutable version and requested occurrence; compatibility
 * manifests are deliberately not expanded into an ordered candidate here. */
export function hostedPublicationPointSelectionReads(
  deps: HostedDependencies,
  catalogueId: string,
  context: ReadContext,
): HostedPointSelectionReads {
  const snapshots = new Map<string, Promise<HostedVersionSnapshot>>();
  const version = (revisionId: string, kind: 'structure' | 'publication') => {
    const key = `${kind}:${revisionId}`;
    let found = snapshots.get(key);
    if (!found) {
      found = snapshot(deps, catalogueId, context, async (client) => {
        const resolved = await resolveHostedVersionRevision(client, catalogueId, revisionId);
        if (resolved.kind === 'compatibility') throw new RevisionPreconditionError();
        if (resolved.kind === 'missing' || resolved.revisionKind !== kind) throw new ContentNotFoundError();
        const selected = await readHostedVersionSnapshot(
          client,
          catalogueId,
          resolved.snapshot.generationId,
          resolved.snapshot.sequence,
        );
        if (!selected) throw new ContentNotFoundError();
        return selected;
      }).then((result) => result.value);
      snapshots.set(key, found);
    }
    return found;
  };
  const point = async (revisionId: string, occurrenceId: string, kind: 'structure' | 'publication') => {
    const selected = await version(revisionId, kind);
    return (
      await snapshot(deps, catalogueId, context, (client) =>
        readVersionedHostedPlacement(client, selected, occurrenceId),
      )
    ).value;
  };
  return {
    draftPoint: (revisionId, occurrenceId) => point(revisionId, occurrenceId, 'structure'),
    publicationPoint: (publicationId, occurrenceId) => point(publicationId, occurrenceId, 'publication'),
  };
}

export async function resolveHostedOccurrence(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection & HostedBodyLanguageQuery,
  context: ReadContext,
) {
  const point = await selectResolutionPoint(deps, catalogueId, occurrenceId, selection, context);
  return resolveAtPoint(deps, catalogueId, occurrenceId, selection, context, point);
}

async function resolveAtPoint(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedBodyLanguageQuery,
  context: ReadContext,
  { selected, placement: point, anchor }: Awaited<ReturnType<typeof selectResolutionPoint>>,
) {
  let placement: OrderedHostedPlacement & { selectedLanguage?: string | null } = point;
  const anchors: AnchoredPosition[] = [anchor];
  if (placement.kind === 'chapter') {
    const body = await selectHostedChapterBody(deps, selected.view, placement, selection, context);
    if (!body) {
      anchors.push((await selected.finish()).anchor);
      return {
        value: { ...selected.view, occurrence: unavailable(placement), document: null } as HostedResolutionView,
        anchors,
      };
    }
    validateHostedTarget(body.target, catalogueId);
    placement = body;
  }
  let occurrence = available(placement);
  let document: HostedResolutionView['document'] = null;
  if (placement.kind === 'chapter') {
    const membership: RevisionDisclosureMembership | null =
      selected.view.kind === 'publication'
        ? {
            catalogueId,
            publicationId: selected.view.revisionId,
            occurrenceId,
            sourceRevisionId: placement.target.revisionId,
          }
        : null;
    const target = membership
      ? await readHostedBookTarget(
          deps,
          placement.target,
          membership,
          context,
          placement.selectedLanguage,
          selected.consents,
        )
      : await (async () => {
          const guard = await prepareHostedTarget(deps, placement.target, context);
          return (await guard?.final()) ?? null;
        })();
    if (!target?.canonicalBytes) occurrence = unavailable(placement);
    else {
      anchors.push(target.anchor);
      document = {
        encoding: 'base64',
        canonicalBytes: target.canonicalBytes,
        sha256: placement.target.sha256,
        authorId: target.authorId,
        licence: target.licence,
        ...(membership && 'documentId' in placement.target && 'subjectIds' in target && target.subjectIds !== undefined
          ? { subjectIds: target.subjectIds }
          : {}),
      };
    }
  }
  const final = await selected.finishOccurrences([occurrence]);
  anchors.push(...final.anchors);
  occurrence = final.items[0]!;
  const value: HostedResolutionView = {
    ...selected.view,
    occurrence,
    document: occurrence.availability === 'available' ? document : null,
  };
  return { value, anchors };
}

/** Read a new current description inside the exact body request. Use the
 * retained opening again only in this request, including the final consent
 * check. Neither the route's expectation nor the preceding title grants access. */
async function resolveCurrentBody(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection & HostedBodyLanguageQuery,
  context: ReadContext,
  structure: string,
) {
  const { revisionId } = selection;
  if (selection.kind !== 'publication' || !revisionId || !hostedLanguageQuery(selection).exact)
    throw new InvalidHostedStructureError('A current body requires a pinned publication and one exact target');
  identity(catalogueId, revisionId);
  identity(catalogueId, structure);
  let selected: Awaited<ReturnType<typeof prepareCatalogue>>;
  let opening: AnchoredPosition;
  try {
    selected = await prepareCatalogue(deps, catalogueId, { kind: 'publication' }, context, 'description', true);
    opening = (await selected.finish()).anchor;
    if (selected.view.revisionId !== revisionId || selected.view.sourceRevisionId !== structure)
      throw new RevisionPreconditionError();
  } catch (error) {
    // The independent frozen admission retains failure precedence. No target
    // or body is requested on a rejected, withdrawn or replaced head.
    await readHostedCatalogue(deps, catalogueId, { kind: 'publication', revisionId }, context);
    throw error;
  }
  const point = await pointAtSelection(deps, catalogueId, occurrenceId, context, selected);
  const exact = await resolveAtPoint(deps, catalogueId, occurrenceId, selection, context, point);
  return {
    value: { ...exact.value, currentStructureRevisionId: selected.view.sourceRevisionId! },
    anchors: [opening, ...exact.anchors],
  };
}

/** Explicit body-address endpoint adds the actual selected language without changing ordinary resolution. */
export async function resolveHostedOccurrenceBody(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection & HostedBodyLanguageQuery & Readonly<{ currentStructureRevisionId?: string }>,
  context: ReadContext,
) {
  const result = selection.currentStructureRevisionId === undefined
    ? await resolveHostedOccurrence(deps, catalogueId, occurrenceId, selection, context)
    : await resolveCurrentBody(deps, catalogueId, occurrenceId, selection, context, selection.currentStructureRevisionId);
  const occurrence = result.value.occurrence;
  return {
    ...result,
    value: {
      ...result.value,
      selectedLanguage:
        occurrence.availability === 'available' && occurrence.kind === 'chapter'
          ? (occurrence.selectedLanguage ?? null)
          : null,
    },
  };
}

/** Resolve the same historical occurrence and current Access as exact opening,
 * but disclose target metadata without selecting or serializing chapter bytes. */
export async function resolveHostedOccurrenceMetadata(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection & HostedBodyLanguageQuery,
  context: ReadContext,
) {
  const point = await selectResolutionPoint(deps, catalogueId, occurrenceId, selection, context);
  return metadataAtPoint(deps, catalogueId, occurrenceId, selection, context, point);
}

async function metadataAtPoint(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedBodyLanguageQuery,
  context: ReadContext,
  { selected, placement: point, anchor }: Awaited<ReturnType<typeof selectResolutionPoint>>,
) {
  let placement: OrderedHostedPlacement & { selectedLanguage?: string | null } = point;
  const anchors: AnchoredPosition[] = [anchor];
  if (placement.kind === 'chapter') {
    const body = await selectHostedChapterBody(deps, selected.view, placement, selection, context);
    if (!body) {
      anchors.push((await selected.finish()).anchor);
      return { value: { ...selected.view, occurrence: unavailable(placement) }, anchors };
    }
    validateHostedTarget(body.target, catalogueId);
    placement = body;
  }
  let occurrence = available(placement);
  if (placement.kind === 'chapter') {
    const disclosed =
      selected.view.kind === 'publication'
        ? await discloseHostedBookTargetMetadata(
            deps,
            placement.target,
            {
              catalogueId,
              publicationId: selected.view.revisionId,
              occurrenceId,
              sourceRevisionId: placement.target.revisionId,
            },
            context,
            placement.selectedLanguage,
            selected.consents,
          )
        : await discloseHostedTargetMetadata(deps, placement.target, context);
    if (!disclosed) occurrence = unavailable(placement);
    else anchors.push(disclosed.anchor);
  }
  const final = await selected.finishOccurrences([occurrence]);
  anchors.push(...final.anchors);
  occurrence = final.items[0]!;
  return {
    value: { ...selected.view, occurrence },
    anchors,
    ...(occurrence.availability === 'available' && placement.kind === 'chapter' && placement.chapterRole !== undefined
      ? { chapterRole: placement.chapterRole }
      : {}),
  };
}

export function listHostedChildren(
  deps: HostedDependencies,
  catalogueId: string,
  input: HostedChildrenInput,
  context: ReadContext,
) {
  return page(deps, catalogueId, input, context, {
    mode: 'children',
    parentId: input.parentId ?? null,
    occurrenceId: null,
  });
}

/** Author outline pages every placement in immutable preorder, including empty
 * parts. Keep sibling positions intact so a consumer can reconstruct the tree. */
export function listHostedAuthorOutline(
  deps: HostedDependencies,
  catalogueId: string,
  input: Omit<HostedChildrenInput, 'parentId'>,
  context: ReadContext,
) {
  if (context.actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return page(deps, catalogueId, input, context, {
    mode: 'outline',
    parentId: null,
    occurrenceId: null,
  });
}

export function navigateHostedChapters(
  deps: HostedDependencies,
  catalogueId: string,
  input: HostedNavigationInput,
  context: ReadContext,
) {
  if (input.direction !== 'previous' && input.direction !== 'next') throw new InvalidHostedStructureError();
  return page(deps, catalogueId, input, context, {
    mode: input.direction,
    parentId: null,
    occurrenceId: input.occurrenceId,
  });
}

async function page(
  deps: HostedDependencies,
  catalogueId: string,
  input: HostedChildrenInput | HostedNavigationInput,
  context: ReadContext,
  query: { mode: 'children' | 'previous' | 'next' | 'outline'; parentId: string | null; occurrenceId: string | null },
) {
  hostedLanguageQuery(input);
  const route = identity(catalogueId, input.revisionId);
  if (
    (query.parentId !== null && routeOf(query.parentId) !== route) ||
    (query.occurrenceId !== null && routeOf(query.occurrenceId) !== route)
  )
    throw new InvalidHostedStructureError();
  const limit = input.limit ?? HOSTED_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PAGE_LIMIT) throw new InvalidHostedStructureError();
  const binding = hostedCursorBinding(catalogueId, input, context, { ...query, limit });
  const cursor = readHostedCursor(deps, binding, catalogueId, input.cursor);
  if (cursor && input.revisionId !== undefined && cursor.revisionId !== input.revisionId)
    throw new InvalidHostedCursorError();
  const selected = await selectHostedCatalogue(
    deps,
    catalogueId,
    cursor ? { ...input, revisionId: cursor.revisionId } : input,
    context,
    query.mode === 'outline',
  );
  if (cursor && cursor.epoch !== selected.epoch) throw new InvalidHostedCursorError();
  const issuedAt = cursor?.issuedAt ?? deps.clock().getTime();
  const mapped = await snapshot(deps, catalogueId, context, async (client) => {
    const versioned = await readHostedDraftPointSnapshot(client, catalogueId, selected.view.revisionId);
    if (!versioned) return null;
    return pageVersionedHostedPlacements(client, versioned, {
      mode: query.mode,
      parentId: query.parentId,
      occurrenceId: query.occurrenceId,
      cursorAfter: cursor?.after ?? null,
      limit,
    });
  });
  if (mapped.anchor.epoch !== selected.epoch) throw new ContentNotFoundError();
  if (mapped.value) {
    if (
      cursor &&
      (cursor.origin !== mapped.value.origin ||
        (query.mode === 'previous' ? cursor.after >= mapped.value.origin : cursor.after <= mapped.value.origin))
    )
      throw new InvalidHostedCursorError();
    const disclosed = await disclosePage(
      deps,
      catalogueId,
      selected.view,
      mapped.value.placements,
      context,
      [mapped.anchor],
      input,
      selected.consents,
    );
    const lastAfter = mapped.value.lastAfter;
    const nextCursor =
      mapped.value.hasMore && lastAfter !== null
        ? writeHostedCursor(deps, binding, {
            revisionId: selected.view.revisionId,
            after: lastAfter,
            origin: mapped.value.origin,
            issuedAt,
            epoch: selected.epoch,
          })
        : null;
    const final = await selected.finishOccurrences(disclosed.items);
    disclosed.anchors.push(...final.anchors);
    const value: HostedPageView = { ...selected.view, items: final.items, nextCursor };
    return { value, anchors: disclosed.anchors };
  }
  throw new ContentNotFoundError();
}

const HOSTED_PAGE_DISCLOSURE_CONCURRENCY = 4;

type HostedChapterPlacement = Extract<OrderedHostedPlacement, { kind: 'chapter' }> & {
  selectedLanguage?: string | null;
};
type HostedPageTargetGuard = Readonly<{
  final(): Promise<Readonly<{ anchor: AnchoredPosition }> | null>;
}>;

/** Prepare and close a page's target observations while keeping the I/O
 * strategy injectable for focused bounded-work tests. Ordinary targets share
 * one observation by full identity; private fallback remains occurrence-bound. */
export async function discloseHostedPageTargets(
  placements: readonly OrderedHostedPlacement[],
  prepareOrdinary: (target: HostedChapterPlacement['target']) => Promise<HostedPageTargetGuard | null>,
  prepareScoped?: (placement: HostedChapterPlacement) => Promise<HostedPageTargetGuard | null>,
): Promise<ReadonlyMap<string, AnchoredPosition | null>> {
  const targetGroups = new Map<string, HostedChapterPlacement['target']>();
  for (const placement of placements) {
    if (placement.kind === 'chapter') targetGroups.set(hostedTargetKey(placement.target), placement.target);
  }
  const ordinary = new Map(
    await boundedReadWindow(
      [...targetGroups],
      HOSTED_PAGE_DISCLOSURE_CONCURRENCY,
      async ([key, target]) => [key, await prepareOrdinary(target)] as const,
    ),
  );

  const scopedPlacements = prepareScoped
    ? placements.filter(
        (placement): placement is HostedChapterPlacement =>
          placement.kind === 'chapter' && ordinary.get(hostedTargetKey(placement.target)) == null,
      )
    : [];
  const scoped = new Map(
    await boundedReadWindow(
      scopedPlacements,
      HOSTED_PAGE_DISCLOSURE_CONCURRENCY,
      async (placement) => [placement.occurrenceId, await prepareScoped!(placement)] as const,
    ),
  );

  const finalEntries: Array<
    | Readonly<{ kind: 'ordinary'; identity: string; guard: HostedPageTargetGuard }>
    | Readonly<{ kind: 'scoped'; identity: string; guard: HostedPageTargetGuard }>
  > = [];
  for (const [identity, guard] of ordinary) {
    if (guard) finalEntries.push({ kind: 'ordinary', identity, guard });
  }
  for (const [identity, guard] of scoped) {
    if (guard) finalEntries.push({ kind: 'scoped', identity, guard });
  }
  const finalized = await boundedReadWindow(finalEntries, HOSTED_PAGE_DISCLOSURE_CONCURRENCY, async ({ guard }) =>
    guard.final(),
  );
  const ordinaryAnchors = new Map<string, AnchoredPosition | null>();
  const scopedAnchors = new Map<string, AnchoredPosition | null>();
  finalEntries.forEach(({ kind, identity }, index) => {
    const anchor = finalized[index]?.anchor ?? null;
    (kind === 'ordinary' ? ordinaryAnchors : scopedAnchors).set(identity, anchor);
  });

  return new Map(
    placements.flatMap((placement) => {
      if (placement.kind !== 'chapter') return [];
      const key = hostedTargetKey(placement.target);
      const anchor = ordinary.get(key)
        ? (ordinaryAnchors.get(key) ?? null)
        : (scopedAnchors.get(placement.occurrenceId) ?? null);
      return [[placement.occurrenceId, anchor] as const];
    }),
  );
}

async function disclosePage(
  deps: HostedDependencies,
  catalogueId: string,
  view: HostedRevisionView,
  placements: readonly OrderedHostedPlacement[],
  context: ReadContext,
  initial: AnchoredPosition[],
  languageQuery: HostedBodyLanguageQuery,
  consents: HostedPostConsents,
) {
  const choices = await boundedReadWindow(placements, HOSTED_PAGE_DISCLOSURE_CONCURRENCY, async (placement) => {
    if (placement.kind !== 'chapter') return placement;
    const selected = (await selectHostedChapterBody(deps, view, placement, languageQuery, context)) ?? placement;
    validateHostedTarget(selected.target, catalogueId);
    return selected;
  });
  const targetAnchors = await discloseHostedPageTargets(
    choices,
    async (target) => {
      if ('documentId' in target && view.kind === 'publication') return null;
      return prepareHostedTargetMetadata(deps, target, context);
    },
    view.kind === 'publication'
      ? (placement) =>
          prepareHostedBookTargetMetadata(
            deps,
            placement.target,
            {
              catalogueId,
              publicationId: view.revisionId,
              occurrenceId: placement.occurrenceId,
              sourceRevisionId: placement.target.revisionId,
            },
            context,
            placement.selectedLanguage,
            consents,
          )
      : undefined,
  );
  const anchors = [...initial];
  const items = choices.map((placement) => {
    if (placement.kind === 'part') return available(placement);
    const targetAnchor = targetAnchors.get(placement.occurrenceId) ?? null;
    if (!targetAnchor) return unavailable(placement);
    anchors.push(targetAnchor);
    return available(placement);
  });
  return { items, anchors };
}
