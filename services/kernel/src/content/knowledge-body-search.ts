import type { DocumentNode } from '@rezics/document';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { pg } from '../database/pg-fragment.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { accessCheck } from './access-port.ts';
import { MAX_DOCUMENT_BYTES, readCanonicalBody } from './document.ts';
import {
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgeReadContext,
} from './knowledge-model.ts';
import { KnowledgeIdSchema as uuid, KnowledgePageQuerySchema } from './knowledge-schemas.ts';
import { knowledgeNotebookSelection } from './knowledge-store.ts';
import { snapshot } from './reads.ts';

const windowSize = 64;
const hitLimit = 12;
export function knowledgeBodySchemas() {
  return memoizedValue(knowledgeBodySchemas, buildKnowledgeBodySchemas);
}

function buildKnowledgeBodySchemas() {
  const closed = { additionalProperties: false };
  const phrase = t.String({ minLength: 1, maxLength: 256 });
  const KnowledgeBodyQuery = t.Object({ q: phrase, cursor: KnowledgePageQuerySchema.properties.cursor }, closed);
  const KnowledgeBodyPage = t.Object(
    {
      notebookId: uuid,
      structureRevisionId: uuid,
      examined: t.Integer({ minimum: 0, maximum: windowSize }),
      items: t.Array(
        t.Object(
          {
            documentId: uuid,
            revisionId: uuid,
            title: t.String({ minLength: 1, maxLength: 512 }),
            before: t.String({ maxLength: 49 }),
            text: phrase,
            after: t.String({ maxLength: 61 }),
          },
          closed,
        ),
        { maxItems: hitLimit },
      ),
      next: t.Union([t.String(), t.Null()]),
    },
    closed,
  );
  return { KnowledgeBodyQuery, KnowledgeBodyPage };
}

type Candidate = {
  document_id: string;
  revision_id: string | null;
  title: string | null;
  canonical_bytes: Buffer | null;
  body_sha256: Buffer | null;
  omitted: boolean;
};

// Seek raw IDs before testing ancestry. Size the current immutable heads without detoasting them.
// The lookahead and over-budget suffix carry no body and never advance the cursor.
function candidates(route: number, notebookId: string, last?: string) {
  const seek = last ? pg`AND d.document_id > ${last}::uuid` : pg``;
  return pg`
    WITH keys AS MATERIALIZED (
      SELECT d.route,d.document_id,d.head_revision_id,d.account_erased
      FROM content.knowledge_document d
      WHERE d.route=${route} AND d.notebook_id=${notebookId}::uuid ${seek}
      ORDER BY d.document_id LIMIT ${windowSize + 1}
    ), sized AS MATERIALIZED (
      SELECT k.route,k.document_id,r.revision_id,
             row_number() OVER w > ${windowSize} OR
             sum(coalesce(octet_length(r.canonical_bytes),0)) OVER w > ${MAX_DOCUMENT_BYTES} AS omitted
      FROM keys k
      LEFT JOIN content.knowledge_revision r ON r.route=k.route AND r.document_id=k.document_id
        AND r.revision_id=k.head_revision_id AND NOT k.account_erased
        AND content.knowledge_document_eligible(k.route,k.document_id)
      WINDOW w AS (ORDER BY k.document_id ROWS UNBOUNDED PRECEDING)
    )
    SELECT s.document_id,s.omitted,r.revision_id,r.title,r.canonical_bytes,r.body_sha256
    FROM sized s LEFT JOIN content.knowledge_revision r ON NOT s.omitted AND r.route=s.route
      AND r.document_id=s.document_id AND r.revision_id=s.revision_id
    ORDER BY s.document_id`.compile();
}

type Excerpt = { before: string; text: string; after: string };

// Match the editor's literal runs. Marks can split a word. A hard break, atom or block ends the run.
function firstExcerpt(node: DocumentNode, literal: RegExp): Excerpt | undefined {
  let run = '';
  const match = () => {
    const found = literal.exec(run);
    if (!found) return;
    const { index } = found;
    const end = index + found[0].length;
    return {
      before: index > 48 ? '…' + run.slice(index - 48, index).replace(/^[\uDC00-\uDFFF]/, '') : run.slice(0, index),
      text: found[0],
      after: run.length > end + 60 ? run.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '') + '…' : run.slice(end),
    };
  };
  for (const child of node.content ?? []) {
    if (child.type === 'text') run += child.text;
    else {
      const hit = (run && match()) || firstExcerpt(child, literal);
      if (hit) return hit;
      run = '';
    }
  }
  return run ? match() : undefined;
}

export async function searchKnowledgeBodies(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  input: { q: string; cursor?: string },
  context: KnowledgeReadContext,
) {
  const { actor, deadline } = context;
  const route = routeOf(notebookId);
  if (route === null || actor.kind !== 'account' || actor.accountId !== accountId || routeOf(accountId) !== route)
    throw new KnowledgeNotFoundError();
  const q = input.q.trim();
  if (!q || q.length > 256 || /[\p{Cc}\p{Cs}]/u.test(q)) throw new KnowledgeInvalidInputError();
  const binding = {
    operation: 'knowledge_notebook.search',
    parameters: {
      accountId,
      notebookId,
      q,
      clientId: actor.clientId,
      requestedBy: actor.requestedBy,
      authnEpoch: actor.authnEpoch,
      scopes: JSON.stringify([...actor.scopes].sort()),
    },
  };
  const cursor =
    input.cursor === undefined ? null : decodeCursor(deps.tokens, binding, input.cursor, deps.clock().getTime());
  if (cursor && !cursor.ok) {
    if (cursor.reason === 'expired') throw new KnowledgeStaleCursorError();
    throw new KnowledgeInvalidCursorError();
  }
  const [structure, last] = cursor?.after ?? [];
  if (cursor && (cursor.after.length !== 2 || typeof last !== 'string' || routeOf(last) !== route))
    throw new KnowledgeInvalidCursorError();
  const check = await accessCheck(
    deps.access,
    actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline },
  );
  const { value, anchor } = await snapshot(deps, notebookId, context, async (client) => {
    if (!(await check(client))) throw new KnowledgeNotFoundError();
    const notebook = await knowledgeNotebookSelection(client, route, notebookId);
    if (notebook?.owner_account_id !== accountId) throw new KnowledgeNotFoundError();
    const structureRevisionId = notebook.structure_revision_id;
    if (cursor && structureRevisionId !== structure) throw new KnowledgeStaleCursorError();
    const query = candidates(route, notebookId, typeof last === 'string' ? last : undefined);
    const { rows } = await client.query<Candidate>(query.text, query.values);
    return { structureRevisionId, rows };
  });
  if (cursor && cursor.epoch !== anchor.epoch) throw new KnowledgeStaleCursorError();
  const { rows, structureRevisionId } = value;
  const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  const items: (Excerpt & { documentId: string; revisionId: string; title: string })[] = [];
  let examined = 0;
  for (const row of rows) {
    if (row.omitted || items.length === hitLimit) break;
    examined++;
    if (!row.revision_id) continue;
    const body = readCanonicalBody(row.canonical_bytes!, row.body_sha256!.toString('hex'));
    if (!body) throw new Error('Invalid notebook head');
    const hit = firstExcerpt(body.doc, literal);
    if (hit) items.push({ documentId: row.document_id, revisionId: row.revision_id, title: row.title!, ...hit });
  }
  if (!examined && rows.length) throw new Error('Notebook head exceeds search budget');
  const next =
    examined < rows.length
      ? encodeCursor(
          deps.tokens,
          binding,
          { epoch: anchor.epoch, after: [structureRevisionId, rows[examined - 1]!.document_id] },
          deps.clock().getTime(),
        )
      : null;
  return { anchor, value: { notebookId, structureRevisionId, items, examined, next } };
}
