import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { composeBirthCanonicalCoverage } from '../../../src/composition/rating.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { labelOrderKey } from '../../../src/semantic/link-keys.ts';
import { subjectRoute } from '../../../src/semantic/subject.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { createRealAccess } from '../real-access.ts';
import { key, semanticRequests } from './http.ts';

/** Sign real requests in a pipeline pool. A supplied writer already owns the native grant. */
export async function signedLinkBirth(
  pool: Pool,
  homes: number[],
  operator?: string,
  bookLabels: Record<string, string> = { en: 'Signed local copy' },
) {
  composeBirthCanonicalCoverage(pool);
  const accounts = { curator: newId(0x5600), writer: operator ?? newId(0x5620) };
  const access = await createRealAccess(pool, accounts, ['subject:create', 'statement:propose'], {
    credentialClock: () => new Date(Date.now() - 1000),
    registered: operator ? ['writer'] : [],
  });
  const global = { route: 0, id: GLOBAL_CONTEXT };
  await access.grant(global, 'curator', 'subject:create');
  await access.grant(global, 'curator', 'statement:propose');
  if (!operator) await access.grant(global, 'writer', 'subject:create');
  const routeKey = new Uint8Array(32).fill(82);
  const kernel = createKernel({
    pool,
    access: access.access,
    receiptKeys: testReceiptKeys(),
    routeKey,
    writeRate: access.writeRate,
  });
  const call = semanticRequests(kernel, accounts, access);
  const at = (actor: string, accepts: (home: number) => boolean) => {
    const prefix = randomUUID();
    for (let i = 0; i < 131072; i++) {
      const item = prefix + '-' + i;
      if (accepts(partitionOf(subjectRoute(routeKey, actor, item)))) return JSON.stringify(item);
    }
    throw new Error('No eligible Subject home');
  };
  const labels = { en: 'Original shared tag' };
  const tag = await call('POST', '/v1/subjects', {
    token: 'curator',
    key: at(accounts.curator, (home) => !homes.includes(home)),
    body: { type: 'skos:Concept', labels },
  });
  expect(tag.response.status, JSON.stringify(tag.body)).toBe(201);
  const target = tag.body.subject.id as string;
  const books = [];
  for (const home of homes) {
    const input = {
      token: 'writer',
      key: at(accounts.writer, (p) => p === home),
      body: {
        type: 'schema:Book',
        labels: bookLabels,
        statements: {
          'schema:keywords': [{ property: { id: 'schema:keywords' }, value: { type: 'value', content: target } }],
        },
      },
    };
    const replay = () => call('POST', '/v1/subjects', input);
    const created = await replay();
    expect(created.response.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.subject.id as string;
    const proof = await pool.query<{
      original: string;
      attempt: string;
      position: string;
      through: string;
      order_key: string;
    }>(
      `SELECT o.transaction_id AS original,l.recorded_transaction_id AS attempt,o.position::text,
              d.holder_through::text AS through,l.order_key
       FROM semantic.outbound_link l
       JOIN semantic.ordinary_link_delivery d ON (d.partition_no,d.receiver_transaction_id,d.holder_key)=
          (l.route/16,l.recorded_transaction_id,l.erasure_key)
       JOIN semantic.erasure_original o ON (o.partition_no,o.transaction_id)=(d.partition_no,d.holder_original_v1)
       WHERE (l.route,l.subject_id,l.target_subject_id)=($1,$2,$3) AND l.present
         AND l.route/16=$4 AND o.account_id=$5 AND l.xmin=o.xmin AND d.xmin=o.xmin AND d.receiver_position IS NULL`,
      [routeOf(id), id, target, home, accounts.writer],
    );
    expect(proof.rows).toHaveLength(1);
    const { original, attempt, position, through, order_key } = proof.rows[0]!;
    expect(through).toBe(position);
    expect(order_key).toBe(labelOrderKey(labels));
    books.push({ home, id, original, attempt, position, replay });
  }
  return {
    target,
    books,
    async rename() {
      const labels = { en: 'Renamed before inverse reception' };
      const renamed = await kernel.handle(
        new Request(`http://kernel.test/v1/subjects/${target}/terms`, {
          method: 'PATCH',
          headers: {
            authorization: `Bearer ${access.bearer('curator')}`,
            'content-type': 'application/json',
            'idempotency-key': key(),
            'if-match': tag.response.headers.get('etag')!,
          },
          body: JSON.stringify({ labels }),
        }),
      );
      expect(renamed.status, await renamed.text()).toBe(200);
      return labelOrderKey(labels);
    },
  };
}
