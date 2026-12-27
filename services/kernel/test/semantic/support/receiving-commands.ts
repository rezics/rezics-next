import { expect } from 'bun:test';
import { runCommand } from '../../../src/command/command.ts';
import { newId } from '../../../src/route/route.ts';
import { LINKS_CHANGED } from '../../../src/semantic/events.ts';
import { linkProjection } from '../../../src/semantic/links.ts';
import type { GrowthDatabase } from '../../support/growth.ts';

/** Populate the provenance, Source-commit and write-basis ledgers through the
 * same receiver as the measured changes. Each lane has its own pair of homes,
 * separate from the measured links and their checkpoints. */
export async function seedReceivingCommands({
  db,
  route,
  person,
}: {
  db: GrowthDatabase;
  route: number;
  person: (route: number) => Promise<string>;
}) {
  const ledger = async () =>
    (
      await db.admin.query(
        `SELECT (SELECT count(*)::integer FROM semantic.erasure_source_commit) AS commits,
            (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
            (SELECT count(*)::integer FROM semantic.erasure_provenance) AS provenance`,
      )
    ).rows[0] as { commits: number; bases: number; provenance: number };
  const before = await ledger();
  const started = performance.now();
  const usage = process.cpuUsage();
  const lanes = 4;
  const perLane = 256;
  const seeded = await Promise.allSettled(
    Array.from({ length: lanes }, async (_, lane) => {
      const source = route + 16 * (100 + 2 * lane);
      const partition = source >>> 4;
      const target = await person(source + 16);
      const projection = linkProjection(db.pool);
      for (let i = 0; i < perLane; i++) {
        const subject = newId(source);
        const changes = [
          {
            target,
            statement: newId(source),
            property: 'schema:author',
            present: true,
            source_type: 'schema:Book',
            order_key: '1',
          },
        ];
        await runCommand(db.pool, { maintenance: true, partition }, async () => ({
          value: null,
          events: [{ type: LINKS_CHANGED, subject, data: { subject, revision: 1, security_revision: 0, changes } }],
        }));
        const result = await projection.run(partition);
        if (result.status !== 'read' || result.envelopes !== 1)
          throw new Error('Missing independent receiving command');
      }
    }),
  );
  for (const result of seeded) if (result.status === 'rejected') throw result.reason;
  const after = await ledger();
  const cpu = process.cpuUsage(usage);
  const changes = lanes * perLane;
  console.info(
    'character-ledger ' +
      JSON.stringify({
        before,
        after,
        changes,
        elapsedMs: performance.now() - started,
        appCpuMs: (cpu.user + cpu.system) / 1000,
      }),
  );
  for (const key of ['commits', 'bases', 'provenance'] as const)
    expect(after[key] - before[key]).toBeGreaterThanOrEqual(changes);
}
