import { expect, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { PoolClient, QueryConfig } from 'pg';
import permissionRead from '../../src/access/permission-check.sql';
import anonymousPermissionRead from '../../src/access/permission-check-anonymous.sql';
import summaryRead from '../../src/semantic/summaries-read.sql';
import relatedStates from '../../src/semantic/read-subject-related-states.sql';
import partitionBatch from '../../src/partition/read-batch.sql';
import { readSubjectSummaryObservation } from '../../src/semantic/summaries.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createSharedSummaryCoverFixture } from './support/shared-summary-cover-fixture.ts';

test('A default mounted summary batch spanning logical partitions uses one real physical database snapshot for representative facts labels resource authorization media and tuple fences while withheld identities remain null', async () => {
  // Reuse the native import/Auth/media fixture, including its registered re-encoder.
  // The read below mounts createKernel's own summary producer and native Access.
  const f = await createSharedSummaryCoverFixture();
  try {
    const { database, identity } = f.runtime;
    const homes = new Set<number>();
    let sourceSequence = 0;
    const source = () => {
      for (let probe = 0; probe < 64; probe++) {
        const value = f.source(`snapshot-${sourceSequence++}`);
        const home = partitionOf(tupleRoute(identity.routeKey, value.source, value.external_id));
        if (homes.has(home)) continue;
        homes.add(home);
        return value;
      }
      throw new Error('Could not allocate distinct native fixture homes');
    };
    const work = await f.create('schema:Book', { en: 'Before work', ja: 'Before work' }, source());
    const edition = await f.create('bf:Instance', { en: 'Before edition', ja: 'Before edition' }, source());
    const neighbour = await f.create('schema:Book', { en: 'Before neighbour', ja: 'Before neighbour' }, source());
    const hidden = await f.create('schema:Book', { en: 'Hidden title', ja: 'Hidden title' }, source());
    const coverSource = { ...source(), field_group: 'cover' as const };
    const media = await f.importCover(edition.id, coverSource);
    await f.adopt(edition.id, 'schema:image', media, coverSource);
    await f.adopt(work.id, 'rezics:representativeEdition', edition.id, work.source);
    await f.adopt(work.id, 'rezics:sameSetting', neighbour.id, work.source);
    await f.adopt(work.id, 'rezics:sameSetting', hidden.id, work.source);
    await f.converge([work.id, edition.id, neighbour.id, hidden.id]);
    await f.pauseProjection();
    await database.admin.query(
      "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(hidden.id), hidden.id],
    );
    const missing = newId(routeOf(hidden.id)!);
    const before = await f.shared([work.id, neighbour.id, hidden.id, missing]);
    expect(before.get(work.id)?.cover?.media).toBe(media);
    expect(before.get(hidden.id)).toBeNull();
    expect(before.get(missing)).toBeNull();
    expect(partitionOf(routeOf(work.id)!)).not.toBe(partitionOf(routeOf(neighbour.id)!));
    expect(partitionOf(routeOf(work.id)!)).not.toBe(partitionOf(routeOf(edition.id)!));
    const summaryIds = [work.id, neighbour.id, edition.id];
    const observation = await readSubjectSummaryObservation(
      {
        pool: f.readerPool,
        access: identity.access,
        actor: { kind: 'anonymous' },
        routeKey: identity.routeKey,
        deadline: Date.now() + 30_000,
      },
      [work.id, neighbour.id, hidden.id, missing],
    );
    const currentSql = observeSql(f.readerPool);
    try {
      expect(await observation.current()).toBe(true);
      const decisions = currentSql.records.filter(({ statement }) => statement === relatedStates.sql);
      expect(decisions).toHaveLength(1);
      const checked = String(decisions[0]!.parameters[relatedStates.params.indexOf('subject_ids')]);
      for (const id of summaryIds) expect(checked).toContain(id);
      for (const id of [hidden.id, missing]) expect(checked).not.toContain(id);
    } finally {
      await currentSql.close();
    }

    const kernel = createKernel({
      pool: database.pool,
      routeKey: identity.routeKey,
      tokens: identity.tokenKeys,
      requestDeadlineMs: 30_000,
    });
    type Kind = 'summary' | 'authorization' | 'media' | 'fence';
    type Transaction = { checkout: number; end?: string };
    type Sample = {
      kind: Kind;
      checkout: number;
      transaction: Transaction | undefined;
      backend: number;
      snapshot: string;
      isolation: string;
      readonly: string;
      resources: string[];
    };
    const scope = new AsyncLocalStorage<boolean>();
    const samples: Sample[] = [];
    const transactions: Transaction[] = [];
    const installed = new Map<PoolClient, PoolClient['query']>();
    let checkout = 0;
    const acquisitions = new WeakMap<PoolClient, number>();
    let wrote = false;
    const kindOf = (sql: string): Kind | undefined => {
      if (sql === summaryRead.sql || sql === summaryRead['~standard'].query.text) return 'summary';
      if (
        [permissionRead, anonymousPermissionRead].some(
          (query) => sql === query.sql || sql === query['~standard'].query.text,
        )
      )
        return 'authorization';
      if (sql.includes('FROM content.media AS candidate')) return 'media';
      if (sql.includes('FROM content.source_fences AS stored')) return 'fence';
      return undefined;
    };
    // The writer commits after the first summary's representative slots and labels, before
    // the remaining resource authorization, edition, media and tuple reads. It never holds
    // or borrows the reader's client, and cannot serialize behind that read.
    const write = async () => {
      const client = await database.admin.connect();
      try {
        await client.query('BEGIN');
        for (const id of [work.id, neighbour.id]) {
          await client.query(
            `INSERT INTO semantic.fact(route,subject_id,slot_id,log_seq,operation,kind,language,body,recorded_transaction_id)
             SELECT route,subject_id,slot_id,log_seq+1,'assert',kind,language,to_jsonb('After writer'::text),recorded_transaction_id
             FROM semantic.current_term_fact WHERE route=$1 AND subject_id=$2 AND kind='label' AND language='en'
             ORDER BY log_seq DESC LIMIT 1`,
            [routeOf(id), id],
          );
        }
        await client.query(
          "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
          [routeOf(neighbour.id), neighbour.id],
        );
        await client.query(
          "UPDATE content.media SET average_color='#123456',security_revision=security_revision+1 WHERE route=$1 AND media_id=$2",
          [routeOf(media), media],
        );
        await client.query(
          `INSERT INTO content.source_fences(route,source,external_id,field_group,taken_down,security_revision,taken_down_at,takedown_id)
           VALUES($1,$2,$3,'cover',true,1,clock_timestamp(),$4)`,
          [
            tupleRoute(identity.routeKey, coverSource.source, coverSource.external_id),
            coverSource.source,
            coverSource.external_id,
            randomUUID(),
          ],
        );
        await client.query('COMMIT');
        wrote = true;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    };
    const acquire = (client: PoolClient) => {
      acquisitions.set(client, ++checkout);
      if (installed.has(client)) return;
      const query = client.query.bind(client);
      installed.set(client, client.query);
      let transaction: Transaction | undefined;
      // Instrument native dispatch only; every result and permission decision is
      // produced by the installed code and PostgreSQL, never by this observer.
      client.query = ((...args: Parameters<PoolClient['query']>) => {
        const input = args[0] as string | QueryConfig;
        const sql = typeof input === 'string' ? input : input.text;
        const values = typeof input === 'string' ? args[1] : input.values;
        if (!scope.getStore() || args.some((arg) => typeof arg === 'function')) return query(...args);
        return (async () => {
          if (sql.startsWith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')) {
            transaction = { checkout: acquisitions.get(client)! };
            transactions.push(transaction);
          }
          const kind = kindOf(sql);
          if (kind) {
            const observed = await query<{ backend: number; snapshot: string; isolation: string; readonly: string }>(
              `SELECT pg_backend_pid() AS backend,pg_current_snapshot()::text AS snapshot,
                      current_setting('transaction_isolation') AS isolation,current_setting('transaction_read_only') AS readonly`,
            );
            const formula =
              sql === anonymousPermissionRead.sql || sql === anonymousPermissionRead['~standard'].query.text
                ? anonymousPermissionRead
                : permissionRead;
            const resourceIds = String(values?.[formula.params.indexOf('resource_ids')]);
            samples.push({
              kind,
              transaction,
              checkout: acquisitions.get(client)!,
              ...observed.rows[0]!,
              resources: kind === 'authorization' ? summaryIds.filter((id) => resourceIds.includes(id)) : [],
            });
          }
          const result = await query(...args);
          const planned = transactions.some(
            (tx) =>
              tx.end === 'ROLLBACK' && samples.some((sample) => sample.transaction === tx && sample.kind === 'summary'),
          );
          if (kind === 'summary' && planned && !wrote) await write();
          if (sql === 'COMMIT' || sql === 'ROLLBACK') {
            if (transaction) transaction.end = sql;
            transaction = undefined;
          }
          return result;
        })();
      }) as PoolClient['query'];
    };
    database.pool.on('acquire', acquire);
    try {
      const path = `/v1/subjects/${work.id}/graph?${new URLSearchParams({ property: 'rezics:sameSetting', direction: 'out', depth: '1' })}`;
      const response = await scope.run(true, () => kernel.handle(new Request(`https://kernel.test${path}`)));
      const body = await response.json();
      expect({ status: response.status, ...(response.status === 200 ? {} : { body }) }).toEqual({ status: 200 });
      expect(wrote).toBe(true);
      expect(body.nodes.find((node: { id: string }) => node.id === work.id)?.summary).toEqual(before.get(work.id));
      expect(body.nodes.find((node: { id: string }) => node.id === neighbour.id)?.summary).toEqual(
        before.get(neighbour.id),
      );
      expect(body.nodes.some((node: { id: string }) => node.id === hidden.id)).toBe(false);
      const complete = transactions.filter((tx) =>
        ['summary', 'fence'].every((kind) =>
          samples.some((sample) => sample.transaction === tx && sample.kind === kind),
        ),
      );
      expect(complete).toHaveLength(1);
      const final = complete[0]!;
      expect(final.end).toBe('COMMIT');
      const finalSamples = samples.filter((sample) => sample.transaction === final);
      expect(new Set(finalSamples.map((sample) => sample.kind))).toEqual(
        new Set(['summary', 'authorization', 'media', 'fence']),
      );
      // One bounded projection across original homes and one for the discovered edition.
      expect(finalSamples.filter((sample) => sample.kind === 'summary')).toHaveLength(2);
      expect(new Set(finalSamples.map((sample) => sample.checkout))).toEqual(new Set([final.checkout]));
      expect(new Set(finalSamples.map((sample) => sample.backend)).size).toBe(1);
      expect(new Set(finalSamples.map((sample) => sample.snapshot)).size).toBe(1);
      const checked = new Set(
        finalSamples.filter((sample) => sample.kind === 'authorization').flatMap((s) => s.resources),
      );
      for (const id of summaryIds) expect(checked.has(id)).toBe(true);
      for (const sample of finalSamples) {
        expect(sample.isolation).toBe('repeatable read');
        expect(sample.readonly).toBe('on');
      }
      expect(
        samples.filter((sample) => sample.kind !== 'authorization').every((sample) => sample.transaction !== undefined),
      ).toBe(true);
    } finally {
      database.pool.off('acquire', acquire);
      for (const [client, query] of installed) client.query = query;
    }
    const after = await f.shared([work.id, neighbour.id, hidden.id, missing]);
    expect(await observation.current()).toBe(false);
    expect(after.get(work.id)?.label?.value).toBe('After writer');
    expect(after.get(work.id)?.cover).toBeNull();
    expect(after.get(neighbour.id)).toBeNull();
    expect(after.get(hidden.id)).toBeNull();
    expect(after.get(missing)).toBeNull();

    const sql = observeSql(f.readerPool);
    try {
      const absent = await readSubjectSummaryObservation(
        {
          pool: f.readerPool,
          access: identity.access,
          actor: { kind: 'anonymous' },
          routeKey: identity.routeKey,
          deadline: Date.now() + 30_000,
        },
        [missing],
      );
      expect(absent.summaries.get(missing)).toBeNull();
      expect(new Set(absent.components.map(({ partition }) => partition))).toEqual(
        new Set([0, partitionOf(routeOf(missing)!)]),
      );
      expect(await absent.current()).toBe(true);
      expect(
        sql.records.filter(
          ({ statement }) => statement === partitionBatch.sql || statement === partitionBatch['~standard'].query.text,
        ),
      ).toHaveLength(2);
    } finally {
      await sql.close();
    }
  } finally {
    await f.close();
  }
}, 180_000);
