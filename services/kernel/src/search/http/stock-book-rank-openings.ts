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
import type { BookReturn } from './public-book-issuers.ts';
import type { AccessClient } from '../../request/access.ts';
import {
  STOCK_BOOK_RANK_GROUP_LIMIT,
  type StockBookPageCursors,
  type StockBookPagePeer,
  type StockBookRankLocator,
  type StockBookRankMember,
  type StockBookRankOpening,
} from '../stock-book-rank-window.ts';

type OpeningCheck = (client?: AccessClient) => Promise<void>;
export type DeferBookOpeningCheck = (check: OpeningCheck) => void;

type Opening<Prepared, Page, GroupOpening> = {
  cursor?: string;
  reentry?: true;
  joinDuringCapture?: boolean;
  prepare(permit: AdmissionYield, groupOpening?: GroupOpening, deferCheck?: DeferBookOpeningCheck): Promise<Prepared>;
  read(permit: AdmissionYield, prepared: Prepared, stock?: StockBookRankOpening): Promise<Page>;
  share?: Readonly<{
    check(prepared: Prepared, client: AccessClient, time: AuthoritativeTime): Promise<boolean>;
    reply(page: Page, cursors: StockBookPageCursors, group: string): Page | undefined;
  }>;
};

/** A locally delivered rank can fund one immediate continuation's waiting preference. */
export function createBookRankContinuations() {
  type Credit = { request: string; expires: number; group?: string; session?: string; pending?: BookReturn };
  const listeners = new WeakMap<Admission, Map<string, Credit>>();
  return {
    issue(
      admission: Admission,
      request: string,
      cursor: string,
      group?: string,
      session?: string,
      pending?: BookReturn,
    ) {
      const credits = listeners.get(admission) ?? new Map<string, Credit>();
      listeners.set(admission, credits);
      credits.delete(cursor);
      if (credits.size >= ADMISSION_LIMITS.queue) credits.delete(credits.keys().next().value!);
      credits.set(cursor, {
        request,
        expires: Date.now() + DEFAULT_REQUEST_DEADLINE_MS,
        ...(group && { group }),
        ...(session && { session }),
        ...(pending && { pending }),
      });
    },
    claim(admission: Admission, request: string, cursor: string) {
      const credits = listeners.get(admission);
      const credit = credits?.get(cursor);
      if (!credits || !credit || credit.request !== request) return;
      credits.delete(cursor);
      if (credit.expires > Date.now()) return credit;
    },
  };
}

/** Enroll exact Book openings until the paid group seals its native roster. */
export function createStockBookRankOpenings<Prepared, Page, GroupOpening = true>(
  observeOpening?: (deadline: number) => Promise<GroupOpening>,
  checkOpenings?: <T>(deadline: number, check: (client: AccessClient) => Promise<T>) => Promise<T>,
) {
  type Member = Opening<Prepared, Page, GroupOpening> & {
    job: JobContext;
    rankMember: StockBookRankMember;
    answer: PromiseWithResolvers<Page>;
    settled: boolean;
    beforeDispatch: boolean;
    release?: () => void;
  };
  type Group = { members: Member[]; dispatched: boolean };
  const queues = new WeakMap<Admission, Map<string, Group>>();

  const stage = ({ cursor, reentry }: Opening<Prepared, Page, GroupOpening>) =>
    cursor && !reentry ? 'continuation' : 'entry';
  const individually = (admission: Admission, job: JobContext, opening: Opening<Prepared, Page, GroupOpening>) =>
    admission.run('normal', job, async (permit) => opening.read(permit, await opening.prepare(permit)), stage(opening));

  async function serve(admission: Admission, group: Group, close: () => void) {
    const fallback: Member[] = [];
    try {
      const dispatch = async (permit: AdmissionYield) => {
        group.dispatched = true;
        // This permit now owns the dispatched originals. A member that needs an
        // independent retry must acquire its own queue position again.
        for (const member of group.members) member.release?.();
        const live = group.members.filter(
          ({ settled, job }) => !settled && !job.signal?.aborted && job.deadline > Date.now(),
        );
        // Only requests already present at dispatch can use this opening cut.
        const groupOpening =
          observeOpening && live.length > 1
            ? await observeOpening(Math.max(...live.map(({ job }) => job.deadline)))
            : undefined;
        let leader: { member: Member; prepared: Prepared; index: number } | undefined;
        for (const [index, member] of group.members.entries()) {
          if (member.settled) continue;
          try {
            const prepared = await admission.runNormalMember(permit, member.job, () =>
              member.prepare(permit, member.beforeDispatch ? groupOpening : undefined),
            );
            if (member.settled) continue;
            leader = { member, prepared, index };
            break;
          } catch (error) {
            member.answer.reject(error);
          }
        }
        if (!leader) {
          close();
          return;
        }
        const lead = leader.member;
        const joinDuringCapture = !!(lead.share && lead.joinDuringCapture);
        if (!joinDuringCapture) close();
        const initialEnd = group.members.length;
        const followers = group.members.slice(leader.index + 1, initialEnd).filter((member) => !member.settled);
        const opened = new Map<Member, { prepared: Prepared }>();
        const peers: StockBookPagePeer[] = [];
        async function preparePeers(followers: Member[]) {
          const deferred: { member: Member; prepared: Prepared; check: OpeningCheck }[] = [];
          const late = followers.filter(
            ({ beforeDispatch, share, settled, job }) =>
              !beforeDispatch && share && !settled && !job.signal?.aborted && job.deadline > Date.now(),
          );
          let lateOpening: GroupOpening | undefined;
          if (observeOpening && late.length > 1) {
            try {
              // The roster is sealed. Every late member predates this observation.
              lateOpening = await observeOpening(Math.max(...late.map(({ job }) => job.deadline)));
            } catch {
              // A late observation cannot settle the already prepared leader.
              // Late members take their ordinary individual preparation below.
            }
          }
          for (const member of followers) {
            if (!member.share || member.settled) continue;
            let openingCheck: OpeningCheck | undefined;
            try {
              const prepared = await admission.runNormalMember(permit, member.job, () =>
                member.prepare(
                  permit,
                  member.beforeDispatch ? groupOpening : lateOpening,
                  checkOpenings && ((check) => (openingCheck = AsyncLocalStorage.bind(check))),
                ),
              );
              if (member.settled) continue;
              if (openingCheck) deferred.push({ member, prepared, check: openingCheck });
              else opened.set(member, { prepared });
            } catch (error) {
              member.answer.reject(error);
            }
          }
          const verify = async (client?: AccessClient) => {
            const accepted: typeof deferred = [];
            for (const entry of deferred) {
              const { member, check } = entry;
              if (member.settled) continue;
              try {
                requireLiveJob(member.job);
                await check(client);
                requireLiveJob(member.job);
                accepted.push(entry);
              } catch (error) {
                if (
                  client &&
                  !member.settled &&
                  !member.job.signal?.aborted &&
                  member.job.deadline > Date.now() &&
                  !(error instanceof ProblemError && error.code === 'forbidden')
                )
                  throw error;
                member.answer.reject(error);
              }
            }
            return accepted;
          };
          if (deferred.length) {
            const accepted =
              checkOpenings && deferred.length > 1
                ? await checkOpenings(Math.max(...deferred.map(({ member }) => member.job.deadline)), verify).catch(
                    () => verify(),
                  )
                : await verify();
            for (const { member, prepared } of accepted) if (!member.settled) opened.set(member, { prepared });
          }
          for (const member of followers) {
            const ready = opened.get(member);
            const share = member.share;
            if (member.settled || !ready || !share) continue;
            peers.push({
              member: member.rankMember,
              ...(member.cursor && { cursor: member.cursor }),
              async check(client, time) {
                const current = () =>
                  !member.settled && !member.job.signal?.aborted && member.job.deadline > Date.now();
                return current() && (await share.check(ready.prepared, client, time)) && current();
              },
            });
          }
        }
        if (lead.share) await preparePeers(followers);
        const borrowers = followers.filter((member) => !member.settled).map((member) => member.rankMember);

        let rank: StockBookRankLocator | undefined;
        let primary: { page: Page } | undefined;
        let authorized: ReadonlySet<string> | undefined;
        let createCursors: (() => Promise<StockBookPageCursors>) | undefined;
        let sealed = false;
        async function seal() {
          if (sealed) return borrowers;
          sealed = true;
          close();
          const late = group.members.slice(initialEnd).filter((member) => !member.settled && member.share);
          if (late.length > 0) await admission.pauseNormalMember(permit, lead.job, async () => preparePeers(late));
          for (const member of late) {
            if (member.settled || !opened.has(member)) continue;
            followers.push(member);
            borrowers.push(member.rankMember);
          }
          return borrowers;
        }
        function pageShare() {
          return peers.length
            ? {
                group: lead.rankMember.id,
                peers,
                confirm(members: ReadonlySet<string>) {
                  authorized = members;
                },
                retainCursors(create: () => Promise<StockBookPageCursors>) {
                  createCursors = create;
                },
              }
            : undefined;
        }
        const opening: StockBookRankOpening | undefined = lead.cursor
          ? {
              kind: 'continue',
              seal,
              get share() {
                return pageShare();
              },
            }
          : borrowers.length || joinDuringCapture
            ? {
                kind: 'open',
                members: borrowers,
                ...(joinDuringCapture && { seal }),
                retained(value) {
                  rank = value;
                },
                get share() {
                  return pageShare();
                },
              }
            : undefined;
        let failure: unknown;
        try {
          const { member, prepared } = leader;
          const page = await admission.runNormalMember(permit, member.job, () =>
            member.read(permit, prepared, opening),
          );
          primary = { page };
          member.answer.resolve(page);
        } catch (error) {
          failure = error;
          leader.member.answer.reject(error);
        } finally {
          if (joinDuringCapture) {
            close();
            for (const member of group.members.slice(initialEnd)) {
              if (!member.settled && !followers.includes(member)) fallback.push(member);
            }
          }
        }

        for (const member of followers) {
          if (member.settled) continue;
          if (!rank && !lead.cursor) {
            fallback.push(member);
            continue;
          }
          let preparedToRead = false;
          try {
            member.answer.resolve(
              await admission.runNormalMember(permit, member.job, async () => {
                if (primary && createCursors && authorized?.has(member.rankMember.id) && member.share) {
                  preparedToRead = true;
                  const cursors = await createCursors();
                  requireLiveJob(member.job);
                  const reply = member.share.reply(primary.page, cursors, lead.rankMember.id);
                  if (reply !== undefined) return reply;
                }
                // A continuation spends its credit once. It can neither borrow
                // an opening nor replay a failed disclosure as a new read.
                if (lead.cursor && primary && authorized && !authorized.has(member.rankMember.id))
                  throw new ProblemError('forbidden');
                if (!rank) throw failure ?? new ProblemError('index_not_ready');
                const prepared = opened.get(member) ?? {
                  prepared: await member.prepare(permit, member.beforeDispatch ? groupOpening : undefined),
                };
                preparedToRead = true;
                return member.read(permit, prepared.prepared, {
                  kind: 'borrow',
                  rank,
                  member: member.rankMember,
                  group: borrowers,
                });
              }),
            );
          } catch (error) {
            if (
              !lead.cursor &&
              preparedToRead &&
              error instanceof ProblemError &&
              ['search_restart_required', 'index_not_ready'].includes(error.code)
            )
              fallback.push(member);
            else member.answer.reject(error);
          }
        }
      };
      const first = group.members[0]!;
      await admission.run('normal', { deadline: first.job.deadline }, dispatch, stage(first));
    } catch (error) {
      for (const member of group.members) member.answer.reject(error);
    } finally {
      close();
      for (const member of fallback) {
        if (!member.settled) member.answer.resolve(individually(admission, member.job, member));
      }
    }
  }

  function open(key: string, admission: Admission, job: JobContext, opening: Opening<Prepared, Page, GroupOpening>) {
    requireLiveJob(job);
    const queue = queues.get(admission) ?? new Map<string, Group>();
    queues.set(admission, queue);
    const waiting = queue.get(key);
    const beforeDispatch = !waiting?.dispatched;
    const release = waiting && beforeDispatch ? admission.reserveNormalFollower(job) : undefined;
    if (waiting && beforeDispatch && !release) return individually(admission, job, opening);

    const group = waiting ?? { members: [], dispatched: false };
    const answer = Promise.withResolvers<Page>();
    const member: Member = {
      job,
      rankMember: { id: randomUUID(), deadline: job.deadline },
      answer,
      ...(opening.cursor && { cursor: opening.cursor }),
      ...(opening.reentry && { reentry: true }),
      prepare: AsyncLocalStorage.bind(opening.prepare),
      read: AsyncLocalStorage.bind(opening.read),
      ...(opening.share && {
        share: {
          check: AsyncLocalStorage.bind(opening.share.check),
          reply: AsyncLocalStorage.bind(opening.share.reply),
        },
      }),
      settled: false,
      beforeDispatch,
      ...(opening.joinDuringCapture && { joinDuringCapture: true }),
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
  }
  return Object.assign(open, {
    enrolling: (admission: Admission, key: string) => !!queues.get(admission)?.has(key),
  });
}
