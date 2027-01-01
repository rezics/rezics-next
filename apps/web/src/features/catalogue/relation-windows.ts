import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { candidateFailure, type CandidateFailure } from '../pages/visit-host-port';

type Reading =
  | CandidateFailure
  | {
      ok: true;
      stream?: { key: string };
      rows: readonly unknown[];
      next: string | null;
      session?: string;
      independentlyUnreadable?: unknown;
    };
type Reader<T> = (stream?: string, cursor?: string, session?: string) => Promise<T>;
export type RelationCoordinate = {
  stream: string | undefined;
  cursor: string | undefined;
  session: string | undefined;
};
type Bounds = { prior?: readonly (string | null | undefined)[]; exact?: boolean };

export function emptyRelationNext(value: Reading | undefined) {
  return value?.ok && value.stream && !value.independentlyUnreadable && !value.rows.length ? value.next : null;
}

/** Continuity belongs to a specific address. The final reply's token belongs to its successor. */
export async function readRelationWindows<T extends Reading>(
  read: Reader<T>,
  start: RelationCoordinate,
  {
    signal,
    current,
    prior = [],
    exact,
    seed,
    locate,
  }: Bounds & {
    signal: AbortSignal;
    current: () => boolean;
    seed?: T | undefined;
    locate?: ((value: T) => boolean) | undefined;
  },
) {
  let { stream, session } = start;
  let address = start;
  // A requested return to a created row can pass populated windows. Keep only their addresses.
  const previous: (string | undefined)[] = [];
  let populated = false;
  const turn = await readSparseWindows<T | CandidateFailure>({
    signal,
    current,
    cursor: start.cursor ?? null,
    prior,
    read: async (cursor) => {
      if (populated) previous.push(address.cursor);
      address = { stream, cursor: cursor ?? undefined, session };
      let value: T;
      try {
        value = seed && cursor === (start.cursor ?? null) ? seed : await read(stream, address.cursor, session);
      } catch {
        return candidateFailure(503);
      }
      if (value.ok) {
        if (stream && value.stream?.key !== stream) return candidateFailure(409);
        populated = value.rows.length > 0;
        stream = value.stream?.key;
        session = value.session ?? session;
      }
      return value;
    },
    next: (value) => {
      if (exact || !value.ok || value.independentlyUnreadable || !value.stream) return null;
      return locate && !locate(value) ? value.next : emptyRelationNext(value);
    },
  });
  return { value: turn.reason === 'cycle' ? candidateFailure(409) : turn.value, address, previous };
}

/** Initial query and subsequent local editor reads have separate cancellation owners. */
export function useRelationWindows<T extends Reading>({
  queryKey,
  read,
  current,
  initial,
  stream,
  cursor,
  exact = false,
  locate,
}: {
  queryKey: readonly unknown[];
  read: Reader<T>;
  current: () => boolean;
  initial: T | undefined;
  stream: string | undefined;
  cursor?: string | undefined;
  exact?: boolean;
  locate?: ((value: T) => boolean) | undefined;
}) {
  const start = { stream, cursor, session: undefined };
  const query = useQuery<{
    value: T | CandidateFailure;
    address: RelationCoordinate;
    previous: (string | undefined)[];
  }>({
    queryKey,
    queryFn: ({ signal }) => readRelationWindows(read, start, { signal, current, seed: initial, exact, locate }),
    initialData:
      initial && !locate && (exact || !emptyRelationNext(initial))
        ? { value: initial, address: start, previous: [] }
        : undefined,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  return {
    data: query.data?.value,
    address: query.data?.address ?? start,
    previous: query.data?.previous ?? [],
    isSuccess: query.isSuccess,
    isError: query.isError,
    isPending: query.isPending,
    isFetching: query.isFetching,
    load(from: RelationCoordinate, bounds: Bounds) {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      return readRelationWindows(read, from, { ...bounds, signal: controller.signal, current });
    },
  };
}
