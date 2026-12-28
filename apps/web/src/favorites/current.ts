import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../kernel/exposure';
import { privateReaderFingerprint, samePrivateReader } from '../moderation/private-reader-origin';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import type { FavoriteCommand, FavoriteEntry, FavoriteRead } from './contract';
import { readFavorites, writeFavorite } from './transport';

type FavoriteOperation = 'list' | 'states' | 'save' | 'update' | 'remove';
export function useFavoriteAdmission(operation: FavoriteOperation) {
  return useOperationAdmission(`content_favorite.${operation}`, undefined, true);
}

export function useFavoritesReader() {
  const client = useQueryClient();
  const session = useSession();
  const source = browserObservation(client);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
  return useMemo(() => {
    if (snapshot.state !== 'signed-in' || snapshot.observation.subject !== session.subject) return null;
    const { id, subject } = snapshot.observation;
    const current = () => source.getSnapshot() === snapshot;
    return { id, subject, current, snapshot, csrfToken: session.csrfToken };
  }, [snapshot, source, session.subject, session.csrfToken]);
}

export const favoritesKey = ['content-favorites'] as const;
export type FavoritesReader = NonNullable<ReturnType<typeof useFavoritesReader>>;

// Match the command receipt to a fresh owner row. Never carry a source title or address across disclosure.
const lastSave = new WeakMap<FavoritesReader['snapshot'], string>();

export function lastSavedFavorite(reader: FavoritesReader) {
  return lastSave.get(reader.snapshot);
}

export async function readCurrentFavorites(reader: FavoritesReader, data: FavoriteRead, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!reader.current()) return { kind: 'closed' } as const;
  const result = await readFavorites({ data, signal });
  signal.throwIfAborted();
  if (!reader.current()) return { kind: 'closed' } as const;
  if (!('readerOrigin' in result)) return result;
  const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken);
  signal.throwIfAborted();
  return reader.current() && samePrivateReader(result.readerOrigin, { subject: reader.subject, csrfFingerprint })
    ? result
    : ({ kind: 'closed' } as const);
}

export type FavoriteMoveBatch = {
  ids: readonly string[];
  confirmed: number;
  phase: 'moving' | 'uncertain' | 'stopped';
};

export function useFavoriteCommand(
  reader: FavoritesReader | null,
  allows: (command: FavoriteCommand, expected: FavoriteEntry | undefined, replayingMove: boolean) => boolean,
  visit: object,
  onNoteConflict?: (id: string, kind: 'annotate' | 'remove') => void,
) {
  const client = useQueryClient();
  const latestAllows = useRef(allows);
  useLayoutEffect(() => {
    latestAllows.current = allows;
  }, [allows]);
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<{ command: string; idempotencyKey: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [batch, publishBatch] = useState<FavoriteMoveBatch | null>(null);
  const liveBatch = useRef<FavoriteMoveBatch | null>(null);
  function setBatch(next: FavoriteMoveBatch | null) {
    liveBatch.current = next;
    publishBatch(next);
  }
  const owner = useMemo(() => ({}), [reader, visit]);
  const active = useRef(owner);

  useLayoutEffect(() => {
    active.current = owner;
    setBusy(false);
    setFailed(false);
    setBatch(null);
    return () => {
      active.current = {};
      pending.current?.abort();
      pending.current = null;
      retry.current = null;
    };
  }, [owner]);

  async function execute(
    command: FavoriteCommand,
    onSuccess?: (savedId?: string) => void,
    moves?: FavoriteMoveBatch,
    expected?: FavoriteEntry,
  ) {
    if (
      active.current !== owner ||
      liveBatch.current !== batch ||
      !reader?.csrfToken ||
      !reader.current() ||
      pending.current
    )
      return;
    // A deliberate replacement of a newly observed note is a new operation, even with identical draft text.
    const identity = () => JSON.stringify([!!moves, command]);
    const allowed = () => latestAllows.current(command, expected, !!moves && retry.current?.command === identity());
    if (!allowed()) {
      if (moves && batch) setBatch({ ...moves, phase: 'stopped' });
      return;
    }
    const request = new AbortController();
    pending.current = request;
    const current = () => !request.signal.aborted && pending.current === request && reader.current();
    setBusy(true);
    setFailed(false);
    if (moves) setBatch(moves);
    let confirmed = moves?.confirmed ?? 0;
    let savedId: string | undefined;
    function refreshLinks() {
      void client.invalidateQueries({ queryKey: favoritesKey });
      if (command.kind === 'visibility' || command.kind === 'remove' || command.kind === 'save')
        void client.invalidateQueries({ queryKey: ['saved-records'] });
    }
    function pause() {
      if (moves) setBatch({ ...moves, confirmed, phase: 'uncertain' });
      else {
        setFailed(true);
        // A toggle may have succeeded despite the lost response. Reconcile before offering another change.
        if (command.kind === 'visibility' || (!expected && retry.current?.command === identity())) refreshLinks();
      }
    }
    try {
      const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken);
      for (;;) {
        if (!current()) return;
        if (!allowed()) return pause();
        const key = identity();
        const idempotencyKey = retry.current?.command === key ? retry.current.idempotencyKey : crypto.randomUUID();
        retry.current = { command: key, idempotencyKey };
        const result = await writeFavorite({
          data: { ...command, idempotencyKey, subject: reader.subject, csrfFingerprint },
          signal: request.signal,
          headers: { 'x-csrf-token': reader.csrfToken },
        });
        // Count a verified receipt even if a concurrent list refresh failed. Gate the next write separately.
        if (!current()) return;
        if (
          result.kind === 'conflict' &&
          (command.kind === 'annotate' || (command.kind === 'remove' && allowed())) &&
          samePrivateReader(result.readerOrigin, { subject: reader.subject, csrfFingerprint })
        ) {
          retry.current = null;
          onNoteConflict?.(command.id, command.kind);
          return;
        }
        if (
          result.kind !== 'saved' ||
          !samePrivateReader(result.readerOrigin, { subject: reader.subject, csrfFingerprint })
        ) {
          if (result.kind === 'unavailable') return pause();
          if (moves) setBatch({ ...moves, confirmed, phase: 'stopped' });
          else setFailed(true);
          retry.current = null;
          refreshLinks();
          return;
        }
        retry.current = null;
        if (!moves && !allowed()) {
          refreshLinks();
          return;
        }
        if (!moves) {
          savedId = result.savedId;
          if (command.kind === 'save' && savedId) lastSave.set(reader.snapshot, savedId);
          if (command.kind === 'remove' && command.id === lastSave.get(reader.snapshot))
            lastSave.delete(reader.snapshot);
          break;
        }
        confirmed++;
        const next = moves.ids[confirmed];
        if (next === undefined) break;
        setBatch({ ...moves, confirmed });
        command = { kind: 'move', id: next };
      }
    } catch {
      if (current()) pause();
      return;
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
    if (moves) setBatch(null);
    refreshLinks();
    onSuccess?.(savedId);
  }

  function run(command: FavoriteCommand, onSuccess?: (savedId?: string) => void, expected?: FavoriteEntry) {
    if (batch) return;
    return execute(command, onSuccess, undefined, expected);
  }

  function moveFirst(ids: readonly string[], onSuccess: () => void) {
    if (batch && batch.phase !== 'uncertain') return;
    // Prepending in reverse preserves manual order. Resume at the first unconfirmed entry.
    const moves: FavoriteMoveBatch = {
      ids: batch?.ids ?? [...ids].reverse(),
      confirmed: batch?.confirmed ?? 0,
      phase: 'moving',
    };
    const id = moves.ids[moves.confirmed];
    if (id !== undefined) void execute({ kind: 'move', id }, onSuccess, moves);
  }

  function dismissBatch() {
    if (!batch || liveBatch.current !== batch || pending.current || active.current !== owner) return;
    retry.current = null;
    setBatch(null);
    void client.invalidateQueries({ queryKey: favoritesKey });
  }

  return { run, busy, failed, batch, moveFirst, dismissBatch };
}
