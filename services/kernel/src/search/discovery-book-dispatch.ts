import type { PoolClient } from 'pg';
import { DISCOVERY_BOOK_REFRESH_SPACING_MS } from './discovery-book-visibility.ts';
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

/** Freeze membership at validated relay intake, before the independent source reads.
 * Only already-admitted homes participate. A failed or ineligible preparation withdraws its place. */
export function createBookBirthAdmission(dispatch: Dispatch) {
  type Member = {
    ready: PromiseWithResolvers<BookBirthWrite | undefined>;
    result: PromiseWithResolvers<BookBirthDisposition>;
    submitted: boolean;
  };
  type Group = { members: Map<number, Member>; deadline: number };
  let open: Group | undefined;

  // Only original admissions that finished their own source work can take physical custody.
  // An unfinished home keeps its normal reads and can park or resume independently.
  function detachUnprepared({ members }: Group) {
    for (const member of members.values()) {
      if (member.submitted) continue;
      member.ready.resolve(undefined);
      member.result.resolve('ordinary');
    }
  }

  async function flush(group: Group) {
    if (group === open) open = undefined;
    const { members, deadline } = group;
    if (members.size === 1) {
      for (const { result } of members.values()) result.resolve('ordinary');
      return;
    }
    const remaining = Math.ceil(deadline - performance.now());
    const timer = remaining > 0 ? setTimeout(() => detachUnprepared(group), remaining) : undefined;
    if (!timer) detachUnprepared(group);
    const prepared = await Promise.all([...members.values()].map(({ ready }) => ready.promise));
    clearTimeout(timer);
    const writes = prepared.filter((write) => write !== undefined);
    try {
      if (writes.length < 2) {
        for (const write of writes) members.get(write.home)!.result.resolve('ordinary');
        return;
      }
      const outcomes = await dispatch(writes);
      if (outcomes.length !== writes.length) throw new Error('Missing Discovery Book disposition');
      for (const [i, write] of writes.entries()) {
        const { result } = members.get(write.home)!;
        const outcome = outcomes[i]!;
        if (outcome.status === 'rejected') result.reject(outcome.reason);
        else result.resolve(outcome.value);
      }
    } catch (error) {
      for (const write of writes) members.get(write.home)!.result.reject(error);
    }
  }

  return (home: number) => {
    if (!open || open.members.size === maxHomes || open.members.has(home)) {
      const group = (open = {
        members: new Map<number, Member>(),
        deadline: performance.now() + DISCOVERY_BOOK_REFRESH_SPACING_MS,
      });
      queueMicrotask(() => void flush(group));
    }
    const group = open;
    const ready = Promise.withResolvers<BookBirthWrite | undefined>();
    const result = Promise.withResolvers<BookBirthDisposition>();
    const member = { ready, result, submitted: false };
    group.members.set(home, member);
    return {
      grouped: () => group.members.size > 1 && performance.now() < group.deadline,
      skip() {
        if (!member.submitted) {
          ready.resolve(undefined);
          result.resolve('ordinary');
        }
      },
      dispatch(write: Omit<BookBirthWrite, 'home'>) {
        if (performance.now() >= group.deadline) detachUnprepared(group);
        else {
          member.submitted = true;
          ready.resolve({ ...write, home });
        }
        return result.promise;
      },
    };
  };
}
export type BookBirthAdmission = ReturnType<ReturnType<typeof createBookBirthAdmission>>;
