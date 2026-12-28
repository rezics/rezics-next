import type { AccessClient } from '../request/access.ts';
import { PARTITIONS, ROUTES, partitionOf, routeOf } from '../route/route.ts';

const maxPageSize = 100;
const firstId = '00000000-0000-0000-0000-000000000000';

export type KnowledgeCollaboratorLocator = Readonly<{
  route: number;
  documentId: string;
  revisionId: string;
}>;

/**
 * The caller supplies the source partition authority. Continue from the last
 * raw authored key so an owner-only page cannot hide later collaborator keys.
 */
export async function pageKnowledgeCollaboratorLocators(
  client: AccessClient,
  accountId: string,
  sourcePartition: number,
  after: KnowledgeCollaboratorLocator | null,
  limit = maxPageSize,
): Promise<Readonly<{ locators: readonly KnowledgeCollaboratorLocator[]; next: KnowledgeCollaboratorLocator | null }>> {
  if (routeOf(accountId) === null) throw new TypeError('Invalid Knowledge collaborator account');
  if (!Number.isInteger(sourcePartition) || sourcePartition < 0 || sourcePartition >= PARTITIONS)
    throw new RangeError('Invalid Knowledge source partition');
  if (!Number.isInteger(limit) || limit < 1 || limit > maxPageSize)
    throw new RangeError('Knowledge collaborator locator page exceeds its bound');
  if (
    after !== null &&
    (!Number.isInteger(after.route) ||
      routeOf(after.documentId) !== after.route ||
      routeOf(after.revisionId) !== after.route ||
      partitionOf(after.route) !== sourcePartition)
  )
    throw new TypeError('Invalid Knowledge collaborator locator cursor');

  const routesPerPartition = ROUTES / PARTITIONS;
  const firstRoute = sourcePartition * routesPerPartition;
  const { rows } = await client.query<KnowledgeCollaboratorLocator & { collaborator: boolean }>(
    `WITH page AS MATERIALIZED (
       SELECT route, document_id, revision_id
       FROM content.knowledge_revision
       WHERE author_account_id = $1 AND route >= $2 AND route < $3
         AND (route, document_id, revision_id) > ($4::integer, $5::uuid, $6::uuid)
       ORDER BY route, document_id, revision_id
       LIMIT $7
     )
     SELECT page.route, page.document_id AS "documentId", page.revision_id AS "revisionId",
       source.collaborator IS TRUE AS collaborator
     FROM page
     LEFT JOIN LATERAL (
       SELECT true AS collaborator
       FROM content.knowledge_document document
       JOIN content.knowledge_notebook notebook
         ON notebook.route = document.route AND notebook.notebook_id = document.notebook_id
       WHERE document.route = page.route AND document.document_id = page.document_id
         AND notebook.owner_account_id <> $1
       LIMIT 1
     ) source ON true
     ORDER BY page.route, page.document_id, page.revision_id`,
    [
      accountId,
      firstRoute,
      firstRoute + routesPerPartition,
      after?.route ?? firstRoute - 1,
      after?.documentId ?? firstId,
      after?.revisionId ?? firstId,
      limit,
    ],
  );

  const locators: KnowledgeCollaboratorLocator[] = [];
  let next: KnowledgeCollaboratorLocator | null = null;
  for (const { route, documentId, revisionId, collaborator } of rows) {
    next = { route, documentId, revisionId };
    if (collaborator) locators.push(next);
  }
  return { locators, next: rows.length === limit ? next : null };
}
