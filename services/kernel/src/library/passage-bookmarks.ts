import { parseDocument } from '@rezics/document/snapshot';
import { systemClock } from '../clock.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { commandAttemptDeadline, noEffect, type CommandResult, type CommandTransaction } from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import retain from './trash-private-retain.sql';
import { registerTrash } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import {
  hostedChapterAddress,
  sameHostedChapter,
  matchesHostedReadingTarget,
  type HostedReadingAddress,
  type HostedReadingPort,
} from './contract/hosted-reading.ts';
import { PASSAGE_BOOKMARK_CHANGED_EVENT } from './events.ts';
import {
  hostedReadingListBinding,
  withHostedReadingOwnerHome,
  type HostedReadingDependencies,
} from './hosted-reading.ts';
import advanceBookmarkRevision from './passage-bookmark-advance.sql';
import directoryPage from './passage-bookmark-directory.sql';
import {
  hostedReadingUuid,
  parseHostedReadingPosition,
  validateHostedProgressSource,
} from './hosted-reading-validate.ts';

export const PASSAGE_BOOKMARK_LIMIT = 32;
export const PASSAGE_RELEASES_PER_PAGE = 4;
export const PASSAGE_BOOKMARK_NAME_LIMIT = 96;

type Edition = Pick<HostedReadingAddress, 'catalogueId' | 'publicationRevisionId'>;
type Address = HostedReadingAddress & { documentPosition: { blockId: string; offset: 0 } };
export type Bookmark = { id: string; name: string; address: Address };
type SaveResult = { state: 'ready' | 'limit' };
type Owner = Extract<Actor, { kind: 'account' }>;
type Dependencies = Pick<HostedReadingDependencies, 'pool' | 'access' | 'clock' | 'content' | 'tokens'>;

const listAction = 'progress_session:list';
const writeAction = 'progress_session:update';
// Hosted subject IDs are v7/v8. Reserve the nil key for the account's bookmark revision,
// retained across removal of the last set and erased with the owner's other reading fences.
const bookmarkFenceSubject = '00000000-0000-0000-0000-000000000000';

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
  const { documentPosition, ...chapter } = address;
  const position = parseHostedReadingPosition(documentPosition);
  if (!position || position.offset !== 0) throw new ProblemError('invalid_request');
  return {
    ...validateHostedProgressSource(chapter),
    documentPosition: { blockId: position.blockId, offset: 0 },
  };
}

function bookmarkName(value: string): string {
  const name = value.trim();
  if (!name || value.length > PASSAGE_BOOKMARK_NAME_LIMIT || !name.isWellFormed() || /\p{Cc}/u.test(name))
    throw new ProblemError('invalid_request');
  return name;
}

export function samePassage(left: Address, right: Address): boolean {
  return sameHostedChapter(left, right) && left.documentPosition.blockId === right.documentPosition.blockId;
}

export function checkStoredPassage(address: Address, catalogueId: string, publicationRevisionId: string): void {
  if (address?.catalogueId !== catalogueId || address.publicationRevisionId !== publicationRevisionId)
    throw new ProblemError('dependency_unavailable');
  try {
    passageAddress(address);
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'invalid_request')
      throw new ProblemError('dependency_unavailable');
    throw error;
  }
}

function coordinates(owner: Owner, edition: Edition) {
  return [routeOf(owner.accountId)!, owner.accountId, edition.catalogueId, edition.publicationRevisionId] as const;
}

async function readBookmarks(client: CommandTransaction, keys: ReturnType<typeof coordinates>): Promise<Bookmark[]> {
  const result = await client.query<{ bookmarks: Bookmark[] }>(
    `SELECT bookmarks FROM library.passage_bookmark_set
     WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4`,
    [...keys],
  );
  const bookmarks = result.rows[0]?.bookmarks ?? [];
  for (const bookmark of bookmarks) checkStoredPassage(bookmark.address, keys[2], keys[3]);
  return bookmarks;
}

export async function restorePassageBookmark(tx: CommandTransaction, owner: Owner, bookmark: Bookmark) {
  const keys = coordinates(owner, editionOf(bookmark.address));
  const rows = await readBookmarks(tx, keys);
  if (
    rows.length >= PASSAGE_BOOKMARK_LIMIT ||
    rows.some((row) => row.id === bookmark.id || samePassage(row.address, bookmark.address))
  )
    throw new ProblemError('conflict');
  await storeBookmarks(tx, keys, [bookmark, ...rows]);
}

async function storeBookmarks(tx: CommandTransaction, keys: ReturnType<typeof coordinates>, bookmarks: Bookmark[]) {
  await tx.query(
    `INSERT INTO library.passage_bookmark_set(route, account_id, catalogue_id, publication_revision_id, bookmarks)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (route, account_id, catalogue_id, publication_revision_id)
     DO UPDATE SET bookmarks=EXCLUDED.bookmarks`,
    [...keys, JSON.stringify(bookmarks)],
  );
}

export async function passageBookmarksChanged<T>(
  tx: CommandTransaction,
  owner: Owner,
  value: T,
): Promise<CommandResult<T>> {
  const advanced = await advanceBookmarkRevision.run(tx, {
    route: routeOf(owner.accountId)!,
    account_id: owner.accountId,
    fence_subject: bookmarkFenceSubject,
  });
  if (!advanced) throw new ProblemError('conflict');
  return {
    value,
    events: [{ type: PASSAGE_BOOKMARK_CHANGED_EVENT, subject: owner.accountId, data: {} }],
  };
}

export async function requireReleasedBlock(
  content: HostedReadingPort,
  owner: Owner,
  address: Address,
  deadline: number,
) {
  const exact = await content.resolveExact(owner, hostedChapterAddress(address), deadline);
  if (
    exact.availability !== 'available' ||
    exact.occurrenceId !== address.occurrenceId ||
    (address.bodyLanguage !== undefined && exact.bodyLanguage !== address.bodyLanguage) ||
    !matchesHostedReadingTarget(address, exact.target) ||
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

function directoryBookmarks(bookmarks: unknown, catalogueId: string, publicationRevisionId: string) {
  if (
    !hostedReadingUuid(catalogueId) ||
    !hostedReadingUuid(publicationRevisionId) ||
    !Array.isArray(bookmarks) ||
    !bookmarks.length ||
    bookmarks.length > PASSAGE_BOOKMARK_LIMIT
  )
    throw new ProblemError('dependency_unavailable');
  const seen = new Set<string>();
  return bookmarks.map((bookmark: Bookmark) => {
    if (
      !hostedReadingUuid(bookmark?.id) ||
      seen.has(bookmark.id) ||
      typeof bookmark.name !== 'string' ||
      !bookmark.name ||
      bookmark.name.length > PASSAGE_BOOKMARK_NAME_LIMIT
    )
      throw new ProblemError('dependency_unavailable');
    checkStoredPassage(bookmark.address, catalogueId, publicationRevisionId);
    seen.add(bookmark.id);
    return bookmark;
  });
}

export async function readPassageBookmarkPage(
  dependencies: Dependencies,
  owner: Owner,
  operation: 'library.passage_bookmarks.directory' | 'library.passage_notebook.export',
  cursor: string | undefined,
  deadline: number,
  signal?: AbortSignal,
) {
  const exporting = operation === 'library.passage_notebook.export';
  const now = (dependencies.clock ?? systemClock)().getTime();
  return withHostedReadingOwnerHome(
    dependencies,
    owner,
    deadline,
    async (client, home) => {
      const binding = hostedReadingListBinding(owner, home.route, PASSAGE_RELEASES_PER_PAGE, operation);
      // Every admitted catalogue and release UUID sorts above the nil UUID.
      let afterCatalogue = '00000000-0000-0000-0000-000000000000';
      let afterRelease = afterCatalogue;
      let expectedRevision: string | undefined;
      if (cursor !== undefined) {
        const decoded = decodeCursor(dependencies.tokens, binding, cursor, now);
        if (!decoded.ok) throw new ProblemError(decoded.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
        if (decoded.epoch !== home.epoch) throw new ProblemError('stale_cursor');
        const [catalogue, release, revision] = decoded.after;
        if (
          decoded.after.length !== (exporting ? 3 : 2) ||
          !hostedReadingUuid(catalogue) ||
          !hostedReadingUuid(release) ||
          (exporting && typeof revision !== 'string')
        )
          throw new ProblemError('invalid_cursor');
        afterCatalogue = catalogue;
        afterRelease = release;
        if (typeof revision === 'string') expectedRevision = revision;
      }
      const page = await directoryPage.run(client, {
        route: home.route,
        account_id: owner.accountId,
        after_catalogue: afterCatalogue,
        after_release: afterRelease,
        page_size: PASSAGE_RELEASES_PER_PAGE,
        fence_subject: exporting ? bookmarkFenceSubject : null,
      });
      if (expectedRevision !== undefined && page[0]?.bookmark_revision !== expectedRevision)
        throw new ProblemError('stale_cursor');
      const sets = page.map(
        ({ catalogue_id: catalogueId, publication_revision_id: publicationRevisionId, bookmarks }) => ({
          catalogueId,
          publicationRevisionId,
          rows: directoryBookmarks(bookmarks, catalogueId, publicationRevisionId),
        }),
      );
      return {
        sets,
        nextCursor(included: number) {
          const last = sets[included - 1];
          if (!last || (included === sets.length && !page[0]?.has_more)) return null;
          const after = [last.catalogueId, last.publicationRevisionId];
          if (exporting) {
            const revision = page[0]?.bookmark_revision;
            if (typeof revision !== 'string') throw new ProblemError('dependency_unavailable');
            after.push(revision);
          }
          return encodeCursor(dependencies.tokens, binding, { epoch: home.epoch, after }, now);
        },
      };
    },
    signal,
  );
}

export function createPassageBookmarks(dependencies: Dependencies) {
  const runner = createLibraryCommandRunner(dependencies);
  return {
    async directory(actor: Actor, cursor: string | undefined, deadline: number, signal?: AbortSignal) {
      const owner = requireOwner(actor, listAction);
      const { sets, nextCursor } = await readPassageBookmarkPage(
        dependencies,
        owner,
        'library.passage_bookmarks.directory',
        cursor,
        deadline,
        signal,
      );
      return {
        items: sets.map(({ catalogueId, publicationRevisionId, rows }) => ({
          catalogueId,
          publicationRevisionId,
          rows: rows.map(({ id, name }) => ({ id, name })),
        })),
        nextCursor: nextCursor(sets.length),
      };
    },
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
          if (rows.some((bookmark) => samePassage(bookmark.address, address)))
            return noEffect({ state: 'ready' as const });
          if (rows.length >= PASSAGE_BOOKMARK_LIMIT) return noEffect({ state: 'limit' as const });
          const bookmarks: Bookmark[] = [{ id: newId(keys[0]), name, address }, ...rows];
          // The Library command's serializable transaction retries a conflicting set write.
          await storeBookmarks(tx, keys, bookmarks);
          return passageBookmarksChanged(tx, owner, { state: 'ready' as const });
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
          const ticket = await registerTrash(tx, {
            route: keys[0],
            ownerId: owner.accountId,
            kind: 'library_passage_bookmark',
            id: input.id,
            parentId: edition.catalogueId,
          });
          await retain.run(tx, {
            route: keys[0],
            account_id: owner.accountId,
            deletion_id: ticket.deletionId,
            payload: jsonObjectParameter(rows.find((row) => row.id === input.id)!),
          });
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
          return passageBookmarksChanged(tx, owner, { state: 'ready' as const });
        },
      );
      return outcome.value;
    },
  };
}
