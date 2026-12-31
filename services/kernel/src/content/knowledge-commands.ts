import { limit, orderBy, sql, where } from 'reylo';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { measureCommandPhase, measureCommandSyncPhase } from '../command/timing.ts';
import {
  fenceKnowledgeAuthorization,
  lockKnowledgeRevisionNotebook,
  requireKnowledgeDocumentEligible,
} from './knowledge-eligibility.ts';
import {
  validateKnowledgeReferences,
  type KnowledgeReference,
  type KnowledgeProvenance,
} from './knowledge-portable.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  preflightCommandReceipt,
  runCommand,
  type AuthoritativeTime,
  type CommandAuthorization,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { accessCheck, isKnowledgeNotebookUnshared, lockKnowledgeRevisionAccounts } from './access-port.ts';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { RevisionPreconditionError, ContentForbiddenError } from './commands.ts';
import { validateContentDocument } from './document.ts';
import {
  KNOWLEDGE_ANCESTOR_LIMIT,
  KNOWLEDGE_ORDER_GAP,
  KNOWLEDGE_REBALANCE_SIDE_LIMIT,
  KnowledgeInvalidInputError,
  KnowledgeNotebookSharedError,
  KnowledgeNotFoundError,
  knowledgeSubjectTargets,
  type KnowledgeCommandContext,
  type KnowledgeCreateDocumentInput,
  type KnowledgeCreateNotebookInput,
  type KnowledgeDependencies,
  type KnowledgeDocumentInput,
  type KnowledgeMovePlacementInput,
  type KnowledgeNotebookRenameReceipt,
  type KnowledgePublicationInput,
  type KnowledgeRenameNotebookInput,
  type KnowledgeReviseDocumentInput,
  type KnowledgeStructureChangeAction,
  type KnowledgeStructureChangeKind,
} from './knowledge-model.ts';
import { isCompleteStableAncestorPath, type StableAncestor } from './hosted-chapters-tree.ts';
import { knowledgeAncestorPath, knowledgeNotebookOwner, knowledgeOwner } from './knowledge-store.ts';
import { insertKnowledgeOrderEntry, removeKnowledgeOrderEntry } from './knowledge-order.ts';
import { collectKnowledgeMediaIds } from './knowledge-media-membership.ts';
import { claimKnowledgeMedia, publishKnowledgeMedia } from './knowledge-media.ts';
import { MediaUnavailableError } from './media.ts';
import { readKnowledgePublicationPreview } from './knowledge-publication-preview.ts';
import { knowledgeTitleKey } from './knowledge-title-key.ts';
import invalidateTitles from './knowledge-title-invalidate.sql';
import revisionDestination from './knowledge-revision-destination.sql';
import siblings from './knowledge-siblings.sql';

const PUBLICATION_EVENT = 'com.rezics.content.knowledge.publication.changed.v1';
const NOTEBOOK_CREATED_EVENT = 'com.rezics.content.knowledge.notebook.created.v1';
const NOTEBOOK_RENAMED_EVENT = 'com.rezics.content.knowledge.notebook.renamed.v1';
const DOCUMENT_CREATED_EVENT = 'com.rezics.content.knowledge.document.created.v1';
const DOCUMENT_REVISED_EVENT = 'com.rezics.content.knowledge.document.revised.v1';
const STRUCTURE_CHANGED_EVENT = 'com.rezics.content.knowledge.structure.changed.v1';
const MAX_KNOWLEDGE_POSITION = 10n ** 38n - 1n;

type KnowledgePlacementState = Readonly<{
  placement_id: string;
  document_id: string;
  parent_id: string | null;
  position: string;
  subtree_height: number;
}>;

type KnowledgePositionChange = Readonly<{
  placementId: string;
  documentId: string;
  oldParentId: string | null;
  oldPosition: bigint | null;
  parentId: string | null;
  position: bigint;
  action: KnowledgeStructureChangeAction;
}>;

function accountId(actor: Actor): string {
  if (actor.kind !== 'account') throw new KnowledgeNotFoundError();
  return actor.accountId;
}

function routed(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new KnowledgeNotFoundError();
  return route;
}

export async function accountUpdateAuthorization(
  deps: Pick<KnowledgeDependencies, 'pool' | 'access'>,
  actor: Actor,
  ownerId: string,
  context: KnowledgeCommandContext,
): Promise<CommandAuthorization> {
  const route = routed(ownerId);
  if (actor.kind !== 'account' || actor.accountId !== ownerId) throw new KnowledgeNotFoundError();
  return {
    action: 'account:update',
    resource: { route, id: ownerId },
    prepare() {
      return accessCheck(
        deps.access,
        actor,
        'account:update',
        { route, id: ownerId },
        { pool: deps.pool, deadline: context.deadline },
      );
    },
    async authorize(tx, _attempt, evidence) {
      const check = evidence as Awaited<ReturnType<typeof accessCheck>>;
      if (!(await check(tx as AccessClient))) throw new ContentForbiddenError();
      return 'execute';
    },
    denied: () => new ContentForbiddenError(),
  };
}

async function preparePublicSubjects(
  deps: KnowledgeDependencies,
  subjectId: string,
  references: readonly string[],
  deadline: number,
): Promise<() => Promise<boolean>> {
  const subjects = knowledgeSubjectTargets(subjectId, references);
  const context = { actor: { kind: 'anonymous' as const }, deadline };
  const verify = await prepareKnowledgeSubjectDisclosure(deps, subjects, context);
  if (!(await verify())) throw new KnowledgeNotFoundError();
  return verify;
}

type StoredBody = Readonly<{
  canonicalBytes: Buffer;
  sha256: Buffer;
  licence: string;
  subjectIds: readonly string[];
  title: string;
  language: string | null;
  references: readonly KnowledgeReference[];
  mediaIds: readonly string[];
}>;

function storedBody(input: KnowledgeDocumentInput): StoredBody {
  if (
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.includes('\0') ||
    input.title.length > 512 ||
    (input.language !== undefined && input.language !== null && input.language.includes('\0'))
  )
    throw new KnowledgeInvalidInputError();
  const validated = validateContentDocument({
    body: input.body,
    licence: input.licence,
    subjectIds: input.subjectIds,
  });
  return {
    canonicalBytes: Buffer.from(validated.canonicalBytes),
    sha256: Buffer.from(validated.sha256, 'hex'),
    licence: validated.licence,
    subjectIds: validated.subjectIds,
    title: input.title,
    language: input.language ?? null,
    references: validateKnowledgeReferences(validated.snapshot, input.references),
    mediaIds: collectKnowledgeMediaIds(validated.snapshot),
  };
}

function commandOptions(
  actor: Actor,
  route: number,
  context: KnowledgeCommandContext,
  kind: string,
  resourceId: string,
  input: unknown,
  authorization: CommandAuthorization,
) {
  return {
    ...principalCommandIdentity(actor),
    partition: partitionOf(route),
    deadline: context.deadline,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: requestDigest(kind, actor, { resourceId, input }),
    },
    authorization,
  };
}

async function knowledgeStructureRoot(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  parentId: string | null,
  revisionNumber: bigint,
): Promise<string | null> {
  const result = await tx.query<{ root_page_id: string | null }>(
    `SELECT root_page_id FROM content.knowledge_structure_parent_root
     WHERE route=$1 AND notebook_id=$2 AND parent_id IS NOT DISTINCT FROM $3 AND revision_number <= $4
     ORDER BY revision_number DESC LIMIT 1`,
    [route, notebookId, parentId, revisionNumber.toString()],
  );
  return result.rows[0]?.root_page_id ?? null;
}

async function saveKnowledgeStructureRoot(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  parentId: string | null,
  revisionNumber: bigint,
  rootPageId: string | null,
): Promise<void> {
  await tx.query(
    `INSERT INTO content.knowledge_structure_parent_root(route,notebook_id,parent_id,revision_number,root_page_id)
     VALUES ($1,$2,$3,$4,$5)`,
    [route, notebookId, parentId, revisionNumber.toString(), rootPageId],
  );
}

async function saveKnowledgeStructureRevision(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  revisionId: string,
  revisionNumber: bigint,
  transactionId: string,
  time: AuthoritativeTime,
  changeKind: KnowledgeStructureChangeKind,
): Promise<void> {
  await tx.query(
    `INSERT INTO content.knowledge_structure_revision
      (route,notebook_id,revision_id,revision_number,history_complete,change_kind,recorded_transaction_id,created_at)
     VALUES ($1,$2,$3,$4,true,$5,$6,$7)`,
    [route, notebookId, revisionId, revisionNumber.toString(), changeKind, transactionId, authoritativeTimeValue(time)],
  );
}

async function saveKnowledgeStructureChange(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  revisionNumber: bigint,
  change: KnowledgePositionChange,
): Promise<void> {
  await tx.query(
    `INSERT INTO content.knowledge_structure_change
      (route,notebook_id,revision_number,placement_id,action,previous_parent_id,previous_position,parent_id,position)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      route,
      notebookId,
      revisionNumber.toString(),
      change.placementId,
      change.action,
      change.oldParentId,
      change.oldPosition?.toString() ?? null,
      change.parentId,
      change.position.toString(),
    ],
  );
}

async function refreshKnowledgeSubtreeHeights(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  ancestors: readonly (readonly Readonly<{ placement_id: string }>[])[],
): Promise<void> {
  for (const path of ancestors) {
    for (const ancestor of path) {
      const child = await tx.query<{ subtree_height: number }>(
        `SELECT subtree_height FROM content.knowledge_placement
         WHERE route=$1 AND notebook_id=$2 AND parent_id=$3
         ORDER BY subtree_height DESC,placement_id LIMIT 1`,
        [route, notebookId, ancestor.placement_id],
      );
      const height = child.rows[0] ? child.rows[0].subtree_height + 1 : 0;
      if (height > KNOWLEDGE_ANCESTOR_LIMIT) throw new KnowledgeInvalidInputError();
      await tx.query(
        `UPDATE content.knowledge_placement SET subtree_height=$4
         WHERE route=$1 AND notebook_id=$2 AND placement_id=$3`,
        [route, notebookId, ancestor.placement_id, height],
      );
    }
  }
}

type KnowledgeSibling = (typeof siblings)['~reylo']['element'];

type SiblingPage = Readonly<{
  omit?: string;
  anchor?: { position: string; placementId: string };
  direction: 'before' | 'from' | 'after';
  limit: number;
}>;

export function knowledgeSiblingQuery(parentId: string | null, input: SiblingPage): typeof siblings {
  const parent =
    parentId === null ? where`${siblings.$parent_id} IS NULL` : where`${siblings.$parent_id} = ${parentId}::uuid`;
  const omit = input.omit ? [where`${siblings.$placement_id} <> ${input.omit}::uuid`] : [];
  const operator = input.direction === 'before' ? sql`<` : input.direction === 'from' ? sql`>=` : sql`>`;
  const seek = input.anchor
    ? [
        where`(${siblings.$position}, ${siblings.$placement_id}) ${operator}
              (${input.anchor.position}::numeric, ${input.anchor.placementId}::uuid)`,
      ]
    : [];
  const order = input.direction === 'before' ? sql`DESC` : sql`ASC`;
  const sortBy = orderBy`${siblings.$position} ${order}, ${siblings.$placement_id} ${order}`;
  return siblings.extend(parent, ...omit, ...seek, sortBy, limit(input.limit));
}

function knowledgeSiblings(
  tx: CommandTransaction,
  route: number,
  notebookId: string,
  parentId: string | null,
  input: SiblingPage,
) {
  return nativeSourceQuery(tx, knowledgeSiblingQuery(parentId, input), { route, notebook_id: notebookId });
}

async function rebalanceKnowledgeSiblings(
  tx: import('../command/command.ts').CommandTransaction,
  route: number,
  notebookId: string,
  moving: Readonly<Omit<KnowledgeSibling, 'position'> & { position: string | null }>,
  destinationParentId: string | null,
  beforePlacementId: string | null,
  beforePosition: bigint | null,
): Promise<readonly KnowledgePositionChange[]> {
  // Reuse the existing change budget on either side of the insertion. Each side
  // needs one unselected boundary row, even when the whole budget is spent there.
  const siblingLimit = KNOWLEDGE_REBALANCE_SIDE_LIMIT * 2;
  const anchor =
    beforePosition === null || beforePlacementId === null
      ? undefined
      : { position: beforePosition.toString(), placementId: beforePlacementId };
  const page = { omit: moving.placement_id, limit: siblingLimit + 1 };
  const leftRows = await knowledgeSiblings(tx, route, notebookId, destinationParentId, {
    ...page,
    direction: 'before',
    ...(anchor ? { anchor } : {}),
  });
  const rightRows = anchor
    ? await knowledgeSiblings(tx, route, notebookId, destinationParentId, { ...page, direction: 'from', anchor })
    : [];

  if (beforePlacementId !== null && rightRows[0]?.placement_id !== beforePlacementId)
    throw new KnowledgeNotFoundError();
  const leftPositions = leftRows.map((row) => BigInt(row.position));
  const rightPositions = rightRows.map((row) => BigInt(row.position));
  const windowAt = (leftCount: number, rightCount: number) => {
    const lower = leftPositions[leftCount] ?? -1n;
    const upper = rightPositions[rightCount] ?? MAX_KNOWLEDGE_POSITION + 1n;
    return { leftCount, rightCount, lower, step: (upper - lower) / BigInt(leftCount + rightCount + 2) };
  };
  let window = windowAt(
    Math.min(KNOWLEDGE_REBALANCE_SIDE_LIMIT, leftRows.length),
    Math.min(KNOWLEDGE_REBALANCE_SIDE_LIMIT, rightRows.length),
  );
  // A full symmetric window can hide a nearby gap. Try smaller, asymmetric
  // windows within the same write/history budget, without scanning more rows.
  for (let count = 0; window.step < 1n && count <= siblingLimit; count++) {
    const firstLeft = Math.max(0, count - rightRows.length);
    const lastLeft = Math.min(count, leftRows.length);
    for (let leftCount = firstLeft; leftCount <= lastLeft; leftCount++) {
      const candidate = windowAt(leftCount, count - leftCount);
      if (candidate.step >= 1n) {
        window = candidate;
        break;
      }
    }
  }
  const { lower, step } = window;
  if (step < 1n) throw new KnowledgeInvalidInputError();
  const selectedLeft = leftRows.slice(0, window.leftCount).reverse();
  const selectedRight = rightRows.slice(0, window.rightCount);
  const ordered = [...selectedLeft, ...selectedRight];
  const insertAt = selectedLeft.length;
  type RebalanceSibling = (typeof ordered)[number] | (typeof moving & Readonly<{ moving: true }>);
  const desired: RebalanceSibling[] = [
    ...ordered.slice(0, insertAt),
    { ...moving, moving: true },
    ...ordered.slice(insertAt),
  ];
  const changes: KnowledgePositionChange[] = [];
  for (const [index, row] of desired.entries()) {
    const position = lower + step * BigInt(index + 1);
    if (position < 0n || position > MAX_KNOWLEDGE_POSITION) throw new KnowledgeInvalidInputError();
    if ('moving' in row) {
      changes.push({
        placementId: moving.placement_id,
        documentId: moving.document_id,
        oldParentId: moving.parent_id,
        oldPosition: moving.position === null ? null : BigInt(moving.position),
        parentId: destinationParentId,
        position,
        action:
          moving.position === null
            ? 'placement_added'
            : moving.parent_id === destinationParentId
              ? 'placement_reordered'
              : 'placement_moved',
      });
      continue;
    }
    const oldPosition = BigInt(row.position);
    if (oldPosition !== position)
      changes.push({
        placementId: row.placement_id,
        documentId: row.document_id,
        oldParentId: row.parent_id,
        oldPosition,
        parentId: row.parent_id,
        position,
        action: 'order_rebalanced',
      });
  }
  return changes;
}

function requireKnowledgeNotebookTitle(title: string): void {
  if (typeof title !== 'string' || !title.trim() || title.includes('\0') || title.length > 256)
    throw new KnowledgeInvalidInputError();
}

export async function createKnowledgeNotebook(
  deps: KnowledgeDependencies,
  actor: Actor,
  input: KnowledgeCreateNotebookInput,
  context: KnowledgeCommandContext,
) {
  context = { ...context };
  input = structuredClone(input);
  requireKnowledgeNotebookTitle(input.title);
  const owner = accountId(actor);
  const route = routed(owner);
  const kind = 'content.knowledge.notebook.create';
  const base = await accountUpdateAuthorization(deps, actor, owner, context);
  const options = commandOptions(actor, route, context, kind, owner, input, base);
  const replay = await preflightCommandReceipt<{ notebookId: string; structureRevisionId: string }>(deps.pool, options);
  if (replay) return replay;
  const verifySubject = await preparePublicSubjects(deps, input.subjectId, [], context.deadline);
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      if (!(await verifySubject())) throw new KnowledgeNotFoundError();
      return base.prepare!(attempt);
    },
  };
  const notebookId = newId(route);
  const structureRevisionId = newId(route);
  return runCommand<{ notebookId: string; structureRevisionId: string }>(
    deps.pool,
    { ...options, authorization },
    (tx, command) =>
      insertKnowledgeNotebook(tx, command, route, owner, input, {
        notebookId,
        structureRevisionId,
      }),
  );
}

type KnowledgeNotebookIdentity = Readonly<{ notebookId: string; structureRevisionId: string }>;
type KnowledgeWriteTime = Readonly<{ transactionId: string; time: AuthoritativeTime }>;

async function insertKnowledgeNotebook(
  tx: CommandTransaction,
  { transactionId, time }: KnowledgeWriteTime,
  route: number,
  owner: string,
  input: KnowledgeCreateNotebookInput,
  { notebookId, structureRevisionId }: KnowledgeNotebookIdentity,
) {
  const inserted = await tx.query(
    `INSERT INTO content.knowledge_notebook
      (route,notebook_id,owner_account_id,subject_id,title,structure_revision_id,structure_revision_number,created_transaction_id,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8) ON CONFLICT (route,notebook_id) DO NOTHING RETURNING notebook_id`,
    [
      route,
      notebookId,
      owner,
      input.subjectId,
      input.title,
      structureRevisionId,
      transactionId,
      authoritativeTimeValue(time),
    ],
  );
  if (!inserted.rowCount) throw new RevisionPreconditionError();
  await saveKnowledgeStructureRevision(
    tx,
    route,
    notebookId,
    structureRevisionId,
    1n,
    transactionId,
    time,
    'notebook_created',
  );
  await saveKnowledgeStructureRoot(tx, route, notebookId, null, 1n, null);
  return {
    value: { notebookId, structureRevisionId },
    events: [
      {
        type: NOTEBOOK_CREATED_EVENT,
        subject: notebookId,
        data: { notebookId, subjectId: input.subjectId, structureRevisionId },
      },
      {
        type: STRUCTURE_CHANGED_EVENT,
        subject: notebookId,
        data: {
          notebookId,
          structureRevisionId,
          revisionNumber: '1',
          action: 'notebook_created',
          placementId: null,
        },
      },
    ],
  };
}

export async function renameKnowledgeNotebook(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  input: KnowledgeRenameNotebookInput,
  context: KnowledgeCommandContext,
) {
  context = { ...context };
  input = { ...input };
  const owner = accountId(actor);
  const route = routed(owner);
  if (routeOf(notebookId) !== route) throw new KnowledgeNotFoundError();
  requireKnowledgeNotebookTitle(input.title);
  const authorization = fenceKnowledgeAuthorization(
    await accountUpdateAuthorization(deps, actor, owner, context),
    route,
    notebookId,
    owner,
  );
  const kind = 'content.knowledge.notebook.rename';
  return runCommand<KnowledgeNotebookRenameReceipt>(
    deps.pool,
    commandOptions(actor, route, context, kind, notebookId, input, authorization),
    async (tx) => {
      const current = await tx.query<{ title: string; metadata_revision_id: string }>(
        `SELECT title,metadata_revision_id FROM content.knowledge_notebook WHERE route=$1 AND notebook_id=$2`,
        [route, notebookId],
      );
      const notebook = current.rows[0];
      if (!notebook || notebook.metadata_revision_id !== input.expectedMetadataRevisionId)
        throw new RevisionPreconditionError();
      if (notebook.title === input.title)
        return noEffect({ notebookId, metadataRevisionId: notebook.metadata_revision_id });

      const updated = await tx.query<{ metadata_revision_id: string }>(
        `UPDATE content.knowledge_notebook SET title=$3,metadata_revision_id=DEFAULT
         WHERE route=$1 AND notebook_id=$2 RETURNING metadata_revision_id`,
        [route, notebookId, input.title],
      );
      const value = { notebookId, metadataRevisionId: updated.rows[0]!.metadata_revision_id };
      return { value, events: [{ type: NOTEBOOK_RENAMED_EVENT, subject: notebookId, data: value }] };
    },
  );
}

export async function createKnowledgeDocument(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  input: KnowledgeCreateDocumentInput,
  context: KnowledgeCommandContext,
) {
  input = structuredClone(input);
  return writeKnowledgeDocument(deps, actor, notebookId, input, context, {
    kind: 'content.knowledge.document.create',
    receiptInput: input,
    prepare: async () => ({ input, provenance: null }),
  });
}

/** Shared destination path: account authority, structure CAS, ancestry, private insert, event and receipt. */
type KnowledgeWrittenDocument = Readonly<{
  notebookId: string;
  documentId: string;
  placementId: string;
  revisionId: string;
  structureRevisionId: string;
}>;

export async function writeKnowledgeDocument(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  placement: Pick<
    KnowledgeCreateDocumentInput,
    'expectedStructureRevisionId' | 'parentPlacementId' | 'requireUnshared'
  >,
  context: KnowledgeCommandContext,
  source: Readonly<{
    kind: string;
    receiptInput: unknown;
    prepare: (destination: KnowledgeWrittenDocument) => Promise<KnowledgeDocumentPreparation>;
  }>,
) {
  context = { ...context };
  const { expectedStructureRevisionId, parentPlacementId, requireUnshared } = placement;
  const { kind, prepare, receiptInput } = source;
  const route = routed(notebookId);
  const owner = await knowledgeNotebookOwner(deps.pool, notebookId, context.deadline);
  if (!owner || owner.route !== route) throw new KnowledgeNotFoundError();
  const ownerId = owner.owner_account_id;
  const destinationAuthorization = fenceKnowledgeAuthorization(
    await accountUpdateAuthorization(deps, actor, ownerId, context),
    route,
    notebookId,
    ownerId,
    undefined,
    parentPlacementId === null ? [] : [parentPlacementId],
  );
  const options = commandOptions(actor, route, context, kind, notebookId, receiptInput, destinationAuthorization);
  const replay = await preflightCommandReceipt<KnowledgeWrittenDocument>(deps.pool, options);
  if (replay) return replay;
  const identity = newKnowledgeDocumentIdentity(route, notebookId);
  let document: StoredBody;
  let provenance: KnowledgeProvenance | null;
  let privateBasis: KnowledgePrivateBasis | undefined;
  const authorization: CommandAuthorization = {
    ...destinationAuthorization,
    async prepare(attempt) {
      const selected = await prepare(identity);
      document = storedBody(selected.input);
      provenance = selected.provenance;
      privateBasis = selected.privateBasis;
      // Foreign source reads can outlast Access evidence; prepare this attempt's destination proof afterward.
      return destinationAuthorization.prepare!(attempt);
    },
  };
  return runCommand<KnowledgeWrittenDocument>(deps.pool, { ...options, authorization }, async (tx, command) => {
    const current = await tx.query<{
      owner_account_id: string;
      structure_revision_id: string;
      structure_revision_number: string;
    }>(
      `SELECT owner_account_id,structure_revision_id,structure_revision_number FROM content.knowledge_notebook
         WHERE route=$1 AND notebook_id=$2 FOR UPDATE`,
      [route, notebookId],
    );
    const notebook = current.rows[0];
    if (!notebook || notebook.owner_account_id !== ownerId) throw new KnowledgeNotFoundError();
    // A receipt confirms the original insertion. Only a new write needs the locked audience check.
    if (requireUnshared && !(await isKnowledgeNotebookUnshared(tx, { route, id: notebookId })))
      throw new KnowledgeNotebookSharedError();
    if (notebook.structure_revision_id !== expectedStructureRevisionId) throw new RevisionPreconditionError();
    const parentId = parentPlacementId;
    let parentPath: readonly Readonly<{ placement_id: string; parent_id: string | null }>[] = [];
    if (parentId !== null) {
      const path = await knowledgeAncestorPath(tx, route, notebookId, parentId);
      parentPath = path;
      const stablePath: StableAncestor[] = path.map((item) => ({
        placementId: item.placement_id,
        parentId: item.parent_id,
      }));
      if (
        path[0]?.placement_id !== parentId ||
        path.length > KNOWLEDGE_ANCESTOR_LIMIT ||
        !isCompleteStableAncestorPath(stablePath, KNOWLEDGE_ANCESTOR_LIMIT - 1)
      )
        throw new KnowledgeInvalidInputError();
    }
    return appendKnowledgeDocument(
      tx,
      command,
      route,
      actor,
      BigInt(notebook.structure_revision_number),
      { parentId, parentPath },
      identity,
      document,
      provenance,
      privateBasis,
    );
  });
}

type KnowledgePrivateBasis = Readonly<{ documentId: string; revisionId: string }>;
type KnowledgeDocumentPreparation = Readonly<{
  input: KnowledgeDocumentInput;
  provenance: KnowledgeProvenance | null;
  privateBasis?: KnowledgePrivateBasis;
}>;

function newKnowledgeDocumentIdentity(route: number, notebookId: string): KnowledgeWrittenDocument {
  return {
    notebookId,
    documentId: newId(route),
    revisionId: newId(route),
    placementId: newId(route),
    structureRevisionId: newId(route),
  };
}

async function appendKnowledgeDocument(
  tx: CommandTransaction,
  { transactionId, time }: KnowledgeWriteTime,
  route: number,
  actor: Actor,
  currentRevisionNumber: bigint,
  placement: Readonly<{
    parentId: string | null;
    parentPath?: readonly Readonly<{ placement_id: string }>[];
    subtreeHeight?: number;
  }>,
  identity: KnowledgeWrittenDocument,
  document: StoredBody,
  provenance: KnowledgeProvenance | null,
  privateBasis?: KnowledgePrivateBasis,
) {
  const { notebookId, documentId, revisionId, placementId, structureRevisionId } = identity;
  const { parentId, parentPath, subtreeHeight = 0 } = placement;
  const nextRevisionNumber = currentRevisionNumber + 1n;
  const [last] = await knowledgeSiblings(tx, route, notebookId, parentId, { direction: 'before', limit: 1 });
  const nextPosition = last ? BigInt(last.position) + KNOWLEDGE_ORDER_GAP : 0n;
  const changes =
    nextPosition > MAX_KNOWLEDGE_POSITION
      ? await rebalanceKnowledgeSiblings(
          tx,
          route,
          notebookId,
          { placement_id: placementId, document_id: documentId, parent_id: null, position: null },
          parentId,
          null,
          null,
        )
      : [
          {
            placementId,
            documentId,
            oldParentId: null,
            oldPosition: null,
            parentId,
            position: nextPosition,
            action: 'placement_added' as const,
          },
        ];
  const added = changes.find((change) => change.placementId === placementId);
  if (!added) throw new Error('Knowledge insertion did not produce its placement');
  await tx.query(
    `INSERT INTO content.knowledge_document(route,document_id,notebook_id,head_revision_id,created_transaction_id,created_at,title_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      route,
      documentId,
      notebookId,
      revisionId,
      transactionId,
      authoritativeTimeValue(time),
      knowledgeTitleKey(document.title),
    ],
  );
  await tx.query(
    `INSERT INTO content.knowledge_revision
      (route,document_id,revision_id,title,language,canonical_bytes,body_sha256,licence,subject_ids,author_account_id,recorded_transaction_id,created_at,reference_manifest,copy_provenance,media_ids,
       private_basis_known,private_basis_document_id,private_basis_revision_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,$16,$17)`,
    [
      route,
      documentId,
      revisionId,
      document.title,
      document.language,
      document.canonicalBytes,
      document.sha256,
      document.licence,
      document.subjectIds,
      accountId(actor),
      transactionId,
      authoritativeTimeValue(time),
      JSON.stringify(document.references),
      provenance === null ? null : JSON.stringify(provenance),
      document.mediaIds,
      privateBasis?.documentId ?? null,
      privateBasis?.revisionId ?? null,
    ],
  );
  await tx.query(
    `INSERT INTO content.knowledge_placement(route,notebook_id,placement_id,document_id,parent_id,position,subtree_height)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [route, notebookId, placementId, documentId, parentId, added.position.toString(), subtreeHeight],
  );
  await saveKnowledgeStructureRevision(
    tx,
    route,
    notebookId,
    structureRevisionId,
    nextRevisionNumber,
    transactionId,
    time,
    'placement_added',
  );
  let rootPageId = await knowledgeStructureRoot(tx, route, notebookId, parentId, currentRevisionNumber);
  for (const change of changes) {
    if (change.oldPosition === null) continue;
    const removed = await removeKnowledgeOrderEntry(tx, route, notebookId, rootPageId, {
      placementId: change.placementId,
      position: change.oldPosition,
    });
    if (!removed.removed) throw new Error('Knowledge insertion could not find its previous ordered placement');
    rootPageId = removed.rootPageId;
  }
  for (const change of changes) {
    rootPageId = await insertKnowledgeOrderEntry(tx, route, notebookId, rootPageId, {
      placementId: change.placementId,
      documentId: change.documentId,
      parentId,
      position: change.position,
    });
    if (change.oldPosition !== null)
      await tx.query(
        `UPDATE content.knowledge_placement SET position=$4
         WHERE route=$1 AND notebook_id=$2 AND placement_id=$3`,
        [route, notebookId, change.placementId, change.position.toString()],
      );
    await saveKnowledgeStructureChange(tx, route, notebookId, nextRevisionNumber, change);
  }
  await saveKnowledgeStructureRoot(tx, route, notebookId, parentId, nextRevisionNumber, rootPageId);
  await saveKnowledgeStructureRoot(tx, route, notebookId, placementId, nextRevisionNumber, null);
  if (parentPath) await refreshKnowledgeSubtreeHeights(tx, route, notebookId, [parentPath]);
  await tx.query(
    `UPDATE content.knowledge_notebook SET structure_revision_id=$3,structure_revision_number=$4
     WHERE route=$1 AND notebook_id=$2`,
    [route, notebookId, structureRevisionId, nextRevisionNumber.toString()],
  );
  await claimKnowledgeMedia(tx, { mediaIds: document.mediaIds, documentId, revisionId, author: actor });
  return {
    value: identity,
    events: [
      {
        type: DOCUMENT_CREATED_EVENT,
        subject: documentId,
        data: { notebookId, documentId, placementId, revisionId, structureRevisionId },
      },
      {
        type: STRUCTURE_CHANGED_EVENT,
        subject: notebookId,
        data: {
          notebookId,
          structureRevisionId,
          revisionNumber: nextRevisionNumber.toString(),
          action: 'placement_added',
          placementId,
        },
      },
    ],
  };
}

export type KnowledgeNotebookRestoreReceipt = Readonly<KnowledgeNotebookIdentity & { documentCount: number }>;

/** One account-home transaction admits and creates a fresh notebook and all its reviewed placements. */
export async function writeRestoredKnowledgeNotebook(
  deps: KnowledgeDependencies,
  actor: Actor,
  context: KnowledgeCommandContext,
  source: Readonly<{
    notebook: KnowledgeCreateNotebookInput;
    sha256: string;
    // Parent indexes refer to a preceding element of this validated package.
    parents: readonly (number | null)[];
    prepare: (destinations: readonly KnowledgeWrittenDocument[]) => readonly KnowledgeDocumentPreparation[];
  }>,
) {
  const owner = accountId(actor);
  const route = routed(owner);
  requireKnowledgeNotebookTitle(source.notebook.title);
  const kind = 'content.knowledge.notebook.restore_from_backup';
  const base = await accountUpdateAuthorization(deps, actor, owner, context);
  const options = commandOptions(actor, route, context, kind, owner, { sha256: source.sha256 }, base);
  const replay = await preflightCommandReceipt<KnowledgeNotebookRestoreReceipt>(deps.pool, options);
  if (replay) return replay;
  const verifySubject = await preparePublicSubjects(deps, source.notebook.subjectId, [], context.deadline);
  const notebookId = newId(route);
  const initialRevisionId = newId(route);
  const identities = source.parents.map(() => newKnowledgeDocumentIdentity(route, notebookId));
  // During this atomic creation no other writer observes the tree. Compute all heights once
  // from the finite parent-first package rather than revisiting each ancestor on every append.
  const heights = identities.map(() => 0);
  for (let index = heights.length - 1; index >= 0; index--) {
    const parent = source.parents[index]!;
    if (parent !== null) heights[parent] = Math.max(heights[parent]!, heights[index]! + 1);
  }
  const prepared = source
    .prepare(identities)
    .map(({ input, provenance }) => ({ document: storedBody(input), provenance }));
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      if (!(await verifySubject())) throw new KnowledgeNotFoundError();
      return base.prepare!(attempt);
    },
  };
  return runCommand<KnowledgeNotebookRestoreReceipt>(deps.pool, { ...options, authorization }, async (tx, command) => {
    const created = await insertKnowledgeNotebook(tx, command, route, owner, source.notebook, {
      notebookId,
      structureRevisionId: initialRevisionId,
    });
    const events: CommandEvent[] = [...created.events];
    for (const [index, identity] of identities.entries()) {
      const parentIndex = source.parents[index]!;
      const parentId = parentIndex === null ? null : identities[parentIndex]!.placementId;
      const { document, provenance } = prepared[index]!;
      const appended = await appendKnowledgeDocument(
        tx,
        command,
        route,
        actor,
        BigInt(index + 1),
        { parentId, subtreeHeight: heights[index]! },
        identity,
        document,
        provenance,
      );
      events.push(...appended.events);
    }
    return {
      value: {
        notebookId,
        structureRevisionId: identities.at(-1)?.structureRevisionId ?? initialRevisionId,
        documentCount: identities.length,
      },
      events,
    };
  });
}

export async function moveKnowledgePlacement(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  placementId: string,
  input: KnowledgeMovePlacementInput,
  context: KnowledgeCommandContext,
) {
  context = { ...context };
  input = { ...input };
  const route = routed(notebookId);
  if (
    routed(placementId) !== route ||
    (input.destinationParentPlacementId !== null && routed(input.destinationParentPlacementId) !== route) ||
    (input.beforePlacementId !== null && routed(input.beforePlacementId) !== route)
  )
    throw new KnowledgeNotFoundError();
  if (input.beforePlacementId === placementId) throw new KnowledgeInvalidInputError();

  const notebookOwner = await knowledgeNotebookOwner(deps.pool, notebookId, context.deadline);
  if (!notebookOwner || notebookOwner.route !== route) throw new KnowledgeNotFoundError();
  const authorization = fenceKnowledgeAuthorization(
    await accountUpdateAuthorization(deps, actor, notebookOwner.owner_account_id, context),
    route,
    notebookId,
    notebookOwner.owner_account_id,
    undefined,
    [placementId, input.destinationParentPlacementId, input.beforePlacementId].filter(
      (id): id is string => id !== null,
    ),
  );
  const verifySubject = await preparePublicSubjects(deps, notebookOwner.subject_id, [], context.deadline);
  const prepareAuthority = authorization.prepare!;
  authorization.prepare = async (attempt) => {
    if (!(await verifySubject())) throw new KnowledgeNotFoundError();
    return prepareAuthority(attempt);
  };

  const structureRevisionId = newId(route);
  const kind = 'content.knowledge.placement.move';
  return runCommand(
    deps.pool,
    commandOptions(actor, route, context, kind, placementId, { notebookId, ...input }, authorization),
    async (tx, { transactionId, time }) => {
      const current = await tx.query<{
        owner_account_id: string;
        structure_revision_id: string;
        structure_revision_number: string;
      }>(
        `SELECT owner_account_id,structure_revision_id,structure_revision_number FROM content.knowledge_notebook
         WHERE route=$1 AND notebook_id=$2 FOR UPDATE`,
        [route, notebookId],
      );
      const notebook = current.rows[0];
      if (!notebook || notebook.owner_account_id !== notebookOwner.owner_account_id) throw new KnowledgeNotFoundError();
      if (notebook.structure_revision_id !== input.expectedStructureRevisionId) throw new RevisionPreconditionError();

      const selected = await tx.query<KnowledgePlacementState>(
        `SELECT placement_id,document_id,parent_id,position::text AS position,subtree_height
         FROM content.knowledge_placement WHERE route=$1 AND notebook_id=$2 AND placement_id=$3`,
        [route, notebookId, placementId],
      );
      const moving = selected.rows[0];
      if (!moving) throw new KnowledgeNotFoundError();
      const sourcePath = await knowledgeAncestorPath(tx, route, notebookId, placementId);
      const stableSourcePath: StableAncestor[] = sourcePath.map(({ placement_id, parent_id }) => ({
        placementId: placement_id,
        parentId: parent_id,
      }));
      if (
        sourcePath[0]?.placement_id !== placementId ||
        sourcePath.length > KNOWLEDGE_ANCESTOR_LIMIT + 1 ||
        !isCompleteStableAncestorPath(stableSourcePath, KNOWLEDGE_ANCESTOR_LIMIT)
      )
        throw new KnowledgeInvalidInputError();
      const sourceParentPath = sourcePath.slice(1);

      const destinationPath =
        input.destinationParentPlacementId === null
          ? []
          : await knowledgeAncestorPath(tx, route, notebookId, input.destinationParentPlacementId);
      if (
        (input.destinationParentPlacementId !== null &&
          (destinationPath[0]?.placement_id !== input.destinationParentPlacementId ||
            destinationPath.length > KNOWLEDGE_ANCESTOR_LIMIT + 1 ||
            !isCompleteStableAncestorPath(
              destinationPath.map(({ placement_id, parent_id }) => ({
                placementId: placement_id,
                parentId: parent_id,
              })),
              KNOWLEDGE_ANCESTOR_LIMIT,
            ))) ||
        destinationPath.some(({ placement_id }) => placement_id === placementId) ||
        destinationPath.length > KNOWLEDGE_ANCESTOR_LIMIT + 1
      )
        throw new KnowledgeInvalidInputError();
      if (destinationPath.length + moving.subtree_height > KNOWLEDGE_ANCESTOR_LIMIT)
        throw new KnowledgeInvalidInputError();

      let beforePosition: bigint | null = null;
      if (input.beforePlacementId !== null) {
        const anchor = await tx.query<{ parent_id: string | null; position: string }>(
          `SELECT parent_id,position::text AS position FROM content.knowledge_placement
           WHERE route=$1 AND notebook_id=$2 AND placement_id=$3`,
          [route, notebookId, input.beforePlacementId],
        );
        const row = anchor.rows[0];
        if (!row || row.parent_id !== input.destinationParentPlacementId) throw new KnowledgeNotFoundError();
        beforePosition = BigInt(row.position);
      }

      const sameParent = moving.parent_id === input.destinationParentPlacementId;
      if (sameParent) {
        const [next] = await knowledgeSiblings(tx, route, notebookId, moving.parent_id, {
          direction: 'after',
          anchor: { position: moving.position, placementId },
          limit: 1,
        });
        const currentNext = next?.placement_id ?? null;
        if (currentNext === input.beforePlacementId)
          return noEffect({ notebookId, placementId, structureRevisionId: notebook.structure_revision_id });
      }

      const currentRevisionNumber = BigInt(notebook.structure_revision_number);
      const nextRevisionNumber = currentRevisionNumber + 1n;
      const currentPosition = BigInt(moving.position);
      const [left] = await knowledgeSiblings(tx, route, notebookId, input.destinationParentPlacementId, {
        direction: 'before',
        omit: placementId,
        ...(beforePosition === null || input.beforePlacementId === null
          ? {}
          : { anchor: { position: beforePosition.toString(), placementId: input.beforePlacementId } }),
        limit: 1,
      });
      const leftPosition = left ? BigInt(left.position) : null;
      let nextPosition: bigint | null = null;
      if (beforePosition === null) {
        if (leftPosition === null) nextPosition = 0n;
        else if (leftPosition + KNOWLEDGE_ORDER_GAP <= MAX_KNOWLEDGE_POSITION)
          nextPosition = leftPosition + KNOWLEDGE_ORDER_GAP;
      } else if (leftPosition === null) {
        if (beforePosition >= KNOWLEDGE_ORDER_GAP) nextPosition = beforePosition - KNOWLEDGE_ORDER_GAP;
      } else if (beforePosition - leftPosition > 1n) {
        nextPosition = leftPosition + (beforePosition - leftPosition) / 2n;
      }

      let changes: readonly KnowledgePositionChange[];
      if (nextPosition === null) {
        changes = await rebalanceKnowledgeSiblings(
          tx,
          route,
          notebookId,
          moving,
          input.destinationParentPlacementId,
          input.beforePlacementId,
          beforePosition,
        );
      } else {
        changes = [
          {
            placementId,
            documentId: moving.document_id,
            oldParentId: moving.parent_id,
            oldPosition: currentPosition,
            parentId: input.destinationParentPlacementId,
            position: nextPosition,
            action: sameParent ? 'placement_reordered' : 'placement_moved',
          },
        ];
      }
      const moved = changes.find(({ placementId: changedId }) => changedId === placementId);
      if (!moved) throw new Error('Knowledge move did not produce the selected placement change');

      await saveKnowledgeStructureRevision(
        tx,
        route,
        notebookId,
        structureRevisionId,
        nextRevisionNumber,
        transactionId,
        time,
        sameParent ? 'placement_reordered' : 'placement_moved',
      );

      const roots = new Map<string, { parentId: string | null; rootPageId: string | null }>();
      const rootKey = (parentId: string | null) => parentId ?? '';
      const ensureRoot = async (parentId: string | null) => {
        const key = rootKey(parentId);
        const existing = roots.get(key);
        if (existing) return existing;
        const rootPageId = await knowledgeStructureRoot(tx, route, notebookId, parentId, currentRevisionNumber);
        const root = { parentId, rootPageId };
        roots.set(key, root);
        return root;
      };
      for (const change of changes) {
        const root = await ensureRoot(change.oldParentId);
        const removed = await removeKnowledgeOrderEntry(tx, route, notebookId, root.rootPageId, {
          placementId: change.placementId,
          position: change.oldPosition!,
        });
        if (!removed.removed) throw new Error('Knowledge move could not find its previous ordered placement');
        root.rootPageId = removed.rootPageId;
      }
      for (const change of changes) {
        const root = await ensureRoot(change.parentId);
        root.rootPageId = await insertKnowledgeOrderEntry(tx, route, notebookId, root.rootPageId, {
          placementId: change.placementId,
          documentId: change.documentId,
          parentId: change.parentId,
          position: change.position,
        });
      }

      for (const change of changes) {
        await tx.query(
          `UPDATE content.knowledge_placement SET parent_id=$4,position=$5
           WHERE route=$1 AND notebook_id=$2 AND placement_id=$3`,
          [route, notebookId, change.placementId, change.parentId, change.position.toString()],
        );
        await saveKnowledgeStructureChange(tx, route, notebookId, nextRevisionNumber, change);
      }
      if (!sameParent) {
        await refreshKnowledgeSubtreeHeights(tx, route, notebookId, [sourceParentPath, destinationPath]);
      }
      for (const root of roots.values())
        await saveKnowledgeStructureRoot(tx, route, notebookId, root.parentId, nextRevisionNumber, root.rootPageId);

      await tx.query(
        `UPDATE content.knowledge_notebook SET structure_revision_id=$3,structure_revision_number=$4
         WHERE route=$1 AND notebook_id=$2`,
        [route, notebookId, structureRevisionId, nextRevisionNumber.toString()],
      );
      return {
        value: { notebookId, placementId, structureRevisionId },
        events: [
          {
            type: STRUCTURE_CHANGED_EVENT,
            subject: notebookId,
            data: {
              notebookId,
              structureRevisionId,
              revisionNumber: nextRevisionNumber.toString(),
              action: sameParent ? 'placement_reordered' : 'placement_moved',
              placementId,
            },
          },
        ],
      };
    },
  );
}

export async function reviseKnowledgeDocument(
  deps: KnowledgeDependencies,
  actor: Actor,
  documentId: string,
  input: KnowledgeReviseDocumentInput,
  context: KnowledgeCommandContext,
  collaboration?: Readonly<{ notebookId: string; authorization?: CommandAuthorization }>,
) {
  context = { ...context };
  input = structuredClone(input);
  const owner = await knowledgeOwner(deps.pool, documentId, context.deadline);
  if (!owner || (collaboration && owner.notebook_id !== collaboration.notebookId)) throw new KnowledgeNotFoundError();
  const destination = input.unsharedDestination;
  if (destination && (collaboration || destination.notebookId !== owner.notebook_id))
    throw new KnowledgeNotFoundError();
  const base =
    collaboration?.authorization ?? (await accountUpdateAuthorization(deps, actor, owner.owner_account_id, context));
  const authorId = accountId(actor);
  const isCollaborator = authorId !== owner.owner_account_id;
  const document = measureCommandSyncPhase('knowledge_body_prepare', () => storedBody(input));
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      const accounts = await measureCommandPhase('knowledge_account_lock', () =>
        lockKnowledgeRevisionAccounts(tx, authorId, owner.owner_account_id, owner.route),
      );
      if (accounts === 'owner_unavailable') throw new KnowledgeNotFoundError();
      if (accounts === 'author_unavailable') throw base.denied();
      const lock = () =>
        measureCommandPhase('knowledge_notebook_lock', () =>
          lockKnowledgeRevisionNotebook(tx, owner, documentId, input.expectedHeadRevisionId, document.title),
        );
      // An editor needs the notebook fence before reading grants. The owner checks account authority first.
      if (isCollaborator) await lock();
      const mode = await base.authorize(tx, attempt, evidence);
      if (!isCollaborator) await lock();
      await requireKnowledgeDocumentEligible(tx, owner.route, documentId);
      return mode;
    },
  };
  const revisionId = newId(owner.route);
  const kind = 'content.knowledge.document.revise';
  return runCommand(
    deps.pool,
    commandOptions(actor, owner.route, context, kind, documentId, input, authorization),
    async (tx, { transactionId, time }) => {
      const current = await measureCommandPhase('knowledge_document_lock', () =>
        tx.query<{ head_revision_id: string; notebook_id: string; title: string }>(
          `SELECT d.head_revision_id,d.notebook_id,r.title FROM content.knowledge_document d
           JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
           WHERE d.route=$1 AND d.document_id=$2 FOR UPDATE OF d`,
          [owner.route, documentId],
        ),
      );
      const row = current.rows[0];
      if (!row || row.notebook_id !== owner.notebook_id) throw new KnowledgeNotFoundError();
      if (row.head_revision_id !== input.expectedHeadRevisionId) throw new RevisionPreconditionError();
      // The authorization fence locks the notebook before receipt lookup. Replays only
      // acknowledge the original write. Every new guarded revision checks installed grants here.
      if (destination) {
        if (!(await isKnowledgeNotebookUnshared(tx, { route: owner.route, id: owner.notebook_id })))
          throw new KnowledgeNotebookSharedError();
        const reviewed = await nativeSourceQuery(tx, revisionDestination, {
          route: owner.route,
          notebook_id: owner.notebook_id,
          document_id: documentId,
          placement_id: destination.placementId,
          structure_revision_id: destination.structureRevisionId,
          metadata_revision_id: destination.metadataRevisionId,
        });
        if (!reviewed.matches) throw new RevisionPreconditionError();
      }
      if (isCollaborator && document.mediaIds.length > 0) {
        const previous = await tx.query<{ media_ids: string[] }>(
          `SELECT media_ids FROM content.knowledge_revision
           WHERE route=$1 AND document_id=$2 AND revision_id=$3`,
          [owner.route, documentId, row.head_revision_id],
        );
        const allowed = new Set(previous.rows[0]?.media_ids);
        if (document.mediaIds.some((mediaId) => !allowed.has(mediaId))) throw new MediaUnavailableError();
      }
      await measureCommandPhase('knowledge_revision_write', async () => {
        await tx.query(
          `INSERT INTO content.knowledge_revision
          (route,document_id,revision_id,title,language,canonical_bytes,body_sha256,licence,subject_ids,author_account_id,recorded_transaction_id,created_at,reference_manifest,copy_provenance,media_ids,
           private_basis_known,private_basis_document_id,private_basis_revision_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,
           (SELECT copy_provenance FROM content.knowledge_revision WHERE route=$1 AND document_id=$2 AND revision_id=$14),$15,
           true,$2,$14)`,
          [
            owner.route,
            documentId,
            revisionId,
            document.title,
            document.language,
            document.canonicalBytes,
            document.sha256,
            document.licence,
            document.subjectIds,
            authorId,
            transactionId,
            authoritativeTimeValue(time),
            JSON.stringify(document.references),
            row.head_revision_id,
            document.mediaIds,
          ],
        );
        await tx.query(
          `UPDATE content.knowledge_document SET head_revision_id=$3,title_key=$4 WHERE route=$1 AND document_id=$2`,
          [owner.route, documentId, revisionId, knowledgeTitleKey(document.title)],
        );
        if (document.title !== row.title)
          await invalidateTitles.run(tx, { route: owner.route, notebook_id: owner.notebook_id });
      });
      if (!isCollaborator) {
        await measureCommandPhase('knowledge_media_claim', () =>
          claimKnowledgeMedia(tx, { mediaIds: document.mediaIds, documentId, revisionId, author: actor }),
        );
      }
      return {
        value: { documentId, revisionId },
        events: [
          {
            type: DOCUMENT_REVISED_EVENT,
            subject: documentId,
            data: { documentId, previousRevisionId: row.head_revision_id, revisionId },
          },
        ],
      };
    },
  );
}

export async function setKnowledgePublication(
  deps: KnowledgeDependencies,
  actor: Actor,
  documentId: string,
  input: KnowledgePublicationInput,
  context: KnowledgeCommandContext,
) {
  context = { ...context };
  input = structuredClone(input);
  const owner = await knowledgeOwner(deps.pool, documentId, context.deadline);
  if (!owner) throw new KnowledgeNotFoundError();
  const base = fenceKnowledgeAuthorization(
    await accountUpdateAuthorization(deps, actor, owner.owner_account_id, context),
    owner.route,
    owner.notebook_id,
    owner.owner_account_id,
    documentId,
  );
  const kind = 'content.knowledge.document.publication';
  const selection = input.revisionId === null ? null : input;
  const options = commandOptions(actor, owner.route, context, kind, documentId, input, base);
  if (selection) {
    const replay = await preflightCommandReceipt<{
      documentId: string;
      publicationId: string | null;
      revisionId?: string;
    }>(deps.pool, options);
    if (replay) return replay;
  }
  let previewFailure: { cause: unknown } | undefined;
  let previewGeneration: string | undefined;
  const authorization: CommandAuthorization = selection
    ? {
        ...base,
        async prepare(attempt) {
          previewFailure = undefined;
          previewGeneration = undefined;
          try {
            const { value, lifecycleGeneration } = await readKnowledgePublicationPreview(
              deps,
              owner.owner_account_id,
              owner.notebook_id,
              documentId,
              selection,
              { actor, deadline: context.deadline },
            );
            if (value.previewSha256 !== selection.previewSha256) throw new RevisionPreconditionError();
            previewGeneration = lifecycleGeneration;
          } catch (cause) {
            // Owner authorization still fences replay. A stale projection prevents a fresh effect.
            previewFailure = {
              cause: cause instanceof KnowledgeNotFoundError ? new RevisionPreconditionError() : cause,
            };
          }
          return base.prepare!(attempt);
        },
      }
    : base;
  const allocatedPublicationId = input.revisionId === null ? null : newId(owner.route);
  return runCommand<{ documentId: string; publicationId: string | null; revisionId?: string }>(
    deps.pool,
    { ...options, authorization },
    async (tx, { transactionId, time }) => {
      if (previewFailure) throw previewFailure.cause;
      const current = await tx.query<{
        notebook_id: string;
        head_revision_id: string;
        current_publication_id: string | null;
        lifecycle_generation: string;
      }>(
        `SELECT notebook_id,head_revision_id,current_publication_id,lifecycle_generation::text FROM content.knowledge_document
         WHERE route=$1 AND document_id=$2 FOR UPDATE`,
        [owner.route, documentId],
      );
      const document = current.rows[0];
      if (!document || document.notebook_id !== owner.notebook_id) throw new KnowledgeNotFoundError();
      if (
        document.head_revision_id !== input.expectedHeadRevisionId ||
        document.current_publication_id !== input.expectedPublicationId ||
        (selection !== null && document.lifecycle_generation !== previewGeneration)
      )
        throw new RevisionPreconditionError();

      let previous: { publication_id: string; revision_id: string; subject_id: string } | null = null;
      if (document.current_publication_id !== null) {
        const existing = await tx.query<{ publication_id: string; revision_id: string; subject_id: string }>(
          `SELECT publication_id,revision_id,subject_id FROM content.knowledge_publication
           WHERE route=$1 AND document_id=$2 AND publication_id=$3`,
          [owner.route, documentId, document.current_publication_id],
        );
        previous = existing.rows[0] ?? null;
      }
      if (input.revisionId === null) {
        if (!previous) return noEffect({ documentId, publicationId: null });
        await tx.query(
          `UPDATE content.knowledge_document
           SET current_publication_id=NULL,lifecycle_generation=lifecycle_generation+1
           WHERE route=$1 AND document_id=$2`,
          [owner.route, documentId],
        );
        return {
          value: { documentId, publicationId: null },
          events: [
            {
              type: PUBLICATION_EVENT,
              subject: documentId,
              data: {
                action: 'withdrawn',
                documentId,
                publicationId: previous.publication_id,
                revisionId: previous.revision_id,
                subjectId: previous.subject_id,
              },
            },
          ],
        };
      }

      const revision = await tx.query<{ body_sha256: Buffer }>(
        `SELECT body_sha256 FROM content.knowledge_revision
         WHERE route=$1 AND document_id=$2 AND revision_id=$3`,
        [owner.route, documentId, input.revisionId],
      );
      const selected = revision.rows[0];
      if (!selected) throw new KnowledgeNotFoundError();
      const admitted = await tx.query<{ publication_id: string }>(
        `SELECT s.publication_id FROM content.knowledge_publication_selection s
         JOIN content.knowledge_document d ON d.route=s.route AND d.document_id=s.document_id
           AND d.lifecycle_generation=s.lifecycle_generation
         WHERE s.route=$1 AND s.document_id=$2 AND s.revision_id=$3`,
        [owner.route, documentId, input.revisionId],
      );
      const publicationId = admitted.rows[0]?.publication_id ?? allocatedPublicationId;
      if (!publicationId) throw new Error('A selected publication needs an identity');
      if (document.current_publication_id === publicationId)
        return noEffect({ documentId, publicationId, revisionId: input.revisionId });
      const subject = await tx.query<{ subject_id: string }>(
        `SELECT n.subject_id FROM content.knowledge_document d
         JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
         WHERE d.route=$1 AND d.document_id=$2`,
        [owner.route, documentId],
      );
      const subjectId = subject.rows[0]?.subject_id;
      if (!subjectId) throw new KnowledgeNotFoundError();
      if (!admitted.rows[0]) {
        await tx.query(
          `INSERT INTO content.knowledge_publication
          (route,document_id,publication_id,revision_id,subject_id,body_sha256,recorded_transaction_id,published_at,lifecycle_generation)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,
           (SELECT lifecycle_generation FROM content.knowledge_document WHERE route=$1 AND document_id=$2))`,
          [
            owner.route,
            documentId,
            publicationId,
            input.revisionId,
            subjectId,
            selected.body_sha256,
            transactionId,
            authoritativeTimeValue(time),
          ],
        );
        await tx.query(
          `INSERT INTO content.knowledge_publication_selection
          (route,document_id,lifecycle_generation,revision_id,publication_id)
         SELECT route,document_id,lifecycle_generation,revision_id,publication_id
         FROM content.knowledge_publication
         WHERE route=$1 AND document_id=$2 AND publication_id=$3
         `,
          [owner.route, documentId, publicationId],
        );
      }
      await tx.query(
        `UPDATE content.knowledge_document SET current_publication_id=$3
         WHERE route=$1 AND document_id=$2`,
        [owner.route, documentId, publicationId],
      );
      await publishKnowledgeMedia(tx, { documentId, revisionId: input.revisionId, publicationId, author: actor });
      return {
        value: { documentId, publicationId, revisionId: input.revisionId },
        events: [
          {
            type: PUBLICATION_EVENT,
            subject: documentId,
            data: {
              action: 'selected',
              documentId,
              publicationId,
              revisionId: input.revisionId,
              subjectId,
            },
          },
        ],
      };
    },
  );
}
