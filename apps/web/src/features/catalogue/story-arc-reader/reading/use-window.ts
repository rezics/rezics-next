import { useEffect, useRef, useState } from 'react';
import { addressLease } from '../../../../session';
import { emptyPartNext, readPartWindows } from '../../part-windows';
import type { ArcAddress, ArcRead, ArcTransport } from '../model';

export type Ready = Extract<ArcRead, { ok: true }>;
type Failure = Extract<ArcRead, { ok: false }>;
type Intent = 'open' | 'more' | 'previous' | 'start' | 'stream' | 'discover';
type Request = { address: ArcAddress; intent: Intent; first?: boolean };
type Admitted = { page: Ready; address: ArcAddress };
type State = {
  accepted?: Admitted | undefined;
  trail: ArcAddress[];
  evicted: boolean;
  rank?: number | undefined;
  pending?: Request | undefined;
  failure?: Failure | undefined;
  busy: boolean;
  version: number;
};
const normalized = (address: ArcAddress, page: Ready): ArcAddress => ({
  ...address,
  ...(page.stream ? { stream: page.stream.key } : {}),
});

/** Eight addresses, never eight page bodies. Every navigation uses the native transport again. */
export function useArcWindow(input: {
  base: ArcAddress;
  opening?: ArcAddress | undefined;
  initial?: ArcRead | undefined;
  transport: ArcTransport;
  current: () => boolean;
  beforeReplace: () => void;
}) {
  const [state, setState] = useState<State>(() => ({
    ...(input.initial?.ok ? { accepted: { page: input.initial, address: normalized(input.base, input.initial) } } : {}),
    trail: [],
    evicted: false,
    busy: !input.initial,
    version: 0,
    ...(input.initial && !input.initial.ok ? { failure: input.initial } : {}),
    pending: { address: input.opening ?? input.base, intent: 'open' },
  }));
  const live = useRef(state);
  live.current = state;
  const mounted = useRef(false);
  const dispatching = useRef(false);
  const sequence = useRef(0);
  const active = useRef<AbortController | null>(null);
  const episode = useRef(addressLease(input.current));
  const update = (value: State) => {
    live.current = value;
    setState(value);
  };
  const replace = () => {
    episode.current.retire();
    episode.current = addressLease(input.current);
    input.beforeReplace();
  };
  const read = async (request: Request, seed?: ArcRead) => {
    if (!mounted.current || !input.current() || dispatching.current) return;
    dispatching.current = true;
    const turn = ++sequence.current;
    const before = live.current;
    // A stream choice immediately retires any selected member, even if discovery later fails.
    if (request.intent === 'stream' || request.intent === 'discover') replace();
    update({
      ...before,
      pending: request,
      failure: undefined,
      busy: true,
      ...(['stream', 'discover'].includes(request.intent) ? { trail: [], evicted: false } : {}),
    });
    let result: ArcRead;
    try {
      active.current = new AbortController();
      const batch = await readPartWindows({
        start: request.address,
        seed,
        signal: active.current.signal,
        current: () => mounted.current && input.current() && turn === sequence.current,
        exact: request.intent === 'previous' || (request.intent === 'open' && !!input.opening),
        prior:
          request.intent === 'more'
            ? [...before.trail.map((entry) => entry.cursor), before.accepted?.address.cursor]
            : [],
        read: input.transport,
        matches: (page, address) => !page.ok || page.subject.id === address.id,
      });
      result = batch.value;
      request = { address: batch.address, intent: request.intent, first: request.first ?? !request.address.cursor };
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!mounted.current || !input.current() || turn !== sequence.current) return;
    dispatching.current = false;
    const prior = live.current;
    if (!result.ok) {
      if (result.reason !== 'unavailable') replace();
      update({
        ...prior,
        failure: result,
        pending: request,
        busy: false,
        ...(result.reason !== 'unavailable' ? { accepted: undefined, trail: [], evicted: false } : {}),
      });
      return;
    }
    let trail = prior.trail;
    let evicted = prior.evicted;
    let rank = request.address.cursor && !request.first ? undefined : 1;
    const current = before.accepted?.address.cursor ? before.rank : 1;
    if (request.intent === 'more' && before.accepted) {
      if (current) rank = current + 1;
      trail = [...trail, before.accepted.address];
      if (trail.length > 8) {
        trail = trail.slice(-8);
        evicted = true;
      }
    } else if (request.intent === 'previous') {
      const index = trail.findIndex((entry) => entry.cursor === request.address.cursor);
      if (current && index >= 0) rank = current - (trail.length - index);
      trail = trail.slice(0, Math.max(0, index));
    } else if (request.intent !== 'more') {
      trail = [];
      evicted = false;
    }
    replace();
    update({
      accepted: { page: result, address: normalized(request.address, result) },
      trail,
      evicted,
      rank,
      busy: false,
      version: prior.version + 1,
    });
  };
  useEffect(() => {
    mounted.current = true;
    if (!input.initial || (!input.opening && emptyPartNext(input.initial))) {
      void read({ address: input.opening ?? input.base, intent: 'open' }, input.initial);
    }
    return () => {
      mounted.current = false;
      active.current?.abort();
      dispatching.current = false;
      sequence.current++;
      episode.current.retire();
    };
  }, []);
  const page = state.accepted?.page;
  return {
    ...state,
    page,
    episode: episode.current,
    previous: state.trail.at(-1),
    read,
    retry: () => {
      const request = live.current.pending;
      if (request && live.current.failure) return read(request);
    },
    start: () =>
      read({
        address: {
          ...input.base,
          ...(live.current.accepted?.page.stream ? { stream: live.current.accepted.page.stream.key } : {}),
        },
        intent: 'start',
      }),
    discover: () => read({ address: input.base, intent: 'discover' }),
    select: (stream: string) => read({ address: { ...input.base, stream }, intent: 'stream' }),
    more: () => {
      const accepted = live.current.accepted;
      if (accepted?.page.next && !live.current.failure)
        return read({ address: { ...accepted.address, cursor: accepted.page.next }, intent: 'more' });
    },
    back: (cursor: string | undefined) => {
      const address = live.current.trail.find((entry) => entry.cursor === cursor);
      if (address) return read({ address, intent: 'previous' });
    },
  };
}
