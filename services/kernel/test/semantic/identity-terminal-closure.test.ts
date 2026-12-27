import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { CommandCommitUncertainError, runCommand } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { IDENTITY_EPOCH_PROGRESS } from '../../src/semantic/events.ts';
import { stepIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap.ts';
import {
  readIdentityMappings,
  readIdentityMappingWindow,
} from '../../src/semantic/identity-adapters/identity-epoch-read.ts';
import {
  admitIdentityTerminalCapture,
  runIdentityTerminalCommand,
} from '../../src/semantic/identity-terminal-closure-command.ts';
import { IdentityTerminalClaimReleaseError } from '../../src/semantic/identity-terminal-closure-errors.ts';
import { digest, epochFixture, home, release, seedLegacyRoot } from './support/identity-epoch.ts';
import { admitMergeSubjects } from '../../src/semantic/merges.ts';
import {
  appendEdge,
  assertRetained,
  atBoundary,
  historicalEdge,
  isolatedDeployment,
  seedChain,
  settle,
  sourceHead,
  type Boundary,
} from './support/identity-terminal-closure.ts';

test('bootstrap and admission replay preserve PREPARE-pinned native births beside a legacy source', async () => {
  const db = await isolatedDeployment();
  let fixture: Awaited<ReturnType<typeof epochFixture>> | undefined;
  try {
    fixture = await epochFixture(db.url, { pool: db.pool });
    const route = 0x7a10;
    const legacy = await seedLegacyRoot(db, route);
    const born = await fixture.create('Already native birth', route);
    const destination = await fixture.create('Native destination', route);
    const key = randomUUID();
    const options = {
      subjects: [born.id, destination.id],
      survivor: destination.id,
      actor: await fixture.actor(),
      idempotencyKey: key,
      digest: digest(key),
      release,
      authorization: await fixture.authorization('subject:merge'),
      authorizationFor: async () => {
        if (!fixture) throw new Error('Native fixture is unavailable');
        return fixture.authorization('subject:merge');
      },
    };
    const admitted = await admitMergeSubjects(db.pool, options);
    const birthCustody = () =>
      db.admin.query(
        `SELECT to_jsonb(m) AS mapping,to_jsonb(g) AS gate,to_jsonb(o) AS original,to_jsonb(b) AS bridge
       FROM semantic.identity_epoch_mapping m
       JOIN semantic.identity_epoch_home_gate g
         ON (g.route,g.destination,g.original)=(m.route,m.original,m.original)
       JOIN semantic.identity_epoch_group h ON h.partition_no=m.route/16 AND h.terminal=m.original
       JOIN semantic.identity_epoch_original o
         ON o.partition_no=h.partition_no AND o.generation=h.generation AND o.original=m.original
       JOIN semantic.identity_epoch_prearm_bridge b ON b.partition_no=h.partition_no AND b.generation=h.generation
       WHERE m.route=$1 AND m.original=$2 AND b.job_id=$3`,
        [route, born.id, admitted.operation.id],
      );
    const before = (await birthCustody()).rows;
    expect(before).toHaveLength(1);
    expect(await admitMergeSubjects(db.pool, options)).toEqual(admitted);
    expect((await birthCustody()).rows).toEqual(before);
    await db.install();
    await stepIdentityEpochBootstrap(db.pool, home(born.id));
    expect((await birthCustody()).rows).toEqual(before);
    expect(
      (
        await db.admin.query(
          'SELECT 1 FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=$1 AND original=ANY($2::uuid[])',
          [home(born.id), [born.id, destination.id]],
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await db.admin.query('SELECT origin FROM semantic.identity_epoch_mapping WHERE route=$1 AND original=$2', [
          route,
          legacy,
        ])
      ).rows,
    ).toEqual([{ origin: 'published' }]);
  } finally {
    try {
      await fixture?.close();
    } finally {
      await db.close();
    }
  }
});

test('a retained redirect enrolls its settled native singleton successor exactly once', async () => {
  const db = await isolatedDeployment();
  let fixture: Awaited<ReturnType<typeof epochFixture>> | undefined;
  try {
    fixture = await epochFixture(db.url, { pool: db.pool });
    const original = await seedLegacyRoot(db, 0x7a10);
    const terminal = (await fixture.create('Native terminal', 0x7a20)).id;
    await historicalEdge(db, original, terminal);
    await db.install();

    const before = await sourceHead(db, terminal);
    expect(before.revision).toBe(before.captured_revision);
    expect((await settle(db, [original, terminal], original, 12)).observed).toMatchObject({
      state: 'mapped',
      original,
      terminal,
    });
    const revision = (BigInt(before.revision) + 1n).toString();
    expect(await sourceHead(db, terminal)).toEqual({ revision, captured_revision: revision });
    await stepIdentityEpochBootstrap(db.pool, home(original));
    expect(await sourceHead(db, terminal)).toEqual({ revision, captured_revision: revision });
  } finally {
    try {
      await fixture?.close();
    } finally {
      await db.close();
    }
  }
});

test('terminal directory preserves caller order, duplicate originals and positive epochs', async () => {
  const db = await isolatedDeployment();
  try {
    const [a, b, terminal] = (await seedChain(db, 2)) as [string, string, string];
    const self = await seedLegacyRoot(db, 0x7230);
    await db.install();
    expect((await settle(db, [a, b, terminal])).observed).toMatchObject({ state: 'mapped', original: a, terminal });
    expect((await settle(db, [self])).observed).toMatchObject({ state: 'mapped', original: self, terminal: self });
    const result = await readIdentityMappings(db.pool, [self, a, b, a]);
    expect(result.map((row) => row.state === 'mapped' && [row.original, row.terminal])).toEqual([
      [self, self],
      [a, terminal],
      [b, terminal],
      [a, terminal],
    ]);
    for (const row of result) if (row.state === 'mapped') expect(row.epoch).toBeGreaterThan(0n);
    // The lookahead is checked. A redirect can need a terminal beyond it,
    // and an absent row cannot silently shorten a window.
    const all = await readIdentityMappings(db.pool, [self, terminal, a, b], { coLocatedHomes: true });
    expect(await readIdentityMappingWindow(db.pool, [self, terminal, a, b], 2)).toEqual(all.slice(0, 2));
    expect(await readIdentityMappingWindow(db.pool, [self, a, b, terminal], 2)).toEqual([
      all[0],
      all[2],
      all[3],
      all[1],
    ]);
    const absent = newId(0x7250);
    expect(await readIdentityMappingWindow(db.pool, [self, absent, terminal], 2)).toEqual([
      all[0],
      { state: 'absent' },
      all[1],
    ]);
    await expect(readIdentityMappings(db.pool, Array(101).fill(a))).rejects.toThrow(RangeError);
  } finally {
    await db.close();
  }
});

for (const disposition of ['cycle', 'missing', 'absent-terminal', 'moved'] as const) {
  test(`native ${disposition} retains unavailable custody without guessing a terminal`, async () => {
    const db = await isolatedDeployment();
    try {
      const ids = await seedChain(db, 2, 0x7100, 3, disposition === 'absent-terminal' ? 'absent' : 'present');
      const [a, b, terminal] = ids as [string, string, string];
      if (disposition === 'cycle') await historicalEdge(db, terminal, a);
      if (disposition === 'missing') await historicalEdge(db, b, newId(0x7340));
      // Absence is staged in the historical snapshot; native immutable revisions are never deleted.
      await db.install();
      // These owners have not acquired closure custody; this tests unavailable
      // inputs, separately from the post-enrollment owner guard below.
      if (disposition === 'moved')
        await db.admin.query(
          "UPDATE core.partition SET write_state='moved',moved_to='missing-test-node' WHERE partition_no=$1",
          [home(b)],
        );
      for (let round = 0; round < 8; round++) {
        for (const partition of [...new Set(ids.map(home))]) {
          try {
            expect((await stepIdentityEpochBootstrap(db.pool, partition)).work.rows).toBeLessThanOrEqual(100);
          } catch (error) {
            expect(error).toMatchObject({ code: 'identity_epoch_unavailable' });
          }
        }
        expect((await readIdentityMappings(db.pool, [a]))[0]?.state).not.toBe('mapped');
        await assertRetained(db, a);
      }
    } finally {
      await db.close();
    }
  });
}

test('registered owner deletion is refused before terminal enrollment without losing its readable identity', async () => {
  const db = await isolatedDeployment();
  try {
    const ids = await seedChain(db, 2);
    const [a, b, terminal] = ids as [string, string, string];
    await db.install();
    const owner = () =>
      db.admin.query(
        `SELECT p.node,p.epoch,p.write_state,p.moved_to,p.position::text,
         d.domain_id::text,d.node AS domain_node,d.epoch AS domain_epoch,
         d.admitted_position::text,d.state AS domain_state
       FROM core.partition p JOIN access.live_copy_domain d USING(partition_no)
       WHERE p.partition_no=$1`,
        [home(b)],
      );
    const before = (await owner()).rows;
    expect(before).toHaveLength(1);
    // Observe the real unbootstrapped source through the enforced native home before attempting owner deletion.
    expect((await readIdentityMappings(db.pool, [a]))[0]?.state).not.toBe('mapped');
    // Registered live-copy lineage keeps topology present before Semantic acquires closure custody.
    await expect(db.admin.query('DELETE FROM core.partition WHERE partition_no=$1', [home(b)])).rejects.toMatchObject({
      code: '23503',
      constraint: 'live_copy_domain_partition_no_fkey',
    });
    expect((await owner()).rows).toEqual(before);
    expect((await settle(db, ids)).observed).toMatchObject({ state: 'mapped', original: a, terminal });
    expect((await readIdentityMappings(db.pool, [a]))[0]).toMatchObject({ state: 'mapped', original: a, terminal });
  } finally {
    await db.close();
  }
});

for (const boundary of ['receive', 'install', 'promote', 'ack'] as const satisfies readonly Boundary[]) {
  for (const aba of [false, true]) {
    test(`intermediate mutation${aba ? ' and ABA' : ''} after native ${boundary} fences pending fills and ACK`, async () => {
      const db = await isolatedDeployment();
      try {
        const ids = await seedChain(db, 2);
        const [a, b, terminal] = ids as [string, string, string];
        const replacement = await seedLegacyRoot(db, 0x7350);
        await db.install();
        let changed = false;
        const oldEnrollment = new Set<string>();
        await atBoundary(
          db,
          boundary,
          'after-commit',
          async () => {
            const locator = (
              await db.admin.query('SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE original=$1', [
                a,
              ])
            ).rows[0];
            if (locator?.closure_enrollment) oldEnrollment.add(locator.closure_enrollment);
            await appendEdge(db, b, replacement);
            expect((await readIdentityMappings(db.pool, [a]))[0]?.state).not.toBe('mapped');
            if (aba) {
              expect((await settle(db, [...ids, replacement], b, 512)).observed).toMatchObject({
                state: 'mapped',
                terminal: replacement,
              });
              await appendEdge(db, b, terminal);
            }
            changed = true;
          },
          async () => {
            for (let round = 0; round < 128 && !changed; round++)
              for (const partition of [...new Set([...ids].reverse().map(home))]) {
                try {
                  await stepIdentityEpochBootstrap(db.pool, partition);
                } catch (error) {
                  expect(error).toMatchObject({ code: 'identity_epoch_unavailable' });
                }
              }
          },
          boundary === 'receive' || boundary === 'promote' ? home(terminal) : home(a),
          a,
        );
        expect(changed).toBe(true);
        expect((await settle(db, [...ids, replacement], a, 512)).observed).toMatchObject({
          state: 'mapped',
          original: a,
          terminal: aba ? terminal : replacement,
        });
        const current = (
          await db.admin.query('SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE original=$1', [a])
        ).rows[0]!;
        expect(oldEnrollment.has(current.closure_enrollment)).toBe(false);
      } finally {
        await db.close();
      }
    });
  }
}

for (const boundary of [
  'export',
  'hold',
  'receive',
  'install',
  'promote',
  'ack',
] as const satisfies readonly Boundary[]) {
  test(`lost ${boundary} response recovers exact native enrollment and single directory membership`, async () => {
    const db = await isolatedDeployment();
    try {
      const ids = await seedChain(db, 2);
      const [a, successor, terminal] = ids as [string, string, string];
      await db.install();
      const lost = new Error(`test loses committed ${boundary} result`);
      let injections = 0;
      const failure = await atBoundary(
        db,
        boundary,
        'after-commit',
        async () => {
          injections++;
          throw lost;
        },
        async () => {
          for (let round = 0; round < 128; round++)
            for (const partition of [...new Set([...ids].reverse().map(home))])
              await stepIdentityEpochBootstrap(db.pool, partition);
        },
        undefined,
        boundary === 'export' ? undefined : a,
      ).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(CommandCommitUncertainError);
      if (!(failure instanceof CommandCommitUncertainError)) throw failure;
      expect(failure.cause).toBe(lost);
      expect(injections).toBe(1);
      const committed = await db.admin.query<{
        partition_no: number;
        transaction_id: string;
        epoch: number;
        position: string;
        purpose: string;
        effect_committed: boolean;
      }>(
        `SELECT n.partition_no,n.transaction_id::text,n.epoch,n.position::text,n.purpose,
          CASE
            WHEN $2::text='export' THEN EXISTS (
              SELECT 1 FROM semantic.identity_epoch_bootstrap_page b
              WHERE b.partition_no=n.partition_no AND b.transaction_id=n.transaction_id AND b.xmin=n.xmin)
            WHEN $2::text='hold' THEN EXISTS (
              SELECT 1 FROM semantic.identity_epoch_mapping m
              JOIN semantic.identity_epoch_mapping_generation g
                ON g.partition_no=n.partition_no AND g.generation=m.closure_ticket_reservation
                  AND g.job_id=g.generation AND g.closure_source_pool AND g.closure_copies>0 AND g.xmin=n.xmin
              JOIN semantic.identity_epoch_mapping a
                ON a.route=$6 AND a.original=$3 AND a.closure_enrollment=m.closure_successor_ticket
                  AND a.closure_immediate=m.original AND a.closure_state='exporting'
              JOIN semantic.identity_epoch_native_commit h
                ON h.partition_no=a.route/16 AND h.transaction_id=a.closure_hold_transaction
                  AND h.purpose='bootstrap' AND h.xmin::text=a.closure_hold_xid AND h.epoch=a.owner_epoch
              WHERE m.route=$5 AND m.original=$4 AND m.route/16=n.partition_no AND m.owner_epoch=n.epoch
                AND m.closure_successor_original=a.original AND m.xmin=n.xmin)
            WHEN $2::text IN ('install','ack') THEN EXISTS (
              SELECT 1 FROM semantic.identity_epoch_mapping m
              WHERE m.route BETWEEN n.partition_no*16 AND n.partition_no*16+15
                AND m.original=$3 AND m.xmin=n.xmin AND CASE $2::text
                  WHEN 'install' THEN m.closure_install_transaction=n.transaction_id
                  WHEN 'ack' THEN m.closure_ack_transaction=n.transaction_id END)
            WHEN $2::text IN ('receive','promote') THEN EXISTS (
              SELECT 1 FROM semantic.identity_epoch_original o
              WHERE o.partition_no=n.partition_no AND o.original=$3 AND o.xmin=n.xmin
                AND CASE $2::text
                  WHEN 'receive' THEN o.closure_registration_transaction=n.transaction_id
                  WHEN 'promote' THEN o.closure_state='installed' AND o.closure_install_transaction IS NOT NULL END)
            ELSE false END AS effect_committed
         FROM semantic.identity_epoch_native_commit n JOIN core.partition p
           ON (p.partition_no,p.epoch,p.position)=(n.partition_no,n.epoch,n.position)
         WHERE n.partition_no=$1 AND n.purpose='bootstrap'`,
        [failure.partition, boundary, a, successor, routeOf(successor), routeOf(a)],
      );
      expect(committed.rows).toHaveLength(1);
      const native = committed.rows[0]!;
      expect(native.effect_committed).toBe(true);
      const before = (
        await db.admin.query('SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE original=$1', [a])
      ).rows[0];
      expect((await settle(db, ids, a, 512)).observed).toMatchObject({ state: 'mapped', original: a, terminal });
      const after = (
        await db.admin.query('SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE original=$1', [a])
      ).rows[0]!;
      if (before) expect(after.closure_enrollment).toBe(before.closure_enrollment);
      await stepIdentityEpochBootstrap(db.pool, home(a));
      expect((await readIdentityMappings(db.pool, [a]))[0]).toMatchObject({ state: 'mapped', original: a, terminal });
      expect(
        (await db.admin.query('SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE original=$1', [a]))
          .rows,
      ).toEqual([after]);
      expect(
        (
          await db.admin.query(
            `SELECT partition_no,transaction_id::text,epoch,position::text,purpose
         FROM semantic.identity_epoch_native_commit WHERE partition_no=$1 AND transaction_id=$2`,
            [native.partition_no, native.transaction_id],
          )
        ).rows,
      ).toEqual([
        {
          partition_no: native.partition_no,
          transaction_id: native.transaction_id,
          epoch: native.epoch,
          position: native.position,
          purpose: native.purpose,
        },
      ]);
      expect(injections).toBe(1);
      expect(
        (
          await db.admin.query(
            `SELECT count(*)::integer n FROM semantic.identity_epoch_original o
        JOIN semantic.identity_epoch_group g USING(partition_no,terminal,generation)
        WHERE o.original=$1 AND o.closure_state='installed'`,
            [a],
          )
        ).rows,
      ).toEqual([{ n: 1 }]);
      expect(
        (
          await db.admin.query(
            `SELECT count(*)::integer n FROM semantic.identity_epoch_original o
        JOIN semantic.identity_epoch_group g USING(partition_no,terminal,generation)
        WHERE g.terminal=$1`,
            [terminal],
          )
        ).rows,
      ).toEqual([{ n: 3 }]);
    } finally {
      await db.close();
    }
  });
}

test('first enrollment after source export uses the changed successor instead of a released edge', async () => {
  const db = await isolatedDeployment();
  try {
    const ids = await seedChain(db, 2);
    const [a, b] = ids as [string, string, string];
    const replacement = await seedLegacyRoot(db, 0x7390);
    await db.install();
    await atBoundary(
      db,
      'export',
      'after-commit',
      () => appendEdge(db, b, replacement),
      () => stepIdentityEpochBootstrap(db.pool, home(a)),
      home(a),
    );
    expect((await settle(db, [...ids, replacement], a, 512)).observed).toMatchObject({
      state: 'mapped',
      original: a,
      terminal: replacement,
    });
  } finally {
    await db.close();
  }
});

test('cancelled first fill releases its successor ticket from the changed original home', async () => {
  const db = await isolatedDeployment();
  try {
    const ids = await seedChain(db, 2);
    const [a, b, terminal] = ids as [string, string, string];
    const replacement = await seedLegacyRoot(db, 0x73a0);
    await db.install();
    let cancelledEnrollment: string | null = null;
    // The original page still describes h. The peer below withdraws that
    // exporting Source and dirties h+1 before this ACK can accept custody.
    const cut = atBoundary(
      db,
      'hold',
      'after-commit',
      async () => {
        const held = (
          await db.admin.query(
            `SELECT closure_successor_ticket,closure_successor_original
        FROM semantic.identity_epoch_mapping WHERE route=$1 AND original=$2`,
            [routeOf(b), b],
          )
        ).rows[0]!;
        expect(held.closure_successor_original).toBe(a);
        cancelledEnrollment = held.closure_successor_ticket;
        // The exact generation must still reject a refund without a native origin.
        await expect(
          db.admin.query(
            `UPDATE semantic.identity_epoch_mapping_generation g SET closure_copies=closure_copies-1
            FROM semantic.identity_epoch_mapping m
            WHERE m.route=$1 AND m.original=$2 AND m.closure_enrollment=$3 AND m.closure_state='exporting'
              AND g.partition_no=m.route/16 AND g.generation=m.closure_source_reservation`,
            [routeOf(a), a, cancelledEnrollment],
          ),
        ).rejects.toMatchObject({
          code: 'P0001',
          message: 'identity_epoch_unavailable',
          where: expect.stringContaining('semantic.capture_identity_epoch_mapping_state_erasure'),
        });
        await appendEdge(db, a, replacement);
        expect(
          (
            await db.admin.query(
              `SELECT m.closure_cancelled_successor FROM semantic.identity_epoch_mapping m
              JOIN semantic.identity_epoch_native_commit n ON n.partition_no=m.route/16
                AND n.transaction_id=m.closure_withdraw_transaction AND n.purpose='bootstrap'
                AND n.xmin::text=m.closure_withdraw_xid AND n.epoch=m.owner_epoch
              JOIN semantic.redirect r ON (r.route,r.subject_id)=(m.route,m.original)
                AND r.recorded_transaction_id=n.transaction_id AND r.xmin=n.xmin AND r.target=$4
              WHERE m.route=$1 AND m.original=$2 AND m.closure_enrollment=$3
                AND m.closure_source_reservation IS NULL AND m.closure_state='withdrawn'`,
              [routeOf(a), a, cancelledEnrollment, replacement],
            )
          ).rows,
        ).toEqual([{ closure_cancelled_successor: true }]);
      },
      async () => {
        for (let round = 0; round < 128 && !cancelledEnrollment; round++)
          for (const partition of [...new Set([...ids].reverse().map(home))])
            await stepIdentityEpochBootstrap(db.pool, partition);
      },
      home(b),
      a,
    );
    await expect(cut).rejects.toMatchObject({
      code: 'identity_epoch_unavailable',
      message: 'Bootstrap owner or native custody unavailable',
    });
    expect(cancelledEnrollment).not.toBeNull();
    expect(
      (
        await db.admin.query(
          `SELECT 1 FROM semantic.identity_epoch_bootstrap_row r
        JOIN semantic.identity_epoch_bootstrap_page p USING(partition_no,transaction_id)
        JOIN semantic.identity_epoch_dirty d USING(route,original)
        JOIN semantic.identity_epoch_mapping m USING(route,original)
        WHERE r.route=$1 AND r.original=$2 AND r.closure_enrollment=$3
          AND NOT p.acknowledged AND NOT r.closure_complete
          AND d.revision>r.source_revision AND d.revision>d.captured_revision
          AND m.closure_enrollment=r.closure_enrollment AND m.closure_state='withdrawn'
          AND m.closure_cancelled_successor AND m.closure_ack_transaction IS NULL`,
          [routeOf(a), a, cancelledEnrollment],
        )
      ).rowCount,
    ).toBe(1);
    // Only A is driven here. B's native command is reached by A's retained
    // cancellation; it does not depend on a separate B worker invocation.
    await stepIdentityEpochBootstrap(db.pool, home(a));
    expect(
      (
        await db.admin.query(
          `SELECT closure_successor_ticket FROM semantic.identity_epoch_mapping
      WHERE route=$1 AND original=$2`,
          [routeOf(b), b],
        )
      ).rows,
    ).toEqual([{ closure_successor_ticket: null }]);
    expect((await settle(db, [...ids, replacement], a, 512)).observed).toMatchObject({
      state: 'mapped',
      original: a,
      terminal: replacement,
    });
    expect(
      (await readIdentityMappings(db.pool, [b, terminal])).map((row) => row.state === 'mapped' && row.terminal),
    ).toEqual([terminal, terminal]);
    expect(
      (
        await db.admin.query(
          `SELECT closure_cancelled_successor FROM semantic.identity_epoch_mapping
      WHERE route=$1 AND original=$2`,
          [routeOf(a), a],
        )
      ).rows,
    ).toEqual([{ closure_cancelled_successor: false }]);
  } finally {
    await db.close();
  }
});

test('ACK of h cannot erase a native h+1 committed after the ACK response', async () => {
  const db = await isolatedDeployment();
  try {
    const [a, terminal] = (await seedChain(db, 1)) as [string, string];
    const replacement = await seedLegacyRoot(db, 0x73b0);
    await db.install();
    let changed = false;
    await atBoundary(
      db,
      'ack',
      'after-commit',
      async () => {
        const h = await sourceHead(db, a);
        expect(h.revision).toBe(h.captured_revision);
        await appendEdge(db, a, replacement);
        const next = await sourceHead(db, a);
        expect(BigInt(next.revision)).toBeGreaterThan(BigInt(h.revision));
        expect(BigInt(next.captured_revision)).toBeLessThan(BigInt(next.revision));
        changed = true;
      },
      async () => {
        for (let round = 0; round < 128 && !changed; round++) {
          await stepIdentityEpochBootstrap(db.pool, home(terminal));
          try {
            await stepIdentityEpochBootstrap(db.pool, home(a));
          } catch (error) {
            expect(error).toMatchObject({ code: 'identity_epoch_unavailable' });
          }
        }
      },
      home(a),
      a,
    );
    expect((await readIdentityMappings(db.pool, [a]))[0]?.state).not.toBe('mapped');
    expect((await settle(db, [a, terminal, replacement], a, 256)).observed).toMatchObject({
      state: 'mapped',
      original: a,
      terminal: replacement,
    });
  } finally {
    await db.close();
  }
});

for (const drift of ['node', 'epoch', 'state', 'moved-to', 'delete'] as const) {
  test(`enrolled owner refuses ${drift} drift and ABA while position-only advancement has no dependency work`, async () => {
    const db = await isolatedDeployment();
    try {
      const ids = await seedChain(db, 2);
      const [a, b, terminal] = ids as [string, string, string];
      await db.install();
      expect((await settle(db, ids)).observed).toMatchObject({ state: 'mapped', original: a, terminal });
      const basis = (
        await db.admin.query(
          'SELECT node,epoch,write_state,moved_to,position::text FROM core.partition WHERE partition_no=$1',
          [home(b)],
        )
      ).rows[0]!;
      const sql =
        drift === 'node'
          ? 'UPDATE core.partition SET node=$2 WHERE partition_no=$1'
          : drift === 'epoch'
            ? 'UPDATE core.partition SET epoch=epoch+1 WHERE partition_no=$1'
            : drift === 'state'
              ? "UPDATE core.partition SET write_state='moved',moved_to='missing-test-node' WHERE partition_no=$1"
              : drift === 'moved-to'
                ? 'UPDATE core.partition SET moved_to=$2 WHERE partition_no=$1'
                : 'DELETE FROM core.partition WHERE partition_no=$1';
      await expect(
        db.admin.query(sql, drift === 'node' || drift === 'moved-to' ? [home(b), randomUUID()] : [home(b)]),
      ).rejects.toThrow('identity_epoch_unavailable');
      expect(
        (
          await db.admin.query(
            'SELECT node,epoch,write_state,moved_to,position::text FROM core.partition WHERE partition_no=$1',
            [home(b)],
          )
        ).rows,
      ).toEqual([basis]);
      const head = await sourceHead(db, b);
      await runCommand(db.pool, { maintenance: true, partition: home(b) }, async () => ({
        value: null,
        events: [{ type: IDENTITY_EPOCH_PROGRESS, data: { partition: home(b), generation: '1' } }],
      }));
      expect(await sourceHead(db, b)).toEqual(head);
      expect((await readIdentityMappings(db.pool, [a]))[0]).toMatchObject({ state: 'mapped', terminal });
    } finally {
      await db.close();
    }
  });
}

test('rolled-back capture retains the old edge and never publishes its uncommitted replacement', async () => {
  const db = await isolatedDeployment();
  const writer = createPool(db.url);
  try {
    const ids = await seedChain(db, 2);
    const [a, b, terminal] = ids as [string, string, string];
    const replacement = await seedLegacyRoot(db, 0x73c0);
    await db.install();
    expect((await settle(db, ids)).observed).toMatchObject({ state: 'mapped', terminal });
    const rollback = new Error('test rolls back actual source capture');
    await expect(
      runIdentityTerminalCommand(writer, { maintenance: true, partition: home(b) }, async (tx, { transactionId }) => {
        await admitIdentityTerminalCapture(tx, [b]);
        await tx.query(
          `INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id)
        SELECT $1,$2,max(sequence)+1,$3,$4 FROM semantic.redirect WHERE route=$1 AND subject_id=$2`,
          [routeOf(b), b, replacement, transactionId],
        );
        throw rollback;
      }),
    ).rejects.toThrow(rollback.message);
    const current = (
      await db.admin.query(
        'SELECT target FROM semantic.redirect WHERE route=$1 AND subject_id=$2 ORDER BY sequence DESC LIMIT 1',
        [routeOf(b), b],
      )
    ).rows[0];
    expect(current?.target).toBe(terminal);
    expect((await settle(db, ids, a, 256)).observed).toMatchObject({ state: 'mapped', original: a, terminal });
  } finally {
    await writer.end();
    await db.close();
  }
});

for (const failRelease of [false, true]) {
  test(`partial group acquisition releases earlier claims${failRelease ? ' despite a failed release home' : ''}`, async () => {
    const db = await isolatedDeployment();
    try {
      const pairs: Array<{
        original: Awaited<ReturnType<typeof seedLegacyRoot>>;
        terminal: Awaited<ReturnType<typeof seedLegacyRoot>>;
      }> = [];
      for (let index = 0; index < 3; index++) {
        const original = await seedLegacyRoot(db, 0x7410);
        const terminal = await seedLegacyRoot(db, 0x7420 + index * 16);
        await historicalEdge(db, original, terminal);
        pairs.push({ original, terminal });
      }
      // The production command acquires groups in native UUID order.
      pairs.sort((a, b) => (a.terminal < b.terminal ? -1 : 1));
      const [first, second, third] = pairs as [(typeof pairs)[number], (typeof pairs)[number], (typeof pairs)[number]];
      const ids = pairs.flatMap((pair) => [pair.original, pair.terminal]);
      await db.install();
      for (const pair of pairs)
        expect((await settle(db, ids, pair.original, 256)).observed).toMatchObject({
          state: 'mapped',
          terminal: pair.terminal,
        });
      const acquisitionFailure = new Error('test fails the third native group close');
      const releaseFailure = new Error('test fails one native source release');
      const acquire = () =>
        atBoundary(
          db,
          'close',
          'before',
          async () => {
            throw acquisitionFailure;
          },
          () =>
            runIdentityTerminalCommand(db.pool, { maintenance: true, partition: home(first.original) }, async (tx) => {
              await admitIdentityTerminalCapture(
                tx,
                pairs.map((pair) => pair.original),
              );
              throw new Error('source attempt must not pass partial acquisition');
            }),
          home(third.terminal),
        );
      const operation = failRelease
        ? () =>
            atBoundary(
              db,
              'claim-release',
              'before',
              async () => {
                throw releaseFailure;
              },
              acquire,
              home(first.original),
              first.original,
            )
        : acquire;
      let failure: unknown;
      try {
        await operation();
      } catch (error) {
        failure = error;
      }
      if (failRelease) {
        expect(failure).toBeInstanceOf(IdentityTerminalClaimReleaseError);
        if (!(failure instanceof IdentityTerminalClaimReleaseError)) throw failure;
        expect(failure.code).toBe('identity_epoch_unavailable');
        expect(failure.cause).toBe(acquisitionFailure);
        expect(failure.errors).toEqual([acquisitionFailure, releaseFailure]);
      } else expect(failure).toBe(acquisitionFailure);
      // The second completed group is released even if the first release fails.
      // No scheduler run or synthetic source acknowledgement intervenes here.
      const secondSource = (
        await db.admin.query(
          `SELECT closure_state,closure_claim FROM semantic.identity_epoch_mapping
        WHERE route=$1 AND original=$2`,
          [routeOf(second.original), second.original],
        )
      ).rows[0];
      expect(secondSource).toEqual({ closure_state: 'withdrawn', closure_claim: null });
      expect(
        (
          await db.admin.query(
            `SELECT count(*)::integer n FROM semantic.identity_epoch_original
        WHERE partition_no=$1 AND terminal=$2 AND closure_release_transaction IS NULL`,
            [home(second.terminal), second.terminal],
          )
        ).rows,
      ).toEqual([{ n: 0 }]);
      const firstClaim = (
        await db.admin.query(
          `SELECT closure_claim FROM semantic.identity_epoch_mapping
        WHERE route=$1 AND original=$2`,
          [routeOf(first.original), first.original],
        )
      ).rows[0]?.closure_claim;
      if (failRelease) expect(firstClaim).toEqual(expect.any(String));
      else expect(firstClaim).toBeNull();
      expect(
        (
          await db.admin.query(
            `SELECT closure_state FROM semantic.identity_epoch_group
        WHERE partition_no=$1 AND terminal=$2`,
            [home(third.terminal), third.terminal],
          )
        ).rows,
      ).toEqual([{ closure_state: 'open' }]);
    } finally {
      await db.close();
    }
  });
}
