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
  waitForPeer = (result: Promise<BookBirthDisposition>) => result,
) {
  type Member = {
    result: PromiseWithResolvers<BookBirthDisposition>;
    write: BookBirthWrite;
  };
  type Group = Map<number, Member>;
  let open: Group | undefined;
  let preparing = 0;

  async function flush(group: Group) {
    if (open === group) open = undefined;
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

  return (home: number) => {
    preparing++;
    let disposition: Promise<BookBirthDisposition> | undefined;
    return {
      // A lone nominee can use ordinary custody without preparing a second bulk body.
      // Never reserve a place for a peer still reading its source.
      grouped: () => !disposition && (preparing > 1 || (open !== undefined && open.size < maxHomes && !open.has(home))),
      skip() {
        if (!disposition) {
          preparing--;
          disposition = Promise.resolve('ordinary');
        }
      },
      dispatch(write: Omit<BookBirthWrite, 'home'>) {
        if (disposition) return disposition;
        preparing--;
        if (!open || open.size === maxHomes || open.has(home)) {
          const group = (open = new Map<number, Member>());
          setImmediate(() => void flush(group));
        }
        // The first ready home funds the shared native dispatch. Its peers
        // own no physical writer session and can return their grants while waiting.
        const result = Promise.withResolvers<BookBirthDisposition>();
        open.set(home, { result, write: { ...write, home } });
        disposition = result.promise;
        if (open.size > 1) disposition = waitForPeer(disposition);
        return disposition;
      },
    };
  };
}
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
