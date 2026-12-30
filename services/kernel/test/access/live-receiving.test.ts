import { expect, test } from 'bun:test';
import { stageLiveReceiving, verifyLiveAccessInstallation } from '../../src/access/live-receiving.ts';
import { initializeRestoredHome } from '../../src/access/restore-erasure.ts';
import { installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import { createPool } from '../../src/database/pool.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const script = (file: string) => Bun.file(new URL('../../scripts/restore/' + file, import.meta.url)).text();

test('only the private live Access owner can stage the first receiver and retry the winning generation', async () => {
  const db = await openIsolatedDatabase();
  const owner = createPool(db.url, { max: 2 });
  const writer = createPool(db.url, { max: 1 });
  try {
    const first = await script('live-access.sql');
    await writer.query('SET ROLE pg_database_owner');
    await expect(writer.query(first)).rejects.toThrow('Live Access database owner required');
    await owner.query(first);
    const identity = (
      await owner.query<{
        database: string;
        systemIdentifier: string;
        timeline: number;
        incarnation: string;
      }>(`SELECT current_database() AS database, (pg_control_system()).system_identifier::text AS "systemIdentifier",
       (pg_control_checkpoint()).timeline_id AS timeline, incarnation
       FROM restore_operations.incarnation WHERE singleton AND prior_incarnation IS NULL AND replayed_through IS NULL`)
    ).rows[0]!;
    const deadline = Date.now() + 15000;
    const target = { ...identity, deadline };
    await expect(owner.query(first)).rejects.toThrow('already marked');
    expect(await verifyLiveAccessInstallation(owner, target)).toBe(false);
    await owner.query(await script('receiving.sql'));
    expect(await verifyLiveAccessInstallation(owner, target)).toBe(true);
    for (const change of [
      { database: 'another_store' },
      { systemIdentifier: '1' },
      { timeline: target.timeline + 1 },
      { incarnation: crypto.randomUUID() },
    ])
      expect(await verifyLiveAccessInstallation(owner, { ...target, ...change })).toBe(false);

    const partition = 104;
    const input = { partition, generation: crypto.randomUUID(), accessIncarnation: identity.incarnation, deadline };
    const control = async () =>
      (
        await owner.query(
          'SELECT state, revision::text, requested_restore, restore_generation FROM access.auth_receiving_control WHERE partition_no=$1',
          [partition],
        )
      ).rows;
    expect(await stageLiveReceiving(owner, input)).toBe(false);
    expect(
      (await owner.query('SELECT 1 FROM access.auth_erasure_source WHERE partition_no=$1', [partition])).rowCount,
    ).toBe(0);
    expect(await initializeRestoredHome(owner, partition, deadline)).toBe(true);

    // Give an existing non-owner role the necessary application DML on this disposable clone only.
    await owner.query(`GRANT USAGE ON SCHEMA access, core TO pg_database_owner;
      GRANT EXECUTE ON FUNCTION access.auth_restore_incarnation() TO pg_database_owner;
      GRANT SELECT, UPDATE ON core.partition, access.auth_erasure_source TO pg_database_owner;
      GRANT SELECT, UPDATE, INSERT ON access.auth_receiving_control TO pg_database_owner`);
    await writer.query('SET ROLE pg_database_owner');
    expect(await verifyLiveAccessInstallation(writer, target)).toBe(false);
    expect(await stageLiveReceiving(writer, input)).toBe(false);
    expect(await stageLiveReceiving(owner, { ...input, accessIncarnation: crypto.randomUUID() })).toBe(false);
    await owner.query('GRANT SELECT (writer_fence) ON restore_operations.auth_receiver TO PUBLIC');
    expect(await verifyLiveAccessInstallation(owner, target)).toBe(false);
    expect(await stageLiveReceiving(owner, input)).toBe(false);
    await owner.query('REVOKE SELECT (writer_fence) ON restore_operations.auth_receiver FROM PUBLIC');
    expect(await control()).toEqual([]);

    const rival = { ...input, generation: crypto.randomUUID() };
    const [firstWon, secondWon] = await Promise.all([
      stageLiveReceiving(owner, input),
      stageLiveReceiving(owner, rival),
    ]);
    expect(firstWon).not.toBe(secondWon);
    const [winner, loser] = firstWon ? ([input, rival] as const) : ([rival, input] as const);
    expect(await stageLiveReceiving(owner, winner)).toBe(true);
    expect(await stageLiveReceiving(owner, loser)).toBe(false);
    expect(await control()).toEqual([
      { state: 'quarantined', revision: '2', requested_restore: winner.generation, restore_generation: null },
    ]);

    // Installation precedes all erasures. No custody or account evidence exists on this fresh home.
    const installation = {
      ...winner,
      receivingIncarnation: winner.generation,
      databaseIdentity: 'live-auth',
      writerFence: 'a'.repeat(64),
      ownerInstallation: 'b'.repeat(64),
    };
    expect(await installRestoreReceiving(owner, installation)).toBe(true);
    expect(await stageLiveReceiving(owner, winner)).toBe(true);
    expect(await stageLiveReceiving(owner, loser)).toBe(false);
    expect(await installRestoreReceiving(owner, { ...installation, writerFence: 'c'.repeat(64) })).toBe(false);
    await owner.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [partition]);
    expect(await stageLiveReceiving(owner, winner)).toBe(false);
    expect(await control()).toEqual([
      { state: 'active', revision: '3', requested_restore: winner.generation, restore_generation: winner.generation },
    ]);
  } finally {
    await closeDatabaseResources(
      () => writer.end(),
      () => owner.end(),
      db.close,
    );
  }
}, 60_000);
