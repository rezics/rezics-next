import { registerTrash } from '../command/trash.ts';
import {
  conversationSubjects,
  parseConversation,
  projectConversation,
  type Conversation,
  type ConversationReceipt,
  type ConversationSelection,
  type PublishedConversation,
} from '@rezics/document/conversation';
import {
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { readItemTypes } from '../semantic/public-subject-facts.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { lockKnowledgeRevisionAccounts } from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import { accountUpdateAuthorization } from './knowledge-commands.ts';
import {
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
  type KnowledgeReadContext,
} from './knowledge-model.ts';
import { canonicalKnowledgeJson, knowledgeDigest } from './knowledge-portable.ts';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import { readConversationDraft } from './conversation-reads.ts';

type Selection = { expectedRevisionId: string; selection: ConversationSelection };
type Choice = Selection & { expectedPublicationId: string | null; previewSha256: string; permissionConfirmed: true };
type Update =
  | { kind: 'create'; conversation: unknown }
  | { kind: 'replace'; id: string; expectedRevisionId: string; conversation: unknown }
  | { kind: 'append'; id: string; expectedRevisionId: string; participants?: unknown[]; messages: unknown[] }
  | { kind: 'publish'; id: string; input: Choice }
  | { kind: 'withdraw'; id: string; expectedPublicationId: string }
  | { kind: 'delete'; id: string; expectedRevisionId: string };

function validated<T>(run: () => T) {
  try {
    return run();
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) throw new KnowledgeInvalidInputError();
    throw error;
  }
}

async function verifySubjects(deps: KnowledgeDependencies, record: Conversation, deadline: number) {
  const ids = [...conversationSubjects(record).keys()];
  if (!ids.length) return;
  const visible = await prepareKnowledgeSubjectDisclosure(deps, ids, { actor: { kind: 'anonymous' }, deadline });
  if (!(await visible())) throw new KnowledgeNotFoundError();
  const types = await withReadTransaction(deps.pool, (client) => readItemTypes(client, ids), deadline);
  for (const { generation: g } of record.messages) {
    if (!g) continue;
    if (
      (g.modelSubjectId && types.get(g.modelSubjectId) !== 'rezics:AIModel') ||
      (g.modelReleaseSubjectId && types.get(g.modelReleaseSubjectId) !== 'rezics:AIModelRelease') ||
      (g.applicationSubjectId && types.get(g.applicationSubjectId) !== 'schema:SoftwareApplication')
    )
      throw new KnowledgeInvalidInputError();
  }
}

export async function previewConversation(
  deps: KnowledgeDependencies,
  accountId: string,
  id: string,
  input: Selection,
  context: KnowledgeReadContext,
) {
  const draft = await readConversationDraft(deps, accountId, id, context, 'account:update');
  if (draft.value.revisionId !== input.expectedRevisionId) throw new RevisionPreconditionError();
  const conversation = validated(() => projectConversation(draft.value.conversation, input.selection));
  const flags = {
    anonymous: input.selection.anonymous,
    edited: !!conversation.edited,
    excerpt: !!conversation.excerpt,
  };
  await verifySubjects(deps, conversation, context.deadline);
  const previewSha256 = knowledgeDigest(
    canonicalKnowledgeJson({
      id,
      revisionId: draft.value.revisionId,
      publicationId: draft.value.publicationId,
      conversation,
      ...flags,
    }),
  );
  return { value: { conversation, previewSha256 }, anchor: draft.anchor, flags };
}

/** Only identities enter the receipt. The private snapshot never enters a command log or an event. */
export async function changeConversation(
  deps: KnowledgeDependencies,
  actor: Actor,
  owner: string,
  update: Update,
  context: KnowledgeCommandContext,
) {
  const route = routeOf(owner);
  if (route === null || (update.kind !== 'create' && routeOf(update.id) !== route)) throw new KnowledgeNotFoundError();
  const base = await accountUpdateAuthorization(deps, actor, owner, context);
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      if ((await lockKnowledgeRevisionAccounts(tx, owner, owner, route)) !== 'active')
        throw new KnowledgeNotFoundError();
      return base.authorize(tx, attempt, evidence);
    },
  };
  let draft = 'conversation' in update ? validated(() => parseConversation(update.conversation)) : null;
  const kind = 'content.conversation.' + update.kind;
  const options = {
    ...principalCommandIdentity(actor),
    partition: partitionOf(route),
    deadline: context.deadline,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: validated(() => requestDigest(kind, actor, { owner, update })),
    },
    authorization,
  };
  const replay = await preflightCommandReceipt<ConversationReceipt>(deps.pool, options);
  if (replay) return replay;
  if (update.kind === 'append') {
    const current = await readConversationDraft(
      deps,
      owner,
      update.id,
      { actor, deadline: context.deadline },
      'account:update',
    );
    if (current.value.revisionId !== update.expectedRevisionId) throw new RevisionPreconditionError();
    const source = current.value.conversation;
    draft = validated(() =>
      parseConversation({
        ...source,
        participants: [...source.participants, ...(update.participants ?? [])],
        messages: [...source.messages, ...update.messages],
      }),
    );
  }
  if (draft) await verifySubjects(deps, draft, context.deadline);
  const id = update.kind === 'create' ? newId(route) : update.id;
  const revisionId = newId(route);
  const preview =
    update.kind === 'publish'
      ? await previewConversation(deps, owner, id, update.input, { actor, deadline: context.deadline })
      : null;
  if (
    update.kind === 'publish' &&
    (update.input.permissionConfirmed !== true || preview?.value.previewSha256 !== update.input.previewSha256)
  )
    throw new RevisionPreconditionError();

  return runCommand<ConversationReceipt>(deps.pool, options, async (tx) => {
    const events = [{ type: 'com.rezics.content.conversation.changed.v1', subject: id, data: {} }];
    if (update.kind === 'create' && draft) {
      await tx.query(
        `INSERT INTO content.conversation(route,conversation_id,owner_account_id,revision_id,title,message_count,draft)
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
        [route, id, owner, revisionId, draft.title, draft.messages.length, JSON.stringify(draft)],
      );
      return { events, value: { id, revisionId, publicId: null, publicationId: null } };
    }
    const current = (
      await tx.query<{
        revision_id: string;
        public_id: string | null;
        publication_id: string | null;
        anonymous: boolean | null;
      }>(
        `SELECT revision_id,public_id,publication_id,(publication->>'anonymous')::boolean AS anonymous
        FROM content.conversation WHERE route=$1 AND conversation_id=$2 AND owner_account_id=$3 AND deleted_at IS NULL FOR UPDATE`,
        [route, id, owner],
      )
    ).rows[0];
    if (!current) throw new KnowledgeNotFoundError();
    const receipt = {
      id,
      revisionId: current.revision_id,
      publicId: current.public_id,
      publicationId: current.publication_id,
    };
    if ('expectedRevisionId' in update && update.expectedRevisionId !== current.revision_id)
      throw new RevisionPreconditionError();
    if ((update.kind === 'replace' || update.kind === 'append') && draft) {
      await tx.query(
        `UPDATE content.conversation SET revision_id=$3,title=$4,message_count=$5,draft=$6::jsonb
        WHERE route=$1 AND conversation_id=$2`,
        [route, id, revisionId, draft.title, draft.messages.length, JSON.stringify(draft)],
      );
      return { events, value: { ...receipt, revisionId } };
    }
    if (update.kind === 'delete') {
      if (current.public_id) throw new RevisionPreconditionError();
      const item = await registerTrash(tx, { route, ownerId: owner, id, kind: 'conversation' });
      await tx.query(
        'UPDATE content.conversation SET deleted_at=$3::timestamptz,revision_id=$4 WHERE route=$1 AND conversation_id=$2',
        [route, id, item.deletedAt, revisionId],
      );
      return { events, value: { ...receipt, revisionId } };
    }
    if (update.kind === 'withdraw') {
      if (!current.public_id || current.publication_id !== update.expectedPublicationId)
        throw new RevisionPreconditionError();
      await tx.query('DELETE FROM content.conversation_subject WHERE public_id=$1', [current.public_id]);
      await tx.query(
        `UPDATE content.conversation SET revision_id=$3,withdrawn_publication=publication,public_id=NULL,publication_id=NULL,publication=NULL,
        disclosed_title=NULL,disclosed_count=NULL,disclosed_subjects='{}' WHERE route=$1 AND conversation_id=$2`,
        [route, id, revisionId],
      );
      return { events, value: { ...receipt, revisionId, publicId: null, publicationId: null } };
    }
    if (
      update.kind !== 'publish' ||
      !preview ||
      current.revision_id !== update.input.expectedRevisionId ||
      current.publication_id !== update.input.expectedPublicationId
    )
      throw new RevisionPreconditionError();
    if (current.public_id)
      await tx.query('DELETE FROM content.conversation_subject WHERE public_id=$1', [current.public_id]);
    const publicId =
      current.public_id && current.anonymous === preview.flags.anonymous ? current.public_id : crypto.randomUUID();
    const publicationId = crypto.randomUUID();
    const conversation = preview.value.conversation;
    const publication: PublishedConversation = {
      id: publicId,
      revisionId: publicationId,
      conversation,
      ...preview.flags,
    };
    const edges = conversationSubjects(conversation);
    await tx.query(
      `UPDATE content.conversation SET public_id=$3,publication_id=$4,publication=$5::jsonb,
      disclosed_title=$6,disclosed_count=$7,disclosed_subjects=$8::uuid[] WHERE route=$1 AND conversation_id=$2`,
      [
        route,
        id,
        publicId,
        publicationId,
        JSON.stringify(publication),
        conversation.title,
        conversation.messages.length,
        [...edges.keys()],
      ],
    );
    if (edges.size) {
      const entries = [...edges].flatMap(([subject, roles]) => ['any', ...roles].map((role) => ({ subject, role })));
      await tx.query(
        `INSERT INTO content.conversation_subject(subject_id,role,public_id)
        SELECT subject,role,$1 FROM unnest($2::uuid[],$3::text[]) AS edge(subject,role)`,
        [publicId, entries.map((e) => e.subject), entries.map((e) => e.role)],
      );
    }
    return { events, value: { ...receipt, publicId, publicationId } };
  });
}
