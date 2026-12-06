import assert from 'node:assert/strict';
import { expect, test } from 'bun:test';
import { SESSION_HEADER } from '@rezics/operations';
import { observeSql, type SqlExecution } from '../content/support/sql-observer.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { attributionFixture, registeredBangumi, source, status } from './support/source-record-attribution.ts';

test('mounted anonymous Detail rechecks the exact imported support before disclosure', async () => {
  const db = await openGrowthDatabase();
  try {
    const fixture = await attributionFixture(db);
    const origin = source();
    const label = 'Native imported term';
    const book = await fixture.create(origin, { labels: { en: label } });
    const plainLabel = 'Native Book without imported support';
    const plain = status(
      await fixture.call('POST', '/v1/subjects', { type: 'schema:Book', labels: { en: plainLabel } }, 'editor'),
      201,
    ).subject;
    await fixture.drain(book.id, plain.id);
    const get = async (id: string, prior?: string) => {
      const response = await fixture.handle(
        new Request('http://kernel.test/v1/subjects/' + id, {
          headers: { 'accept-language': 'zh-Hant,en', ...(prior ? { 'if-none-match': prior } : {}) },
        }),
      );
      const raw = await response.text();
      return {
        status: response.status,
        policy: response.headers.get('cache-control'),
        etag: response.headers.get('etag'),
        token: response.headers.get(SESSION_HEADER),
        retryAfter: response.headers.get('retry-after'),
        body: JSON.parse(raw),
        raw,
      };
    };
    const sameEnvelope = (value: Awaited<ReturnType<typeof get>>, etag: string) => {
      expect(value.status, JSON.stringify(value.body)).toBe(200);
      expect(value.policy).toBe('no-cache');
      expect(value.etag).toBe(etag);
      expect(value.token).toBeTruthy();
    };
    const holder = await fixture.nativeSnapshot(book.id);
    const record = registeredBangumi(origin.external_id);
    const observed = observeSql(fixture.pool);
    const traced = async (id: string, prior?: string) => {
      const start = observed.records.length;
      const detail = await get(id, prior);
      return { ...detail, sql: observed.records.slice(start) };
    };
    const fenceReads = (sql: readonly SqlExecution[]) =>
      sql.filter(({ statement }) => statement.includes('FROM content.source_fences AS stored'));
    const takeDown = async (externalId: string) =>
      status(
        await fixture.call('POST', '/v1/sourceFences:takedown', {
          source: origin.source,
          externalId,
          fieldGroup: origin.field_group,
          reason: 'Withdraw exact imported support',
        }),
        200,
      );
    try {
      const untouched = await traced(plain.id);
      expect(untouched.status).toBe(200);
      expect(untouched.body.subject.labels).toEqual({ en: plainLabel });
      expect(fenceReads(untouched.sql)).toHaveLength(0);

      const missing = await traced(book.id);
      assert(missing.etag);
      sameEnvelope(missing, missing.etag);
      expect(missing.body.subject.labels).toEqual({ en: label });
      expect(missing.body.summary.label).toEqual({ language: 'en', value: label });
      expect(missing.body.subject.sourceRecords).toEqual([]);
      expect(missing.body.subject.statements).toEqual({});
      expect(missing.body.related).toEqual({});
      expect(fenceReads(missing.sql)).toHaveLength(2);

      status(await fixture.metadata(origin, record), 201);
      const present = await traced(book.id, missing.etag);
      sameEnvelope(present, missing.etag);
      expect(present.body.subject.sourceRecords).toEqual([record]);
      expect(present.raw).not.toBe(missing.raw);
      expect(await fixture.nativeSnapshot(book.id)).toEqual(holder);
      const metadata = present.sql.find(({ statement }) => statement.includes('FROM semantic.source_record'));
      assert(metadata);
      const checks = fenceReads(present.sql);
      expect(checks).toHaveLength(2);
      expect(checks[1]!.parameters).toEqual(checks[0]!.parameters);
      const finalBegin = present.sql.findLastIndex(({ statement }) =>
        statement.startsWith('BEGIN ISOLATION LEVEL REPEATABLE READ'),
      );
      expect(finalBegin).toBeGreaterThan(present.sql.indexOf(metadata));
      expect(present.sql.indexOf(checks[1]!)).toBeGreaterThan(finalBegin);
      const finalSql = present.sql.slice(finalBegin);
      const holderChecks = finalSql.filter(({ statement }) =>
        statement.includes('SELECT subject.visibility, subject.security_revision::text'),
      );
      expect(holderChecks).toHaveLength(1);
      expect(holderChecks[0]!.parameters).toContain(book.id);
      expect(
        finalSql.filter(({ statement }) => statement.includes('FROM core.partition\nWHERE partition_no = ANY')),
      ).toHaveLength(1);
      expect(finalSql.filter(({ statement }) => statement === 'COMMIT')).toHaveLength(1);

      await takeDown(source().external_id);
      const stable = await get(book.id, missing.etag);
      sameEnvelope(stable, missing.etag);
      expect(stable.raw).toBe(present.raw);

      const pause = observed.hold({ statement: metadata.statement }, 'after');
      const pending = get(book.id, missing.etag);
      try {
        await Promise.race([
          pause.entered,
          pending.then((value) => {
            throw new Error('Mounted Detail returned before its native Source metadata hold: ' + value.status);
          }),
        ]);
        await takeDown(origin.external_id);
      } finally {
        pause.release();
      }
      const held = await pending;
      expect(held.status, held.raw).toBe(503);
      expect(held.body).toMatchObject({ code: 'semantic_not_ready', retryable: true });
      expect(held.policy).toBe('private, no-store');
      expect(held.retryAfter).toBe('1');
      expect(held.token).toBeNull();
      expect(held.etag).toBeNull();
      expect(held.raw).not.toContain(label);
      expect(held.raw).not.toContain(record.url);
      const withdrawn = await traced(book.id, missing.etag);
      sameEnvelope(withdrawn, missing.etag);
      expect(withdrawn.body.subject.labels).toEqual({});
      expect(withdrawn.body.subject.sourceRecords).toEqual([]);
      expect(withdrawn.body.summary.label).toBeNull();
      expect(withdrawn.raw).not.toContain(label);
      expect(withdrawn.raw).not.toContain(record.url);
      expect(fenceReads(withdrawn.sql)).toHaveLength(1);
      expect(await fixture.nativeSnapshot(book.id)).toEqual(holder);
    } finally {
      await observed.close();
    }
  } finally {
    await db.close();
  }
}, 90_000);
