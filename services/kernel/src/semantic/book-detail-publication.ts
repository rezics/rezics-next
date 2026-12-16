import { inlineProjectionSuffixSql, inlineProjectionUnaffected, type InlineProjectionSuffix } from '../events/log.ts';
import { detailLinksUnaffected } from './link-projection-inputs.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { preparePublicSubjectObservation } from '../access/anonymous-subject-read.ts';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { hasPretransactionReadSession, hasQueryAccounting } from '../database/pool.ts';
import { requireLiveJob, type Admission, type JobContext } from '../http/admission.ts';
import { ReadArrivals } from '../http/read-arrivals.ts';
import { AdmissionRefusal } from '../http/problem-error.ts';
import { observePublicBody, PublicRepresentations, type PublicRepresentation } from '../http/public-representation.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { publicActivationSql, publicStoreLineageSql, publicSubjectPointSql } from './book-detail-proof.ts';
import {
  noRejectedAlternativeSql,
  publicPresentationOf,
  type BookPresentationBasis,
  type PublicStamp,
} from './book-presentation-inputs.ts';
import { currentReadSnapshot, withBookDetailObservation } from './read.ts';
import { waitForDetail } from './wait-for-detail.ts';
import type { SubjectReadingPageResult } from './subject-reading-application.ts';
import type { SubjectComponent } from './contract/subject-values.ts';

type Copy = PublicRepresentation<BookPresentationBasis>;
type Open = { kind: 'published'; encoded: string; revision: number; anchor: SubjectComponent };
type Point = {
  id: string;
  type: string;
  release: string;
  epoch: number;
  position: string;
  revision: string;
  links: string | null;
  covered: boolean;
  suffix?: InlineProjectionSuffix | null;
  digest: string;
  head: number;
  lineage: string;
  at: string;
  checkedAt: string;
};
type Visit = {
  original: string;
  candidate: Copy;
  permission: NonNullable<ReturnType<typeof preparePublicSubjectObservation>>;
};
type Member = {
  job: JobContext;
  prepare(): Visit | undefined;
  expires?: number;
  close(client: PoolClient, points: ReadonlyMap<string, Point>, visit: Visit): Open | undefined;
  result?: PromiseSettledResult<Open | undefined>;
};
type Roster = {
  members: Member[];
  waiting: Array<() => void>;
  complete: Promise<void>;
  cancel?: AbortController;
  wake?: () => void;
  live: number;
};
type Lane = { current?: Roster; running: number; arrivals: ReadArrivals };
const maxMembers = 16;
const overlapMs = 6;

// Keep the array lengths inside the statement. Exposing a one- or two-ID
// call to the planner can keep the connection replanning every visit and
// selecting a full scan of other Subjects' rejected alternatives.
function statement(includeSuffix: boolean) {
  const selection = includeSuffix ? 'points' : 'observed';
  const extra = includeSuffix
    ? `), observed AS MATERIALIZED (
  SELECT p.*, CASE WHEN p.id=(SELECT id FROM points WHERE type='schema:Book' AND NOT covered LIMIT 1)
    THEN (${inlineProjectionSuffixSql('p.home', 'p.epoch', 'p.position::bigint', "'semantic_links'")})
  END AS suffix FROM points p
`
    : '';
  return `WITH roster AS MATERIALIZED (
  SELECT $1::integer[] AS routes,$2::uuid[] AS ids
), ${selection} AS MATERIALIZED (
  SELECT point.*,${includeSuffix ? 'requested.route/16 AS home,' : ''}active.digest,active.head,(${publicStoreLineageSql}) AS lineage
  FROM roster CROSS JOIN LATERAL unnest(roster.routes,roster.ids) AS requested(route,id)
  CROSS JOIN LATERAL (${publicSubjectPointSql('requested.route', 'requested.id')}) point
  CROSS JOIN (${publicActivationSql}) active
  WHERE ${noRejectedAlternativeSql('requested.route', 'requested.id')}
${extra}), finished AS MATERIALIZED (
  SELECT count(*) AS n,transaction_timestamp()::text AS at,clock_timestamp()::text AS "checkedAt"
  FROM observed
)
SELECT observed.*,finished.at,finished."checkedAt" FROM observed CROSS JOIN finished WHERE finished.n>0`;
}

export const currentPublicBookSql = statement(false);
const delayedPublicBookSql = statement(true);

function unchanged(point: Point | undefined, expected: PublicStamp, basis: BookPresentationBasis): point is Point {
  return (
    point !== undefined &&
    point.digest === basis.digest &&
    point.head === basis.head &&
    point.lineage === expected.lineage &&
    point.release === basis.digest &&
    point.epoch === expected.epoch &&
    point.revision === expected.revision &&
    point.links !== null &&
    point.links === expected.links
  );
}

function matchingBook(points: ReadonlyMap<string, Point>, { candidate, original }: Visit) {
  const basis = candidate.proof;
  const root = points.get(original);
  if (!unchanged(root, basis.original, basis) || root.type !== 'schema:Book') return;
  if (basis.target) {
    const target = points.get(basis.target.id);
    if (!unchanged(target, basis.target, basis) || target.type !== 'skos:Concept') return;
  }
  return root;
}

function open(client: PoolClient, points: ReadonlyMap<string, Point>, visit: Visit): Open | undefined {
  const { candidate, original, permission } = visit;
  const basis = candidate.proof;
  const root = matchingBook(points, visit);
  if (!root?.covered) return;
  const ids = basis.target ? [original, basis.target.id] : [original];
  if (!permission.close(client, ids, new Set(ids), root) || Date.now() >= candidate.expiresAtMs) return;
  return {
    kind: 'published',
    encoded: candidate.encoded,
    revision: basis.revision,
    anchor: { partition: partitionOf(routeOf(original)!), epoch: root.epoch, position: BigInt(root.position) },
  };
}

/** A sealed set of callers from one app, policy, listener and admission
 * stage funds one native observation. No caller reuses anyone else's grant. */
export class PublicBookDetails {
  private readonly bodies = new PublicRepresentations<BookPresentationBasis>({
    maxEntries: 1024,
    maxBytes: 8 * 1024 * 1024,
    maxEntryBytes: 65_536,
    ttlMs: 60_000,
  });
  private readonly lanes = new WeakMap<Admission, { entry: Lane; continuation: Lane }>();
  constructor(private readonly pool: Pool) {}

  available() {
    return (
      !hasQueryAccounting(this.pool) && !hasPretransactionReadSession(this.pool) && !currentReadSnapshot(this.pool)
    );
  }

  retain(key: string, openedAtMs: number, result: SubjectReadingPageResult, request: Request) {
    if (result.kind !== 'answer' || result.private || result.anchors.length !== 1 || result.revision !== 1) return;
    const { subject, account, summary, related } = result.answer;
    const proof = publicPresentationOf(subject);
    if (
      !proof ||
      proof.revision !== result.revision ||
      account ||
      !summary ||
      summary.cover ||
      summary.id !== subject.id ||
      (proof.target && related[proof.target.id]?.type !== 'skos:Concept')
    )
      return;
    observePublicBody(request, `"${result.revision}"`, (encoded) => {
      this.bodies.set(key, proof, encoded, { openedAtMs });
    });
  }

  lookup(key: string, original: string, access: Access, actor: Actor, job: JobContext) {
    const candidate = this.bodies.get(key);
    if (!candidate) return;
    return async (admission: Admission, stage: 'entry' | 'continuation') => {
      requireLiveJob(job);
      const lanes = this.lanes.get(admission) ?? {
        entry: { running: 0, arrivals: new ReadArrivals() },
        continuation: { running: 0, arrivals: new ReadArrivals() },
      };
      this.lanes.set(admission, lanes);
      const lane: Lane = lanes[stage];
      const until = lane.arrivals.observe(performance.now(), lane.running ? overlapMs : 0);
      const release = lane.current && admission.reserveNormalFollower(job);
      const member: Member = {
        job,
        prepare: AsyncLocalStorage.bind(() => {
          requireLiveJob(job);
          if (!this.available() || this.bodies.get(key) !== candidate) return;
          const permission = preparePublicSubjectObservation(access, actor, job.deadline);
          if (permission) return { original, candidate, permission };
        }),
        close: AsyncLocalStorage.bind(open),
      };
      const roster = (release && lane.current) || this.start(admission, lane, stage, job.deadline, until);
      roster.members.push(member);
      if (release) roster.waiting.push(release);
      roster.live++;
      if (roster.members.length === maxMembers || job.deadline <= Date.now() + 2 * overlapMs) this.seal(lane, roster);
      try {
        await waitForDetail(roster.complete, job);
        if (member.result?.status === 'rejected') throw member.result.reason;
        if (member.result?.value) {
          requireAccessDeadline(member.expires!);
          if (Date.now() < candidate.expiresAtMs) return member.result.value;
        }
        this.bodies.drop(key, candidate);
      } catch (error) {
        // A member with a later deadline can still enter the full native
        // reader when the original queue position reaches its deadline.
        if (!(error instanceof AdmissionRefusal && error.admission.reason === 'deadline')) throw error;
        requireLiveJob(job);
      } finally {
        // The group's FIFO position always covers one remaining caller.
        roster.waiting.pop()?.();
        if (!--roster.live && roster.cancel) {
          this.seal(lane, roster);
          roster.cancel.abort();
        }
      }
    };
  }

  private seal(lane: Lane, roster: Roster) {
    if (lane.current === roster) delete lane.current;
    roster.wake?.();
  }

  private start(admission: Admission, lane: Lane, stage: 'entry' | 'continuation', deadline: number, until: number) {
    const cancel = new AbortController();
    const complete = admission
      .run(
        'normal',
        { deadline, signal: cancel.signal },
        async () => {
          // Count time already spent queued. An isolated request yields one turn.
          if (lane.current === roster) {
            const wait = Math.min(until - performance.now(), deadline - Date.now() - overlapMs);
            await new Promise<void>((resolve) => {
              if (wait > 0) {
                const timer = setTimeout(resolve, wait);
                roster.wake = () => {
                  clearTimeout(timer);
                  resolve();
                };
              } else {
                const next = setImmediate(resolve);
                roster.wake = () => {
                  clearImmediate(next);
                  resolve();
                };
              }
            });
          }
          this.seal(lane, roster);
          for (const release of roster.waiting.splice(0)) release();
          await this.dispatch(roster.members);
        },
        stage,
      )
      .finally(() => {
        delete roster.cancel;
        this.seal(lane, roster);
        lane.running--;
      });
    const roster: Roster = { members: [], waiting: [], live: 0, cancel, complete };
    if (!lane.current) lane.current = roster;
    lane.running++;
    return roster;
  }

  private async dispatch(members: Member[]) {
    const ready = members.flatMap((member) => {
      try {
        const visit = member.prepare();
        return visit ? [{ member, visit }] : [];
      } catch (reason) {
        member.result = { status: 'rejected', reason };
        return [];
      }
    });
    return this.observe(ready, false);
  }

  private async observe(ready: { member: Member; visit: Visit }[], suffix: boolean): Promise<void> {
    if (!ready.length) return;
    const ids = [
      ...new Set(
        ready.flatMap(
          ({
            visit: {
              original,
              candidate: { proof },
            },
          }) => (proof.target ? [original, proof.target.id] : [original]),
        ),
      ),
    ];
    try {
      const result = await withBookDetailObservation(
        this.pool,
        async (client) => {
          const { rows } = await client.query<Point>({
            name: suffix ? 'semantic_public_book_detail_delayed_v1' : 'semantic_public_book_detail_v1',
            text: suffix ? delayedPublicBookSql : currentPublicBookSql,
            values: [ids.map((id) => routeOf(id)), ids],
          });
          const points = new Map(rows.map((p) => [p.id, p]));
          if (points.size !== rows.length) throw new Error('Repeated public Subject observation');
          if (suffix) {
            for (const p of rows) {
              if (p.suffix)
                p.covered = inlineProjectionUnaffected(
                  p.suffix,
                  partitionOf(routeOf(p.id)!),
                  p.epoch,
                  BigInt(p.position),
                  // Reapply the cold holder's rule on this snapshot. A sibling
                  // birth may share its home and keyword but cannot stand in
                  // for a missing event or an effect on this holder.
                  (envelopes) => detailLinksUnaffected(p.id, envelopes),
                );
            }
          } else if (rows.some((p) => !p.covered && p.type === 'schema:Book')) {
            // A delayed Book can trigger one new observation. Reopen
            // every still-equivalent participant together before any
            // Access close. No point, clock or decision crosses over.
            const pending = ready.filter(({ visit }) => matchingBook(points, visit));
            if (pending.some(({ visit }) => !points.get(visit.original)!.covered)) return { pending };
          }
          const outcomes = await Promise.allSettled(
            ready.map(async ({ member, visit }) => member.close(client, points, visit)),
          );
          return { outcomes };
        },
        Math.min(...ready.map(({ member }) => member.job.deadline)),
      );
      if (result.pending) {
        const live = result.pending.filter(({ member, visit }) => {
          try {
            requireLiveJob(member.job);
            requireAccessDeadline(visit.permission.expires);
            return Date.now() < visit.candidate.expiresAtMs;
          } catch (reason) {
            member.result = { status: 'rejected', reason };
            return false;
          }
        });
        return this.observe(live, true);
      }
      for (const [i, { member, visit }] of ready.entries()) {
        member.expires = visit.permission.expires;
        member.result = result.outcomes[i]!;
      }
    } catch (reason) {
      for (const { member } of ready) {
        if (
          reason instanceof AccessUnavailableError &&
          reason.reason === 'deadline' &&
          member.job.deadline > Date.now()
        )
          continue;
        member.result = { status: 'rejected', reason };
      }
    }
  }
}
