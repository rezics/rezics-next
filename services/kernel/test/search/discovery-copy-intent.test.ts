import { expect, test } from 'bun:test';
import pg from 'pg';
import { newId } from '../../src/route/route.ts';
import {
  retainDiscoveryCopyIntent,
  settleDiscoveryBookCopyGroups,
  settleDiscoveryBookCopyIntents,
  settleDiscoveryBookWithdrawal,
  settleDiscoveryCopyIntent,
} from '../../src/search/discovery-copy-intent.ts';
import { lockDiscoveryReplacement, reserveDiscoveryReplacement } from '../../src/search/discovery-replacement.ts';

test('retains the native Discovery intent and returns the original high water on refusal', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  const target = { prefix: `copy-intent-${crypto.randomUUID()}-`, generation: 1 };
  const route = 0x5560;
  const book = { route, id: newId(route), kind: 'schema:Book' };
  const account = { route, id: newId(route), kind: 'account' };
  const bookPosition = 9007199254740993n;
  const intent = (key: typeof book, position: bigint, revision = 0n, deleted = false, repair = false) =>
    retainDiscoveryCopyIntent(client, key, target, { position, revision, deleted, repair });
  const authorityRevision = async () =>
    (
      await client.query<{ revision: string }>(
        `SELECT revision::text FROM search.public_filter_repair_authority
         WHERE physical_target=$1 AND lane=$2`,
        [target.prefix + 'discovery-g' + target.generation, (route >> 4) % 4],
      )
    ).rows[0]!.revision;
  try {
    await client.query('BEGIN');
    const created = { retained: true, position: String(bookPosition), revision: '0', deleted: false, settled: false };
    const initial = await intent(book, bookPosition);
    const retry = await intent(book, bookPosition);
    expect(initial).toEqual({ ...created, bookWriteAttempt: expect.any(String) });
    expect(retry).toEqual({ ...created, bookWriteAttempt: expect.any(String) });
    expect(retry?.bookWriteAttempt).not.toBe(initial?.bookWriteAttempt);
    expect(await settleDiscoveryCopyIntent(client, book, target, bookPosition, initial?.bookWriteAttempt ?? null)).toBe(
      false,
    );
    expect(await settleDiscoveryCopyIntent(client, book, target, bookPosition, retry?.bookWriteAttempt ?? null)).toBe(
      true,
    );
    const settledRevision = await authorityRevision();
    expect(await intent(book, bookPosition)).toEqual({
      ...created,
      retained: false,
      settled: true,
      bookWriteAttempt: null,
    });
    expect(await intent(book, bookPosition - 1n, 0n, true, true)).toEqual({
      ...created,
      retained: false,
      settled: true,
      bookWriteAttempt: null,
    });
    expect(await authorityRevision()).toBe(settledRevision);
    const repair = await intent(book, bookPosition, 0n, false, true);
    expect(repair).toEqual({ ...created, bookWriteAttempt: expect.any(String) });
    await client.query(
      `UPDATE search.discovery_copy SET settled=false
       WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)`,
      [book.route, book.id, target.prefix, target.generation, book.kind],
    );
    const afterOldWriter = await client.query(
      'SELECT book_write_attempt FROM search.discovery_copy WHERE source_id=$1 AND prefix=$2',
      [book.id, target.prefix],
    );
    expect(afterOldWriter.rows).toEqual([{ book_write_attempt: null }]);
    expect(await settleDiscoveryCopyIntent(client, book, target, bookPosition, repair?.bookWriteAttempt ?? null)).toBe(
      false,
    );

    const removed = { ...created, deleted: true, position: String(bookPosition + 1n), bookWriteAttempt: null };
    expect(await intent(book, bookPosition + 1n, 0n, true)).toEqual(removed);
    expect(await intent(book, bookPosition + 1n, 0n, false, true)).toEqual({ ...removed, retained: false });
    expect(await intent(book, bookPosition + 2n)).toEqual({
      ...created,
      position: String(bookPosition + 2n),
      bookWriteAttempt: expect.any(String),
    });

    expect(await intent(account, 11n, 7n)).toMatchObject({ retained: true, position: '11', revision: '7' });
    expect(await intent(account, 12n, 6n)).toMatchObject({ retained: false, position: '11', revision: '7' });
    expect(await intent(account, 12n, 0n, true)).toMatchObject({ retained: true, position: '12', revision: '7' });
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});

test('Book copy settlement commits complete homes independently of moves and duplicate keys', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString: url });
  const target = { prefix: `copy-birth-batch-${crypto.randomUUID()}-`, generation: 1 };
  const route = 0x5560;
  const keys = [route, route, route + 16, route + 32].map((routed) => ({
    route: routed,
    id: newId(routed),
    kind: 'schema:Book',
  }));
  const version = 9007199254740993n;
  const visibleWrite = {
    sequence: 31,
    primaryTerm: 4,
    indexUuid: 'opaque-discovery-id',
    allocation: crypto.randomUUID(),
  };
  const retain = (key: (typeof keys)[number]) =>
    retainDiscoveryCopyIntent(client, key, target, { position: version, revision: 0n, deleted: false, repair: false });
  const pending = async () =>
    (
      await client.query('SELECT count(*)::int AS count FROM search.discovery_copy WHERE prefix=$1 AND NOT settled', [
        target.prefix,
      ])
    ).rows[0].count;
  await client.connect();
  try {
    await client.query('BEGIN');
    const entries = [];
    for (const key of keys) {
      const intent = await retain(key);
      entries.push({ key, version, bookWriteAttempt: intent!.bookWriteAttempt });
    }
    const successor = await retain(keys[1]!);
    const [first, moved, sibling, other] = entries;
    expect(await settleDiscoveryBookCopyIntents(client, target, [{ ...first!, visibleWrite }, moved!])).toBe(false);
    expect(await pending()).toBe(4);
    expect(await settleDiscoveryBookCopyIntents(client, target, [first!, first!])).toBe(false);
    expect(await pending()).toBe(4);
    expect(
      await settleDiscoveryBookCopyGroups(client, target, [
        [first!, moved!],
        [{ ...sibling!, visibleWrite }],
        [other!],
      ]),
    ).toEqual(new Set([1, 2]));
    const receipt = async (key: (typeof keys)[number]) =>
      (
        await client.query(
          `SELECT book_write_sequence::int AS sequence,book_write_primary_term::int AS "primaryTerm",
             book_write_index_uuid AS "indexUuid",book_write_allocation AS allocation
           FROM search.discovery_copy WHERE route=$1 AND source_id=$2 AND prefix=$3`,
          [key.route, key.id, target.prefix],
        )
      ).rows[0];
    const absent = { sequence: null, primaryTerm: null, indexUuid: null, allocation: null };
    expect(await receipt(first!.key)).toEqual(absent);
    expect(await receipt(sibling!.key)).toEqual(visibleWrite);
    expect(await receipt(other!.key)).toEqual(absent);
    expect(await pending()).toBe(2);
    const updated = { ...moved!, bookWriteAttempt: successor!.bookWriteAttempt };
    expect(await settleDiscoveryBookCopyGroups(client, target, [[first!, updated], [first!]])).toEqual(new Set());
    expect(await pending()).toBe(2);
    expect(await settleDiscoveryBookCopyIntents(client, target, [first!, updated])).toBe(true);
    expect(await pending()).toBe(0);
    await retainDiscoveryCopyIntent(client, sibling!.key, target, {
      position: version,
      revision: 0n,
      deleted: false,
      repair: true,
    });
    expect(await receipt(sibling!.key)).toEqual(absent);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});

test('reserves a physically settled Discovery replacement without named coverage', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  const prefix = `copy-reservation-${crypto.randomUUID().slice(0, 16)}-`;
  const previous = { prefix, generation: 1, uuid: 'previous-index', incarnation: crypto.randomUUID() };
  const target = { prefix, generation: 2, uuid: 'target-index', incarnation: crypto.randomUUID() };
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,kinds,state)
       VALUES ($1,1,$2,$3,ARRAY[]::text[],'active'),($1,2,$4,$5,ARRAY[]::text[],'ready')`,
      [prefix, previous.uuid, previous.incarnation, target.uuid, target.incarnation],
    );
    await lockDiscoveryReplacement(client, prefix);
    const attempt = await reserveDiscoveryReplacement(client, target, previous, true, undefined);
    expect(attempt).toEqual({ pending: false, token: expect.any(String), hasCoverage: false });
    expect(await reserveDiscoveryReplacement(client, target, previous, true, undefined)).toEqual(attempt);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});

test('settles the exact Book withdrawal on its copy and clears it on the next intent', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString: url });
  const target = {
    prefix: `copy-withdrawal-${crypto.randomUUID()}-`,
    generation: 1,
    uuid: 'book-index',
    incarnation: crypto.randomUUID(),
  };
  const route = 0x5560;
  const home = route >> 4;
  const id = newId(route);
  const key = { route, id, kind: 'schema:Book' };
  const transaction = crypto.randomUUID();
  const commandPosition = 9007199254740993n;
  const privacyPosition = 9007199254740001n;
  const affected = JSON.stringify([{ kind: 'subject', route, subject: id }]);
  const intent = (position: bigint, deleted: boolean) =>
    retainDiscoveryCopyIntent(client, key, target, { position, revision: 0n, deleted, repair: false });
  const copy = async () =>
    (
      await client.query(
        `SELECT settled,deleted,book_withdrawal_epoch AS epoch,book_withdrawal_position::text AS position,
         book_withdrawal_revision::text AS revision,book_withdrawal_command::text AS command
       FROM search.discovery_copy WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,'schema:Book')`,
        [route, id, target.prefix, target.generation],
      )
    ).rows[0];
  const emptyReceipt = { epoch: null, position: null, revision: null, command: null };

  await client.connect();
  try {
    await client.query('BEGIN');
    const {
      rows: [owner],
    } = await client.query<{ epoch: number }>(
      "SELECT epoch FROM core.partition WHERE partition_no=$1 AND write_state='active'",
      [home],
    );
    const epoch = owner!.epoch;
    await client.query(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,kinds,state)
       VALUES ($1,$2,$3,$4,ARRAY['schema:Book'],'active')`,
      [target.prefix, target.generation, target.uuid, target.incarnation],
    );
    await client.query(
      `INSERT INTO editorial.write_basis(partition_no,transaction_id,epoch,position,principal_id,principal_kind)
       VALUES ($1,$2,$3,$4,'00000000-0000-0000-0000-000000000000','anonymous')`,
      [home, transaction, epoch, commandPosition.toString()],
    );
    await client.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
       VALUES ($1,$2,'schema:Book',$3,'hidden',9)`,
      [route, id, transaction],
    );
    await client.query(
      `INSERT INTO semantic.public_filter_privacy_log(partition_no,owner_epoch,position,transaction_id,cause,affected,impacts,recorded_at)
       VALUES ($1,$2,$3,$4,'subject',$5,$5,now())`,
      [home, epoch, privacyPosition.toString(), transaction, affected],
    );
    await client.query(
      `INSERT INTO semantic.public_filter_privacy_subject(partition_no,route,subject_id,owner_epoch,position)
       VALUES ($1,$2,$3,$4,$5)`,
      [home, route, id, epoch, privacyPosition.toString()],
    );
    await client.query(
      `INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
       VALUES ($1,$2,0,1,$3,$4,'com.rezics.subject.visibility_changed.v1',$5,$6)`,
      [
        home,
        commandPosition.toString(),
        epoch,
        crypto.randomUUID(),
        id,
        JSON.stringify({ id, visibility: 'hidden', security_revision: 9 }),
      ],
    );

    expect(await intent(commandPosition - 1n, true)).toMatchObject({ retained: true });
    await settleDiscoveryBookWithdrawal(client, key, target, commandPosition - 1n);
    expect(await copy()).toEqual({ settled: true, deleted: true, ...emptyReceipt });
    expect(await intent(commandPosition, true)).toMatchObject({ retained: true });
    await settleDiscoveryBookWithdrawal(client, key, { ...target, incarnation: crypto.randomUUID() }, commandPosition);
    expect(await copy()).toEqual({ settled: false, deleted: true, ...emptyReceipt });
    await settleDiscoveryBookWithdrawal(client, key, target, commandPosition);
    expect(await copy()).toEqual({
      settled: true,
      deleted: true,
      epoch,
      position: String(privacyPosition),
      revision: '9',
      command: String(commandPosition),
    });
    expect(await intent(commandPosition, true)).toMatchObject({ retained: false, settled: true });
    expect(await intent(commandPosition + 1n, false)).toMatchObject({ retained: true });
    expect(await copy()).toEqual({ settled: false, deleted: false, ...emptyReceipt });
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
