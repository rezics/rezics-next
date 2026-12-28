import { createServerFn } from '@tanstack/react-start';
import { isExploration, type Exploration } from '@rezics/document/atlas';
import { useMemo } from 'react';
import { useAtlasSession } from './reader-session';
import { currentAtlasSession, type AtlasReaderIdentity } from './session-snapshot';

type Snapshot = { version: string; exploration: Exploration; writable: boolean };
type Mutation = { expectedVersion: string; exploration: Exploration | null; key: string };
type Outcome = 'saved' | 'conflict' | 'error';

function counters(version: string) {
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,9})\.(?:0|[1-9]\d{0,9})$/.test(version)) return null;
  const [generation, expectedRevision] = version.split('.').map(Number);
  if (
    generation === undefined ||
    expectedRevision === undefined ||
    generation > 2147483647 ||
    expectedRevision > 2147483646
  )
    return null;
  return { generation, expectedRevision };
}
export function cloudGeneration(version: string) {
  return counters(version)?.generation ?? -1;
}

const readCloud = createServerFn({ method: 'GET', strict: false })
  .validator((input: AtlasReaderIdentity) => {
    if (!input?.expectedReader) throw new Error('Sign in to read exploration');
    return input;
  })
  .handler(async ({ data }): Promise<Snapshot | null> => {
    const { atlasClient } = await import('./session.server');
    const access = await atlasClient(data);
    if (!access || !data.expectedReader) return null;
    const { client, signal } = access;
    const result = await client
      .accounts({ accountId: data.expectedReader })
      ['application-data'].atlas.exploration.get({ fetch: { signal, cache: 'no-store' } });
    const row = result.data;
    if (result.error || !row || typeof row.writable !== 'boolean') return null;
    const version = row.generation + '.' + row.revision;
    if (!counters(version) || (row.value !== null && !isExploration(row.value))) return null;
    return { version, exploration: row.value ?? { runs: [] }, writable: row.writable };
  });
const writeCloud = createServerFn({ method: 'POST', strict: false })
  .validator((input: AtlasReaderIdentity & Mutation) => {
    if (
      !input?.expectedReader ||
      !counters(input.expectedVersion) ||
      typeof input.key !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(input.key) ||
      (input.exploration !== null && !isExploration(input.exploration))
    )
      throw new Error('Invalid exploration change');
    return input;
  })
  .handler(async ({ data }): Promise<Outcome> => {
    const { atlasClient } = await import('./session.server');
    const access = await atlasClient(data);
    const base = counters(data.expectedVersion);
    if (!access || !data.expectedReader || !base) return 'error';
    const { client, signal } = access;
    const result = await client
      .accounts({ accountId: data.expectedReader })
      ['application-data'].atlas.exploration.put(
        { ...base, value: data.exploration },
        { headers: { 'idempotency-key': JSON.stringify(data.key) }, fetch: { signal } },
      );
    if (result.status === 409) return 'conflict';
    if (result.error || !result.data) return 'error';
    const { generation, revision } = result.data;
    const matches =
      data.exploration === null
        ? generation === base.generation + 1 && revision === 0
        : generation === base.generation && revision === base.expectedRevision + 1;
    return matches ? 'saved' : 'error';
  });

/** consent, merge and retry decisions stay with the exploration journal. Never capture a reusable credential. */
export function useExplorationCloud() {
  const { identity } = useAtlasSession();
  return useMemo(() => {
    let pending: { value: string; key: string } | undefined;
    return {
      async read(): Promise<Snapshot | null> {
        const from = currentAtlasSession();
        if (from.identity !== identity || !from.reader) return null;
        try {
          const result = await readCloud({ data: from.who });
          return currentAtlasSession().identity === identity ? result : null;
        } catch {
          return null;
        }
      },
      async write(expectedVersion: string, exploration: Exploration | null): Promise<Outcome> {
        const from = currentAtlasSession();
        if (from.identity !== identity || !from.reader || !from.csrf) return 'error';
        const value = JSON.stringify([expectedVersion, exploration]);
        if (pending?.value !== value) pending = { value, key: crypto.randomUUID() };
        const attempt = pending;
        try {
          const result = await writeCloud({
            data: { ...from.who, expectedVersion, exploration, key: attempt.key },
            headers: { 'X-CSRF-Token': from.csrf },
          });
          if (identity !== currentAtlasSession().identity) return 'error';
          if (pending === attempt && result !== 'error') pending = undefined;
          return result;
        } catch {
          return 'error';
        }
      },
    };
  }, [identity]);
}
