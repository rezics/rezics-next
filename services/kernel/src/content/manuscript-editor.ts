import { createHmac } from 'node:crypto';
import {
  authoritativeTimeValue,
  mintReadTime,
  noEffect,
  principalCommandIdentity,
  releaseOperationalTime,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import type { AccountActor, Resource } from '../request/access.ts';
import { derivedId, partitionOf, routeOf } from '../route/route.ts';
import {
  accessCheck,
  accessCommandAuthorization,
  commandAccessContext,
  isManuscriptEditorOwner,
  readManuscriptEditor,
  replaceManuscriptEditor,
  shareAdmittedAccount,
  verifyManuscriptEditor,
  type ManuscriptEditorScope,
  type ManuscriptEditorRecipient,
} from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import { InvalidDocumentError } from './document.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { HostedCommandDependencies } from './hosted-chapters-commands.ts';
import type { HostedCommandContext } from './hosted-chapters-model.ts';
import { prepareManuscriptOwner } from './manuscript-authority.ts';
import { copyManuscriptOpening, lockManuscript, type ManuscriptWrite } from './manuscript-store.ts';
import { reserveManuscriptTitleLocator } from './manuscript-title-erasure.ts';
import media from './manuscript-title-media.sql';
import opening from './manuscript-editor-opening.sql';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { orderItems, orderWindow, swapOrder, type OrderQuery, type OrderSwap } from './manuscript-order.ts';
import { withReadConnection } from './read-connection.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';

const manage = 'manuscript:manage_editors';
const edit = { title: 'manuscript:edit_title', order: 'manuscript:reorder_chapters' } as const;
type Deps = HostedCommandDependencies;
type Recipient = ManuscriptEditorRecipient | null;
type Change = { recipient: Recipient } | { title: string } | OrderSwap;
const deny = () => new ContentNotFoundError();

function target(actor: AccountActor, catalogueId: string) {
  const route = routeOf(catalogueId);
  if (route === null || actor.requestedBy !== null) throw deny();
  return { route, id: catalogueId };
}

function tag(
  deps: Deps,
  actor: AccountActor,
  book: Resource,
  scope: ManuscriptEditorScope,
  revision: string,
  binding: string,
) {
  const mac = createHmac('sha256', deps.routeKey)
    .update(
      JSON.stringify([
        'manuscript-' + scope,
        book.id,
        actor.accountId,
        actor.authnEpoch,
        actor.clientId,
        revision,
        binding,
      ]),
    )
    .digest('base64url');
  return '"' + revision + '.' + mac + '"';
}

function parameters(book: Resource) {
  return { route: book.route, catalogue_id: book.id };
}

/** Collect fresh Access evidence outside the opening snapshot, then re-read its exact interval and membership. */
async function observe(
  deps: Deps,
  actor: AccountActor,
  book: Resource,
  deadline: number,
  management: boolean,
  scope: ManuscriptEditorScope,
  rows?: Awaited<ReturnType<typeof orderWindow>>['rows'],
) {
  const time = await withReadConnection(deps.pool, deadline, ({ client }) => mintReadTime(client, deps.clock));
  try {
    const check = await accessCheck(deps.access, actor, management ? manage : edit[scope], book, {
      pool: deps.pool,
      deadline,
      time,
    });
    const owned = management ? await prepareManuscriptOwner(deps, book.id, { actor, deadline }) : null;
    return await snapshot(deps, book.id, { deadline }, async (client) => {
      if (!(await check(client, time))) throw deny();
      if (owned && (!(await owned(client)) || !(await isManuscriptEditorOwner(client, actor)))) throw deny();
      const row = await opening.run(client, { ...parameters(book), include_title: scope === 'title' });
      if (!row || row.title == null) throw deny();
      const selection = management ? await readManuscriptEditor(client, book, time, scope) : null;
      const binding = selection
        ? 'manage/' + selection.version
        : await verifyManuscriptEditor(client, book, time, actor, row.author_account_id, undefined, scope);
      if (!binding || (scope === 'title' && !management && !row.title)) throw deny();
      return {
        title: row.title,
        version: row.version,
        revision: scope === 'title' ? row.head_revision_id : row.structure_id,
        items: rows ? await orderItems(client, book.id, row.author_account_id, rows) : [],
        recipient: selection?.recipient ?? null,
        binding,
      };
    });
  } finally {
    releaseOperationalTime(time);
  }
}

export async function readManuscriptTitle(
  deps: Deps,
  actor: AccountActor,
  catalogueId: string,
  deadline: number,
  management: boolean,
) {
  const book = target(actor, catalogueId);
  const initial = await observe(deps, actor, book, deadline, management, 'title');
  const { value, anchor } = await observe(deps, actor, book, deadline, management, 'title');
  if (
    initial.anchor.epoch !== anchor.epoch ||
    initial.value.version !== value.version ||
    initial.value.revision !== value.revision ||
    initial.value.binding !== value.binding ||
    initial.value.title !== value.title
  )
    throw deny();
  return {
    anchor,
    title: value.title,
    recipient: value.recipient,
    etag: tag(deps, actor, book, 'title', value.revision, value.binding),
  };
}

export async function readManuscriptOrder(
  deps: Deps,
  actor: AccountActor,
  catalogueId: string,
  deadline: number,
  management: boolean,
  query: OrderQuery,
) {
  const book = target(actor, catalogueId);
  const initial = await observe(deps, actor, book, deadline, management, 'order');
  const { revision, binding } = initial.value;
  const etag = tag(deps, actor, book, 'order', revision, binding);
  const page = await orderWindow(deps, book, deadline, revision, etag, initial.anchor.epoch, query);
  // Re-admit the same grant and current opening after the ordered read. Narrow
  // the labels against the live, exact chapter pins in that closing snapshot.
  const { value, anchor } = await observe(deps, actor, book, deadline, management, 'order', page.rows);
  if (initial.anchor.epoch !== anchor.epoch || binding !== value.binding) throw deny();
  if (
    revision !== value.revision ||
    initial.value.version !== value.version ||
    (query.focus !== undefined && value.items[0]?.occurrenceId !== query.focus)
  )
    throw new RevisionPreconditionError();
  return {
    anchor,
    etag,
    recipient: value.recipient,
    page: { catalogueId, revisionId: revision, items: value.items, nextCursor: page.nextCursor },
  };
}

async function history(tx: CommandTransaction, kind: string, book: Resource, owner: string, changed: boolean) {
  const accounts = [{ accountRoute: book.route, accountId: owner, roles: ACCOUNT_ROLE_BITS.author }];
  await declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

export async function writeManuscriptEdit(
  deps: Deps,
  actor: AccountActor,
  catalogueId: string,
  validator: string,
  scope: ManuscriptEditorScope,
  input: Change,
  context: HostedCommandContext,
) {
  const book = target(actor, catalogueId);
  const { route } = book;
  const { idempotencyKey: key, deadline } = context;
  if (scope !== 'order' && scope !== 'title') throw new InvalidDocumentError();
  const change = structuredClone(input);
  if (!change || typeof change !== 'object' || Array.isArray(change)) throw new InvalidDocumentError();
  const management = 'recipient' in change;
  const ordering = 'firstOccurrenceId' in change;
  if (Object.keys(change).length !== (ordering ? 2 : 1) || (ordering && management)) throw new InvalidDocumentError();
  if (
    ordering &&
    (scope !== 'order' ||
      routeOf(change.firstOccurrenceId) !== route ||
      routeOf(change.secondOccurrenceId) !== route ||
      change.firstOccurrenceId === change.secondOccurrenceId)
  )
    throw new InvalidDocumentError();
  if (
    !management &&
    !ordering &&
    (scope !== 'title' ||
      typeof change.title !== 'string' ||
      !change.title.trim() ||
      change.title.includes('\0') ||
      !change.title.isWellFormed() ||
      change.title.length > 512 ||
      [...change.title].length > 256)
  )
    throw new InvalidDocumentError();
  if (management && change.recipient !== null) {
    const recipient = change.recipient;
    if (
      !recipient ||
      typeof recipient !== 'object' ||
      typeof recipient.id !== 'string' ||
      routeOf(recipient.id) === null ||
      (recipient.kind === 'account'
        ? Object.keys(recipient).length !== 2
        : recipient.kind !== 'organization' ||
          (recipient.role !== 'member' && recipient.role !== 'owner') ||
          Object.keys(recipient).length !== 3)
    )
      throw new InvalidDocumentError();
  }
  const kind = management
    ? scope === 'title'
      ? 'content.manuscript.set_title_editor'
      : 'content.manuscript.set_order_editor'
    : ordering
      ? 'content.manuscript.reorder_chapters'
      : 'content.manuscript.edit_title';
  const expected = validator.slice(1, 37);
  if (!/^"[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}"$/.test(validator) || routeOf(expected) !== route)
    throw new RevisionPreconditionError();
  const access = { pool: deps.pool, deadline };
  const base = await accessCommandAuthorization(
    deps.access,
    actor,
    management ? manage : edit[scope],
    book,
    access,
    deny,
  );
  const revisionId = derivedId(
    catalogueId,
    createHmac('sha256', deps.routeKey)
      .update(JSON.stringify([kind, actor.accountId, key]))
      .digest('hex'),
    route,
  );
  const digest = requestDigest(kind, actor, { catalogueId, validator, change });
  if (!management && !ordering) {
    // Keep unadmitted requests out of the editor-home locator. The actual writer
    // repeats both the native decision and the interval check before receipt lookup.
    const observed = await observe(deps, actor, book, deadline, false, scope);
    if (tag(deps, actor, book, scope, expected, observed.value.binding) !== validator) throw deny();
    if (!(await reserveManuscriptTitleLocator(deps.pool, actor.accountId, catalogueId, deadline))) throw deny();
  }
  let write: ManuscriptWrite;
  let selection: Awaited<ReturnType<typeof readManuscriptEditor>>;
  let currentHead: string;
  let editable: boolean;
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      const proof = await base.prepare!(attempt);
      const owned = management ? await prepareManuscriptOwner(deps, catalogueId, { actor, deadline }, attempt) : null;
      return { proof, owned };
    },
    async authorize(tx, attempt, prepared) {
      const { proof, owned } = prepared as {
        proof: unknown;
        owned: Awaited<ReturnType<typeof prepareManuscriptOwner>> | null;
      };
      if ((await base.authorize(tx, attempt, proof)) !== 'execute') throw deny();
      const admission = commandAccessContext(access, attempt);
      if (
        management &&
        (!owned ||
          !(await owned(tx, attempt.time)) ||
          !(await isManuscriptEditorOwner(tx, actor)) ||
          !(await shareAdmittedAccount(tx, actor, admission)))
      )
        throw deny();
      const row = await opening.run(tx, { ...parameters(book), include_title: scope === 'title' });
      if (!row || row.title == null || (await lockErasureFence(tx, row.author_account_id)) !== null) throw deny();
      currentHead = row.head_revision_id;
      editable = scope !== 'title' || !!row.title;
      write = {
        route,
        authorId: row.author_account_id,
        catalogueId,
        documentId: catalogueId,
        revisionId: management || ordering ? currentHead : revisionId,
        expectedRevisionId: scope === 'order' ? currentHead : expected,
        visibility: null,
      };
      await lockManuscript(tx, write);
      if (scope === 'order') {
        const structure = await hostedCatalogue(tx, book.id, true);
        if (!structure || structure.thread_id !== null) throw deny();
        currentHead = structure.head_revision_id;
      }
      if (management) {
        if (row.author_account_id !== actor.accountId) throw deny();
        selection = await readManuscriptEditor(tx, book, attempt.time, scope);
      } else {
        const binding = await verifyManuscriptEditor(
          tx,
          book,
          attempt.time,
          actor,
          row.author_account_id,
          {
            tx,
            context: admission,
          },
          scope,
        );
        if (!editable || !binding || tag(deps, actor, book, scope, expected, binding) !== validator) throw deny();
      }
      return 'execute';
    },
  };
  return runCommand<{ catalogueId: string; revisionId?: string }>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline,
      clock: deps.clock,
      receipt: { kind, key, digest },
      authorization,
    },
    async (tx, { time, transactionId }) => {
      if (expected !== currentHead) throw new RevisionPreconditionError();
      if ('recipient' in change) {
        const { version, recipient } = selection;
        if (tag(deps, actor, book, scope, expected, 'manage/' + version) !== validator)
          throw new RevisionPreconditionError();
        if (!editable && change.recipient) throw new RevisionPreconditionError();
        const unchanged =
          recipient === null
            ? change.recipient === null
            : change.recipient !== null &&
              recipient.id === change.recipient.id &&
              recipient.kind === change.recipient.kind &&
              (recipient.kind !== 'organization' ||
                (change.recipient.kind === 'organization' && recipient.role === change.recipient.role));
        await history(tx, kind, book, write.authorId, !unchanged);
        const result = await replaceManuscriptEditor(tx, book, version, change.recipient, scope);
        if (result === 'stale') throw new RevisionPreconditionError();
        const value = { catalogueId };
        if (result === 'unchanged') return noEffect(value);
        return {
          value,
          events: [
            {
              type:
                scope === 'title'
                  ? 'com.rezics.content.manuscript.title-editor.changed.v1'
                  : 'com.rezics.content.manuscript.order-editor.changed.v1',
              subject: catalogueId,
              data: value,
            },
          ],
        };
      }
      await history(tx, kind, book, write.authorId, true);
      if ('firstOccurrenceId' in change)
        return swapOrder(tx, book, write.authorId, expected, change, {
          revisionId,
          transactionId,
          recordedAt: authoritativeTimeValue(time),
        });
      const saved = await copyManuscriptOpening(
        tx,
        write,
        { transactionId, recordedAt: authoritativeTimeValue(time) },
        { title: change.title, accountId: actor.accountId },
      );
      if (saved.mediaIds.length) {
        const checked = await media.run(tx, {
          ...parameters(book),
          author_id: write.authorId,
          ids: [...saved.mediaIds],
        });
        if (checked.length !== saved.mediaIds.length) throw deny();
      }
      return {
        value: { catalogueId, revisionId },
        events: [
          {
            type: 'com.rezics.content.manuscript.title-edited.v1',
            subject: catalogueId,
            data: { catalogueId, revisionId },
          },
        ],
      };
    },
  );
}
