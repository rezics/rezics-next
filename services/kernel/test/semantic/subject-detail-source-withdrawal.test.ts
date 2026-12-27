import assert from 'node:assert/strict';
import { expect, spyOn, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { SESSION_HEADER } from '@rezics/operations';
import type { PoolClient } from 'pg';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import readActiveFences from '../../src/content/read-active-source-fence-keys.sql';
import readImportedField from '../../src/content/read-imported-field.sql';
import { Admission } from '../../src/http/admission.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import readSubjectStatement from '../../src/semantic/read-subject.sql';
import readSubjectIdentity from '../../src/semantic/read-subject-identity.sql';
import readSupportRevision from '../../src/semantic/subject-read-hidden.sql';
import { observeSql, type SqlExecution } from '../content/support/sql-observer.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import {
  attributionFixture,
  cited,
  registeredBangumi,
  routeKey,
  source,
  status,
} from './support/source-record-attribution.ts';

const supportReads = (sql: readonly SqlExecution[]) =>
  sql.filter(({ statement }) => statement === readSupportRevision['~standard'].query.text);

test('mounted anonymous Detail rechecks the exact imported support before disclosure', async () => {
  const db = await openGrowthDatabase();
  try {
    const fixture = await attributionFixture(db);
    const origin = source();
    const label = 'Native imported term';
    const aliases = Array.from({ length: 8 }, (_, index) => `Licensed alias ${index + 1}`);
    const book = await fixture.create(origin, { labels: { en: label }, aliases: { en: aliases } });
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
    const termRows = await readSubjectStatement.run(fixture.pool, {
      route: routeOf(book.id)!,
      subject_id: book.id,
      probe_global_properties: true,
      public_detail: true,
      include_term_sources: true,
    });
    assert(Array.isArray(termRows));
    expect(termRows.filter((row) => row.kind === 'alias')).toHaveLength(aliases.length);
    expect(termRows.flatMap(({ fact_source }) => (fact_source ? [fact_source] : []))).toEqual([origin, origin]);
    const observed = observeSql(fixture.pool);
    const leases: { connectionId: number; boundary: number }[] = [];
    const onAcquire = (client: PoolClient) =>
      leases.push({
        connectionId: (client as PoolClient & { processID: number }).processID,
        boundary: observed.records.length,
      });
    fixture.pool.on('acquire', onAcquire);
    const traced = async (id: string, prior?: string) => {
      const start = observed.records.length;
      const checkout = leases.length;
      const detail = await get(id, prior);
      return {
        ...detail,
        sql: observed.records.slice(start),
        leases: leases
          .slice(checkout)
          .map(({ connectionId, boundary }) => ({ connectionId, boundary: boundary - start })),
      };
    };
    const fenceReads = (sql: readonly SqlExecution[]) =>
      sql.filter(({ statement }) => statement.includes('FROM content.source_fences AS stored'));
    const activeFenceReads = (sql: readonly SqlExecution[]) =>
      sql.filter(({ statement }) => statement === readActiveFences.sql);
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

      const admissions = spyOn(Admission.prototype, 'run');
      const missing = await traced(book.id).finally(() => {
        try {
          expect(admissions.mock.calls.filter(([lane]) => lane === 'normal')).toHaveLength(1);
        } finally {
          admissions.mockRestore();
        }
      });
      assert(missing.etag);
      sameEnvelope(missing, missing.etag);
      expect(missing.body.subject.labels).toEqual({ en: label });
      expect(missing.body.subject.aliases).toEqual({ en: aliases });
      expect(supportReads(missing.sql)).toHaveLength(0);
      expect(missing.body.summary.label).toEqual({ language: 'en', value: label });
      expect(missing.body.subject.sourceRecords).toEqual([]);
      expect(missing.body.subject.statements).toEqual({});
      expect(missing.body.related).toEqual({});
      expect(fenceReads(missing.sql)).toHaveLength(2);
      expect(activeFenceReads(missing.sql)).toHaveLength(1);

      status(await fixture.metadata(origin, record), 201);
      const present = await traced(book.id, missing.etag!);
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
      const metadataIndex = present.sql.indexOf(metadata);
      expect(finalBegin).toBeGreaterThan(metadataIndex);
      expect(present.sql.indexOf(checks[1]!)).toBeGreaterThan(finalBegin);
      expect(checks[1]!.connectionId).toBe(metadata.connectionId);
      expect(present.sql.slice(metadataIndex + 1, finalBegin)).toEqual([
        expect.objectContaining({ statement: 'COMMIT', connectionId: metadata.connectionId }),
      ]);
      expect(
        present.leases.filter(
          ({ connectionId, boundary }) =>
            connectionId === metadata.connectionId && boundary > metadataIndex && boundary <= finalBegin,
        ),
      ).toEqual([]);
      const finalSql = present.sql.slice(finalBegin);
      const holderChecks = finalSql.filter(({ statement }) =>
        statement.includes('SELECT subject.visibility, subject.security_revision::text'),
      );
      expect(holderChecks).toHaveLength(1);
      expect(holderChecks[0]!.parameters).toContain(book.id);
      expect(activeFenceReads(finalSql)).toEqual([checks[1]!]);
      expect(
        finalSql.filter(({ statement }) => statement.includes('FROM core.partition\nWHERE partition_no = ANY')),
      ).toHaveLength(0);
      expect(finalSql.filter(({ statement }) => statement === 'COMMIT')).toHaveLength(1);

      await takeDown(source().external_id);
      const stable = await get(book.id, missing.etag);
      sameEnvelope(stable, missing.etag);
      expect(stable.raw).toBe(present.raw);

      const duringMetadata = async (change: () => Promise<unknown>) => {
        const pause = observed.hold({ statement: metadata.statement }, 'after');
        const pending = traced(book.id, missing.etag!);
        try {
          await Promise.race([
            pause.entered,
            pending.then((value) => {
              throw new Error('Mounted Detail returned before its native Source metadata hold: ' + value.status);
            }),
          ]);
          await change();
        } finally {
          pause.release();
        }
        return pending;
      };
      const home = partitionOf(tupleRoute(routeKey, origin.source, origin.external_id));
      try {
        const moved = await duringMetadata(() =>
          db.admin.query("UPDATE core.partition SET write_state='moved', moved_to='next' WHERE partition_no=$1", [
            home,
          ]),
        );
        expect(moved.status, moved.raw).toBe(503);
        expect(moved.body).toMatchObject({ code: 'semantic_not_ready', retryable: true });
        expect(activeFenceReads(moved.sql)).toHaveLength(1);
      } finally {
        await db.admin.query("UPDATE core.partition SET write_state='active', moved_to=NULL WHERE partition_no=$1", [
          home,
        ]);
      }

      const held = await duringMetadata(() => takeDown(origin.external_id));
      expect(held.status, held.raw).toBe(503);
      expect(held.body).toMatchObject({ code: 'semantic_not_ready', retryable: true });
      expect(held.policy).toBe('private, no-store');
      expect(held.retryAfter).toBe('1');
      expect(held.token).toBeNull();
      expect(held.etag).toBeNull();
      expect(held.raw).not.toContain(label);
      expect(held.raw).not.toContain(record.url);
      expect(activeFenceReads(held.sql)).toHaveLength(1);
      const withdrawn = await traced(book.id, missing.etag!);
      sameEnvelope(withdrawn, missing.etag);
      expect(withdrawn.body.subject.labels).toEqual({});
      expect(withdrawn.body.subject.sourceRecords).toEqual([]);
      expect(withdrawn.body.summary.label).toBeNull();
      expect(withdrawn.raw).not.toContain(label);
      expect(withdrawn.raw).not.toContain(record.url);
      expect(fenceReads(withdrawn.sql)).toHaveLength(1);
      expect(supportReads(withdrawn.sql)).toHaveLength(0);
      expect(withdrawn.body.subject.aliases).toEqual({});
      expect(await fixture.nativeSnapshot(book.id)).toEqual(holder);
    } finally {
      fixture.pool.off('acquire', onAcquire);
      await observed.close();
    }
  } finally {
    await db.close();
  }
}, 90_000);

test('signed Global Detail closes imported support after metadata and independent synopsis reads', async () => {
  const db = await openGrowthDatabase();
  try {
    const f = await attributionFixture(db);
    const terms = source();
    const label = 'Withdrawn signed title';
    const book = await f.create(terms, { labels: { en: label } });
    const record = await f.filled(terms);
    const date = source();
    const property = 'schema:datePublished';
    const time = '+2000-00-00T00:00:00Z';
    const candidate = await f.propose(
      book.id,
      date,
      cited(property, { time, precision: 9, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' }),
    );
    await f.select(book.id, candidate, property);
    const synopsis = await f.propose(
      book.id,
      { ...source(), field_group: 'summary' },
      cited('schema:abstract', { language: 'en', document: fromPlainText('Independent synopsis') }),
      { license: 'CC0-1.0', obligations: [], attribution: 'Summary author' },
    );
    await f.select(book.id, synopsis, 'schema:abstract');
    const local = status(
      await f.call('POST', '/v1/subjects', { type: 'schema:Book', labels: { en: 'Local title' } }, 'editor'),
      201,
    ).subject;
    for (const id of [book.id, local.id])
      await f.real.grant({ route: routeOf(id)!, id }, 'ordinary', 'subject:read');
    await f.drain(book.id, local.id);
    const path = `/v1/subjects/${book.id}`;
    const get = async (url: string) => status(await f.call('GET', url, undefined, 'ordinary'), 200);
    const observed = observeSql(f.pool);
    try {
      const direct = await get(`/v1/subjects/${local.id}`);
      expect(direct.summary.label.value).toBe('Local title');
      const identity = readSubjectIdentity['~standard'].query.text;
      expect(observed.records.filter(({ statement }) => statement === identity)).toHaveLength(1);
      expect(observed.records.some(({ statement }) => statement.includes('FROM semantic.source_record'))).toBe(false);
      expect(observed.records.some(({ statement }) => statement.includes('FROM content.source_fences'))).toBe(false);

      const initial = await get(path);
      expect(initial.summary.label.value).toBe(label);
      expect(initial.subject.sourceRecords).toEqual([record]);
      expect(initial.subject.statements[property][0].id).toBe(candidate);
      const metadata = observed.records.find(({ statement }) => statement.includes('FROM semantic.source_record'));
      assert(metadata);
      async function withdrawDuring(url: string, statement: string, origin: typeof terms) {
        const bearer = await f.real.refreshBearer('ordinary');
        const hold = observed.hold({ statement }, 'after');
        const pending = f.handle(
          new Request(`http://kernel.test${url}`, { headers: { authorization: `Bearer ${bearer}` } }),
        );
        try {
          await Promise.race([
            hold.entered,
            pending.then(() => {
              throw new Error('Signed Detail skipped the requested disclosure boundary');
            }),
          ]);
          status(
            await f.call('POST', '/v1/sourceFences:takedown', {
              source: origin.source,
              externalId: origin.external_id,
              fieldGroup: origin.field_group,
              reason: 'Withdraw one displayed contribution',
            }),
            200,
          );
        } finally {
          hold.release();
        }
        const response = await pending;
        expect(response.status).toBe(503);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(response.headers.get('retry-after')).toBe('1');
        expect(response.headers.get('etag')).toBeNull();
        expect(response.headers.get(SESSION_HEADER)).toBeNull();
        const text = await response.text();
        expect(JSON.parse(text)).toMatchObject({ code: 'semantic_not_ready', retryable: true });
        for (const value of [label, record.url, candidate, time]) expect(text).not.toContain(value);
      }

      await withdrawDuring(path, metadata.statement, terms);
      const fresh = await get(path);
      expect(fresh.subject.labels).toEqual({});
      expect(fresh.summary.label).toBeNull();
      expect(fresh.subject.sourceRecords).toEqual([]);
      expect(fresh.subject.statements[property][0].id).toBe(candidate);

      // Neither remaining tuple has a metadata row. Content verifies only the independent synopsis.
      const input = {
        statement: synopsis,
        ...fresh.subject.statements['schema:abstract'][0].value.content,
        context: GLOBAL_CONTEXT,
        release: fresh.subject.release,
      };
      const exact = `${path}?${new URLSearchParams({ selectedSynopsis: JSON.stringify(input) })}`;
      expect((await get(exact)).selectedSynopsis.kind).toBe('matched');
      await withdrawDuring(exact, readImportedField['~standard'].query.text, date);
      const final = await get(exact);
      expect(final.selectedSynopsis.kind).toBe('matched');
      expect(final.subject.revision).toBe(initial.subject.revision);
      expect(final.subject.statements[property] ?? []).toEqual([]);
      expect(final.subject.sourceRecords).toEqual([]);
    } finally {
      await observed.close();
    }
  } finally {
    await db.close();
  }
}, 90_000);

test('mounted Detail loads only the uncovered statement revision alongside its observed term support', async () => {
  const db = await openGrowthDatabase();
  try {
    const fixture = await attributionFixture(db);
    const terms = source();
    const statement = source();
    const book = await fixture.create(terms, { labels: { en: 'Original term with separate support' } });
    const termRecord = await fixture.filled(terms);
    const statementRecord = await fixture.filled(statement);
    const content = { language: 'en', text: 'Selected name with separate support' };
    const candidate = await fixture.propose(book.id, statement, cited('schema:name', content));
    await fixture.select(book.id, candidate, 'schema:name');
    await fixture.drain(book.id);
    const before = await fixture.nativeSnapshot(book.id);
    const supportedRevision = before.revisions.find(({ source }) => source?.external_id === statement.external_id);
    assert(supportedRevision);

    const observed = observeSql(fixture.pool);
    try {
      const initial = await fixture.read(book.id);
      expect(initial.labels).toEqual({ en: 'Original term with separate support' });
      expect(initial.statements['schema:name'][0].value.content).toEqual(content);
      expect(initial.sourceRecords).toHaveLength(2);
      expect(initial.sourceRecords).toEqual(expect.arrayContaining([termRecord, statementRecord]));
      const lookups = supportReads(observed.records);
      expect(lookups).toHaveLength(1);
      const revisionParameter = readSupportRevision.params.indexOf('revisions');
      const expected = readSupportRevision['~standard'].query.encode({
        route: routeOf(book.id)!,
        subject_id: book.id,
        revisions: [supportedRevision.revision],
      });
      expect(lookups[0]!.parameters[revisionParameter]).toBe(expected[revisionParameter]);

      status(
        await fixture.call('POST', '/v1/sourceFences:takedown', {
          source: terms.source,
          externalId: terms.external_id,
          fieldGroup: terms.field_group,
          reason: 'Withdraw the term support only',
        }),
        200,
      );
      const withdrawn = await fixture.read(book.id);
      expect(withdrawn.labels).toEqual({});
      expect(withdrawn.statements['schema:name'][0].value.content).toEqual(content);
      expect(withdrawn.sourceRecords).toEqual([statementRecord]);
      expect(await fixture.nativeSnapshot(book.id)).toEqual(before);
    } finally {
      await observed.close();
    }
  } finally {
    await db.close();
  }
}, 90_000);
