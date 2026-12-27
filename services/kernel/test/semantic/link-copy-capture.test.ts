import { expect, test } from 'bun:test';
import { newId, partitionOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { recordSemanticProducerRole, runSemanticCopyCommand } from '../../src/semantic/erasure-producer.ts';
import { LINKS_PROJECTED } from '../../src/semantic/events.ts';
import upsertInboundLinks from '../../src/semantic/upsert-inbound-links.sql';
import upsertOutboundLinks from '../../src/semantic/upsert-outbound-links.sql';
import { explainPlanEntries } from '../support/growth-plan-walk.ts';
import { capture, openGrowthDatabase } from '../support/growth.ts';

test('Link renames keep the recorded slot and every erasure origin, including later inherited roles', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 137;
    const partition = partitionOf(route);
    const holder = newId(route);
    const target = newId(route);
    const author = newId(route + 16);
    const operator = newId(route + 32);
    const statement = newId(route);
    const slot = newId(route);
    const stores = ['inbound_link', 'outbound_link'];
    const receive = (revision: number, present: boolean, explicit: boolean, inherited = false, proposedSlot = slot) =>
      runSemanticCopyCommand(
        db.pool,
        { partition, clientId: 'internal-semantic-links' },
        async (tx, transaction_id) => {
          const change = {
            property: 'schema:author',
            statement_id: statement,
            context_id: GLOBAL_CONTEXT,
            filter_value: '00000000-0000-0000-0000-000000000000',
            order_key: '0target',
            source_revision: revision,
            source_security_revision: 0,
            source_type: 'schema:Book',
            present,
            erasure_roles: explicit ? [{ account_id: author, role: 'author' }] : [],
          };
          await upsertOutboundLinks.run(tx, {
            route,
            transaction_id,
            changes: [
              {
                ...change,
                subject_id: holder,
                target_subject_id: target,
                slot_id: proposedSlot,
                relation: true,
                order_key: revision === 1 ? '0target' : '0renamed',
                target_revision: revision === 1 ? 1 : 2,
                target_type: 'schema:Person',
                value: 'value',
                source_order_key: '0holder',
                outbound_order: 'name',
              },
            ],
          });
          await upsertInboundLinks.run(tx, {
            route,
            transaction_id,
            changes: [{ ...change, subject_id: target, source_subject_id: holder }],
          });
          // Later native enrollment must still run through deferred custody.
          if (inherited) await recordSemanticProducerRole(tx, transaction_id, operator, 'operator');
          return { value: transaction_id, events: [{ type: LINKS_PROJECTED, data: { subjects: [holder, target] } }] };
        },
      );
    const read = async () =>
      (
        await db.admin.query<{
          store: string;
          key: string;
          present: boolean;
          tx: string;
          roles: unknown[];
          order_key: string;
          slot: string | null;
        }>(
          `SELECT 'inbound_link' AS store,erasure_key::text AS key,present,recorded_transaction_id AS tx,
                  erasure_roles AS roles,order_key,NULL::uuid AS slot
           FROM semantic.inbound_link WHERE route=$1 AND subject_id=$2
           UNION ALL
           SELECT 'outbound_link',erasure_key::text,present,recorded_transaction_id,erasure_roles,order_key,slot_id
           FROM semantic.outbound_link WHERE route=$1 AND subject_id=$3 ORDER BY store`,
          [route, target, holder],
        )
      ).rows;
    const initial = await receive(1, true, false);
    const keys = await read();
    expect(keys.map((x) => x.store)).toEqual(stores);
    expect(keys.map((x) => x.slot)).toEqual([null, slot]);
    expect(keys.every((x) => x.tx === initial.value && x.present && x.roles.length === 0)).toBe(true);
    const renamed = keys.map((row) => (row.store === 'outbound_link' ? { ...row, order_key: '0renamed' } : row));

    const measure = async (revision: number, present: boolean, explicit: boolean, inherited = false) => {
      const { value, capture: measured } = await capture(db, () => receive(revision, present, explicit, inherited));
      const probes = measured.plans.flatMap((raw) =>
        explainPlanEntries(raw).flatMap(({ queryText }) => {
          const match = queryText?.match(/^SELECT erasure_key\s+FROM semantic\.(inbound_link|outbound_link) x\b/i);
          return match ? [match[1]] : [];
        }),
      );
      // The holder UPDATE carries its own key. Only the inverse still takes the INSERT conflict path.
      expect(probes).toEqual(explicit ? ['inbound_link'] : []);
      expect(await read()).toEqual(renamed.map((row) => ({ ...row, tx: value.value, present })));
      return value.value;
    };
    const evidence = async (account: string, role: string, tx: string, expected = keys) => {
      const { rows } = await db.admin.query(
        `SELECT r.store,r.record_key::text AS key FROM semantic.erasure_source_record r
          JOIN semantic.erasure_source_commit c ON (c.partition_no,c.transaction_id,c.position)=
            (r.partition_no,r.source_transaction_id,r.source_position)
          WHERE r.partition_no=$1 AND r.account_id=$2 AND r.role=$3 AND r.source_transaction_id=$4
            AND r.native_present AND r.original=$5 AND r.candidate_id=$6
          ORDER BY r.store`,
        [partition, account, role, tx, holder, statement],
      );
      expect(rows).toEqual(expected.map(({ store, key }) => ({ store, key })));
    };
    const first = await measure(2, true, true);
    await evidence(author, 'author', first);
    const removed = await measure(3, false, false, true);
    await evidence(operator, 'operator', removed);
    await evidence(author, 'author', first);
    // A negative row still owns its slot, even when the attempted replacement has no roles.
    await expect(receive(4, true, false, false, newId(route))).rejects.toMatchObject({
      code: '23514',
      message: 'Outbound membership cannot change slot',
    });
    expect(await read()).toEqual(renamed.map((row) => ({ ...row, tx: removed, present: false })));
    const restored = await measure(4, true, true);
    await evidence(author, 'author', restored);
    // Holder delivery accepts the same revision again. Inverse membership
    // requires a newer revision. Neither copy can take the discarded key.
    const replay = await receive(4, true, true);
    const saved = renamed.map((row) => ({ ...row, tx: row.store === 'outbound_link' ? replay.value : restored }));
    expect(await read()).toEqual(saved);
    await evidence(author, 'author', restored);
    await receive(3, false, false);
    expect(await read()).toEqual(saved);
    for (const account of [author, operator])
      await db.admin.query(
        'INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at) VALUES($1,$2,1,now())',
        [partition, account],
      );
    await expect(receive(5, true, true)).rejects.toMatchObject({ code: '23514' });
    await expect(receive(5, false, false, true)).rejects.toMatchObject({ code: '23514' });
    // Force the BEFORE INSERT conflict directly. Looking up the proposed order or target would
    // strand the sealed role on a discarded sequence value and let this UPDATE commit.
    const moved = newId(route);
    const conflict = runSemanticCopyCommand(
      db.pool,
      { partition, clientId: 'internal-semantic-links' },
      async (tx, transactionId) => {
        await tx.query(
          `INSERT INTO semantic.outbound_link
             (route,subject_id,context_id,property,filter_value,statement_id,slot_id,relation,source_revision,
              order_key,target_subject_id,value,present,recorded_transaction_id,erasure_roles)
           SELECT route,subject_id,context_id,property,filter_value,statement_id,slot_id,relation,source_revision,
                  '0moved',$3,value,present,$4,$5
           FROM semantic.outbound_link WHERE route=$1 AND subject_id=$2
           ON CONFLICT (route,subject_id,context_id,property,filter_value,statement_id) DO UPDATE SET
             order_key=EXCLUDED.order_key,target_subject_id=EXCLUDED.target_subject_id,
             recorded_transaction_id=EXCLUDED.recorded_transaction_id,erasure_roles=EXCLUDED.erasure_roles`,
          [route, holder, moved, transactionId, JSON.stringify([{ account_id: author, role: 'author' }])],
        );
        return { value: transactionId, events: [{ type: LINKS_PROJECTED, data: { subjects: [holder] } }] };
      },
    );
    await expect(conflict).rejects.toMatchObject({
      code: '23514',
      message: 'Semantic erased Source role admission is sealed',
    });
    expect(await read()).toEqual(saved);
    await evidence(author, 'author', first);
    await evidence(operator, 'operator', removed);
    await evidence(author, 'author', restored);
    await evidence(author, 'author', replay.value, keys.filter((row) => row.store === 'outbound_link'));
  } finally {
    await db.close();
  }
}, 60_000);
