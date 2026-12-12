import { parseDocument } from '@rezics/document';
import { commandAttemptDeadline, noEffect, type CommandResult, type CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { hostedChapterAddress, type HostedReadingAddress, type HostedReadingPort } from './contract/hosted-reading.ts';
import { PASSAGE_BOOKMARK_CHANGED_EVENT } from './events.ts';
import { withHostedReadingOwnerHome, type HostedReadingDependencies } from './hosted-reading.ts';
import { isHostedReadingBodyLanguage } from './hosted-reading-language.ts';
import { hostedReadingUuid, parseHostedReadingPosition } from './hosted-reading-validate.ts';

export const PASSAGE_BOOKMARK_LIMIT = 32;
export const PASSAGE_BOOKMARK_NAME_LIMIT = 96;

type Edition = Pick<HostedReadingAddress, 'catalogueId' | 'publicationRevisionId'>;
type Address = HostedReadingAddress & { documentPosition: { blockId: string; offset: 0 } };
type Bookmark = { id: string; name: string; address: Address };
type SaveResult = { state: 'ready' | 'limit' };
type Owner = Extract<Actor, { kind: 'account' }>;
type Dependencies = Pick<HostedReadingDependencies, 'pool' | 'access' | 'clock' | 'content'>;

const listAction = 'progress_session:list';
const writeAction = 'progress_session:update';

function requireOwner(actor: Actor, action: string): Owner {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (routeOf(actor.accountId) === null || !actor.scopes.includes(action)) throw new ProblemError('forbidden');
  return actor;
}

function editionOf(edition: Edition): Edition {
  if (!hostedReadingUuid(edition.catalogueId) || !hostedReadingUuid(edition.publicationRevisionId))
    throw new ProblemError('invalid_request');
  return { catalogueId: edition.catalogueId, publicationRevisionId: edition.publicationRevisionId };
}

function passageAddress(address: HostedReadingAddress): Address {
  const edition = editionOf(address);
  const position = parseHostedReadingPosition(address.documentPosition);
  if (
    !position ||
    position.offset !== 0 ||
    !hostedReadingUuid(address.occurrenceId) ||
    !hostedReadingUuid(address.targetPostId) ||
    !hostedReadingUuid(address.targetRevisionId) ||
    !/^[0-9a-f]{64}$/.test(address.targetSha256) ||
    (address.bodyLanguage !== undefined && !isHostedReadingBodyLanguage(address.bodyLanguage))
  )
    throw new ProblemError('invalid_request');
  return {
    ...edition,
    occurrenceId: address.occurrenceId,
    targetPostId: address.targetPostId,
    targetRevisionId: address.targetRevisionId,
    targetSha256: address.targetSha256,
    ...(address.bodyLanguage === undefined ? {} : { bodyLanguage: address.bodyLanguage }),
    documentPosition: { blockId: position.blockId, offset: 0 },
  };
}

function bookmarkName(value: string): string {
  const name = value.trim();
  if (!name || value.length > PASSAGE_BOOKMARK_NAME_LIMIT || !name.isWellFormed() || /\p{Cc}/u.test(name))
    throw new ProblemError('invalid_request');
  return name;
}

function samePassage(left: Address, right: Address): boolean {
  return (
    left.catalogueId === right.catalogueId &&
    left.publicationRevisionId === right.publicationRevisionId &&
    left.occurrenceId === right.occurrenceId &&
    left.bodyLanguage === right.bodyLanguage &&
    left.targetPostId === right.targetPostId &&
    left.targetRevisionId === right.targetRevisionId &&
    left.targetSha256 === right.targetSha256 &&
    left.documentPosition.blockId === right.documentPosition.blockId
  );
}

function coordinates(owner: Owner, edition: Edition) {
  return [routeOf(owner.accountId)!, owner.accountId, edition.catalogueId, edition.publicationRevisionId] as const;
}

async function readBookmarks(
  client: CommandTransaction,
  keys: ReturnType<typeof coordinates>,
): Promise<Bookmark[]> {
  const result = await client.query<{ bookmarks: Bookmark[] }>(
    `SELECT bookmarks FROM library.passage_bookmark_set
     WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4`,
    [...keys],
  );
  return result.rows[0]?.bookmarks ?? [];
}

function changed(owner: Owner): CommandResult<{ state: 'ready' }> {
  return {
    value: { state: 'ready' },
    events: [{ type: PASSAGE_BOOKMARK_CHANGED_EVENT, subject: owner.accountId, data: {} }],
  };
}

export async function requireReleasedBlock(content: HostedReadingPort, owner: Owner, address: Address, deadline: number) {
  const exact = await content.resolveExact(owner, hostedChapterAddress(address), deadline);
  if (
    exact.availability !== 'available' ||
    exact.occurrenceId !== address.occurrenceId ||
    (address.bodyLanguage !== undefined && exact.bodyLanguage !== address.bodyLanguage) ||
    exact.target.postId !== address.targetPostId ||
    exact.target.revisionId !== address.targetRevisionId ||
    exact.target.sha256 !== address.targetSha256 ||
    exact.document.sha256 !== address.targetSha256
  )
    throw new ProblemError('not_found');

  // The Content port supplies complete canonical bytes for the exact admitted publication.
  const maxBytes = 2 * 1024 * 1024;
  if (exact.document.canonicalBytes.length > Math.ceil(maxBytes / 3) * 4)
    throw new ProblemError('dependency_unavailable');
  const bytes = Buffer.from(exact.document.canonicalBytes, 'base64');
  if (bytes.length > maxBytes) throw new ProblemError('dependency_unavailable');
  let document: ReturnType<typeof parseDocument>;
  try {
    document = parseDocument(JSON.parse(bytes.toString('utf8')));
  } catch {
    throw new ProblemError('dependency_unavailable');
  }
  const blocks = [document.doc];
  while (blocks.length) {
    const block = blocks.pop()!;
    if (block.attrs?.id === address.documentPosition.blockId) return;
    for (const child of block.content ?? []) blocks.push(child);
  }
  throw new ProblemError('invalid_request');
}

export function createPassageBookmarks(dependencies: Dependencies) {
  const runner = createLibraryCommandRunner(dependencies);
  return {
    async list(actor: Actor, input: Edition, deadline: number, signal?: AbortSignal) {
      const owner = requireOwner(actor, listAction);
      const keys = coordinates(owner, editionOf(input));
      return withHostedReadingOwnerHome(
        dependencies,
        owner,
        deadline,
        async (client) => ({ state: 'ready' as const, rows: await readBookmarks(client, keys) }),
        signal,
      );
    },
    async save(
      actor: Actor,
      input: { name: string; address: HostedReadingAddress },
      requestKey: string,
      deadline: number,
    ) {
      const owner = requireOwner(actor, writeAction);
      const name = bookmarkName(input.name);
      const address = passageAddress(input.address);
      const keys = coordinates(owner, address);
      const outcome = await runner.ownAccountPrepared(
        owner,
        {
          action: writeAction,
          kind: 'library.passage_bookmarks.save',
          requestKey,
          input: { name, address },
          deadline,
          async prepare(attempt) {
            try {
              await requireReleasedBlock(dependencies.content, owner, address, commandAttemptDeadline(attempt));
              return { ok: true as const };
            } catch (error) {
              // An old exact command can replay without reacquiring access to its chapter.
              return { ok: false as const, error };
            }
          },
        },
        async (tx, _context, prepared): Promise<CommandResult<SaveResult>> => {
          if (!prepared.ok) throw prepared.error;
          const rows = await readBookmarks(tx, keys);
          if (rows.some((bookmark) => samePassage(bookmark.address, address))) return noEffect({ state: 'ready' as const });
          if (rows.length >= PASSAGE_BOOKMARK_LIMIT) return noEffect({ state: 'limit' as const });
          const bookmarks: Bookmark[] = [{ id: newId(keys[0]), name, address }, ...rows];
          // The Library command's serializable transaction retries a conflicting set write.
          await tx.query(
            `INSERT INTO library.passage_bookmark_set(route, account_id, catalogue_id, publication_revision_id, bookmarks)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (route, account_id, catalogue_id, publication_revision_id)
             DO UPDATE SET bookmarks=EXCLUDED.bookmarks`,
            [...keys, JSON.stringify(bookmarks)],
          );
          return changed(owner);
        },
      );
      return outcome.value;
    },
    async remove(actor: Actor, input: Edition & { id: string }, requestKey: string, deadline: number) {
      const owner = requireOwner(actor, writeAction);
      const edition = editionOf(input);
      if (!hostedReadingUuid(input.id)) throw new ProblemError('invalid_request');
      const keys = coordinates(owner, edition);
      const outcome = await runner.ownAccount(
        owner,
        {
          action: writeAction,
          kind: 'library.passage_bookmarks.remove',
          requestKey,
          input: { ...edition, id: input.id },
          deadline,
        },
        async (tx): Promise<CommandResult<{ state: 'ready' }>> => {
          const rows = await readBookmarks(tx, keys);
          const remaining = rows.filter((bookmark) => bookmark.id !== input.id);
          if (remaining.length === rows.length) return noEffect({ state: 'ready' as const });
          if (remaining.length)
            await tx.query(
              `UPDATE library.passage_bookmark_set SET bookmarks=$5::jsonb
               WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4`,
              [...keys, JSON.stringify(remaining)],
            );
          else
            await tx.query(
              `DELETE FROM library.passage_bookmark_set
               WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4`,
              [...keys],
            );
          return changed(owner);
        },
      );
      return outcome.value;
    },
  };
}
