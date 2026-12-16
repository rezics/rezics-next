import { AsyncLocalStorage } from 'node:async_hooks';
import { withBookGlobalPeerRead } from '../../access/global-read-preparation.ts';
import { classifyUnavailability } from '../../access/unavailable.ts';
import { withBoundedIndependentReads, withBoundedReadConnection } from '../../database/pool.ts';
import { requireLiveJob, type Admission, type AdmissionYield, type JobContext } from '../../http/admission.ts';
import { ReadArrivals } from '../../http/read-arrivals.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccessClient } from '../../request/access.ts';
import { observeAnonymousBookSearchOpening } from '../../semantic/eligibility.ts';
import type { PublicBookSessions } from '../public-book-session.ts';
import { STOCK_BOOK_RANK_GROUP_LIMIT } from '../stock-book-rank-window.ts';
import type { BookHandoff } from './public-book-issuers.ts';
import type { DeferBookOpeningCheck } from './stock-book-rank-openings.ts';
import type { Pool } from 'pg';

type Selected = NonNullable<ReturnType<PublicBookSessions['lookup']>>;
type Opening = Awaited<ReturnType<typeof observeAnonymousBookSearchOpening>>;
type Check = (client?: AccessClient) => Promise<void>;

type Request<Prepared, Page> = {
  select(): Promise<Selected | undefined>;
  prepare(permit: AdmissionYield, opening: Opening, defer?: DeferBookOpeningCheck): Promise<Prepared>;
  handoff?: BookHandoff;
  reply(permit: AdmissionYield, selection?: Selected, prepared?: Prepared): Promise<Page>;
};

// Short overlaps can gather even before a sustained stream develops.
const overlapMs = 10;
// Two reads form one disclosure. While the preceding disclosure is active
// a second role can meet the first roster before either takes a connection.
// The bound includes the original roster wait and any delay in admission.
const handoffMs = 20;

/** One queue charge per waiting original, one active Normal permit per sealed
 * roster. No observation can accept a peer once its opening has started. */
export function createPublicBookReads<Prepared, Page>(
  pool: Pool,
  clock: () => Date,
  groups: readonly ['search', 'search_advanced'],
) {
  type Member = Request<Prepared, Page> & {
    job: JobContext;
    answer: PromiseWithResolvers<Page>;
    settled: boolean;
    gatherUntil: number;
    release?: () => void;
    selected?: Selected;
    prepared?: Prepared;
    check?: Check;
    released?: { answer: Page };
  };
  type Roster = {
    members: Member[];
    wake?: () => void;
    until: number;
    turn?: NonNullable<ReturnType<BookHandoff['reserve']>>;
    dispatch?: AbortController;
    dispatched?: true;
  };
  type Lane = { current?: Roster; running: number; arrivals: ReadArrivals };
  const queues = new WeakMap<Admission, WeakMap<object, Lane>>();

  type Participant = { member: Member; permit: AdmissionYield };
  type Checkout = {
    participants: Participant[];
    granted: boolean;
    complete: Promise<void>;
    until: number;
    wake?: () => void;
  };
  type Turn = { pending?: Checkout; active?: Checkout };
  const checkouts = new WeakMap<Admission, WeakMap<object, Turn>>();
  const live = (m: Member) => !m.settled && !m.job.signal?.aborted && m.job.deadline > Date.now();

  async function each(admission: Admission, permit: AdmissionYield, m: Member, work: () => Promise<void>) {
    if (m.settled) return;
    try {
      await admission.runNormalMember(permit, m.job, work);
    } catch (error) {
      m.settled = true;
      m.answer.reject(error);
    }
  }

  // Different Normal grants can be waiting on the very same publication.
  // Share only the pending checkout. The first database grant freezes its
  // entire membership before the clock, opening query or any Access input.
  async function disclose(admission: Admission, permit: AdmissionYield, members: Member[]) {
    // The page roles retain separate admission and signed cursor checks.
    // Only now can they name the same immutable pair on this listener.
    const key = members[0]!.selected!.slot;
    const slots = checkouts.get(admission) ?? new WeakMap<object, Turn>();
    checkouts.set(admission, slots);
    const turn: Turn = slots.get(key) ?? {};
    slots.set(key, turn);
    const prior = turn.pending;
    const participants = members.map((member) => ({ member, permit }));
    const until = Math.min(...members.map((m) => m.gatherUntil));
    if (prior && prior.participants.length + members.length <= STOCK_BOOK_RANK_GROUP_LIMIT) {
      prior.participants.push(...participants);
      if (
        prior.participants.length === STOCK_BOOK_RANK_GROUP_LIMIT ||
        until < prior.until ||
        members.some((member) => member.job.deadline <= Date.now() + handoffMs + overlapMs)
      )
        prior.wake?.();
      try {
        return await prior.complete;
      } catch (error) {
        // The earlier checkout may have expired before any observation.
        // Only unserved live callers can still submit their own opening.
        if (prior.granted || classifyUnavailability(error) !== 'deadline' || !members.some(live)) throw error;
      }
    }
    prior?.wake?.();
    const checkout: Checkout = { participants, until, granted: false, complete: Promise.resolve() };
    turn.pending = checkout;
    const run = async () => {
      // A predecessor only supplies a wake-up. Its snapshot, result, errors
      // and permit never cross this boundary. Idle and full turns go now.
      if (turn.active && participants.length < STOCK_BOOK_RANK_GROUP_LIMIT) {
        const remaining = Math.min(
          until - performance.now(),
          Math.min(...members.map((m) => m.job.deadline)) - Date.now() - overlapMs,
        );
        if (remaining > 0)
          await new Promise<void>((resolve) => {
            const wake = () => {
              clearTimeout(timer);
              delete checkout.wake;
              resolve();
            };
            const timer = setTimeout(wake, remaining);
            checkout.wake = wake;
          });
      }
      await observe(admission, checkout, () => {
        if (turn.pending === checkout) delete turn.pending;
        turn.active = checkout;
      });
    };
    checkout.complete = run().finally(() => {
      if (turn.pending === checkout) delete turn.pending;
      if (turn.active === checkout) {
        delete turn.active;
        turn.pending?.wake?.();
      }
    });
    return checkout.complete;
  }

  async function observe(admission: Admission, checkout: Checkout, seal: () => void) {
    const checks: Participant[] = [];
    const checkoutDeadline = Math.max(...checkout.participants.map(({ member }) => member.job.deadline));
    const selected = await withBoundedIndependentReads(pool, checkoutDeadline, async () => {
      seal();
      checkout.granted = true;
      const ready = checkout.participants.filter(({ member }) => live(member));
      if (!ready.length) return;
      const shared = ready.length > 1;
      const deadline = Math.max(...ready.map(({ member }) => member.job.deadline));
      const opening = await observeAnonymousBookSearchOpening(
        { pool, deadline },
        groups,
        clock(),
        shared
          ? (client, dispatch) => {
              const [leader, ...peers] = checks.filter(({ member }) => live(member));
              if (!leader) throw new Error('No prepared Book members');
              return leader.member.selected!.share(peers.map(({ member }) => member.selected!.close))(client, dispatch);
            }
          : ready[0]!.member.selected!.close,
        clock,
        shared,
      );
      return { opening, deadline, shared, ready };
    });
    if (!selected) return;
    const { opening, deadline, shared, ready } = selected;
    // Return the backend before any member prepares. Each uses its own
    // originally funded permit, deadline, Access policy and signed state.
    for (const participant of ready) {
      const { member: m, permit } = participant;
      await each(admission, permit, m, async () => {
        m.prepared = await m.prepare(
          permit,
          opening,
          shared
            ? (check) => {
                m.check = AsyncLocalStorage.bind(check);
              }
            : undefined,
        );
        if (m.check) checks.push(participant);
      });
    }
    if (checks.some(({ member }) => live(member)))
      await withBoundedReadConnection(
        pool,
        deadline,
        (client) =>
          withBookGlobalPeerRead(client, undefined, async () => {
            for (const { member, permit } of checks) await each(admission, permit, member, () => member.check!(client));
          }),
        { deadlineError: () => new ProblemError('deadline_exceeded') },
      );
  }

  async function serve(admission: Admission, permit: AdmissionYield, key: object | undefined, members: Member[]) {
    // A First can select a replacement of the same request published during
    // admission. Freeze that actual slot for the roster. A Next is always
    // pinned to the original credit and must authenticate the signed state.
    for (const m of members)
      await each(admission, permit, m, async () => {
        const selected = await m.select();
        if (!selected) return;
        key ??= selected.key;
        if (selected.key === key) m.selected = selected;
      });
    const ready = members.filter((m) => live(m) && m.selected);
    if (ready.length) await disclose(admission, permit, ready);
    for (const m of members)
      await each(admission, permit, m, async () => {
        const answer = await m.reply(permit, m.selected, m.prepared);
        requireLiveJob(m.job);
        // A miss rejoins its own cold roster only after this grant ends.
        if (answer === undefined) m.released = { answer };
        else m.answer.resolve(answer);
      });
  }

  return (admission: Admission, job: JobContext, key: object, next: boolean, request: Request<Prepared, Page>) => {
    requireLiveJob(job);
    const queue = queues.get(admission) ?? new WeakMap<object, Lane>();
    queues.set(admission, queue);
    const lane: Lane = queue.get(key) ?? { running: 0, arrivals: new ReadArrivals() };
    queue.set(key, lane);
    const { handoff } = request;
    const until = lane.arrivals.observe(performance.now(), lane.running ? overlapMs : 0);
    if (handoff && (next || key !== handoff.key || (lane.current && handoff.until < lane.current.until))) return;
    // Before dispatch every original pays. Only a dispatched First roster
    // awaiting its issuer can enroll a late member on its own active grant.
    const paid = handoff && lane.current?.dispatched;
    const release = lane.current && !paid ? admission.reserveNormalFollower(job) : undefined;
    const waiting = paid || release ? lane.current : undefined;
    if (handoff && lane.current && !waiting) return;
    const turn = !waiting && handoff?.reserve();
    if (!waiting && handoff && !turn) return;
    const roster: Roster = waiting ?? {
      members: [],
      until: handoff?.until ?? until,
      ...(turn && { turn, dispatch: new AbortController() }),
    };
    const answer = Promise.withResolvers<Page>();
    const member: Member = {
      job,
      answer,
      settled: false,
      gatherUntil: performance.now() + handoffMs,
      ...(release && { release }),
      select: AsyncLocalStorage.bind(request.select),
      prepare: AsyncLocalStorage.bind(request.prepare),
      reply: AsyncLocalStorage.bind(request.reply),
    };
    const abort = () => answer.reject(job.signal?.reason ?? new ProblemError('deadline_exceeded'));
    const timer = setTimeout(abort, Math.max(1, Math.ceil(job.deadline - Date.now())));
    job.signal?.addEventListener('abort', abort, { once: true });
    const result = answer.promise.finally(() => {
      member.settled = true;
      clearTimeout(timer);
      job.signal?.removeEventListener('abort', abort);
      release?.();
      if (roster.turn && !roster.members.some(live)) {
        if (lane.current === roster) delete lane.current;
        if (!roster.dispatched) roster.dispatch?.abort();
        roster.turn.wake();
      }
    });
    roster.members.push(member);
    const seal = () => {
      if (lane.current === roster) delete lane.current;
      roster.wake?.();
    };
    if (!waiting) {
      if (!lane.current) lane.current = roster;
      lane.running++;
      void admission
        .run(
          'normal',
          { deadline: job.deadline, ...(roster.dispatch && { signal: roster.dispatch.signal }) },
          async (permit) => {
            if (roster.turn) {
              roster.dispatched = true;
              for (const m of roster.members) m.release?.();
              await roster.turn.wait;
              roster.turn.release();
            }
            const remaining = Math.min(
              roster.until - performance.now(),
              ...roster.members.map((m) => m.job.deadline - Date.now() - overlapMs),
            );
            if (!roster.turn && lane.current === roster && remaining > 0)
              await new Promise<void>((resolve) => {
                const wake = setTimeout(resolve, remaining);
                roster.wake = () => {
                  clearTimeout(wake);
                  resolve();
                };
              });
            seal();
            for (const m of roster.members) m.release?.();
            await serve(admission, permit, next ? key : undefined, roster.members);
          },
          next ? 'continuation' : 'entry',
        )
        .catch((error) => {
          for (const m of roster.members) m.answer.reject(error);
        })
        .finally(() => {
          seal();
          roster.turn?.release();
          lane.running--;
          for (const m of roster.members) if (m.released) m.answer.resolve(m.released.answer);
        });
    }
    if (roster.members.length >= STOCK_BOOK_RANK_GROUP_LIMIT || job.deadline <= Date.now() + 2 * overlapMs) seal();
    return result;
  };
}
