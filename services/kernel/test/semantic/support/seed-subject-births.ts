import pg from 'pg';
import { placement, type Population, type SeedRange, type SeedTarget } from '../../support/growth.ts';

/** Install the fixture's own revision, mapping and gate with each scored holder.
 * Additional revisions on existing Subjects are historical load, not new identities. */
export async function seedSubjectBirths(
  { admin }: SeedTarget,
  population: Population,
  range: SeedRange,
): Promise<void> {
  if (!population.rows || population.write) throw new Error('Expected a native Subject population');
  const tables = [
    'semantic.subject',
    'semantic.revision',
    'semantic.fact',
    'semantic.candidate',
    'semantic.outbound_link',
    'semantic.inbound_link',
    'semantic.outbound_link_count',
  ];
  for (let from = range.from; from < range.to; from += 128) {
    const batch = Array.from({ length: Math.min(128, range.to - from) }, (_, i) =>
      population.rows!(placement(population, from + i)),
    );
    if (batch.some((row) => Object.keys(row).some((table) => !tables.includes(table))))
      throw new Error('Unknown native Subject fixture table');
    const births = batch.flatMap((row) => row['semantic.subject'] ?? []);
    if (!births.length) throw new Error('Missing scored Subjects');
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      for (const table of tables) {
        const rows = batch.flatMap((row) => row[table] ?? []);
        if (!rows.length) continue;
        const names = Object.keys(rows[0]!).sort();
        if (rows.some((row) => Object.keys(row).sort().join() !== names.join()))
          throw new Error(`Mismatched ${table} native fixture column sets`);
        const columns = names.map((name) => pg.escapeIdentifier(name)).join(',');
        await client.query(
          `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
          [JSON.stringify(rows)],
        );
        if (table === 'semantic.revision') {
          const initialized = await client.query(
            `SELECT b.subject_id FROM jsonb_populate_recordset(NULL::semantic.subject,$1::jsonb) b
              CROSS JOIN LATERAL semantic.initialize_identity_birth(b.route,b.subject_id) birth
              WHERE birth.status='created' AND birth.source_transaction=b.recorded_transaction_id`,
            [JSON.stringify(births)],
          );
          if (initialized.rowCount !== births.length) throw new Error('Incomplete Subject identity creation');
        }
      }
      await client.query('COMMIT');
    } catch (cause) {
      await client.query('ROLLBACK');
      throw cause;
    } finally {
      client.release();
    }
  }
  await population.finish?.(admin, range);
}
