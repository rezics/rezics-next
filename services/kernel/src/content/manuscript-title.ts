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
import opening from './manuscript-title-read.sql';
import { withReadConnection } from './read-connection.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';

const manage = 'manuscript:manage_editors';
const edit = 'manuscript:edit_title';
type Deps = HostedCommandDependencies;
type Recipient = ManuscriptEditorRecipient | null;
type Change = { recipient: Recipient } | { title: string };
const deny = () => new ContentNotFoundError();

function target(actor: AccountActor, catalogueId: string) {
  const route = routeOf(catalogueId);
  if (route === null || actor.requestedBy !== null) throw deny();
  return { route, id: catalogueId };
}

function tag(deps: Deps, actor: AccountActor, book: Resource, revision: string, binding: string) {
  const mac = createHmac('sha256', deps.routeKey)
    .update(
      JSON.stringify([
        'manuscript-title',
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
async function observe(deps: Deps, actor: AccountActor, book: Resource, deadline: number, management: boolean) {
  const time = await withReadConnection(deps.pool, deadline, ({ client }) => mintReadTime(client, deps.clock));
  try {
    const check = await accessCheck(deps.access, actor, management ? manage : edit, book, {
      pool: deps.pool,
      deadline,
      time,
    });
    const owned = management ? await prepareManuscriptOwner(deps, book.id, { actor, deadline }) : null;
    return await snapshot(deps, book.id, { deadline }, async (client) => {
      if (!(await check(client, time))) throw deny();
      if (owned && (!(await owned(client)) || !(await isManuscriptEditorOwner(client, actor)))) throw deny();
      const row = await opening.run(client, parameters(book));
      if (!row || row.title == null) throw deny();
      const selection = management ? await readManuscriptEditor(client, book, time) : null;
      const binding = selection
        ? 'manage/' + selection.version
        : await verifyManuscriptEditor(client, book, time, actor, row.author_account_id);
      if (!binding || (!management && !row.title)) throw deny();
      return {
        title: row.title,
        version: row.version,
        revision: row.head_revision_id,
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
  const initial = await observe(deps, actor, book, deadline, management);
  const { value, anchor } = await observe(deps, actor, book, deadline, management);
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
    etag: tag(deps, actor, book, value.revision, value.binding),
  };
}

async function history(tx: CommandTransaction, kind: string, book: Resource, owner: string, changed: boolean) {
  const accounts = [{ accountRoute: book.route, accountId: owner, roles: ACCOUNT_ROLE_BITS.author }];
  await declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

export async function writeManuscriptTitle(
  deps: Deps,
  actor: AccountActor,
  catalogueId: string,
  validator: string,
  input: Change,
  context: HostedCommandContext,
) {
  const book = target(actor, catalogueId);
  const { route } = book;
  const { idempotencyKey: key, deadline } = context;
  const change = structuredClone(input);
  if (!change || typeof change !== 'object' || Array.isArray(change) || Object.keys(change).length !== 1)
    throw new InvalidDocumentError();
  const management = 'recipient' in change;
  if (
    !management &&
    (typeof change.title !== 'string' ||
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
  const kind = management ? 'content.manuscript.set_title_editor' : 'content.manuscript.edit_title';
  const expected = validator.slice(1, 37);
  if (!/^"[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}"$/.test(validator) || routeOf(expected) !== route)
    throw new RevisionPreconditionError();
  const access = { pool: deps.pool, deadline };
  const base = await accessCommandAuthorization(deps.access, actor, management ? manage : edit, book, access, deny);
  const revisionId = derivedId(
    catalogueId,
    createHmac('sha256', deps.routeKey)
      .update(JSON.stringify([kind, actor.accountId, key]))
      .digest('hex'),
    route,
  );
  const digest = requestDigest(kind, actor, { catalogueId, validator, change });
  if (!management) {
    // Keep unadmitted requests out of the editor-home locator. The actual writer
    // repeats both the native decision and the interval check before receipt lookup.
    const observed = await observe(deps, actor, book, deadline, false);
    if (tag(deps, actor, book, expected, observed.value.binding) !== validator) throw deny();
    if (!(await reserveManuscriptTitleLocator(deps.pool, actor.accountId, catalogueId, deadline))) throw deny();
  }
  let write: ManuscriptWrite;
  let selection: Awaited<ReturnType<typeof readManuscriptEditor>>;
  let currentHead: string;
  let hasTitle: boolean;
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
      const scope = commandAccessContext(access, attempt);
      if (
        management &&
        (!owned ||
          !(await owned(tx, attempt.time)) ||
          !(await isManuscriptEditorOwner(tx, actor)) ||
          !(await shareAdmittedAccount(tx, actor, scope)))
      )
        throw deny();
      const row = await opening.run(tx, parameters(book));
      if (!row || row.title == null || (await lockErasureFence(tx, row.author_account_id)) !== null) throw deny();
      currentHead = row.head_revision_id;
      hasTitle = !!row.title;
      write = {
        route,
        authorId: row.author_account_id,
        catalogueId,
        documentId: catalogueId,
        revisionId: management ? currentHead : revisionId,
        expectedRevisionId: expected,
        visibility: null,
      };
      await lockManuscript(tx, write);
      if (management) {
        if (row.author_account_id !== actor.accountId) throw deny();
        selection = await readManuscriptEditor(tx, book, attempt.time);
      } else {
        const binding = await verifyManuscriptEditor(tx, book, attempt.time, actor, row.author_account_id, {
          tx,
          context: scope,
        });
        if (!hasTitle || !binding || tag(deps, actor, book, expected, binding) !== validator) throw deny();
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
        if (tag(deps, actor, book, expected, 'manage/' + version) !== validator) throw new RevisionPreconditionError();
        if (!hasTitle && change.recipient) throw new RevisionPreconditionError();
        const unchanged =
          recipient === null
            ? change.recipient === null
            : change.recipient !== null &&
              recipient.id === change.recipient.id &&
              recipient.kind === change.recipient.kind &&
              (recipient.kind !== 'organization' ||
                (change.recipient.kind === 'organization' && recipient.role === change.recipient.role));
        await history(tx, kind, book, write.authorId, !unchanged);
        const result = await replaceManuscriptEditor(tx, book, version, change.recipient);
        if (result === 'stale') throw new RevisionPreconditionError();
        const value = { catalogueId };
        if (result === 'unchanged') return noEffect(value);
        return {
          value,
          events: [
            { type: 'com.rezics.content.manuscript.title-editor.changed.v1', subject: catalogueId, data: value },
          ],
        };
      }
      await history(tx, kind, book, write.authorId, true);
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
