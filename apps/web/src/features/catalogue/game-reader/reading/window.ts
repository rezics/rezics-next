import { useEffect, useRef, useState } from 'react';
import { advanceCheckpoint, type CursorCheckpoint } from '../../../../search/visited-pages';
import type { GameReaderAddress, GameReaderRead, GameReaderReady, GameReaderTransport } from '../model';

const historyLimit = 8;

type Intent = 'next' | 'fill' | 'previous' | 'start' | 'section' | 'retry';
type Request = { address: GameReaderAddress; intent: Intent };
type Position = { page: number | undefined; address: GameReaderAddress; checkpoint: CursorCheckpoint | undefined };

function position(address: GameReaderAddress, previous?: Position): Position {
  const page = !address.cursor ? 1 : previous?.page !== undefined ? previous.page + 1 : undefined;
  return {
    page,
    address,
    checkpoint: address.cursor ? advanceCheckpoint(previous?.checkpoint, address.cursor) : undefined,
  };
}

/** Only addresses survive a successful replacement; no former response or row is retained. */
export function useEditionWindow(input: {
  address: GameReaderAddress;
  initial?: GameReaderRead | undefined;
  returnCursor?: string | undefined;
  returnHistory?: readonly (string | null)[] | undefined;
  transport: GameReaderTransport;
  current: () => boolean;
  replaced: () => void;
}) {
  const { address, initial, transport, current, replaced } = input;
  const [page, setPage] = useState<GameReaderReady | undefined>(initial?.ok ? initial : undefined);
  const [failure, setFailure] = useState<Exclude<GameReaderRead, GameReaderReady> | undefined>(
    initial?.ok ? initial.editionFailure : initial,
  );
  const [busy, setBusy] = useState(!initial);
  const [revision, setRevision] = useState(0);
  const [requested, setRequested] = useState<GameReaderAddress>(address);
  const mounted = useRef(false);
  const flight = useRef<AbortController | undefined>(undefined);
  const turn = useRef(0);
  const pending = useRef<Request>({ address, intent: initial?.ok && initial.editionFailure ? 'section' : 'start' });
  const accepted = useRef<Position | undefined>(undefined);
  const history = useRef<Position[]>([]);

  const repeated = (cursor: string) =>
    cursor === accepted.current?.address.cursor ||
    cursor === accepted.current?.checkpoint?.anchor ||
    history.current.some((position) => position.address.cursor === cursor);

  const read = async (request: Request) => {
    if (!mounted.current || !current() || flight.current) return false;
    const controller = new AbortController();
    flight.current = controller;
    const sequence = ++turn.current;
    pending.current = request;
    const { address: target, intent } = request;
    setRequested(target);
    // Even a failed revisit removes the old edition destinations. Work evidence may remain
    // within this live admission, but is never presented as a successful new window.
    if (intent !== 'fill') replaced();
    setPage((previous) =>
      intent !== 'start' && previous
        ? { ...previous, editions: [], workReleaseCards: { state: 'unavailable' }, next: null }
        : undefined,
    );
    setFailure(undefined);
    if ((intent === 'next' || intent === 'fill') && target.cursor && repeated(target.cursor)) {
      flight.current = undefined;
      setBusy(false);
      setFailure({ ok: false, reason: 'restart' });
      return false;
    }
    setBusy(true);
    let result: GameReaderRead;
    try {
      result = await transport(target, controller.signal);
    } catch {
      result = { ok: false, reason: 'unavailable' };
    }
    if (!mounted.current || !current() || sequence !== turn.current) return false;
    flight.current = undefined;
    setBusy(false);
    if (
      result.ok &&
      result.public.subject.id === address.id &&
      result.public.subject.context === address.context &&
      result.public.subject.type === address.type &&
      (intent !== 'fill' ||
        (!!page && result.digest === page.digest && result.public.subject.revision === page.public.subject.revision))
    ) {
      if (intent === 'start') {
        history.current = [];
        if (target.cursor && input.returnHistory) {
          for (const cursor of input.returnHistory.slice(-historyLimit)) {
            history.current.push(position(cursor ? { ...address, cursor } : address, history.current.at(-1)));
          }
        }
        accepted.current = position(target, history.current.at(-1));
      } else if (intent === 'previous') {
        const index = history.current.findIndex((entry) => entry.address === target);
        if (index >= 0) {
          accepted.current = history.current[index];
          history.current = history.current.slice(0, index);
        }
      } else if (intent === 'next' && accepted.current) {
        history.current = [...history.current, accepted.current].slice(-historyLimit);
        accepted.current = position(target, accepted.current);
      } else if (intent === 'fill' && accepted.current && target.cursor) {
        accepted.current = {
          ...accepted.current,
          address: target,
          checkpoint: advanceCheckpoint(accepted.current.checkpoint, target.cursor),
        };
      } else if (intent !== 'retry') {
        accepted.current = position(target);
      }
      setPage(result);
      if (intent === 'fill') return true;
      setRevision((value) => value + 1);
      // Equal payloads also replace the observation of the selected row and spoiler gates.
      replaced();
    } else {
      if (result.ok || result.reason === 'withheld' || result.reason === 'invalid') {
        setPage(undefined);
        history.current = [];
        accepted.current = undefined;
      }
      setFailure(result.ok ? { ok: false, reason: 'withheld' } : result);
    }
    return true;
  };
  useEffect(() => {
    mounted.current = true;
    if (!initial || input.returnCursor)
      void read({
        address: input.returnCursor ? { ...address, cursor: input.returnCursor } : address,
        intent: 'start',
      });
    else if (initial.ok && !initial.editionFailure) accepted.current = position(address);
    return () => {
      mounted.current = false;
      flight.current?.abort();
      flight.current = undefined;
      turn.current++;
      history.current = [];
      accepted.current = undefined;
    };
  }, []);
  return {
    page,
    failure,
    busy,
    filling: pending.current.intent === 'fill',
    revision,
    requested,
    repeated: !!page?.next && repeated(page.next),
    history: history.current.map((prior) => prior.address.cursor ?? null),
    pageNumber: !requested.cursor
      ? 1
      : accepted.current?.address.cursor === requested.cursor
        ? accepted.current?.page
        : undefined,
    start: () => read({ address, intent: 'start' }),
    fill: (cursor: string) => read({ address: { ...address, cursor }, intent: 'fill' }),
    next: (cursor: string) => read({ address: { ...address, cursor }, intent: 'next' }),
    back: (cursor?: string) => {
      const target = history.current.find((entry) => entry.address.cursor === cursor)?.address;
      return target ? read({ address: target, intent: 'previous' }) : Promise.resolve(false);
    },
    retry: () =>
      read({
        ...pending.current,
        // An accepted page can still have unavailable comparison facts. Revisit it without
        // treating its already accepted cursor as forward traversal or pushing history again.
        intent: accepted.current?.address === pending.current.address ? 'retry' : pending.current.intent,
      }),
  };
}
