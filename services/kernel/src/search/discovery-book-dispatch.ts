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

/** Nominate compatible homes at relay intake and dispatch only the writes ready on the first ready turn. */
export function createBookBirthAdmission(
  dispatch: Dispatch,
  waitForPeer = (result: Promise<BookBirthDisposition>) => result,
) {
  type Member = {
    result: PromiseWithResolvers<BookBirthDisposition>;
    write?: BookBirthWrite;
    skipped?: true;
  };
  type Group = { members: Map<number, Member>; scheduled?: true; sealed?: true };
  let open: Group | undefined;

  async function flush(group: Group) {
    group.sealed = true;
    const prepared: { write: BookBirthWrite; result: Member['result'] }[] = [];
    for (const { write, result } of group.members.values()) {
      if (write) prepared.push({ write, result });
      else result.resolve('ordinary');
    }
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
    if (!open || open.members.size === maxHomes || open.members.has(home)) {
      const group = (open = { members: new Map<number, Member>() });
      queueMicrotask(() => {
        if (open === group) open = undefined;
      });
    }
    const group = open;
    const member: Member = { result: Promise.withResolvers<BookBirthDisposition>() };
    group.members.set(home, member);
    return {
      grouped: () => group.members.size > 1 && !group.sealed && !member.skipped,
      skip() {
        if (!member.write) {
          member.skipped = true;
          member.result.resolve('ordinary');
        }
      },
      dispatch(write: Omit<BookBirthWrite, 'home'>) {
        if (!group.sealed && !member.skipped && !member.write) {
          member.write = { ...write, home };
          // The first ready home funds the shared native dispatch. Its peers
          // own no physical writer session and can return their grants while waiting.
          if (group.scheduled) return waitForPeer(member.result.promise);
          group.scheduled = true;
          setImmediate(() => void flush(group));
        }
        return member.result.promise;
      },
    };
  };
}
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
