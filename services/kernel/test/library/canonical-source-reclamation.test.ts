import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import retainedBinding from '../../src/library/collection-kind-preparation-scope.sql';
import { canonicalSourceCallAllowance } from '../../src/library/canonical-source-bounds.ts';
import { advanceCanonicalSourceCapture } from '../../src/library/canonical-source-store.ts';
import { readCollectionPopulation } from '../../src/library/direct-collection.ts';
import { ScopeWork, scopeAllowance } from '../../src/search/scope-work.ts';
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

test('once-public edits reuse two slots, release exact captures and revoke open guest visits', async () => {
  const f = await createCollectionPresentationFixture();
  try {
    const { id } = await f.collection({ visibility: 'public' });
    const route = routeOf(id)!;
    const created = await f.send(f.owner.bearer, 'POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Public occurrence' },
    });
    expect(created.status).toBe(201);
    const { subject } = await created.json();
    const { pool, admin } = f.database;
    const binding = (fence: string) => retainedBinding.run(pool, { route, collection_id: id, source_fence: fence });
    const capture = () =>
      advanceCanonicalSourceCapture(pool, {
        route,
        collectionId: id,
        deadline: Date.now() + 30_000,
        allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
      });
    const first = new Map<string, Awaited<ReturnType<typeof binding>>>();
    let interrupted: string | undefined;
    let revision = 0;
    for (const [index, note] of ['A', 'B', 'C', 'D'].entries()) {
      const added = await f.send(f.owner.bearer, 'POST', `/v1/collections/${id}/members`, {
        target: { family: 'subject', id: subject.id },
        note,
      });
      expect(added.status).toBe(201);
      if (index === 0) {
        expect(await capture()).toMatchObject({ reason: 'incomplete' });
        const { rows } = await pool.query(
          `SELECT frontier->>'captureId' AS anchor FROM library.canonical_source_scope
           WHERE route=$1 AND collection_id=$2 AND NOT detached`,
          [route, id],
        );
        interrupted = rows[0]!.anchor;
        expect(interrupted).toBeString();
        // An account writer advances custody while the Collection generation stays the same.
        await admin.query('UPDATE access.account SET handle=handle WHERE route=$1 AND account_id=$2', [
          routeOf(f.owner.accountId)!,
          f.owner.accountId,
        ]);
        expect(await capture()).toMatchObject({ reason: 'incomplete' });
        const cleared = await pool.query(
          `SELECT 1 FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2
             AND NOT detached AND frontier IS NULL`,
          [route, id],
        );
        expect(cleared.rowCount).toBe(1);
      }
      await f.prepareSource(id);
      const head = await pool.query(
        `SELECT c.revision, g.basis->>'sourceFence' AS fence,
           (SELECT count(*)::integer FROM library.canonical_source_reference r
            WHERE (r.route,r.collection_id,r.generation)=(h.route,h.collection_id,h.generation)) AS placements,
           (SELECT count(*)::integer FROM library.canonical_source_scope
            WHERE route=$1 AND collection_id=$2 AND NOT detached) AS active
         FROM library.collection c JOIN library.canonical_source_head h USING(route,collection_id)
         JOIN library.canonical_source_generation g USING(route,collection_id,generation)
         WHERE c.route=$1 AND c.collection_id=$2 AND c.listing_ever_public`,
        [route, id],
      );
      const row = head.rows[0]!;
      revision = row.revision;
      expect(row.placements).toBe(index + 1);
      expect(row.active).toBeLessThanOrEqual(2);
      if (index < 2) {
        const exact = await binding(row.fence);
        expect(exact).toMatchObject({ detached: false, complete: true, committed: true });
        first.set(row.fence, exact);
      }
      if (note === 'C') {
        const hidden = await f.send(f.owner.bearer, 'PATCH', `/v1/collections/${id}`, {
          revision: row.revision,
          visibility: 'unlisted',
        });
        expect(hidden.status).toBe(200);
      }
    }
    expect(first.size).toBe(2);
    for (const [fence, exact] of first) expect(await binding(fence)).toEqual({ ...exact, detached: true });
    const saved = await pool.query(
      `SELECT 1 FROM library.native_source_capture WHERE route=$1 AND capture_id=$2 AND NOT complete`,
      [route, interrupted],
    );
    expect(saved.rowCount).toBe(1);

    // D now has four stored occurrences behind the unlisted link. Use a paid
    // window of four including EOF so the visitor must open the ordered source.
    const format = 'f'.repeat(64);
    async function visit(paired = false) {
      const budget = scopeAllowance(600, randomUUID());
      const ledger = new ScopeWork(budget);
      const result = await readCollectionPopulation({
        pool,
        access: f.nativeAccess,
        actor: { kind: 'anonymous' },
        deadline: Date.now() + 30_000,
        collectionId: id,
        allowance: paired ? { ...budget, remaining: { ...budget.remaining, emptySeeks: 10 } } : budget,
        visitorOrder: true,
        ...(paired && { visitorTitleFormat: () => format }),
        visitorLimit: 4,
        limit: 2,
      });
      if (result.kind !== 'visitor') throw new Error('Expected ordered visitor');
      ledger.native(result.source.work);
      expect(result.source.work.used).toMatchObject({
        statements: 2,
        nativePoints: paired ? 16 : 13,
        emptySeeks: paired ? 4 : 1,
      });
      const source = result.source;
      return { source, ledger, close: () => source.close(ledger.remaining()) };
    }
    const plain = await visit();
    expect((await plain.close()).used).toMatchObject({ statements: 1, nativePoints: 11 });

    // Only the publication header is under test. An initial miss stays a
    // miss even if the header becomes ready before the order is consumed.
    const missing = await visit(true);
    await pool.query(
      `INSERT INTO library.collection_title_publication (singleton,epoch,version,lineage,stamp)
       VALUES (true,gen_random_uuid(),1,repeat('a',64),1) ON CONFLICT (singleton) DO NOTHING`,
    );
    await pool.query(
      `INSERT INTO library.collection_title_index
         (route,collection_id,owner_account_id,generation,basis,build,state,format,installation,publication)
       SELECT c.route,c.collection_id,c.curator_account_id,g.generation,g.basis->>'digest',
              gen_random_uuid(),'ready',$3,repeat('b',64),p.epoch
       FROM library.collection c JOIN library.canonical_source_head h USING(route,collection_id)
       JOIN library.canonical_source_generation g USING(route,collection_id,generation)
       CROSS JOIN library.collection_title_publication p
       WHERE c.route=$1 AND c.collection_id=$2`,
      [route, id, format],
    );
    expect(await missing.source.titles!(format, missing.ledger.remaining())).toMatchObject({
      index: null,
      work: { used: { statements: 0 } },
    });
    await missing.close();
    async function openTitle() {
      const { source, ledger } = await visit(true);
      const { index, work } = await source.titles!(format, ledger.remaining());
      ledger.native(work);
      expect(work.used.statements).toBe(0);
      if (!index?.closeWithSource) throw new Error('Missing paired title close');
      return { source, ledger, index, close: index.closeWithSource };
    }
    const ready = await openTitle();
    const changed = await openTitle();
    const allowance = ready.ledger.remaining();
    expect(() => ready.close(changed.source, allowance)).toThrow();
    const receipt = await ready.close(ready.source, allowance);
    expect(receipt?.used).toMatchObject({ statements: 1, nativePoints: 14, nativeRows: 64, emptySeeks: 4 });
    await expect(ready.source.close(allowance)).rejects.toMatchObject({ code: 'dependency_unavailable' });
    const tight = await openTitle();
    const left = tight.ledger.remaining();
    expect(tight.close(tight.source, { ...left, remaining: { ...left.remaining, emptySeeks: 12 } })).toBeUndefined();
    tight.ledger.native(await tight.index.close(left));
    await tight.source.close(tight.ledger.remaining());

    await pool.query(
      'UPDATE library.collection_title_index SET revision=revision+1 WHERE route=$1 AND collection_id=$2',
      [route, id],
    );
    const withdrawn = await openTitle();
    const interruptedVisit = await visit();
    const withdrawal = await f.send(f.owner.bearer, 'PATCH', `/v1/collections/${id}`, {
      revision,
      visibility: 'private',
    });
    expect(withdrawal.status).toBe(200);
    await expect(interruptedVisit.close()).rejects.toMatchObject({
      code: 'not_found',
      work: { used: { statements: 1 } },
    });
    await expect(withdrawn.close(withdrawn.source, withdrawn.ledger.remaining())!).rejects.toMatchObject({
      code: 'not_found',
      work: { used: { statements: 1, nativeRows: 64 } },
    });
    // The original title failure still wins when the parent was also withdrawn.
    await expect(changed.close(changed.source, changed.ledger.remaining())!).rejects.toMatchObject({
      code: 'stale_cursor',
      work: { used: { statements: 1, nativeRows: 64 } },
    });
  } finally {
    await f.close();
  }
}, 120_000);
