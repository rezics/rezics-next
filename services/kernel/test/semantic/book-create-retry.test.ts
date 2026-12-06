import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { GLOBAL_CONTEXT, bootstrapRelease } from '../../src/semantic/definitions.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createRealAccess } from './real-access.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

test('one Book retry can finish while a same-parity independent home waits', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { pool, admin } = fixture.database;
  const held = await admin.connect();
  const lock = 0x525a7201;
  const requests: Promise<Response>[] = [];
  try {
    await bootstrapRelease(pool, bundledRelease);
    const writers = { first: newId(0x6b61), second: newId(0x6b62) };
    const access = await createRealAccess(admin, writers, ['subject:create'], {
      credentialClock: () => new Date(Date.now() - 1_000),
    });
    const routeKey = new Uint8Array(32).fill(73);
    const app = createKernel({
      pool,
      access: access.access,
      receiptKeys: testReceiptKeys(),
      routeKey,
      writeRate: access.writeRate,
    });
    const global = { route: routeOf(GLOBAL_CONTEXT)!, id: GLOBAL_CONTEXT };
    await access.grant(global, 'first', 'subject:create');
    await access.grant(global, 'second', 'subject:create');

    const firstKey = crypto.randomUUID();
    const firstRoute = subjectTarget(routeKey, writers.first, firstKey).route;
    const firstHome = partitionOf(firstRoute);
    let secondKey: string;
    let secondRoute: number;
    do {
      secondKey = crypto.randomUUID();
      secondRoute = subjectTarget(routeKey, writers.second, secondKey).route;
    } while (partitionOf(secondRoute) % 2 !== firstHome % 2 || partitionOf(secondRoute) % 64 === firstHome % 64);
    const secondHome = partitionOf(secondRoute);
    // Raise an independent PostgreSQL serialization failure on each first attempt.
    // A sequence records the attempt even when PostgreSQL rolls back the command.
    await admin.query(`
      CREATE SEQUENCE public.book_first_retry;
      CREATE SEQUENCE public.book_second_retry;
      CREATE FUNCTION public.probe_book_retry() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.route = ${firstRoute} THEN
          IF nextval('public.book_first_retry') = 1 THEN
            RAISE EXCEPTION 'first Book retry control' USING ERRCODE='40001';
          END IF;
          PERFORM set_config('lock_timeout','1900ms',true);
          PERFORM pg_advisory_xact_lock(${lock}, ${firstHome});
        ELSIF NEW.route = ${secondRoute} AND nextval('public.book_second_retry') = 1 THEN
          RAISE EXCEPTION 'second Book retry control' USING ERRCODE='40001';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER probe_book_retry BEFORE INSERT ON semantic.subject
      FOR EACH ROW EXECUTE FUNCTION public.probe_book_retry();
    `);
    await held.query('SELECT pg_advisory_lock($1,$2)', [lock, firstHome]);
    const request = (writer: keyof typeof writers, key: string) =>
      app.handle(
        new Request('http://kernel.test/v1/subjects', {
          method: 'POST',
          body: JSON.stringify({ type: 'schema:Book', labels: { en: `Retry ${writer}` } }),
          headers: {
            authorization: `Bearer ${access.bearer(writer)}`,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
          },
        }),
      );
    let firstCompleted = false;
    const first = request('first', firstKey).finally(() => {
      firstCompleted = true;
    });
    requests.push(first);
    const observationDeadline = Date.now() + 1000;
    for (;;) {
      const { rows } = await admin.query<{ observed: boolean }>(
        'SELECT is_called AND last_value >= 2 AS observed FROM public.book_first_retry',
      );
      if (rows[0]?.observed) break;
      if (Date.now() >= observationDeadline) throw new Error('The first Book did not reach its held retry');
      await Bun.sleep(5);
    }

    const second = request('second', secondKey);
    requests.push(second);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const completed = await (async () => {
      try {
        const result = await Promise.race([
          second,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Independent Book did not complete while the first retry was held')),
              1000,
            );
          }),
        ]);
        expect(result.status, await result.clone().text()).toBe(201);
        expect(firstCompleted).toBe(false);
        const body = await result.json();
        expect(routeOf(body.subject.id)).toBe(secondRoute);
        return body;
      } finally {
        clearTimeout(timer);
        await held.query('SELECT pg_advisory_unlock($1,$2)', [lock, firstHome]);
      }
    })();
    const result = await first;
    expect(result.status, await result.clone().text()).toBe(201);
    const firstBook = await result.json();
    expect(routeOf(firstBook.subject.id)).toBe(firstRoute);
    const firstReplay = await request('first', firstKey);
    const secondReplay = await request('second', secondKey);
    expect(firstReplay.status).toBe(201);
    expect(secondReplay.status).toBe(201);
    expect(await firstReplay.json()).toEqual(firstBook);
    expect(await secondReplay.json()).toEqual(completed);
    const { rows } = await admin.query(
      `SELECT partition_no,
        (SELECT count(*)::int FROM core.receipt r WHERE r.partition_no=p.partition_no AND r.command_kind='subject.create') AS receipts,
        (SELECT count(*)::int FROM semantic.subject s WHERE s.route/16=p.partition_no AND s.type='schema:Book') AS books,
        (SELECT count(*)::int
         FROM core.outbox o JOIN core.receipt r USING(partition_no,epoch,position)
         WHERE o.partition_no=p.partition_no AND r.command_kind='subject.create'
           AND o.type='com.rezics.subject.created.v1' AND o.subject=ANY($2::text[])) AS events
       FROM core.partition p WHERE partition_no=ANY($1) ORDER BY partition_no`,
      [
        [firstHome, secondHome],
        [firstBook.subject.id, completed.subject.id],
      ],
    );
    expect(rows).toEqual(
      [firstHome, secondHome]
        .sort((a, b) => a - b)
        .map((partition_no) => ({ partition_no, receipts: 1, books: 1, events: 1 })),
    );
  } finally {
    // Release the blocker before waiting for any unfinished request.
    await held.query('SELECT pg_advisory_unlock_all()').catch(() => {});
    held.release();
    await Promise.allSettled(requests);
    await fixture.close();
  }
}, 120_000);
