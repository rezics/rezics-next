import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../../command/command.ts';
import {
  ADMISSION_LIMITS,
  requireLiveJob,
  type Admission,
  type AdmissionYield,
  type JobContext,
} from '../../http/admission.ts';
import { ProblemError } from '../../http/problem-error.ts';
import {
  STOCK_BOOK_RANK_GROUP_LIMIT,
  type StockBookRankClose,
  type StockBookRankLocator,
  type StockBookRankMember,
  type StockBookRankOpening,
} from '../stock-book-rank-window.ts';

type Opening<Prepared, Page> = {
  prepare(permit: AdmissionYield, groupsOpened?: true): Promise<Prepared>;
  read(permit: AdmissionYield, prepared: Prepared, stock?: StockBookRankOpening): Promise<Page>;
};

/** A locally delivered rank can fund one immediate continuation's waiting preference. */
export function createBookRankContinuations() {
  type Credit = { request: string; expires: number };
  const listeners = new WeakMap<Admission, Map<string, Credit>>();
  return {
    issue(admission: Admission, request: string, cursor: string) {
      const credits = listeners.get(admission) ?? new Map<string, Credit>();
      listeners.set(admission, credits);
      credits.delete(cursor);
      if (credits.size >= ADMISSION_LIMITS.queue) credits.delete(credits.keys().next().value!);
      credits.set(cursor, { request, expires: Date.now() + DEFAULT_REQUEST_DEADLINE_MS });
    },
    claim(admission: Admission, request: string, cursor: string) {
      const credits = listeners.get(admission);
      const credit = credits?.get(cursor);
      if (!credits || !credit || credit.request !== request) return false;
      credits.delete(cursor);
      return credit.expires > Date.now();
    },
  };
}

/** Group exact waiting openings before their normal slot starts. Each native role runs in the original request scope. */
export function createStockBookRankOpenings<Prepared, Page>(openGroups?: (deadline: number) => Promise<void>) {
  type Member = Opening<Prepared, Page> & {
    job: JobContext;
    rankMember: StockBookRankMember;
    answer: PromiseWithResolvers<Page>;
    settled: boolean;
    release?: () => void;
  };
  type Group = { members: Member[] };
  type ParkedClose = {
    member: Member;
    close: StockBookRankClose;
    resume: PromiseWithResolvers<boolean>;
    complete: Promise<Page>;
  };
  const queues = new WeakMap<Admission, Map<string, Group>>();

  const individually = (admission: Admission, job: JobContext, opening: Opening<Prepared, Page>) =>
    admission.run('normal', job, async (permit) => opening.read(permit, await opening.prepare(permit)));

  async function serve(admission: Admission, group: Group, close: () => void) {
    const fallback: Member[] = [];
    const refuseBorrower = (member: Member, error: unknown, prepared: boolean) => {
      if (
        prepared &&
        error instanceof ProblemError &&
        ['search_restart_required', 'index_not_ready'].includes(error.code)
      )
        fallback.push(member);
      else member.answer.reject(error);
    };
    try {
      await admission.run('normal', { deadline: group.members[0]!.job.deadline }, async (permit) => {
        close();
        const live = group.members.filter(
          ({ settled, job }) => !settled && !job.signal?.aborted && job.deadline > Date.now(),
        );
        let groupsOpened: true | undefined;
        if (openGroups && live.length > 1) {
          // All borrowers were waiting before this observation. Their individual
          // Access, deadlines and current disclosure still belong to their requests.
          await openGroups(Math.max(...live.map(({ job }) => job.deadline)));
          groupsOpened = true;
        }
        let leader: { member: Member; prepared: Prepared; index: number } | undefined;
        for (const [index, member] of group.members.entries()) {
          if (member.settled) continue;
          try {
            const prepared = await admission.runNormalMember(permit, member.job, () =>
              member.prepare(permit, groupsOpened),
            );
            if (member.settled) continue;
            leader = { member, prepared, index };
            break;
          } catch (error) {
            member.answer.reject(error);
          }
        }
        if (!leader) return;
        // Establish the planned roster before opening the rank. Each follower checks
        // its own current access when it actually reads, including on fallback.
        const followers = group.members.slice(leader.index + 1).filter((member) => !member.settled);
        const borrowers = followers.map((member) => member.rankMember);

        let rank: StockBookRankLocator | undefined;
        const opening: StockBookRankOpening | undefined = followers.length
          ? {
              kind: 'open',
              members: borrowers,
              retained(value) {
                rank = value;
              },
            }
          : undefined;
        try {
          const { member, prepared } = leader;
          member.release?.();
          member.answer.resolve(
            await admission.runNormalMember(permit, member.job, () => member.read(permit, prepared, opening)),
          );
        } catch (error) {
          leader.member.answer.reject(error);
        }

        const parked: ParkedClose[] = [];
        for (const member of followers) {
          if (member.settled) continue;
          if (!rank) {
            fallback.push(member);
            continue;
          }
          member.release?.();
          let preparedToRead = false;
          let complete: Promise<Page> | undefined;
          let pending: ParkedClose | undefined;
          try {
            const reachedClose = Promise.withResolvers<ParkedClose>();
            const closeTogether = (close: StockBookRankClose) => {
              // A recovery of this original uses its ordinary independent FINAL.
              if (pending) return Promise.resolve(false);
              const resume = Promise.withResolvers<boolean>();
              pending = {
                member,
                close: { ...close, check: AsyncLocalStorage.bind(close.check) },
                resume,
                complete: complete!,
              };
              reachedClose.resolve(pending);
              return resume.promise;
            };
            const borrowed: StockBookRankOpening = {
              kind: 'borrow',
              rank,
              member: member.rankMember,
              group: borrowers,
              ...(borrowers.length > 1 && { closeTogether }),
            };
            const result = await admission.runNormalMember(permit, member.job, () => {
              complete = (async () => {
                const prepared = await member.prepare(permit, groupsOpened);
                preparedToRead = true;
                return member.read(permit, prepared, borrowed);
              })();
              return Promise.race([complete.then((page) => ({ page })), reachedClose.promise]);
            });
            if ('page' in result) member.answer.resolve(result.page);
            else parked.push(result);
          } catch (error) {
            pending?.resume.reject(error);
            await complete?.catch(() => {});
            refuseBorrower(member, error, preparedToRead);
          }
        }
        for (const members of Map.groupBy(parked, ({ close }) => close.opening).values()) {
          const live = members.filter(
            ({ member: { job, settled } }) => !settled && !job.signal?.aborted && job.deadline > Date.now(),
          );
          let shared = false;
          if (live.length > 1) {
            try {
              await live[0]!.close.run(
                live.map(({ member }) => member.rankMember),
                async (client) => {
                  for (const { member, close } of live)
                    await admission.runNormalMember(permit, member.job, () => close.check(client));
                },
              );
              shared = true;
            } catch {
              // A refused or interrupted shared transaction cannot publish any member.
              // Each live member can still run its independent FINAL on a fresh snapshot.
            }
          }
          for (const { member, resume, complete } of members) {
            try {
              const value = await admission.runNormalMember(permit, member.job, () => {
                resume.resolve(shared);
                return complete;
              });
              member.answer.resolve(value);
            } catch (error) {
              resume.reject(error);
              await complete.catch(() => {});
              refuseBorrower(member, error, true);
            }
          }
        }
      });
    } catch (error) {
      for (const member of group.members) member.answer.reject(error);
    } finally {
      close();
      for (const member of fallback) {
        member.release?.();
        if (!member.settled) member.answer.resolve(individually(admission, member.job, member));
      }
    }
  }

  return function open(key: string, admission: Admission, job: JobContext, opening: Opening<Prepared, Page>) {
    requireLiveJob(job);
    const queue = queues.get(admission) ?? new Map<string, Group>();
    queues.set(admission, queue);
    const waiting = queue.get(key);
    const release = waiting ? admission.reserveNormalFollower(job) : undefined;
    if (waiting && !release) return individually(admission, job, opening);

    const group = waiting ?? { members: [] };
    const answer = Promise.withResolvers<Page>();
    const member: Member = {
      job,
      rankMember: { id: randomUUID(), deadline: job.deadline },
      answer,
      prepare: AsyncLocalStorage.bind(opening.prepare),
      read: AsyncLocalStorage.bind(opening.read),
      settled: false,
      ...(release && { release }),
    };
    const abort = () => answer.reject(job.signal?.reason ?? new ProblemError('deadline_exceeded'));
    const timer = setTimeout(abort, Math.max(1, Math.ceil(job.deadline - Date.now())));
    job.signal?.addEventListener('abort', abort, { once: true });
    const result = answer.promise.finally(() => {
      member.settled = true;
      clearTimeout(timer);
      job.signal?.removeEventListener('abort', abort);
      release?.();
    });

    const close = () => {
      if (queue.get(key) === group) queue.delete(key);
    };
    group.members.push(member);
    if (!waiting) {
      queue.set(key, group);
      void serve(admission, group, close);
    }
    if (group.members.length === STOCK_BOOK_RANK_GROUP_LIMIT) close();
    return result;
  };
}
