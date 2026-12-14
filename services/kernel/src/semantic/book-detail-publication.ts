import type { Pool, PoolClient } from 'pg';
import { preparePublicSubjectObservation } from '../access/anonymous-subject-read.ts';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { hasPretransactionReadSession, hasQueryAccounting } from '../database/pool.ts';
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
  digest: string;
  head: number;
  lineage: string;
  at: string;
  checkedAt: string;
};
type Visit = {
  original: string;
  candidate: Copy;
  deadline: number;
  permission: NonNullable<ReturnType<typeof preparePublicSubjectObservation>>;
  outcome: PromiseWithResolvers<Open | undefined>;
};

// Keep the array lengths inside the statement. Exposing a one- or two-ID
// call to the planner can keep the connection replanning every visit and
// selecting a full scan of other Subjects' rejected alternatives.
export const currentPublicBookSql = `WITH roster AS MATERIALIZED (
  SELECT $1::integer[] AS routes,$2::uuid[] AS ids
), observed AS MATERIALIZED (
  SELECT point.*,active.digest,active.head,(${publicStoreLineageSql}) AS lineage
  FROM roster CROSS JOIN LATERAL unnest(roster.routes,roster.ids) AS requested(route,id)
  CROSS JOIN LATERAL (${publicSubjectPointSql('requested.route', 'requested.id')}) point
  CROSS JOIN (${publicActivationSql}) active
  WHERE ${noRejectedAlternativeSql('requested.route', 'requested.id')}
), finished AS MATERIALIZED (
  SELECT count(*) AS n,transaction_timestamp()::text AS at,clock_timestamp()::text AS "checkedAt"
  FROM observed
)
SELECT observed.*,finished.at,finished."checkedAt" FROM observed CROSS JOIN finished WHERE finished.n>0`;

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

function open(client: PoolClient, points: ReadonlyMap<string, Point>, visit: Visit): Open | undefined {
  const { candidate, original, permission } = visit;
  const basis = candidate.proof;
  const root = points.get(original);
  if (!unchanged(root, basis.original, basis) || root.type !== 'schema:Book' || !root.covered) return;
  const ids = [original];
  if (basis.target) {
    const target = points.get(basis.target.id);
    if (!unchanged(target, basis.target, basis) || target.type !== 'skos:Concept') return;
    ids.push(target.id);
  }
  if (!permission.close(client, ids, new Set(ids), root) || Date.now() >= candidate.expiresAtMs) return;
  return {
    kind: 'published',
    encoded: candidate.encoded,
    revision: basis.revision,
    anchor: { partition: partitionOf(routeOf(original)!), epoch: root.epoch, position: BigInt(root.position) },
  };
}

/** One native statement serves only callers already admitted to the same
 * app and policy. Share addressed facts, never their authorization result. */
export class PublicBookDetails {
  private readonly bodies = new PublicRepresentations<BookPresentationBasis>({
    maxEntries: 1024,
    maxBytes: 8 * 1024 * 1024,
    maxEntryBytes: 65_536,
    ttlMs: 60_000,
  });
  private ready: Visit[] = [];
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

  lookup(key: string, original: string, access: Access, actor: Actor, deadline: number) {
    const candidate = this.bodies.get(key);
    if (!candidate) return;
    return async () => {
      const permission = preparePublicSubjectObservation(access, actor, deadline);
      if (!permission || !this.available()) return;
      const outcome = Promise.withResolvers<Open | undefined>();
      const batch = this.ready;
      batch.push({ original, candidate, deadline, permission, outcome });
      if (batch.length === 16) void this.dispatch(batch);
      else if (batch.length === 1) setImmediate(() => this.dispatch(batch));
      const result = await outcome.promise;
      if (result) {
        requireAccessDeadline(permission.expires);
        if (Date.now() < candidate.expiresAtMs) return result;
      }
      this.bodies.drop(key, candidate);
    };
  }

  private async dispatch(batch: Visit[]) {
    if (this.ready !== batch) return;
    this.ready = [];
    const now = Date.now();
    const ready = batch.filter((v) => v.permission.expires > now);
    for (const v of batch) if (v.permission.expires <= now) v.outcome.reject(new AccessUnavailableError('deadline'));
    if (!ready.length) return;
    const ids = [
      ...new Set(
        ready.flatMap(({ original, candidate: { proof } }) =>
          proof.target ? [original, proof.target.id] : [original],
        ),
      ),
    ];
    try {
      const outcomes = await withBookDetailObservation(
        this.pool,
        async (client) => {
          const { rows } = await client.query<Point>({
            name: 'semantic_public_book_detail_v1',
            text: currentPublicBookSql,
            values: [ids.map((id) => routeOf(id)), ids],
          });
          const points = new Map(rows.map((p) => [p.id, p]));
          if (points.size !== rows.length) throw new Error('Repeated public Subject observation');
          return Promise.allSettled(ready.map(async (v) => open(client, points, v)));
        },
        Math.min(...ready.map((v) => v.deadline)),
      );
      for (const [i, v] of ready.entries()) {
        const result = outcomes[i]!;
        if (result.status === 'fulfilled') v.outcome.resolve(result.value);
        else v.outcome.reject(result.reason);
      }
    } catch (error) {
      for (const v of ready) {
        if (error instanceof AccessUnavailableError && error.reason === 'deadline' && v.deadline > Date.now())
          v.outcome.resolve(undefined);
        else v.outcome.reject(error);
      }
    }
  }
}
