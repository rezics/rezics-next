import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { DEFAULT_REQUEST_DEADLINE_MS, type AuthoritativeTime } from '../../command/command.ts';
import {
  ADMISSION_LIMITS,
  requireLiveJob,
  type Admission,
  type AdmissionYield,
  type JobContext,
} from '../../http/admission.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccessClient } from '../../request/access.ts';
import {
  STOCK_BOOK_RANK_GROUP_LIMIT,
  type StockBookPageCursors,
  type StockBookPagePeer,
  type StockBookRankLocator,
  type StockBookRankMember,
  type StockBookRankOpening,
} from '../stock-book-rank-window.ts';

type Opening<Prepared, Page, GroupOpening> = {
  prepare(permit: AdmissionYield, groupsOpened?: GroupOpening | true): Promise<Prepared>;
  read(permit: AdmissionYield, prepared: Prepared, stock?: StockBookRankOpening): Promise<Page>;
  share?: Readonly<{
    check(prepared: Prepared, client: AccessClient, time: AuthoritativeTime): Promise<boolean>;
    reply(page: Page, cursors: StockBookPageCursors): Page | undefined;
  }>;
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
export function createStockBookRankOpenings<Prepared, Page, GroupOpening = never>(
  openGroups?: (deadline: number) => Promise<GroupOpening | void>,
) {
  type Member = Opening<Prepared, Page, GroupOpening> & {
    job: JobContext;
    rankMember: StockBookRankMember;
    answer: PromiseWithResolvers<Page>;
    settled: boolean;
    release?: () => void;
  };
  type Group = { members: Member[] };
  const queues = new WeakMap<Admission, Map<string, Group>>();

  const individually = (admission: Admission, job: JobContext, opening: Opening<Prepared, Page, GroupOpening>) =>
    admission.run('normal', job, async (permit) => opening.read(permit, await opening.prepare(permit)));

  async function serve(admission: Admission, group: Group, close: () => void) {
    const fallback: Member[] = [];
    try {
      await admission.run('normal', { deadline: group.members[0]!.job.deadline }, async (permit) => {
        close();
        // This permit now owns the sealed roster. A member that needs an
        // independent retry must acquire its own queue position again.
        for (const member of group.members) member.release?.();
        const live = group.members.filter(
          ({ settled, job }) => !settled && !job.signal?.aborted && job.deadline > Date.now(),
        );
        let groupsOpened: GroupOpening | true | undefined;
        if (openGroups && live.length > 1) {
          // All borrowers were waiting before this observation. Their individual
          // Access, deadlines and current disclosure still belong to their requests.
          groupsOpened = (await openGroups(Math.max(...live.map(({ job }) => job.deadline)))) ?? true;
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
        const followers = group.members.slice(leader.index + 1).filter((member) => !member.settled);
        const opened = new Map<Member, { prepared: Prepared }>();
        const peers: StockBookPagePeer[] = [];
        if (leader.member.share) {
          for (const member of followers) {
            const share = member.share;
            if (!share || member.settled) continue;
            try {
              const prepared = await admission.runNormalMember(permit, member.job, () =>
                member.prepare(permit, groupsOpened),
              );
              if (member.settled) continue;
              opened.set(member, { prepared });
              peers.push({
                member: member.rankMember,
                async check(client, time) {
                  const current = () =>
                    !member.settled && !member.job.signal?.aborted && member.job.deadline > Date.now();
                  return current() && (await share.check(prepared, client, time)) && current();
                },
              });
            } catch (error) {
              member.answer.reject(error);
            }
          }
        }
        const borrowers = followers.filter((member) => !member.settled).map((member) => member.rankMember);

        let rank: StockBookRankLocator | undefined;
        let primary: { page: Page } | undefined;
        let authorized: ReadonlySet<string> | undefined;
        let createCursors: (() => Promise<StockBookPageCursors>) | undefined;
        const opening: StockBookRankOpening | undefined = borrowers.length
          ? {
              kind: 'open',
              members: borrowers,
              retained(value) {
                rank = value;
              },
              ...(peers.length && {
                share: {
                  peers,
                  confirm(members) {
                    authorized = members;
                  },
                  retainCursors(create) {
                    createCursors = create;
                  },
                },
              }),
            }
          : undefined;
        try {
          const { member, prepared } = leader;
          const page = await admission.runNormalMember(permit, member.job, () =>
            member.read(permit, prepared, opening),
          );
          primary = { page };
          member.answer.resolve(page);
        } catch (error) {
          leader.member.answer.reject(error);
        }

        for (const member of followers) {
          if (member.settled) continue;
          if (!rank) {
            fallback.push(member);
            continue;
          }
          let preparedToRead = false;
          try {
            const borrowed: StockBookRankOpening = {
              kind: 'borrow',
              rank,
              member: member.rankMember,
              group: borrowers,
            };
            member.answer.resolve(
              await admission.runNormalMember(permit, member.job, async () => {
                if (primary && createCursors && authorized?.has(member.rankMember.id) && member.share) {
                  preparedToRead = true;
                  const cursors = await createCursors();
                  requireLiveJob(member.job);
                  const reply = member.share.reply(primary.page, cursors);
                  if (reply !== undefined) return reply;
                }
                const prepared = opened.get(member) ?? { prepared: await member.prepare(permit, groupsOpened) };
                preparedToRead = true;
                return member.read(permit, prepared.prepared, borrowed);
              }),
            );
          } catch (error) {
            if (
              preparedToRead &&
              error instanceof ProblemError &&
              ['search_restart_required', 'index_not_ready'].includes(error.code)
            )
              fallback.push(member);
            else member.answer.reject(error);
          }
        }
      });
    } catch (error) {
      for (const member of group.members) member.answer.reject(error);
    } finally {
      close();
      for (const member of fallback) {
        if (!member.settled) member.answer.resolve(individually(admission, member.job, member));
      }
    }
  }

  return function open(
    key: string,
    admission: Admission,
    job: JobContext,
    opening: Opening<Prepared, Page, GroupOpening>,
  ) {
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
      ...(opening.share && {
        share: {
          check: AsyncLocalStorage.bind(opening.share.check),
          reply: AsyncLocalStorage.bind(opening.share.reply),
        },
      }),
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
