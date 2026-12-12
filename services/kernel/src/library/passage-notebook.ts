import type { PoolClient } from 'pg';
import { commandAttemptDeadline, noEffect, type CommandResult } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { PASSAGE_BOOKMARK_CHANGED_EVENT } from './events.ts';
import { withHostedReadingOwnerHome, type HostedReadingDependencies } from './hosted-reading.ts';
import { PASSAGE_BOOKMARK_LIMIT, requireReleasedBlock, samePassage, checkStoredPassage } from './passage-bookmarks.ts';
import {
  PASSAGE_NOTEBOOK_FORMAT,
  PASSAGE_NOTEBOOK_VERSION,
  PASSAGE_NOTEBOOK_MAX_BYTES,
  PASSAGE_NOTEBOOK_MAX_ROWS,
  parsePassageNotebook,
  type PassageNotebook,
} from './passage-notebook-format.ts';

export const PASSAGE_NOTEBOOK_MAX_SELECTION = 20;

type Dependencies = Pick<HostedReadingDependencies, 'pool' | 'access' | 'clock' | 'content'>;
type Client = Pick<PoolClient, 'query'>;
type Owner = Extract<Actor, { kind: 'account' }>;
type Row = PassageNotebook['rows'][number];
type Address = Row['address'];
type Bookmark = { id: string; name: string; address: Address };
type Selected = { ordinal: number; row: Row };
type BookmarkSet = {
  address: Address;
  selected: Selected[];
  bookmarks: Bookmark[];
  imported: Set<string>;
  additions: Selected[];
};
type PreviewStatus = 'ready' | 'already_imported' | 'unavailable' | 'full';
type RestoreStatus = Exclude<PreviewStatus, 'ready'> | 'restored';
type Result<S> = { rows: { ordinal: number; status: S }[] };
type SelectionInput = { notebook: unknown; ordinals: readonly number[] };

const listAction = 'progress_session:list';
const writeAction = 'progress_session:update';

function receivingOwner(actor: Actor, action: string) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null || !actor.scopes.includes(action)) throw new ProblemError('forbidden');
  return { owner: actor, route };
}

function selection({ notebook: value, ordinals }: SelectionInput) {
  const notebook = parsePassageNotebook(value);
  if (
    !notebook ||
    !Array.isArray(ordinals) ||
    ordinals.length < 1 ||
    ordinals.length > PASSAGE_NOTEBOOK_MAX_SELECTION ||
    new Set(ordinals).size !== ordinals.length ||
    ordinals.some((ordinal) => !Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= notebook.rows.length)
  )
    throw new ProblemError('invalid_request');
  return {
    notebook,
    selected: ordinals.map((ordinal): Selected => ({ ordinal, row: notebook.rows[ordinal]! })),
  };
}

const setId = (address: Address) => `${address.catalogueId}:${address.publicationRevisionId}`;
const setKey = (route: number, owner: Owner, address: Address) =>
  [route, owner.accountId, address.catalogueId, address.publicationRevisionId] as const;

async function readSets(
  client: Client,
  route: number,
  owner: Owner,
  sourceAccountId: string,
  selected: readonly Selected[],
  lock: boolean,
) {
  const sets = new Map<string, BookmarkSet>();
  for (const item of selected) {
    const { address } = item.row;
    const key = setId(address);
    const existing = sets.get(key);
    if (existing) existing.selected.push(item);
    else sets.set(key, { address, selected: [item], bookmarks: [], imported: new Set(), additions: [] });
  }
  // Different restore batches acquire the same set locks in the same order.
  for (const key of [...sets.keys()].sort()) {
    const set = sets.get(key)!;
    const keys = setKey(route, owner, set.address);
    const live = await client.query<{ bookmarks: Bookmark[] }>(
      `SELECT bookmarks FROM library.passage_bookmark_set
       WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4
       ${lock ? 'FOR UPDATE' : ''}`,
      [...keys],
    );
    set.bookmarks = live.rows[0]?.bookmarks ?? [];
    for (const bookmark of set.bookmarks) checkStoredPassage(bookmark.address, keys[2], keys[3]);
    const imported = await client.query<{ source_bookmark_id: string }>(
      `SELECT source_bookmark_id FROM library.passage_notebook_import
       WHERE route=$1 AND account_id=$2 AND catalogue_id=$3 AND publication_revision_id=$4
         AND source_account_id=$5 AND source_bookmark_id=ANY($6::uuid[])`,
      [...keys, sourceAccountId, set.selected.map(({ row }) => row.sourceBookmarkId)],
    );
    set.imported = new Set(imported.rows.map(({ source_bookmark_id }) => source_bookmark_id));
  }
  return sets;
}

async function admitReleased(
  content: Dependencies['content'],
  owner: Owner,
  selected: readonly Selected[],
  deadline: number,
  signal?: AbortSignal,
) {
  const unavailable = new Set<number>();
  for (const { ordinal, row } of selected) {
    signal?.throwIfAborted();
    try {
      await requireReleasedBlock(content, owner, row.address, deadline);
    } catch (error) {
      if (!(error instanceof ProblemError) || (error.code !== 'not_found' && error.code !== 'invalid_request'))
        throw error;
      unavailable.add(ordinal);
    }
  }
  signal?.throwIfAborted();
  return unavailable;
}

function planRows(
  selected: readonly Selected[],
  sets: ReadonlyMap<string, BookmarkSet>,
  unavailable: ReadonlySet<number>,
): Result<PreviewStatus> {
  return {
    rows: selected.map((item) => {
      const { ordinal, row } = item;
      const set = sets.get(setId(row.address))!;
      if (set.imported.has(row.sourceBookmarkId)) return { ordinal, status: 'already_imported' };
      if (
        unavailable.has(ordinal) ||
        set.bookmarks.some(({ address }) => samePassage(address, row.address)) ||
        set.additions.some(({ row: planned }) => samePassage(planned.address, row.address))
      )
        return { ordinal, status: 'unavailable' };
      if (set.bookmarks.length + set.additions.length >= PASSAGE_BOOKMARK_LIMIT) return { ordinal, status: 'full' };
      set.additions.push(item);
      return { ordinal, status: 'ready' };
    }),
  };
}

async function storeSet(client: Client, route: number, owner: Owner, sourceAccountId: string, set: BookmarkSet) {
  const keys = setKey(route, owner, set.address);
  const additions = set.additions.map(({ row }) => ({
    id: newId(route),
    name: row.name,
    address: row.address,
  }));
  // An absent set has no row to lock. The native serializable upsert fences a concurrent first writer.
  await client.query(
    `INSERT INTO library.passage_bookmark_set(route,account_id,catalogue_id,publication_revision_id,bookmarks)
     VALUES($1,$2,$3,$4,$5::jsonb)
     ON CONFLICT(route,account_id,catalogue_id,publication_revision_id)
     DO UPDATE SET bookmarks=EXCLUDED.bookmarks`,
    [...keys, JSON.stringify([...additions, ...set.bookmarks])],
  );
  await client.query(
    `INSERT INTO library.passage_notebook_import
       (route,account_id,catalogue_id,publication_revision_id,source_account_id,source_bookmark_id,recipient_bookmark_id)
     SELECT $1,$2,$3,$4,$5,source_bookmark_id,recipient_bookmark_id
     FROM unnest($6::uuid[], $7::uuid[]) AS imported(source_bookmark_id,recipient_bookmark_id)`,
    [...keys, sourceAccountId, set.additions.map(({ row }) => row.sourceBookmarkId), additions.map(({ id }) => id)],
  );
}

export function createPassageNotebook(dependencies: Dependencies) {
  const runner = createLibraryCommandRunner(dependencies);
  return {
    async exportNotebook(actor: Actor, deadline: number, signal?: AbortSignal): Promise<PassageNotebook> {
      const { owner, route } = receivingOwner(actor, listAction);
      return withHostedReadingOwnerHome(
        dependencies,
        owner,
        deadline,
        async (client) => {
          const result = await client.query<{
            catalogue_id: string;
            publication_revision_id: string;
            bookmark: Bookmark;
          }>(
            `WITH sets AS MATERIALIZED (
             SELECT catalogue_id,publication_revision_id,bookmarks FROM library.passage_bookmark_set
             WHERE route=$1 AND account_id=$2 ORDER BY catalogue_id,publication_revision_id LIMIT $3
           )
           SELECT sets.catalogue_id, sets.publication_revision_id, entry.value AS bookmark FROM sets
           CROSS JOIN LATERAL jsonb_array_elements(sets.bookmarks) WITH ORDINALITY AS entry(value, ordinal)
           ORDER BY sets.catalogue_id,sets.publication_revision_id,entry.ordinal LIMIT $3`,
            [route, owner.accountId, PASSAGE_NOTEBOOK_MAX_ROWS + 1],
          );
          if (result.rows.length > PASSAGE_NOTEBOOK_MAX_ROWS) throw new ProblemError('content_too_large');
          for (const { catalogue_id, publication_revision_id, bookmark } of result.rows)
            checkStoredPassage(bookmark.address, catalogue_id, publication_revision_id);
          const notebook = {
            format: PASSAGE_NOTEBOOK_FORMAT,
            version: PASSAGE_NOTEBOOK_VERSION,
            sourceAccountId: owner.accountId,
            rows: result.rows.map(({ bookmark: { id, name, address } }) => ({ sourceBookmarkId: id, name, address })),
          };
          if (Buffer.byteLength(JSON.stringify(notebook), 'utf8') > PASSAGE_NOTEBOOK_MAX_BYTES)
            throw new ProblemError('content_too_large');
          const validated = parsePassageNotebook(notebook);
          if (!validated) throw new ProblemError('dependency_unavailable');
          return validated;
        },
        signal,
      );
    },

    async preview(
      actor: Actor,
      input: SelectionInput,
      deadline: number,
      signal?: AbortSignal,
    ): Promise<Result<PreviewStatus>> {
      const { owner, route } = receivingOwner(actor, listAction);
      const {
        notebook: { sourceAccountId },
        selected,
      } = selection(input);
      await withHostedReadingOwnerHome(dependencies, owner, deadline, async () => {}, signal);
      const unavailable = await admitReleased(dependencies.content, owner, selected, deadline, signal);
      return withHostedReadingOwnerHome(
        dependencies,
        owner,
        deadline,
        async (client) =>
          planRows(selected, await readSets(client, route, owner, sourceAccountId, selected, false), unavailable),
        signal,
      );
    },

    async restore(actor: Actor, input: SelectionInput, requestKey: string, deadline: number, signal?: AbortSignal) {
      const { owner, route } = receivingOwner(actor, writeAction);
      const { notebook, selected } = selection(input);
      const { sourceAccountId } = notebook;
      signal?.throwIfAborted();
      return runner.ownAccountPrepared(
        owner,
        {
          action: writeAction,
          kind: 'library.passage_notebook.restore',
          requestKey,
          input: { notebook, ordinals: selected.map(({ ordinal }) => ordinal) },
          deadline,
          async prepare(attempt) {
            try {
              const unavailable = await admitReleased(
                dependencies.content,
                owner,
                selected,
                commandAttemptDeadline(attempt),
                signal,
              );
              return { unavailable };
            } catch (error) {
              // Preserve authorized replay of a committed receipt after the release changes.
              return { error };
            }
          },
        },
        async (tx, _context, prepared): Promise<CommandResult<Result<RestoreStatus>>> => {
          if ('error' in prepared) throw prepared.error;
          signal?.throwIfAborted();
          const sets = await readSets(tx, route, owner, sourceAccountId, selected, true);
          const { rows } = planRows(selected, sets, prepared.unavailable);
          const value: Result<RestoreStatus> = {
            rows: rows.map(({ ordinal, status }) => ({ ordinal, status: status === 'ready' ? 'restored' : status })),
          };
          if (!rows.some(({ status }) => status === 'ready')) return noEffect(value);
          for (const key of [...sets.keys()].sort()) {
            const set = sets.get(key)!;
            if (set.additions.length) await storeSet(tx, route, owner, sourceAccountId, set);
          }
          return { value, events: [{ type: PASSAGE_BOOKMARK_CHANGED_EVENT, subject: owner.accountId, data: {} }] };
        },
      );
    },
  };
}
