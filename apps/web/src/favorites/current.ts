import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../kernel/exposure';
import { privateReaderFingerprint, samePrivateReader } from '../moderation/private-reader-origin';
import { browserObservation } from '../session/observation';
import { useSession } from '../session/query';
import type { FavoriteCommand, FavoriteRead } from './contract';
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

export function useFavoriteCommand(reader: FavoritesReader | null, allows: (command: FavoriteCommand) => boolean) {
  const client = useQueryClient();
  const latestAllows = useRef(allows);
  latestAllows.current = allows;
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<{ command: string; idempotencyKey: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
      retry.current = null;
    },
    [reader],
  );

  async function run(command: FavoriteCommand, onSuccess?: () => void) {
    if (!reader?.csrfToken || !reader.current() || !latestAllows.current(command) || pending.current) return;
    const request = new AbortController();
    const ownsRequest = () =>
      !request.signal.aborted && pending.current === request && reader.current() && latestAllows.current(command);
    pending.current = request;
    const identity = JSON.stringify(command);
    const idempotencyKey = retry.current?.command === identity ? retry.current.idempotencyKey : crypto.randomUUID();
    retry.current = { command: identity, idempotencyKey };
    setBusy(true);
    setFailed(false);
    try {
      const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken);
      if (!ownsRequest()) return;
      const result = await writeFavorite({
        data: { ...command, idempotencyKey, subject: reader.subject, csrfFingerprint },
        signal: request.signal,
        headers: { 'x-csrf-token': reader.csrfToken },
      });
      if (!ownsRequest()) return;
      if (
        result.kind === 'saved' &&
        samePrivateReader(result.readerOrigin, { subject: reader.subject, csrfFingerprint })
      ) {
        retry.current = null;
        onSuccess?.();
        void client.invalidateQueries({ queryKey: favoritesKey });
      } else {
        setFailed(true);
        if (result.kind === 'closed' || result.kind === 'missing') {
          retry.current = null;
          void client.invalidateQueries({ queryKey: favoritesKey });
        }
      }
    } catch {
      if (ownsRequest()) setFailed(true);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return { run, busy, failed };
}
