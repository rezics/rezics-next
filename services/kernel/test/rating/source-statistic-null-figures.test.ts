import { expect, test } from 'bun:test';

test('a valid source statistic without a histogram binds SQL null before execution', async () => {
  await import('reylo/register');
  const { default: upsert } = await import('../../src/rating/source-statistic-upsert.sql');
  const statement = upsert['~standard'].query;
  const values = statement.encode({
    route: 0,
    subject_id: '00000000-0000-4000-8000-000000000001',
    source: 'vndb',
    source_alias: 'vndb_cross_media',
    source_record_id: 'v2002',
    scale_min: 1,
    scale_max: 10,
    figures: null,
    mean: '9.02',
    count: 17136,
    as_of: '2026-10-25',
    licence: 'ODbL-1.0',
    attribution: 'VNDB',
    transaction_id: '00000000-0000-4000-8000-000000000002',
    observation_digest: 'a'.repeat(64),
  });
  expect(values[upsert.params.indexOf('figures')]).toBeNull();
  expect(statement.decode([])).toBeNull();
});
