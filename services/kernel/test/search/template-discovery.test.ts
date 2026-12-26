import { expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import type { DiscoveryReadContext } from '../../src/search/discovery-api.ts';
import { readOwnerCandidates, revalidateOwnerCurrentSummaries } from '../../src/search/disclosure/owner-current.ts';
import { createTemplateDiscovery } from '../../src/composition/template-discovery.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

test('template population follows the public selection and repeats native eligibility at disclosure', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const route = 1024;
  const partition = partitionOf(route);
  const id = newId(route);
  const author = newId(route);
  const key = { owner: 'content', kind: 'template', route, id } as const;
  const changed = { type: 'com.rezics.template.changed.v1', subject: id, data: { templateId: id } };
  try {
    configureTestReceiptKeys(pool);
    await runCommand(pool, { maintenance: true, partition }, async (tx) => {
      await tx.query(
        `INSERT INTO access.account(route,account_id,kind,state,authn_fenced,transaction_id)
         VALUES ($1,$2,'actor','active',false,$2)`,
        [route, author],
      );
      await tx.query(
        `INSERT INTO templates.creation_template(route,id,owner_id,visibility,latest,published,created_at,updated_at,published_at)
        VALUES ($1,$2,$3,'public',2,1,now(),now(),now())`,
        [route, id, author],
      );
      await tx.query(
        `INSERT INTO templates.creation_template_revision(route,template_id,revision,author_id,title,description,tags,
          subject_ids,language,kind,format_version,definition,created_at)
         VALUES ($1,$2,1,$3,'Rankings','Arrange the cast','{characters,opinions}','{}','en','board',1,'{"private":"payload"}',now()),
                ($1,$2,2,$3,'Draft','Unpublished','{draft}','{}','en','document',1,'{}',now())`,
        [route, id, author],
      );
      return { value: null, events: [changed] };
    });

    let site = true;
    let board = true;
    const { producer, adapter } = createTemplateDiscovery(pool, (kind) => site && (kind !== 'board' || board));
    const page = await producer.page(partition, null, null, 1);
    expect(page.keys).toEqual([key]);
    expect(page.records).toEqual([
      {
        key,
        revision: 1n,
        sourceVersion: null,
        names: ['Rankings'],
        descriptions: ['Arrange the cast', 'characters opinions'],
        nameSort: 'Rankings',
      },
    ]);
    expect((await producer.page(partition, page.next, null, 1)).records).toEqual([]);
    expect((await producer.readEmptyFirstPages!([partition])).has(partition)).toBe(false);
    const context = { deadline: Date.now() + 10000 } as DiscoveryReadContext;
    const ports = {
      ownerKey: () => key,
      readCurrent: (_kind: string, ids: readonly string[], context: DiscoveryReadContext) =>
        adapter.readCurrent(ids, context),
    };
    const candidate = { key, sourcePosition: String(page.position), revision: '1' };
    const admitted = await readOwnerCandidates(ports, [candidate], context);
    expect(admitted[0]?.value).toEqual({
      id,
      title: 'Rankings',
      description: 'Arrange the cast',
      tags: ['characters', 'opinions'],
      language: 'en',
      templateKind: 'board',
      revision: '1',
      sourcePosition: String(page.position),
    });
    const final = () => revalidateOwnerCurrentSummaries(ports, admitted, context);
    board = false;
    expect(await final()).toEqual([undefined]);
    board = true;
    site = false;
    expect(await final()).toEqual([undefined]);
    expect((await producer.read(partition, [id])).records).toEqual(page.records);
    site = true;
    expect(await final()).toEqual(admitted);

    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, author]);
    expect(await final()).toEqual([undefined]);
    expect((await producer.read(partition, [id])).records).toEqual([]);
    await pool.query('UPDATE access.account SET authn_fenced=false WHERE route=$1 AND account_id=$2', [route, author]);

    await runCommand(pool, { maintenance: true, partition }, async (tx) => {
      await tx.query('UPDATE templates.creation_template SET published=2 WHERE route=$1 AND id=$2', [route, id]);
      return { value: null, events: [changed] };
    });
    expect(await readOwnerCandidates(ports, [candidate], context)).toEqual([undefined]);
    expect((await producer.read(partition, [id])).records[0]?.revision).toBe(2n);

    await pool.query(
      'UPDATE templates.creation_template_revision SET format_version=2 WHERE route=$1 AND template_id=$2 AND revision=2',
      [route, id],
    );
    expect((await adapter.readCurrent([id], context)).size).toBe(0);
    expect((await producer.read(partition, [id])).records).toEqual([]);
    await pool.query(
      'UPDATE templates.creation_template_revision SET format_version=1 WHERE route=$1 AND template_id=$2 AND revision=2',
      [route, id],
    );

    for (const [visibility, realmId, retired] of [
      ['private', null, false],
      ['realm', newId(route), false],
      ['public', null, true],
    ] as const) {
      await pool.query(
        'UPDATE templates.creation_template SET visibility=$3, realm_id=$4, retired=$5 WHERE route=$1 AND id=$2',
        [route, id, visibility, realmId, retired],
      );
      expect((await adapter.readCurrent([id], context)).size).toBe(0);
      expect(await producer.read(partition, [id])).toMatchObject({ keys: [key], records: [] });
      expect((await producer.readEmptyFirstPages!([partition])).has(partition)).toBe(true);
    }
  } finally {
    await pool.end();
  }
});
