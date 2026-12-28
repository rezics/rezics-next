import { useQueryClient } from '@tanstack/react-query';
import { createContext, useMemo, useReducer } from 'react';
import { SyncCapacityError, syncChanged, type SyncAdapter } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { boardNames } from './editor-input';
import { boardFileLimit } from './rank-file';
import {
  accountId,
  boardId,
  savedBoardLimit,
  savedBoards,
  validBoard,
  withBoards,
  type BoardAccount,
  type BoardChange,
  type SavedBoard,
} from './rank-storage';

const area = 'rank-boards';

function serialize({ updated, board }: SavedBoard) {
  return JSON.stringify({ updated, board });
}

function decode(id: string, value: string, account: BoardAccount): SavedBoard | null {
  try {
    if (value.length > boardFileLimit || new TextEncoder().encode(value).length > boardFileLimit) return null;
    const { updated, board } = JSON.parse(value);
    const row = { id, owner: account.owner, version: '', updated, board };
    return validBoard(row, account) && serialize(row) === value ? row : null;
  } catch {
    return null;
  }
}

export function rankAdapter(account: BoardAccount): SyncAdapter {
  return {
    area,
    owner: account.owner,
    read(signal) {
      return withBoards(
        account,
        false,
        (rows) =>
          new Map(
            rows.map((row) => {
              const value = serialize(row);
              if (new TextEncoder().encode(value).length > boardFileLimit) throw new SyncCapacityError();
              return [row.id, value] as const;
            }),
          ),
        signal,
      );
    },
    async apply(id, expected, next, signal) {
      if (!boardId.test(id)) return false;
      const incoming = next === null ? null : decode(id, next, account);
      if (next !== null && !incoming) return false;
      return withBoards(
        account,
        true,
        (rows, store) => {
          const local = rows.find((row) => row.id === id);
          if ((local ? serialize(local) : null) !== expected) return false;
          if (next === expected) return true;
          if (!incoming) store.delete(id);
          else {
            if (!local && rows.length >= savedBoardLimit) throw new SyncCapacityError();
            store.put({ ...incoming, version: crypto.randomUUID() });
          }
          return true;
        },
        signal,
      );
    },
    describe(id, value) {
      const row = decode(id, value, account);
      if (!row) return m.rank_file_error();
      return [
        row.board.title.trim() || boardNames()[row.board.kind],
        m.rank_count({ count: row.board.items.length }),
        new Date(row.updated).toLocaleString(getLocale()),
      ].join(' · ');
    },
  };
}

export function changeBoard(account: BoardAccount | undefined, change: BoardChange) {
  // Retirement suppresses stale board results, but a completed write still belongs to its original owner.
  return savedBoards(account, change, account ? () => syncChanged(account.owner, area) : undefined);
}

// Only standalone Rank provides an account. The shared Post picker stays browser-only.
export const RankLibrary = createContext<
  { account: BoardAccount; revision: number; adapter: SyncAdapter; refreshed: () => void } | undefined
>(undefined);

export function useRankSync() {
  const session = useSession();
  const source = readerSessionSource(useQueryClient());
  const owner =
    session.state === 'signed-in' && session.subject && accountId.test(session.subject) ? session.subject : undefined;
  const [revision, refreshed] = useReducer((value: number) => value + 1, 0);
  const account = useMemo(
    () =>
      owner
        ? {
            owner,
            current() {
              const live = source.read();
              return live?.state === 'signed-in' && live.subject === owner;
            },
          }
        : undefined,
    [owner, source],
  );
  const adapter = useMemo(() => account && rankAdapter(account), [account]);
  return useMemo(
    () => account && adapter && { account, revision, adapter, refreshed },
    [account, revision, adapter, refreshed],
  );
}
