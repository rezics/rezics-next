import type { PlannedSubjectPublication } from './subject-publication-roster.ts';

type ScheduledSubjectPublication = PlannedSubjectPublication & Readonly<{ offsetMs: number }>;

type OfferClock = Readonly<{
  now(): number;
  sleep(delayMs: number): Promise<void>;
}>;

type AttemptedOffer<Plan> = Readonly<{
  planned: Plan;
  sentOffsetMs: number;
  completedOffsetMs: number;
}>;

type SubjectPublicationOffer<Plan, Book> =
  | (AttemptedOffer<Plan> & Readonly<{ status: 'completed'; book: Book }>)
  | (AttemptedOffer<Plan> & Readonly<{ status: 'failed'; error: string }>)
  | Readonly<{
      planned: Plan;
      status: 'skipped';
      reason: 'outstanding-limit';
      sentOffsetMs: null;
      completedOffsetMs: null;
      skippedOffsetMs: number;
    }>;

const monotonicClock: OfferClock = { now: () => performance.now(), sleep: (delayMs) => Bun.sleep(delayMs) };

function describeOfferError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === 'string') return error;
  return 'Unknown Subject publication rejection';
}

/** Offer each planned slot against one monotonic origin, with no queue behind the outstanding limit. */
export async function offerSubjectPublications<Plan extends ScheduledSubjectPublication, Book>(
  plan: readonly Plan[],
  offer: (planned: Plan) => Promise<Book>,
  {
    maxOutstanding,
    originMs,
    clock = monotonicClock,
  }: Readonly<{ maxOutstanding: number; originMs: number; clock?: OfferClock }>,
): Promise<SubjectPublicationOffer<Plan, Book>[]> {
  if (
    !Number.isSafeInteger(maxOutstanding) ||
    maxOutstanding < 1 ||
    !Number.isFinite(originMs) ||
    originMs < 0 ||
    plan.some(
      ({ key, title, offsetMs }, index) =>
        typeof key !== 'string' ||
        !key ||
        typeof title !== 'string' ||
        !title ||
        !Number.isFinite(offsetMs) ||
        offsetMs < 0 ||
        !Number.isFinite(originMs + offsetMs) ||
        (index > 0 && offsetMs < plan[index - 1]!.offsetMs),
    ) ||
    new Set(plan.map(({ key }) => key)).size !== plan.length
  )
    throw new RangeError(
      'Subject publication offers require a unique ordered plan, a monotonic origin and a positive limit',
    );

  const ledger: (SubjectPublicationOffer<Plan, Book> | Promise<SubjectPublicationOffer<Plan, Book>>)[] = [];
  let outstanding = 0;

  async function attempt(planned: Plan, sentOffsetMs: number): Promise<SubjectPublicationOffer<Plan, Book>> {
    outstanding++;
    try {
      const book = await offer(planned);
      return { planned, status: 'completed', sentOffsetMs, completedOffsetMs: clock.now() - originMs, book };
    } catch (error) {
      return {
        planned,
        status: 'failed',
        sentOffsetMs,
        completedOffsetMs: clock.now() - originMs,
        error: describeOfferError(error),
      };
    } finally {
      outstanding--;
    }
  }

  try {
    for (const planned of plan) {
      const targetMs = originMs + planned.offsetMs;
      let now = clock.now();
      while (now < targetMs) {
        await clock.sleep(targetMs - now);
        now = clock.now();
      }
      const observedOffsetMs = now - originMs;
      if (outstanding >= maxOutstanding)
        ledger.push({
          planned,
          status: 'skipped',
          reason: 'outstanding-limit',
          sentOffsetMs: null,
          completedOffsetMs: null,
          skippedOffsetMs: observedOffsetMs,
        });
      else ledger.push(attempt(planned, observedOffsetMs));
    }
    return await Promise.all(ledger);
  } catch (error) {
    await Promise.allSettled(ledger);
    throw error;
  }
}
