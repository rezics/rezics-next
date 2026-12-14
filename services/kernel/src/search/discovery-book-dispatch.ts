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
type Dispatch = (writes: BookBirthWrite[]) => Promise<PromiseSettledResult<BookBirthDisposition>[]>;

export const MAX_BOOK_BIRTH_ITEM_BYTES = 64 * 1024;
const maxHomes = 4;

/** Group by actual write readiness. Independent source reads may span many intake turns. */
export function createBookBirthAdmission(
  dispatch: Dispatch,
  park = <T>(result: Promise<T>) => result,
  gatherMs = () => 0,
) {
  type Member = {
    result: PromiseWithResolvers<BookBirthDisposition>;
    write: BookBirthWrite;
  };
  type Group = Map<number, Member>;
  let open: Group | undefined;
  let seal: (() => void) | undefined;
  let preparing = 0;

  async function flush(group: Group) {
    const prepared = [...group.values()];
    if (prepared.length < 2) {
      prepared[0]?.result.resolve('ordinary');
      return;
    }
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
    const delay = gatherMs();
    if (delay <= 0) {
      const close = (seal = () => {
        if (open !== group) return;
        open = undefined;
        seal = undefined;
      });
      setImmediate(() => {
        close();
        void flush(group);
      });
      return;
    }

    // The roster is mutable only before the cut. An opening at capacity
    // cannot wait for a particular peer or for the leader to be rescheduled.
    const due = Promise.withResolvers<void>();
    const timer = setTimeout(() => close(), delay);
    const close = (seal = () => {
      if (open !== group) return;
      open = undefined;
      seal = undefined;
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
    preparing++;
    let disposition: Promise<BookBirthDisposition> | undefined;
    return {
      // A lone nominee can use ordinary custody without preparing a second bulk body.
      // Never reserve a place for a peer still reading its source.
      grouped: () => !disposition && (preparing > 1 || (!!open && !open.has(home)) || gatherMs() > 0),
      skip() {
        if (!disposition) {
          preparing--;
          disposition = Promise.resolve('ordinary');
        }
      },
      dispatch(write: Omit<BookBirthWrite, 'home'>) {
        if (disposition) return disposition;
        preparing--;
        if (open?.has(home)) seal!();
        const group = (open ??= new Map<number, Member>());
        const result = Promise.withResolvers<BookBirthDisposition>();
        group.set(home, { result, write: { ...write, home } });
        disposition = result.promise;
        if (group.size === 1) collect(group);
        else {
          if (group.size === maxHomes) seal!();
          disposition = park(disposition);
        }
        return disposition;
      },
    };
  };
}
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
