import { requireAccessDeadline } from '../access/unavailable.ts';
import { readRealm, type RealmView } from '../community/realm.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from './access-port.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { SubjectRedirectError } from '../semantic/merges.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { readSubjectReference } from '../semantic/references.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { loadRelated } from '../semantic/related-subject-read.ts';
import { chooseLabel } from '../semantic/language.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError, type ContentReadDependencies } from './reads.ts';

export type SubjectThreadContext = Readonly<{
  subject: Readonly<{
    id: string;
    label: Readonly<{ value: string; language: string }> | null;
    source: Readonly<{ partition: number; epoch: number; position: string }>;
  }>;
  place:
    | Readonly<{ kind: 'global'; id: string }>
    | Readonly<{ kind: 'realm'; id: string; title: string; headRevisionId: string }>;
  kind: 'discussion' | 'review';
}>;

/** Current list identity only. It conveys no creation or command authority. */
export async function prepareSubjectThreadContext(
  deps: ContentReadDependencies,
  subjectId: string,
  placeId: string,
  kind: SubjectThreadContext['kind'],
  context: ReadContext,
): Promise<Readonly<{ initial: SubjectThreadContext; finish(): Promise<SubjectThreadContext> }>> {
  const route = routeOf(subjectId);
  if (route === null || routeOf(placeId) === null) throw new ContentNotFoundError();
  requireAccessDeadline(context.deadline);
  // Selection and confirmation each need their own fresh Subject evidence.
  // The page may outlive an Access preparation while its cards are composed.
  async function subject(): Promise<SubjectThreadContext['subject']> {
    const check = await accessCheck(
      deps.access,
      context.actor,
      'subject:read',
      { route: route!, id: subjectId, eligibility: subjectReadEligibility({ route: route!, id: subjectId }) },
      { pool: deps.pool, deadline: context.deadline },
    );
    try {
      return await withReadTransaction(
        deps.pool,
        async (client) => {
          const reference = await readSubjectReference(deps.pool, subjectId, check, context.deadline);
          if (!reference || reference.id !== subjectId) throw new ContentNotFoundError();
          // Read the label on the exact authorized Subject snapshot, with the
          // same partition, redirect and visibility fences as edition labels.
          const home = await partitionReadClient(client, reference.component.partition);
          const current = (await loadRelated(home, [subjectId])).get(subjectId);
          if (!current || current.redirect !== null || current.visibility !== 'visible')
            throw new ContentNotFoundError();
          return {
            id: reference.id,
            label: chooseLabel(current.labels, []),
            source: {
              partition: reference.component.partition,
              epoch: reference.component.epoch,
              position: reference.component.position.toString(),
            },
          };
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
  const originalSubject = await subject();
  // No Subject connection survives this foreign-home call.
  const originalPlace = await place();
  const initial: SubjectThreadContext = {
    subject: originalSubject,
    place: originalPlace
      ? {
          kind: 'realm',
          id: originalPlace.realmId,
          title: originalPlace.title,
          headRevisionId: originalPlace.headRevisionId,
        }
      : { kind: 'global', id: GLOBAL_CONTEXT },
    kind,
  };
  return {
    initial,
    async finish() {
      const currentPlace = await place();
      const currentSubject = await subject();
      // Compare the actual observations, including the native Subject component
      // and Realm head, rather than equating sources because their IDs match.
      if (
        JSON.stringify(currentSubject) !== JSON.stringify(originalSubject) ||
        JSON.stringify(currentPlace) !== JSON.stringify(originalPlace)
      )
        throw new ProblemError('dependency_unavailable');
      requireAccessDeadline(context.deadline);
      return {
        subject: currentSubject,
        place: currentPlace
          ? {
              kind: 'realm',
              id: currentPlace.realmId,
              title: currentPlace.title,
              headRevisionId: currentPlace.headRevisionId,
            }
          : { kind: 'global', id: GLOBAL_CONTEXT },
        kind,
      };
    },
  };
}
