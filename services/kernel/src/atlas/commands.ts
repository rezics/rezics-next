import type { AtlasCommand, AtlasResult } from '@rezics/document/atlas';
import { authoritativeTimeValue, mintReadTime, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { newId, partitionOf } from '../route/route.ts';
import {
  activeAccounts,
  canEdit,
  conflict,
  denied,
  forbidden,
  invalid,
  prepareRealm,
  requireRoute,
  requireSubjects,
  validateDraft,
  type Config,
  type Head,
} from './policy.ts';
import { getHead, home, selectRevision } from './reads.ts';
import create from './create.sql';
import append from './append.sql';
import advance from './advance.sql';
import release from './release.sql';

type Change = Exclude<AtlasCommand, { action: 'create' }>;
type Advance = Pick<Head, 'latest' | 'published' | 'visibility' | 'retired'>;

export function nextHead(head: Head, input: Change): Advance {
  if (input.version !== head.version || head.retired !== (input.action === 'restore')) throw conflict();
  const { latest, published, visibility } = head;
  switch (input.action) {
    case 'edit':
      return { latest: latest + 1, published, visibility, retired: false };
    case 'publish':
      if (
        input.revision > latest ||
        (input.visibility !== 'private' && !!head.realm_id !== (input.visibility === 'realm'))
      )
        throw invalid();
      return {
        latest,
        published: input.visibility === 'private' ? null : input.revision,
        visibility: input.visibility,
        retired: false,
      };
    case 'retire':
    case 'restore':
      return { latest, published: null, visibility: 'private', retired: input.action === 'retire' };
  }
}

function appendRevision(
  db: AccessClient,
  id: string,
  revision: number,
  author: string,
  draft: ReturnType<typeof validateDraft>,
  at: string,
) {
  return db.query(append.sql, [
    requireRoute(id),
    id,
    revision,
    author,
    draft.title,
    draft.description,
    draft.subjectIds,
    draft.definition,
    at,
  ]);
}

// Check linked Subjects for the intended audience before the writer acquires its connection.
// The revision is immutable. Its author and the editor's authority are checked again in the command.
async function prepareRelease(
  config: Config,
  actor: AccountActor,
  realm: string | null,
  input: Extract<Change, { action: 'publish' }>,
  deadline: number,
) {
  const authorize = await prepareRealm(config, actor, realm, deadline);
  const item = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const head = await getHead(db, input.id);
    const permission = await authorize(db, await mintReadTime(db, config.clock));
    if (head.realm_id !== realm || !canEdit(head, actor.accountId, permission)) throw denied();
    return selectRevision(db, head, permission, true, input.revision);
  });
  await requireSubjects(
    config,
    input.visibility === 'public' ? { kind: 'anonymous' } : actor,
    { ...item, subjectIds: item.subject_ids },
    deadline,
  );
  return item.author_id;
}

function changed(id: string) {
  return { type: 'com.rezics.atlas.changed.v1', subject: id, data: { atlasId: id } };
}

export async function writeAtlas(
  config: Config,
  actor: AccountActor,
  account: CommandAuthorization,
  deadline: number,
  key: string,
  input: AtlasCommand,
) {
  if (
    !actor.scopes.includes('atlas:read') ||
    account.resource.id !== actor.accountId ||
    account.action !== 'atlas:write'
  )
    throw forbidden();
  const realm = input.action === 'create' ? (input.realmId ?? null) : await home(config, input.id, deadline);
  const route = requireRoute(input.action === 'create' ? (realm ?? actor.accountId) : input.id);
  const draft = 'draft' in input ? validateDraft(input.draft) : null;
  if ('draft' in input) await requireSubjects(config, actor, input.draft, deadline);
  const author =
    input.action === 'publish' && input.visibility !== 'private'
      ? await prepareRelease(config, actor, realm, input, deadline)
      : null;
  const operation = 'atlas.' + input.action;
  let authorizeRealm: Awaited<ReturnType<typeof prepareRealm>>;
  let current: Head;

  // The executor may retry a transaction. Rebuild authority for every attempt, including receipt replay.
  const authorization: CommandAuthorization = {
    ...account,
    async prepare(attempt) {
      authorizeRealm = await prepareRealm(config, actor, realm, deadline);
      return account.prepare?.(attempt);
    },
    async authorize(db, attempt, evidence) {
      const mode = await account.authorize(db, attempt, evidence);
      const permission = await authorizeRealm(db, attempt.time);
      if (input.action === 'create') {
        if (realm && !permission.manage) throw forbidden();
        if (input.source) {
          const source = await getHead(db, input.source.id);
          if (source.retired || source.realm_id !== realm) throw denied();
          await selectRevision(
            db,
            source,
            permission,
            canEdit(source, actor.accountId, permission),
            input.source.revision,
          );
        }
      } else {
        current = await getHead(db, input.id);
        if (current.realm_id !== realm || !canEdit(current, actor.accountId, permission)) throw denied();
        const active = await activeAccounts(db, author ? [current.owner_id, author] : [current.owner_id]);
        if (!active.has(current.owner_id) || (author && !active.has(author))) throw denied();
      }
      return mode;
    },
  };

  return runCommand<AtlasResult>(
    config.pool,
    {
      partition: partitionOf(route),
      clock: config.clock,
      deadline,
      authorization,
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      receipt: {
        actorAccountId: actor.accountId,
        kind: operation,
        key,
        digest: requestDigest(operation, actor, input),
      },
    },
    async (db, { time }) => {
      const at = authoritativeTimeValue(time);
      if (input.action === 'create') {
        const id = newId(route);
        await db.query(create.sql, [
          route,
          id,
          actor.accountId,
          realm,
          input.source?.id ?? null,
          input.source?.revision ?? null,
          at,
        ]);
        await appendRevision(db, id, 1, actor.accountId, draft!, at);
        return { value: { id, revision: 1, version: 1 }, events: [changed(id)] };
      }

      const { id, version } = input;
      const next = nextHead(current, input);
      const publishing = input.action === 'publish' && input.visibility !== 'private';
      if (publishing) await db.query(release.sql, [route, id, input.revision, at]);
      // Acquire the head by CAS before appending. The deferred latest FK is checked at commit.
      const result = await db.query(advance.sql, [
        route,
        id,
        version,
        next.latest,
        next.published,
        next.visibility,
        next.retired,
        at,
        publishing,
      ]);
      if (result.rowCount !== 1) throw conflict();
      if (input.action === 'edit') await appendRevision(db, id, next.latest, actor.accountId, draft!, at);
      const revision = input.action === 'publish' ? input.revision : next.latest;
      return { value: { id, revision, version: version + 1 }, events: [changed(id)] };
    },
  );
}
