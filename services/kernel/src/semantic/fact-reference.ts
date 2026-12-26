import { citedFactSelection, citedProposalChanged, type SelectedFact } from '@rezics/composition';
import type { Pool } from 'pg';
import { accessCheck, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { publicContextEligibility } from './context.ts';
import {
  SubjectNotFoundError,
  SubjectProjectionPreparingError,
  SubjectRedirectError,
  SubjectSourceDisclosureChangedError,
} from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { readDisclosedCandidatePoint } from './disclosure.ts';
import { readAuthorizedSubjectIdentity, subjectReadEligibility } from './eligibility.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { withReadTransaction } from './read.ts';
import { readRevisionDetail } from './revision-detail.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { readSubject } from './subject.ts';
import { prepareSummaryDecisions, summaryAuthorization } from './summaries.ts';

/** Admit only the locator. Neither Knowledge nor a signed-in editor can lend the target authority. */
export async function publicFactReferenceVisible(
  deps: { pool: Pool; access: Access; routeKey: Uint8Array },
  target: SelectedFact,
  deadline: number,
): Promise<boolean> {
  const { pool, access, routeKey } = deps;
  const subject = target.subjectId;
  const route = routeOf(subject);
  if (route === null || routeOf(target.statementId) !== route) return false;
  const actor = { kind: 'anonymous' } as const;
  const prepare = (id: string) => {
    const resource = { id, route: routeOf(id)! };
    return accessCheck(
      access,
      actor,
      'subject:read',
      { ...resource, eligibility: subjectReadEligibility(resource) },
      { pool, deadline },
    );
  };
  const prepareSummaryBatch = () => prepareSummaryDecisions({ pool, access, actor, deadline });
  return withPublicStatementReader(async () => {
    try {
      const current = await readSubject(pool, subject, await prepare(subject), GLOBAL_SUBJECT_CONTEXT, routeKey, {
        anonymousDetail: true,
        prepareAuthorize: prepare,
        prepareSummaryBatch,
        authorize: summaryAuthorization(prepare, prepareSummaryBatch),
        deadline,
      });
      if (!current) return false;
      const selection = citedFactSelection(current.subject, target);
      if (selection === 'unavailable') return false;
      if (selection === 'absent') {
        // No scan or alternate lookup. Only the cited proposal can explain a missing row.
        const detail = await readRevisionDetail(pool, {
          subject,
          revision: target.revision,
          routeKey,
          authorize: await prepare(subject),
          authorizeRelated: prepare,
          authorizeContext: (id) => {
            const resource = { id, route: routeOf(id)! };
            return accessCheck(
              access,
              actor,
              'context:read',
              { ...resource, eligibility: publicContextEligibility(resource) },
              { pool, deadline },
            );
          },
        });
        if (detail.change.kind !== 'candidate' || !citedProposalChanged(target, detail.revision, detail.change))
          return false;
      }
      // A merged member can contribute a statement. Recheck the original holder and Source together.
      const authorize = await prepare(subject);
      return await withReadTransaction(
        pool,
        async (client) => {
          const holder = await readAuthorizedSubjectIdentity(pool, client, route, subject, authorize);
          if (!holder || holder.redirect || holder.revision !== current.subject.revision) return false;
          const point = await readDisclosedCandidatePoint(client, { subject, candidate: target.statementId });
          if (point?.address?.property !== target.property) return false;
          const entry = {
            route,
            subject_id: subject,
            slot_id: point.address.slot_id,
            candidate_id: target.statementId,
          };
          return (await withoutFencedEntries(client, routeKey, [entry], 4096)).length === 1;
        },
        deadline,
      );
    } catch (error) {
      if (
        error instanceof FencePending ||
        error instanceof SubjectNotFoundError ||
        error instanceof SubjectRedirectError ||
        error instanceof SubjectProjectionPreparingError ||
        error instanceof SubjectSourceDisclosureChangedError
      )
        return false;
      throw error;
    }
  });
}
