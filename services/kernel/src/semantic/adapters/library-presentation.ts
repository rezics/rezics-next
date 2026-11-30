import type { Pool } from 'pg';
import type { SubjectIdentityCapability, SubjectReferenceObservation } from '../../library/contract/index.ts';
import type { AuthoritativeTime } from '../../command/command.ts';
import { accessCheck, type Access, type AccessContext, type Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import type { IdentityMapping } from '../contract/index.ts';
import { SubjectRedirectError } from '../contract/subject-errors.ts';
import { subjectReadEligibility } from '../eligibility.ts';
import type { SummaryReaderDependencies } from '../summaries.ts';
import type {
  LibrarySemanticObservationCapability,
  LibrarySemanticSummaryContext,
} from '../../library/contract/semantic-observation.ts';
import type { WorkDimensions } from '../../library/contract/work-dimensions.ts';
import { accessCheckout, EMPTY_ACCESS_WORK, type AccessWorkAccounting } from '../../access/work.ts';
import { accessRoot } from '../../access/derived-access.ts';
import { withExactReadInverse } from '../../access/permission.ts';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import referenceRead from '../read-subject-reference.sql';

export type LibrarySubjectIdentityContext = Readonly<{
  pool: Pool;
  access: Access;
  actor: Actor;
  at?: AuthoritativeTime;
  context: AccessContext;
}>;

/** Uses the single Identity producer. Mapping never supplies authorization or native disclosure. */
export type LibrarySubjectReferenceResult = SubjectReferenceObservation & Readonly<{ work: WorkDimensions }>;
export type LibrarySubjectIdentityAdapter = SubjectIdentityCapability<
  LibrarySubjectIdentityContext,
  IdentityMapping,
  LibrarySubjectReferenceResult
>;

export function createLibrarySubjectIdentityAdapter(
  observations: LibrarySemanticObservationCapability,
): LibrarySubjectIdentityAdapter {
  return {
    redirected: (from, to) => new SubjectRedirectError(from, to),
    validId: (id) => routeOf(id) !== null,
    async readMappings(context, ids) {
      return (await observations.follow.readMappings(context.pool, ids)).value as readonly IdentityMapping[];
    },
    async prepareReference(context, id) {
      const route = routeOf(id)!;
      const check = await accessCheck(
        context.access,
        context.actor,
        'subject:read',
        {
          route,
          id,
          eligibility: subjectReadEligibility({ route, id }),
        },
        context.context,
      );
      return async () => {
        const result = await observations.follow.readSubjectReference({
          pool: context.pool,
          subjectId: id,
          check: (client) => check(client as Parameters<typeof check>[0], context.at),
        });
        return Object.freeze({ ...result.value, work: result.work }) as LibrarySubjectReferenceResult;
      };
    },
  };
}

/** One current Subject reference for a caller that already established the identity mapping. */
export async function readExactLibrarySubjectReference(
  { pool, access: suppliedAccess, actor, at, context }: LibrarySubjectIdentityContext & {
    at: AuthoritativeTime;
    context: AccessContext & { work: AccessWorkAccounting };
  },
  id: string,
): Promise<SubjectReferenceObservation> {
  const route = routeOf(id);
  if (route === null) return { state: 'absent' };
  const { work, deadline } = context;
  const access = accessRoot(suppliedAccess);
  if (!access.prepare) work.unavailable('Semantic exact Subject Access preparation');
  const check = await withExactReadInverse(() =>
    accessCheck(
      access,
      actor,
      'subject:read',
      { route, id, eligibility: subjectReadEligibility({ route, id }) },
      { ...context, time: at },
    ),
  );
  if (!check.work) work.unavailable('Semantic exact Subject Access decision');
  return accessCheckout(work, () =>
    withBoundedReadOnlyTransaction<SubjectReferenceObservation>(pool, deadline, async (client) => {
      // One Subject point and the latest redirect point. Both projected values are UUIDs.
      const source = await work.run(
        'semantic.subject-reference',
        { ...EMPTY_ACCESS_WORK, rows: 10, points: 2, bytes: 256, emptySeeks: 2 },
        () => nativeSourceQuery(client, referenceRead, { route, subject_id: id }),
      );
      if (!source || source.id !== id || !(await check(client, at))) return { state: 'absent' };
      return source.redirect ? { state: 'redirect', from: id, to: source.redirect } : { state: 'present' };
    }),
  );
}

/** One native bounded summary observation; all its Source, cover and disclosure fences survive composition. */
export async function observeLibrarySubjectSummaries(
  observations: LibrarySemanticObservationCapability,
  deps: SummaryReaderDependencies,
  ids: readonly string[],
) {
  return observations.follow.observeSubjects({
    context: deps as LibrarySemanticSummaryContext,
    ids,
  });
}

/** Original inputs retain the exact producer mapping including epoch, pending job and unavailable reason. */
export async function readLibraryIdentityMappings(
  observations: LibrarySemanticObservationCapability,
  pool: Pool,
  ids: readonly string[],
) {
  const result = await observations.follow.readMappings(pool, ids);
  return { ...result, value: result.value as readonly IdentityMapping[] };
}
