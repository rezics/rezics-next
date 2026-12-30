import type {
  ConversationDraft,
  ConversationRole,
  ConversationSummary,
  PublishedConversation,
} from '@rezics/document/conversation';
import { routeOf } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { accessCheck, isActiveKnowledgeAccount } from './access-port.ts';
import {
  KnowledgeInvalidCursorError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgeReadContext,
} from './knowledge-model.ts';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import { snapshot } from './reads.ts';

async function ownerAccess(
  deps: KnowledgeDependencies,
  owner: string,
  context: KnowledgeReadContext,
  action: 'account:read' | 'account:update',
) {
  const route = routeOf(owner);
  if (route === null || context.actor.kind !== 'account' || context.actor.accountId !== owner)
    throw new KnowledgeNotFoundError();
  const check = await accessCheck(
    deps.access,
    context.actor,
    action,
    { id: owner, route },
    { pool: deps.pool, deadline: context.deadline },
  );
  return { route, check };
}

export async function readConversationDraft(
  deps: KnowledgeDependencies,
  owner: string,
  id: string,
  context: KnowledgeReadContext,
  action: 'account:read' | 'account:update' = 'account:read',
) {
  const { route, check } = await ownerAccess(deps, owner, context, action);
  if (routeOf(id) !== route) throw new KnowledgeNotFoundError();
  return snapshot(deps, id, context, async (client) => {
    if (!(await check(client))) throw new KnowledgeNotFoundError();
    const row = (
      await client.query<ConversationDraft>(
        `SELECT conversation_id AS id,revision_id AS "revisionId",draft AS conversation,
        public_id AS "publicId",publication_id AS "publicationId"
        FROM content.conversation WHERE deleted_at IS NULL AND route=$1 AND owner_account_id=$2 AND conversation_id=$3`,
        [route, owner, id],
      )
    ).rows[0];
    if (!row) throw new KnowledgeNotFoundError();
    return row;
  });
}

type Candidate = ConversationSummary & {
  conversation_id: string;
  disclosed_subjects: string[];
};
const anonymous = { kind: 'anonymous' } as const;
type PublicationRead = Pick<KnowledgeDependencies, 'pool' | 'access'>;

function publicationCandidates(deps: PublicationRead, ids: readonly string[], deadline: number) {
  return withReadTransaction(
    deps.pool,
    async (client) =>
      (
        await client.query<Candidate>(
          `SELECT conversation_id,public_id AS id,publication_id AS "revisionId",disclosed_subjects,
            disclosed_title AS title,disclosed_count AS "messageCount" FROM content.conversation
            WHERE deleted_at IS NULL AND public_id=ANY($1::uuid[])`,
          [ids],
        )
      ).rows,
    deadline,
  );
}

// Lookup keys are deliberately opaque. Do not expose the private partition via public session headers.
async function disclose(
  deps: PublicationRead,
  candidate: Candidate,
  deadline: number,
  body: boolean,
  messageId?: string,
) {
  const visible = await prepareKnowledgeSubjectDisclosure(deps, candidate.disclosed_subjects, {
    actor: anonymous,
    deadline,
  });
  if (!(await visible())) return null;
  const record = await snapshot(deps, candidate.conversation_id, { deadline }, async (client) => {
    const route = routeOf(candidate.conversation_id)!;
    const row = (
      await client.query<{ owner_account_id: string; publication: PublishedConversation | null }>(
        `SELECT owner_account_id,CASE WHEN $5::boolean THEN publication ELSE NULL END AS publication
      FROM content.conversation WHERE deleted_at IS NULL AND route=$1 AND conversation_id=$2 AND public_id=$3 AND publication_id=$4
        AND CASE WHEN $6::text IS NULL THEN true ELSE
          (publication->'conversation'->'messages') @> jsonb_build_array(jsonb_build_object('id',$6::text))
        END`,
        [route, candidate.conversation_id, candidate.id, candidate.revisionId, body, messageId ?? null],
      )
    ).rows[0];
    if (!row || !(await isActiveKnowledgeAccount(client, route, row.owner_account_id))) return null;
    return row;
  });
  if (!record.value || !(await visible())) return null;
  return record.value;
}

export const CONVERSATION_TITLE_LIMIT = 20;

/** Return public titles for one bounded resource batch. Never select source text or return owner IDs. */
export async function readConversationTitles(deps: PublicationRead, ids: readonly string[], deadline: number) {
  if (ids.length > CONVERSATION_TITLE_LIMIT) throw new RangeError('Too many Conversation titles');
  const titles = new Map<string, string>();
  if (!ids.length) return titles;
  const rows = await publicationCandidates(deps, ids, deadline);
  for (const candidate of rows) {
    if (await disclose(deps, candidate, deadline, false)) titles.set(candidate.id, candidate.title);
  }
  return titles;
}

/** A Knowledge citation must still address a turn in this exact publication. No transcript leaves the database. */
export async function publicConversationTurnVisible(
  deps: PublicationRead,
  id: string,
  revisionId: string,
  messageId: string,
  deadline: number,
): Promise<boolean> {
  const [candidate] = await publicationCandidates(deps, [id], deadline);
  return candidate?.revisionId === revisionId && !!(await disclose(deps, candidate, deadline, false, messageId));
}

export async function readPublishedConversation(
  deps: KnowledgeDependencies,
  id: string,
  revisionId: string | undefined,
  deadline: number,
) {
  const [candidate] = await publicationCandidates(deps, [id], deadline);
  if (!candidate || (revisionId !== undefined && candidate.revisionId !== revisionId))
    throw new KnowledgeNotFoundError();
  const record = await disclose(deps, candidate, deadline, true);
  if (!record?.publication) throw new KnowledgeNotFoundError();
  return record.publication;
}

function continuation(deps: KnowledgeDependencies, binding: CursorBinding, cursor?: string) {
  if (cursor === undefined) return null;
  const decoded = decodeCursor(deps.tokens, binding, cursor, deps.clock().getTime());
  if (!decoded.ok || decoded.after.length !== 1 || typeof decoded.after[0] !== 'string')
    throw new KnowledgeInvalidCursorError();
  return { epoch: decoded.epoch, id: decoded.after[0] };
}
function page<T extends ConversationSummary>(
  deps: KnowledgeDependencies,
  binding: CursorBinding,
  epoch: number,
  after: ReturnType<typeof continuation>,
  rows: T[],
  limit: number,
) {
  if (after && epoch !== after.epoch) throw new KnowledgeStaleCursorError();
  const items = rows.slice(0, limit);
  return {
    items,
    nextCursor:
      rows.length > limit
        ? encodeCursor(deps.tokens, binding, { epoch, after: [items.at(-1)!.id] }, deps.clock().getTime())
        : null,
  };
}

export async function listConversationDrafts(
  deps: KnowledgeDependencies,
  owner: string,
  cursor: string | undefined,
  context: KnowledgeReadContext,
) {
  const { route, check } = await ownerAccess(deps, owner, context, 'account:read');
  const binding = { operation: 'GET /v1/accounts/:accountId/conversations', parameters: { owner } };
  const after = continuation(deps, binding, cursor);
  const result = await snapshot(deps, owner, context, async (client) => {
    if (!(await check(client))) throw new KnowledgeNotFoundError();
    return (
      await client.query<ConversationSummary>(
        `SELECT conversation_id AS id,revision_id AS "revisionId",title,message_count AS "messageCount"
       FROM content.conversation WHERE deleted_at IS NULL AND route=$1 AND owner_account_id=$2 AND conversation_id<$3
       ORDER BY conversation_id DESC LIMIT 33`,
        [route, owner, after?.id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff'],
      )
    ).rows;
  });
  return { anchor: result.anchor, value: page(deps, binding, result.anchor.epoch, after, result.value, 32) };
}

export async function listSubjectConversations(
  deps: KnowledgeDependencies,
  id: string,
  role: ConversationRole | undefined,
  cursor: string | undefined,
  deadline: number,
) {
  const verify = await prepareKnowledgeSubjectDisclosure(deps, [id], { actor: anonymous, deadline });
  if (!(await verify())) throw new KnowledgeNotFoundError();
  const binding = { operation: 'GET /v1/subjects/:id/conversations', parameters: { id, role: role ?? 'any' } };
  const after = continuation(deps, binding, cursor);
  const result = await snapshot(
    deps,
    id,
    { deadline },
    async (client) =>
      (
        await client.query<Candidate>(
          `WITH selected AS MATERIALIZED (
      SELECT public_id FROM content.conversation_subject WHERE subject_id=$1 AND role=$2 AND public_id>$3
      ORDER BY public_id LIMIT 13
     ) SELECT c.public_id AS id,c.publication_id AS "revisionId",c.conversation_id,c.disclosed_subjects,
        c.disclosed_title AS title,c.disclosed_count AS "messageCount"
       FROM selected JOIN content.conversation c USING(public_id) WHERE c.deleted_at IS NULL ORDER BY public_id`,
          [id, role ?? 'any', after?.id ?? '00000000-0000-0000-0000-000000000000'],
        )
      ).rows,
  );
  const raw = page(deps, binding, result.anchor.epoch, after, result.value, 12);
  const items: ConversationSummary[] = [];
  for (const candidate of raw.items) {
    if (!(await disclose(deps, candidate, deadline, false))) continue;
    const { id, revisionId, title, messageCount } = candidate;
    items.push({ id, revisionId, title, messageCount });
  }
  if (!(await verify())) throw new KnowledgeNotFoundError();
  return { anchor: result.anchor, value: { items, nextCursor: raw.nextCursor } };
}
