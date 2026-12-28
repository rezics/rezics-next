import { parseDiscoveryFilter } from '@rezics/filter';
import { pickText } from '@rezics/composition';
import type { DiscoveryKinds, DiscoveryKindsState } from '../../search/discovery';
import { KindContinuationLedger } from '../../search/kind-continuation';

/** The same native literal admission used by Content; identity is never normalized. */
export function homeFeedKind(value: unknown): string | undefined {
  if (value === undefined) return;
  parseDiscoveryFilter({ kind: { in: [value] } });
  if (typeof value !== 'string') throw new Error('Invalid kind');
  return value;
}

export type HomeKindChoice = {
  id: string;
  text: string;
  lang?: string;
  description?: string;
  descriptionLang?: string;
};
type HomeKind = DiscoveryKinds['values'][number] & { descriptions?: Record<string, string> };
export type HomeKinds = Omit<DiscoveryKinds, 'values'> & { values: HomeKind[] };

export function homeKindChoice(kind: HomeKind, locale: string): HomeKindChoice {
  homeFeedKind(kind.id);
  const label = pickText(kind.labels, locale);
  const description = pickText(kind.descriptions ?? {}, locale);
  return {
    id: kind.id,
    text: label.text,
    ...(label.lang ? { lang: label.lang } : {}),
    ...(description.text ? { description: description.text } : {}),
    ...(description.lang ? { descriptionLang: description.lang } : {}),
  };
}
export type HomeKindsState =
  | Exclude<DiscoveryKindsState, { status: 'ready' }>
  | { status: 'ready'; kinds: HomeKinds; asOf: string };
export type HomeKindsReader = (cursor: string | undefined, signal: AbortSignal) => Promise<HomeKindsState>;
type Snapshot = {
  status: DiscoveryKindsState['status'] | 'idle';
  kinds?: HomeKinds;
  laterPage?: boolean;
  selected?: HomeKindChoice | undefined;
};

/** One metadata page plus one selected label. Selection/viewer changes retire pending metadata reads. */
export function createHomeKindChoices(read: HomeKindsReader) {
  let snapshot: Snapshot = { status: 'idle' };
  let generation = 0;
  let pending: AbortController | undefined;
  let attempted: string | undefined;
  let directory: KindContinuationLedger | undefined;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const retire = () => {
    generation++;
    pending?.abort();
    pending = undefined;
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    retire() {
      retire();
      snapshot = {
        ...snapshot,
        status: snapshot.status === 'loading' ? (snapshot.kinds ? 'ready' : 'idle') : snapshot.status,
      };
      emit();
    },
    select(selected: HomeKindChoice | undefined) {
      retire();
      snapshot = {
        ...snapshot,
        selected,
        status: snapshot.status === 'loading' ? (snapshot.kinds ? 'ready' : 'idle') : snapshot.status,
      };
      emit();
    },
    async load(cursor?: string) {
      retire();
      const current = generation;
      const controller = new AbortController();
      pending = controller;
      attempted = cursor;
      snapshot = { ...snapshot, status: 'loading' };
      emit();
      let result: DiscoveryKindsState;
      try {
        result = await read(cursor, controller.signal);
      } catch {
        result = { status: 'unavailable' };
      }
      if (current !== generation || controller.signal.aborted) return;
      pending = undefined;
      if (result.status === 'ready') {
        const ids = result.kinds.values.map(({ id }) => id);
        if (cursor && !directory?.accept(cursor, ids, result.kinds.next)) {
          snapshot = { ...snapshot, status: 'restart' };
        } else {
          if (!cursor) directory = new KindContinuationLedger(ids);
          snapshot = { ...snapshot, status: 'ready', kinds: result.kinds, laterPage: !!cursor };
        }
      } else {
        const restart = cursor && result.status === 'unavailable' && result.retryable === false;
        snapshot = { ...snapshot, status: restart ? 'restart' : result.status };
      }
      emit();
    },
    retryCursor: () => (snapshot.status === 'restart' ? undefined : attempted),
  };
}
