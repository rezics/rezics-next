import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { GLOBAL_CONTEXT, bootstrapRelease } from '../../src/semantic/definitions.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createRealAccess } from './real-access.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

test('authored Book birth confirms one native name and captures its full erasure inventory without a Subject update', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { pool, admin } = fixture.database;
  try {
    await bootstrapRelease(pool, bundledRelease);
    const writer = newId(0x6b63);
    const access = await createRealAccess(admin, { writer }, ['subject:create', 'subject:read', 'statement:propose'], {
      credentialClock: () => new Date(Date.now() - 1_000),
    });
    const app = createKernel({
      pool,
      access: access.access,
      receiptKeys: testReceiptKeys(),
      routeKey: new Uint8Array(32).fill(73),
      writeRate: access.writeRate,
    });
    const global = { route: routeOf(GLOBAL_CONTEXT)!, id: GLOBAL_CONTEXT };
    await access.grant(global, 'writer', 'subject:create');
    await access.grant(global, 'writer', 'statement:propose');
    await admin.query(`
      CREATE TABLE public.book_birth_updates (subject_id uuid);
      CREATE FUNCTION public.observe_book_birth_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN INSERT INTO public.book_birth_updates VALUES(NEW.subject_id); RETURN NULL; END $$;
      CREATE TRIGGER observe_book_birth_update AFTER UPDATE ON semantic.subject
      FOR EACH ROW EXECUTE FUNCTION public.observe_book_birth_update();
    `);
    const request = (method: string, path: string, body: unknown, key = crypto.randomUUID(), revision?: string) =>
      app.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          body: JSON.stringify(body),
          headers: {
            authorization: `Bearer ${access.bearer('writer')}`,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
            ...(revision && { 'if-match': revision }),
          },
        }),
      );
    const accepted = async (response: Response, code: number) => {
      expect(response.status, await response.clone().text()).toBe(code);
      return response.json();
    };

    for (const [labels, count] of [
      [{ ja: '一冊' }, 15],
      [{ ja: '二冊', en: 'The first native name' }, 19],
    ] as const) {
      const idempotency = crypto.randomUUID();
      const input = { type: 'schema:Book', labels };
      const created = await request('POST', '/v1/subjects', input, idempotency);
      const body = await accepted(created, 201);
      const id = body.subject.id as string;
      const route = routeOf(id)!;
      const state = () =>
        admin
          .query(
            `SELECT b.canonical_name AS name,k.version::text AS kind_version,
            (SELECT count(*)::int FROM public.book_birth_updates u WHERE u.subject_id=b.subject_id) AS updates,
            (SELECT count(*)::int FROM semantic.erasure_locator l
             WHERE (l.partition_no,l.source_transaction_id,l.account_id)=(b.route/16,b.recorded_transaction_id,$3)) AS locators,
            (SELECT count(*)::int FROM semantic.erasure_source_record r
             WHERE (r.partition_no,r.source_transaction_id,r.account_id)=(b.route/16,b.recorded_transaction_id,$3)) AS sources
          FROM semantic.subject b JOIN semantic.kind_type_anchor_fence k USING(route,subject_id)
          WHERE (b.route,b.subject_id)=($1,$2)`,
            [route, id, writer],
          )
          .then(({ rows }) => rows[0]);
      const before = await state();
      expect(before).toEqual({
        name: 'en' in labels ? labels.en : labels.ja,
        kind_version: String(2 + Object.keys(labels).length),
        updates: 0,
        locators: count,
        sources: count,
      });
      expect(await accepted(await request('POST', '/v1/subjects', input, idempotency), 201)).toEqual(body);
      expect(await state()).toEqual(before);

      const edit = await request(
        'PATCH',
        `/v1/subjects/${id}/terms`,
        { labels: { en: 'Edited' } },
        crypto.randomUUID(),
        created.headers.get('etag')!,
      );
      await accepted(edit, 200);
      const edited = await state();
      expect(edited.name).toBe('Edited');
      expect(edited.updates).toBeGreaterThan(0);
    }
    expect((await request('POST', '/v1/subjects', { type: 'schema:Book', labels: {} })).status).toBe(400);
    const { rows } = await admin.query("SELECT count(*)::int AS count FROM semantic.subject WHERE type='schema:Book'");
    expect(rows[0].count).toBe(2);
  } finally {
    await fixture.close();
  }
}, 120_000);
