import type { PoolClient } from 'pg';
import type { BookBirthIntent } from './discovery-copy-intent.ts';
import type { AnyDiscoveryIndexAction } from './discovery-documents.ts';
import type { BookWriteCoordinates } from './write-actions.ts';

export type BookBirthWrite = {
  home: number;
  action: AnyDiscoveryIndexAction;
  body: string;
  intent: BookBirthIntent;
  /** Retain this original's attempt under the physical session. False means its copy already covers it. */
  retain(client: PoolClient, index: string, freshAttempt?: string): Promise<boolean>;
};
export type BookBirthDisposition = 'ordinary' | 'covered' | { refresh: BookWriteCoordinates | undefined };
export type BookBirthDispatcher = (writes: BookBirthWrite[]) => Promise<PromiseSettledResult<BookBirthDisposition>[]>;

const maxItemBytes = 64 * 1024;
const maxBytes = 4 * maxItemBytes;
const maxHomes = 8;

/** Group by actual write readiness. Independent source reads may span many intake turns. */
export function createBookBirthAdmission(
  dispatch: BookBirthDispatcher,
  park = <T>(result: Promise<T>) => result,
  spacingMs = 0,
) {
  type Member = {
    result: PromiseWithResolvers<BookBirthDisposition>;
    write: BookBirthWrite;
  };
  type Group = Map<number, Member>;
  let open: Group | undefined;
  let seal: (() => void) | undefined;
  let bytes = 0;
  let nextStart = 0;

  async function flush(group: Group) {
    const prepared = [...group.values()];
    try {
      const outcomes = await dispatch(prepared.map(({ write }) => write));
      if (outcomes.length !== prepared.length) throw new Error('Missing Discovery Book disposition');
      for (const [i, { result }] of prepared.entries()) {
        const outcome = outcomes[i]!;
        if (outcome.status === 'rejected') result.reject(outcome.reason);
        else result.resolve(outcome.value);
      }
    } catch (error) {
      for (const { result } of prepared) result.reject(error);
    }
  }

  function collect(group: Group) {
    // Only a sealed, eligible predecessor can pace the next set. The
    // dispatch clock is independent of refresh completion and readmission.
    const delay = Math.ceil(nextStart - performance.now());
    const detach = () => {
      if (open !== group) return false;
      open = undefined;
      seal = undefined;
      bytes = 0;
      nextStart = performance.now() + spacingMs;
      return true;
    };
    if (delay <= 0) {
      seal = detach;
      setImmediate(() => {
        detach();
        void flush(group);
      });
      return;
    }

    // The roster is mutable only before the cut. An opening at capacity
    // cannot wait for a particular peer or for the leader to be rescheduled.
    const due = Promise.withResolvers<void>();
    const timer = setTimeout(() => close(), delay);
    const close = (seal = () => {
      if (!detach()) return;
      clearTimeout(timer);
      due.resolve();
    });
    // No physical custody has started. Give the leader's grant back too,
    // then reacquire it before looking for any writer session.
    void park(due.promise).then(
      () => flush(group),
      (error) => {
        close();
        for (const { result } of group.values()) result.reject(error);
      },
    );
  }

  return (home: number) => {
    let disposition: Promise<BookBirthDisposition> | undefined;
    return {
      // A single eligible original can use the same exact first-intent path.
      // Never reserve a place for a peer still reading its Source.
      eligible: (writer: BookBirthDispatcher, partition: number) =>
        !disposition && writer === dispatch && home === partition,
      skip() {
        disposition ??= Promise.resolve('ordinary');
      },
      dispatch(write: Omit<BookBirthWrite, 'home'>) {
        if (disposition) return disposition;
        const size = Buffer.byteLength(write.body);
        if (size > maxItemBytes) return (disposition = Promise.resolve('ordinary'));
        if (open && (open.has(home) || bytes + size > maxBytes)) seal!();
        bytes += size;
        const group = (open ??= new Map<number, Member>());
        const result = Promise.withResolvers<BookBirthDisposition>();
        group.set(home, { result, write: { ...write, home } });
        disposition = result.promise;
        if (group.size === 1) collect(group);
        else {
          if (group.size === maxHomes || bytes === maxBytes) seal!();
          disposition = park(disposition);
        }
        return disposition;
      },
    };
  };
}
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
