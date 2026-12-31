import { requireAccessDeadline } from '../access/unavailable.ts';
import { readRealm } from '../community/realm-read.ts';
import type { RealmView } from '../community/realm.ts';
import type { AccessClient } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from './access-port.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { SubjectRedirectError } from '../semantic/merges.ts';
import { currentReadSnapshot, withReadTransaction } from '../semantic/read.ts';
import { readSubjectReference, readSubjectReferenceVersion } from '../semantic/references.ts';
import { partitionReadClientObservation } from '../database/read-snapshot.ts';
import { loadRelated, loadRelatedLabelChoice, type RelatedState } from '../semantic/related-subject-read.ts';
import { chooseLabel } from '@rezics/definitions/language';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { PAGE_LIMIT, SCAN_FACTOR, readCandidateRange, type EmptyDiscussionRange } from './subject-thread-range.ts';
import { ContentNotFoundError, type ContentReadDependencies } from './reads.ts';

export type SubjectThreadReadContext = ReadContext & { readonly languages?: readonly string[] };

export type SubjectThreadContext = Readonly<{
  subject: Readonly<{
    id: string;
    label: Readonly<{ value: string; language: string }> | null;
    source: Readonly<{ partition: number; epoch: number; position: string }>;
  }>;
  place:
    | Readonly<{ kind: 'global'; id: string }>
    | Readonly<{
        kind: 'realm';
        id: string;
        title: string;
        headRevisionId: string;
        visibility: 'public' | 'protected';
      }>;
  kind: 'discussion' | 'review';
}>;

export function subjectThreadPlace(realm: RealmView | null): SubjectThreadContext['place'] {
  if (!realm) return { kind: 'global', id: GLOBAL_CONTEXT };
  if (realm.visibility !== 'public' && realm.visibility !== 'protected')
    throw new ProblemError('dependency_unavailable');
  return {
    kind: 'realm',
    id: realm.realmId,
    title: realm.title,
    headRevisionId: realm.headRevisionId,
    visibility: realm.visibility,
  };
}

type SubjectObservation = Readonly<{
  subject: SubjectThreadContext['subject'];
  securityRevision: string;
  home: AnchoredPosition['partition'];
}>;
type ConfirmedContext = Readonly<{ context: SubjectThreadContext; confirmed: AnchoredPosition | null }>;
type EmptyCheck = Readonly<{ selection: EmptyDiscussionRange; before: SubjectObservation }>;

function sameActiveHome(before: SubjectObservation, anchor: AnchoredPosition, after: SubjectObservation) {
  const first = before.home;
  const last = after.home;
  return (
    [before, after].every(
      ({ subject: { source }, home }) =>
        source.partition === home.partitionNo && source.epoch === home.epoch && source.position === home.position.toString(),
    ) &&
    [first, anchor.partition, last].every(
      (p) =>
        p.partitionNo === first.partitionNo &&
        p.epoch === first.epoch &&
        p.node === first.node &&
        p.writeState === 'active' &&
        p.movedTo === null,
    ) &&
    anchor.epoch === anchor.partition.epoch &&
    anchor.position === anchor.partition.position &&
    first.position <= anchor.position &&
    anchor.position <= last.position
  );
}

/** Reuse the final authorized Subject snapshot. No cursor, second checkout or disclosure of new keys. */
async function confirmEmptyDiscussion(
  client: AccessClient,
  route: number,
  { before, selection: { subjectId, rawLimit, anchor } }: EmptyCheck,
  after: SubjectObservation,
  deadline: number,
): Promise<AnchoredPosition> {
  if (
    subjectId !== before.subject.id ||
    subjectId !== after.subject.id ||
    JSON.stringify(before.subject.label) !== JSON.stringify(after.subject.label) ||
    !after.securityRevision ||
    before.securityRevision !== after.securityRevision ||
    !Number.isInteger(rawLimit) ||
    rawLimit < SCAN_FACTOR ||
    rawLimit > PAGE_LIMIT * SCAN_FACTOR ||
    rawLimit % SCAN_FACTOR !== 0 ||
    after.home.position <= before.home.position ||
    !sameActiveHome(before, anchor, after)
  )
    throw new ProblemError('dependency_unavailable');
  requireAccessDeadline(deadline);
  const range = { place: GLOBAL_CONTEXT, kind: 'discussion' } as const;
  const rows = await readCandidateRange(client, route, subjectId, range, null, rawLimit);
  if (rows.length) throw new ProblemError('dependency_unavailable');
  return { partition: after.home, epoch: after.home.epoch, position: after.home.position };
}

/** Current list identity only. It conveys no creation or command authority. */
export async function prepareSubjectThreadContext(
  deps: ContentReadDependencies,
  subjectId: string,
  placeId: string,
  kind: SubjectThreadContext['kind'],
  context: ReadContext,
  displayLanguages?: readonly string[],
  requiredType?: string,
): Promise<
  Readonly<{
    initial: SubjectThreadContext;
    finish(): Promise<SubjectThreadContext>;
    finishEmptyDiscussion(empty: EmptyDiscussionRange): Promise<ConfirmedContext>;
  }>
> {
  const route = routeOf(subjectId);
  if (route === null || routeOf(placeId) === null) throw new ContentNotFoundError();
  requireAccessDeadline(context.deadline);
  // Both observations use the same request preferences. Authority-only readers
  // omit them and need no original-language lookup.
  const languages = displayLanguages?.slice();
  // Selection and confirmation each need their own fresh Subject evidence.
  // The page may outlive an Access preparation while its cards are composed.
  async function subject(empty?: EmptyCheck): Promise<SubjectObservation & { confirmed: AnchoredPosition | null }> {
    const check = await accessCheck(
      deps.access,
      context.actor,
      'subject:read',
      { route: route!, id: subjectId, eligibility: subjectReadEligibility({ route: route!, id: subjectId }) },
      { pool: deps.pool, deadline: context.deadline },
    );
    const inherited = empty && currentReadSnapshot(deps.pool);
    try {
      return await withReadTransaction(
        deps.pool,
        async (client) => {
          const reference = await readSubjectReference(deps.pool, subjectId, check, context.deadline);
          if (!reference || reference.id !== subjectId) throw new ContentNotFoundError();
          // Read the label on the exact authorized Subject snapshot, with the
          // same partition, redirect and visibility fences as edition labels.
          const { client: home, partition } = await partitionReadClientObservation(client, reference.component.partition);
          if (requiredType && (await readSubjectReferenceVersion(home, subjectId))?.acceptingType !== requiredType)
            throw new ContentNotFoundError();
          const current: (RelatedState & { original?: string | null }) | undefined = languages
            ? await loadRelatedLabelChoice(home, subjectId)
            : (await loadRelated(home, [subjectId])).get(subjectId);
          if (!current || current.redirect !== null || current.visibility !== 'visible')
            throw new ContentNotFoundError();
          const value = {
            id: reference.id,
            label: chooseLabel(current.labels, languages ?? [], current.original),
            source: {
              partition: reference.component.partition,
              epoch: reference.component.epoch,
              position: reference.component.position.toString(),
            },
          };
          const observed = { subject: value, securityRevision: current.security_revision, home: partition };
          let confirmed: AnchoredPosition | null = null;
          if (
            empty &&
            (partition.position !== empty.before.home.position ||
              empty.selection.anchor.position !== partition.position ||
              empty.selection.anchor.epoch !== partition.epoch ||
              observed.securityRevision !== empty.before.securityRevision)
          ) {
            if (inherited || placeId !== GLOBAL_CONTEXT || kind !== 'discussion')
              throw new ProblemError('dependency_unavailable');
            confirmed = await confirmEmptyDiscussion(home, route!, empty, observed, context.deadline);
          }
          return { ...observed, confirmed };
        },
        context.deadline,
        // Only combine setup on an unmetered lease. The two observations still own separate snapshots.
        { batchTransactionSetup: true },
      );
    } catch (error) {
      // The original selection is never silently rewritten to a merge target.
      if (error instanceof SubjectRedirectError) throw new ContentNotFoundError();
      throw error;
    }
  }
  async function place(): Promise<RealmView | null> {
    requireAccessDeadline(context.deadline);
    if (placeId === GLOBAL_CONTEXT) return null;
    const realm = await readRealm(deps, context.actor, placeId, { deadline: context.deadline });
    if (!realm) throw new ContentNotFoundError();
    return realm;
  }
  const original = await subject();
  // No Subject connection survives this foreign-home call.
  const originalPlace = await place();
  const initial: SubjectThreadContext = {
    subject: original.subject,
    place: subjectThreadPlace(originalPlace),
    kind,
  };
  async function finish(empty?: EmptyDiscussionRange): Promise<ConfirmedContext> {
    const currentPlace = await place();
    const current = await subject(empty && { selection: empty, before: original });
    if (
      (!current.confirmed && JSON.stringify(current.subject) !== JSON.stringify(original.subject)) ||
      JSON.stringify(currentPlace) !== JSON.stringify(originalPlace)
    )
      throw new ProblemError('dependency_unavailable');
    requireAccessDeadline(context.deadline);
    return {
      context: {
        subject: current.subject,
        place: subjectThreadPlace(currentPlace),
        kind,
      },
      confirmed: current.confirmed,
    };
  }
  return {
    initial,
    async finish() {
      return (await finish()).context;
    },
    finishEmptyDiscussion: finish,
  };
}
