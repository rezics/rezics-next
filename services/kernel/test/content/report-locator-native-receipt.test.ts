import { expect, test } from 'bun:test';
import {
  installReportLocatorPage,
  REPORT_LOCATOR_INSTALLED,
  REPORT_LOCATOR_WINDOW,
  reportLocatorSources,
} from '../../src/content/report-locator-installation.ts';
import { registerReportLocatorWork } from '../../src/content/report-locator-work.ts';
import type { Effect } from '../../src/events/effects.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { partitionOf, PARTITIONS, routeOf } from '../../src/route/route.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { createReporterHistoryFixture } from './support/reporter-history-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

// This isolated fixture starts the native installer only after creating a positive cut.
test('only matching zero certificates skip installation and positive history awaits its receiving receipt', async () => {
  const fixture = await createReporterHistoryFixture();
  const pool = fixture.system.database.pool;
  try {
    const target = await fixture.createThread(fixture.mainBoardId, 'Historical report');
    const id = await fixture.submit({ kind: 'thread', id: target.threadId }, { project: false });
    const partition = partitionOf(routeOf(id)!);
    const first = partition - (partition % REPORT_LOCATOR_WINDOW);
    const selected = () => reportLocatorSources(pool, first);
    const history = async () => {
      const page = await fixture.call('GET', '/v1/reports/me', { bearer: fixture.author.bearer });
      expect(page.response.status).toBe(200);
      return page.value!;
    };
    // Current events after a counted zero cut have their own original delivery.
    expect(await selected()).toEqual([]);
    expect(await reportLocatorSources(pool, PARTITIONS - 1)).toEqual([]);
    await expect(reportLocatorSources(pool, PARTITIONS)).rejects.toThrow('Invalid report source window');
    await pool.query(
      'UPDATE content.report_locator_installed SET epoch=epoch+1 WHERE route=0 AND source_partition=$1',
      [partition],
    );
    expect(await selected()).toEqual([partition]);
    await pool.query(
      'UPDATE content.report_locator_installed SET epoch=epoch-1 WHERE route=0 AND source_partition=$1',
      [partition],
    );
    expect(await selected()).toEqual([]);
    await pool.query('UPDATE content.report_locator_cut SET notified=false WHERE partition_no=$1', [partition]);
    expect(await selected()).toEqual([partition]);
    await pool.query('UPDATE content.report_locator_cut SET notified=true WHERE partition_no=$1', [partition]);

    // Even a complete zero certificate cannot speak for a moved source.
    await pool.query(
      "UPDATE core.partition SET write_state='moved', moved_to='report-replacement' WHERE partition_no=$1",
      [partition],
    );
    try {
      expect(await selected()).toEqual([partition]);
      await expect(installReportLocatorPage(pool, partition)).rejects.toThrow('Report source partition unavailable');
    } finally {
      await pool.query("UPDATE core.partition SET write_state='active', moved_to=NULL WHERE partition_no=$1", [
        partition,
      ]);
    }
    expect(await selected()).toEqual([]);

    // Reproduce the original retained-source cut over this actual signed report.
    // The journal never carries the reporter, and source and receiving keys stay distinct.
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('LOCK TABLE core.partition IN SHARE MODE');
      await db.query('LOCK TABLE content.report IN SHARE ROW EXCLUSIVE MODE');
      const journal = await db.query(
        `INSERT INTO content.report_locator_pending(partition_no,report_id,route)
        SELECT route>>4,report_id,route FROM content.report WHERE route>>4=$1 AND reporter_account_id IS NOT NULL`,
        [partition],
      );
      expect(journal.rowCount).toBe(1);
      await db.query(
        `UPDATE content.report_locator_cut c SET epoch=p.epoch,position=p.position,expected=1,notified=false
         FROM core.partition p WHERE p.partition_no=c.partition_no AND p.partition_no=$1`,
        [partition],
      );
      await db.query('DELETE FROM content.report_locator_installed WHERE route=0 AND source_partition=$1', [partition]);
      await db.query('UPDATE content.report_locator_coverage SET installed=installed-1 WHERE route=0');
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
    expect(await selected()).toEqual([partition]);
    // A positive cut with a missing journal is an error, never an empty certificate.
    await pool.query('DELETE FROM content.report_locator_pending WHERE partition_no=$1 AND report_id=$2', [
      partition,
      id,
    ]);
    expect(await selected()).toEqual([partition]);
    const observer = observeSql(pool);
    const effects: Effect[] = [];
    try {
      await expect(installReportLocatorPage(pool, partition)).rejects.toThrow(
        'Report locator installation journal incomplete',
      );
      expect((await history()).state).toBe('preparing');
      await pool.query(
        `INSERT INTO content.report_locator_pending(partition_no,report_id,route)
        SELECT route>>4,report_id,route FROM content.report WHERE route=$1 AND report_id=$2`,
        [routeOf(id), id],
      );
      // Interrupt one real source read, then stop while its retry is in flight.
      const read = observer.records.find(({ statement }) =>
        statement.includes('SELECT report_id FROM content.report_locator_pending'),
      )!;
      observer.armFault({ match: read, boundary: 'before', error: new Error('Interrupted journal read') });
      const retry = observer.hold({ statement: read.statement, occurrence: 2 }, 'after');
      let start!: Parameters<WorkContext['addService']>[0];
      registerReportLocatorWork({
        pool,
        addEffects: (items) => effects.push(...items),
        addService: (service) => {
          start = service;
        },
      });
      const service = await start();
      try {
        expect((await retry.entered).parameters[0]).toBe(partition);
      } finally {
        retry.release();
        await service.stop();
      }
    } finally {
      await observer.close();
    }
    expect(await installReportLocatorPage(pool, partition)).toEqual({ complete: true, examined: 0 });
    expect((await history()).state).toBe('preparing');
    const {
      rows: [origin],
    } = await pool.query<{ epoch: number; position: string }>(
      `SELECT epoch, position::text FROM core.outbox o
      WHERE partition_no=$1 AND type=$2 ORDER BY o.position DESC LIMIT 1`,
      [partition, REPORT_LOCATOR_INSTALLED],
    );
    if (!origin) throw new Error('Missing installation original');
    const envelope = await readCommittedProjectionEnvelope(
      pool,
      { partition, epoch: origin.epoch, position: BigInt(origin.position) },
      1,
    );
    const proof = envelope?.events.at(0);
    if (proof?.type !== REPORT_LOCATOR_INSTALLED) throw new Error('Missing committed locator proof');
    const receiving = effects.find(({ name }) => name === 'content_report_locator_installation')!;
    expect(receiving.coordinateInput?.types).toEqual([REPORT_LOCATOR_INSTALLED]);
    await receiving.run(proof);
    await receiving.run(proof);
    // A positive source is still delivered through its original page on recovery.
    expect(await selected()).toEqual([partition]);
    await fixture.project(id);
    const page = await history();
    expect(page.state).toBe('ready');
    expect(page.entries.map((entry: { id: string }) => entry.id)).toEqual([id]);
  } finally {
    await fixture.system.close();
  }
}, 120_000);
