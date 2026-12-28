import type { Pool } from 'pg';
import { accessCheck, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  earlierBookListing,
  type FirstBookListing,
  bookPublicationStates,
  selectBookLifecycle,
  type BookPublicationScheme,
} from './book-lifecycle.ts';
import { SubjectNotFoundError, SubjectRedirectError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { subjectReadEligibility } from './eligibility.ts';
import {
  readIdentitySubjectScope,
  readIdentitySubjectScopePage,
  type IdentitySubjectScopeFrontier,
} from './identity-subject-directory.ts';
import { withReadTransaction } from './read.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { readSubject } from './subject.ts';
import { prepareSummaryDecisions, summaryAuthorization } from './summaries.ts';
import readListing from './book-first-listing.sql';

type Dependencies = { pool: Pool; access: Access; deadline: number };
const actor = { kind: 'anonymous' } as const;

export type { FirstBookListing } from './book-lifecycle.ts';

/** Read the entire released identity group in one snapshot, retaining only the earliest admission.
 * An incomplete or withheld group cannot manufacture a newer first listing. */
export async function readFirstBookListing(deps: Dependencies, work: string): Promise<FirstBookListing | null> {
  if (routeOf(work) === null) return null;
  const decide = await prepareSummaryDecisions({ ...deps, actor });
  return withReadTransaction(
    deps.pool,
    async (client) => {
      if (!(await decide(client, [work])).get(work)) return null;
      const scope = await readIdentitySubjectScope(client, work);
      if (scope.state !== 'ready' || scope.terminal !== work) return null;
      let frontier: IdentitySubjectScopeFrontier | null = null;
      let first: FirstBookListing | null = null;
      let count = 0;
      do {
        const page = await readIdentitySubjectScopePage(client, work, scope, frontier);
        if (page.state !== 'ready') return null;
        const ids = [...page.visibleOriginals];
        const aliases = ids.filter((id) => id !== work);
        if (aliases.length) {
          const allowed = await decide(client, aliases);
          if (aliases.some((id) => !allowed.get(id))) return null;
        }
        const rows = await readListing.run(client, { ids, routes: ids.map((id) => routeOf(id)!) });
        for (const row of rows) {
          if (!row.original || !row.transaction_id || !row.listed_at) return null;
          count++;
          first = earlierBookListing(first, {
            work,
            original: row.original,
            transactionId: row.transaction_id,
            listedAt: row.listed_at,
          });
        }
        frontier = page.next;
      } while (frontier);
      return count === scope.count ? first : null;
    },
    deps.deadline,
  );
}

/** Internal owner read. Consumers still owe catalogue scope and current observation checks. */
export async function readBookLifecycle(
  deps: Dependencies & { routeKey: Uint8Array },
  work: string,
  bindings: BookPublicationScheme,
) {
  const prepare = (id: string) => {
    const resource = { id, route: routeOf(id)! };
    return accessCheck(
      deps.access,
      actor,
      'subject:read',
      { ...resource, eligibility: subjectReadEligibility(resource) },
      { pool: deps.pool, deadline: deps.deadline },
    );
  };
  const prepareSummaryBatch = () => prepareSummaryDecisions({ ...deps, actor });
  const authorize = summaryAuthorization(prepare, prepareSummaryBatch);
  async function read(id: string) {
    if (routeOf(id) === null) return null;
    try {
      const result = await withPublicStatementReader(async () =>
        readSubject(deps.pool, id, await prepare(id), GLOBAL_SUBJECT_CONTEXT, deps.routeKey, {
          prepareAuthorize: prepare,
          prepareSummaryBatch,
          authorize,
          deadline: deps.deadline,
        }),
      );
      return result?.subject ?? null;
    } catch (error) {
      if (error instanceof SubjectRedirectError || error instanceof SubjectNotFoundError) return null;
      throw error;
    }
  }
  const item = await read(work);
  if (item?.type !== 'schema:Book') return null;
  const vocabulary = new Map<string, typeof item>();
  const targets = new Set(
    ['wdt:P7937', 'schema:creativeWorkStatus'].flatMap((property) =>
      (item.statements[property] ?? []).flatMap((row) =>
        row.rank !== 'deprecated' && row.value.type === 'value' ? [row.value.content] : [],
      ),
    ),
  );
  if (targets.has(bindings.serialized)) {
    const members = [
      bindings.serialized,
      ...bookPublicationStates.map((key) => bindings[key]).filter((id) => targets.has(id)),
    ];
    for (const id of [bindings.scheme, ...members]) {
      const concept = await read(id);
      if (concept) vocabulary.set(id, concept);
    }
  }
  return selectBookLifecycle(item, bindings, vocabulary);
}
