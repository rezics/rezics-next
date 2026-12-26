import { bundledRelease } from '@rezics/definitions/bundled';
import { expect, test } from 'bun:test';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import unselectedBaselines from '../../src/semantic/public-filter-unselected-baselines.sql';
import unselectedBooks from '../../src/semantic/public-filter-unselected-books.sql';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('original Book repair retains the exact prefix across lost replies, prior builds and hidden or changed keys', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  try {
    const digest = await bootstrapRelease(pool, bundledRelease);
    const home = 101;
    const route = home * 16;
    const ids = Array.from({ length: 129 }, () => newId(route)).sort();
    const bootstrap = crypto.randomUUID();
    const consumer = 'public_filter_' + bootstrap.replaceAll('-', '');
    await pool.query(`INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES($1,$2)`, [home, consumer]);
    await pool.query(
      `INSERT INTO semantic.public_filter_home_enrollment
         (partition_no,bootstrap,registration_partition,registration,read_definition,owner_epoch,
          source_position,complete,creation_position,receipt,creation_consumer)
       SELECT p.partition_no,$2,0,'test',gen_random_uuid(),p.epoch,h.position,true,p.position,repeat('a',64),$3
       FROM core.partition p JOIN semantic.public_filter_privacy_head h USING(partition_no)
       WHERE p.partition_no=$1`,
      [home, bootstrap, consumer],
    );
    await pool.query(
      `WITH originals AS (
         INSERT INTO semantic.subject (route,subject_id,type,visibility,recorded_transaction_id,current_release)
         SELECT $1,id,'schema:Book',CASE WHEN i=129 THEN 'hidden' ELSE 'visible' END,id,$2
         FROM unnest($3::uuid[]) WITH ORDINALITY AS raw(id,i)
         RETURNING route,subject_id,current_release,recorded_transaction_id
       ) INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
         SELECT route,subject_id,1,'create',current_release,recorded_transaction_id FROM originals`,
      [route, digest, ids],
    );
    await pool.query(
      `INSERT INTO semantic.identity_epoch_mapping
          (route,original,terminal,epoch,origin,recorded_transaction_id,source_revision,owner_epoch,control_partition,control_group)
       SELECT $1,id,id,1,'creation',id,1,1,$3,id FROM unnest($2::uuid[]) raw(id) ON CONFLICT DO NOTHING`,
      [route, ids, home],
    );
    const owner = { partition_no: home, epoch: 1, bootstrap };
    const scan = (start = 0) =>
      nativeSourceQuery(pool, unselectedBooks, { ...owner, route, subject_id: ids[start]!, digest, take: 128 });
    const first = await scan();
    expect(first.map((b) => b.id)).toEqual(ids.slice(0, 128));
    expect(first.every((b) => b.eligible && b.missing && b.more)).toBe(true);
    const { privacy, command, receipt } = first[0]!;
    const anchor = (position: string) =>
      nativeSourceQuery(pool, unselectedBaselines, {
        ...owner,
        privacy,
        command: position,
        receipt,
        routes: first.map((b) => b.route),
        ids: first.map((b) => b.id),
      });
    expect((await anchor((BigInt(command) + 1n).toString())).inserted).toBe(0);
    expect((await anchor(command)).inserted).toBe(128);
    expect((await anchor(command)).inserted).toBe(0);
    const replay = await scan();
    expect(replay.map((b) => b.id)).toEqual(ids.slice(0, 128));
    expect(replay.every((b) => b.eligible && !b.missing)).toBe(true);
    expect(await scan(1)).toEqual([]);
    const addBuilds = (keys: string[]) =>
      pool.query(
        `WITH builds AS (
           INSERT INTO semantic.public_filter_projection_build
             (partition_no,route,subject_id,meaning_digest,build_id,generation,owner_epoch,source_position,
              privacy_position,terminal_id,subject_revision,security_revision,current_release)
           SELECT $1,$2,id,$3,gen_random_uuid(),1,1,$4,$5,id,1,0,$3 FROM unnest($6::uuid[]) raw(id)
           RETURNING build_id,partition_no,owner_epoch,privacy_position
         ) INSERT INTO semantic.public_filter_projection_head
           SELECT build_id,partition_no,owner_epoch,privacy_position FROM builds`,
        [home, route, digest, command, privacy, keys],
      );
    await addBuilds([ids[3]!]);
    const current = await scan();
    expect(current[3]).toMatchObject({ eligible: true, build: expect.any(String), generation: '1' });
    expect(current).toHaveLength(128);
    await pool.query('INSERT INTO semantic.public_filter_projection_head VALUES ($1,$2,1,0)', [
      current[3]!.build,
      home + 1,
    ]);
    expect((await scan()).filter((b) => !b.eligible).map((b) => b.id)).toEqual([ids[3]!]);
    await pool.query('DELETE FROM semantic.public_filter_projection_head WHERE build_id=$1 AND partition_no=$2', [
      current[3]!.build,
      home + 1,
    ]);
    await pool.query('UPDATE semantic.search_selection_state SET ready=false WHERE (route,subject_id)=($1,$2)', [
      route,
      ids[19],
    ]);
    expect((await scan()).filter((b) => !b.eligible).map((b) => b.id)).toEqual([ids[19]!]);
    await pool.query(
      `INSERT INTO semantic.search_selected
          (route,subject_id,slot_id,candidate_id,property,rank,ordinal,body,release,revision,relation,compact,active,log_seq)
       VALUES ($1,$2,gen_random_uuid(),gen_random_uuid(),'schema:name','normal',1,'{}',$3,1,false,true,true,1)`,
      [route, ids[37], digest],
    );
    expect(await scan()).toEqual([]);
    // A dense home must use exact probes. The active selection still blocks
    // the next raw window even though the first page stops before it.
    await addBuilds(ids.filter((_, i) => i !== 3));
    const dense = await scan();
    expect(dense.map((b) => b.id)).toEqual(ids.slice(0, 24));
    expect(dense.every((b) => b.more && b.build)).toBe(true);
    expect(dense.filter((b) => !b.eligible).map((b) => b.id)).toEqual([ids[19]!]);
    expect(await scan(24)).toEqual([]);
  } finally {
    await pool.end();
    await db.close();
  }
}, 90_000);
