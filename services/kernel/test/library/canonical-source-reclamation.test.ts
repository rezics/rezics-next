import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { canonicalSourceCallAllowance } from '../../src/library/canonical-source-bounds.ts';
import { advanceCanonicalSourceCapture } from '../../src/library/canonical-source-store.ts';
import { routeOf } from '../../src/route/route.ts';
import { createCollectionPresentationFixture } from './support/collection-presentation-fixture.ts';

test('a third and fourth curated edit replace detached copies through the native Source worker', async () => {
  const f = await createCollectionPresentationFixture();
  try {
    const { id } = await f.collection();
    const route = routeOf(id)!;
    const created = await f.send(f.owner.bearer, 'POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Repeated occurrence' },
    });
    expect(created.status).toBe(201);
    const { subject } = await created.json();
    const add = async (id: string, note: string) => {
      const response = await f.send(f.owner.bearer, 'POST', `/v1/collections/${id}/members`, {
        target: { family: 'subject', id: subject.id },
        note,
      });
      expect(response.status).toBe(201);
    };
    const heads = new Set<string>();
    for (const note of ['A', 'B', 'C', 'D']) {
      await add(id, note);
      await f.prepareSource(id);
      const result = await f.database.pool.query<{
        generation: string;
        placements: number;
        scopes: number;
        copies: number;
      }>(
        `SELECT h.generation::text,
           (SELECT count(*)::integer FROM library.canonical_source_reference r
              WHERE (r.route,r.collection_id,r.generation)=(h.route,h.collection_id,h.generation)) AS placements,
           (SELECT count(*)::integer FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2) AS scopes,
           (SELECT count(*)::integer FROM library.canonical_source_generation WHERE route=$1 AND collection_id=$2) AS copies
         FROM library.canonical_source_head h WHERE h.route=$1 AND h.collection_id=$2`,
        [route, id],
      );
      const head = result.rows[0]!;
      expect(head.placements).toBe(heads.size + 1);
      expect(head.scopes).toBeLessThanOrEqual(2);
      expect(head.copies).toBeLessThanOrEqual(2);
      heads.add(head.generation);
    }
    expect(heads.size).toBe(4);

    // Interrupt B after its independent Semantic scan starts. A still owns
    // the published pointer and B's Library frontier still names the outer capture.
    const { id: other } = await f.collection();
    const otherRoute = routeOf(other)!;
    await add(other, 'A');
    await f.prepareSource(other);
    await add(other, 'B');
    let interrupted = false;
    for (let step = 0; step < 24 && !interrupted; step++) {
      await advanceCanonicalSourceCapture(f.database.pool, {
        route: otherRoute,
        collectionId: other,
        deadline: Date.now() + 30000,
        allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
      });
      const opened = await f.database.pool.query(
        `SELECT 1 FROM library.canonical_source_scope s JOIN semantic.identity_scope_summary r
         ON r.partition_no=(s.route >> 4) AND r.scope_id='collection-source'
           AND r.source=jsonb_build_object('kind','library','identity',s.identity)
         WHERE s.route=$1 AND s.collection_id=$2 AND s.capture_id IS NULL
           AND s.frontier->>'captureId'<>r.capture_id::text AND r.frontier->>'captureId'=r.capture_id::text LIMIT 1`,
        [otherRoute, other],
      );
      interrupted = opened.rowCount === 1;
    }
    expect(interrupted).toBe(true);
    await add(other, 'C');
    await f.prepareSource(other);
    const current = await f.database.pool.query(
      `SELECT 1 FROM library.canonical_source_head h JOIN library.canonical_source_reference r
       USING(route,collection_id,generation) WHERE h.route=$1 AND h.collection_id=$2`,
      [otherRoute, other],
    );
    expect(current.rowCount).toBe(3);
  } finally {
    await f.close();
  }
}, 120_000);
