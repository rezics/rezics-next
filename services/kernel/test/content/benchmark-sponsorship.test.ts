import { expect, test } from 'bun:test';
import type { SponsorQuote } from '../../src/benchmarks/provider.ts';
import { sponsorship } from '../../src/content/benchmarks/sponsorship.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('concurrent sponsored calls, a lost reply and withdrawal preserve one private expense per leg', async () => {
  const f = await postPublicationFixture();
  try {
    const accountId = f.author.actor.accountId;
    const route = routeOf(accountId)!;
    const path = '/v1/accounts/' + accountId + '/benchmarks';
    const { subject } = await f.command('/v1/subjects', { type: 'rezics:Benchmark', labels: { en: 'Sponsorship' } });
    const { id: version } = await f.command(
      path,
      {
        kind: 'publish',
        subjectId: subject.id,
        title: 'Fixture',
        version: '1',
        category: 'writing',
        mode: 'exact',
        outputType: 'text',
        visibility: 'private',
        tasks: [{ input: 'Question', expected: 'Answer' }],
        permissionConfirmed: true,
      },
      200,
    );
    const releaseId = Bun.randomUUIDv7();
    // Install existing claims directly. No provider configuration or send path in this fixture.
    const claims = [Bun.randomUUIDv7(), Bun.randomUUIDv7()];
    for (const id of claims) {
      await f.pool.query(
        `INSERT INTO content.benchmark_entry
          (version_id,id,author_id,task,state,release_id,payload,summary,started_at)
         VALUES ($1,$2,$3,0,'running',$4,$5,'{}',now())`,
        [version, id, accountId, releaseId, { kind: 'run', target: { releaseId, provider: 'Example' } }],
      );
    }
    const reserve = (id: string) =>
      sponsorship(f.pool, { version_id: version, id, author_id: accountId, owner_id: accountId, route }, 'target');
    const quote = (): SponsorQuote => ({
      requestId: Bun.randomUUIDv7(),
      releaseId,
      provider: 'Example',
      model: 'fixture',
      accountId,
      outputType: 'text',
      maxInput: 80,
      maxOutput: 20,
      inputPicoUsd: 1n,
      outputPicoUsd: 1n,
      maximumPicoUsd: 100n,
      dailyPicoUsd: 150n,
      accountDailyPicoUsd: null,
    });
    const attempts = await Promise.allSettled(claims.map((id) => reserve(id)(quote())));
    const winners = attempts.filter((attempt) => attempt.status === 'fulfilled');
    expect(winners).toHaveLength(1);
    const first = claims[attempts.findIndex((attempt) => attempt.status === 'fulfilled')]!;
    const next = claims.find((id) => id !== first)!;
    const usage = { inputTokens: 3, outputTokens: 2 };
    await winners[0]!.value(usage);
    await winners[0]!.value(usage);
    await expect(reserve(first)(quote())).rejects.toMatchObject({ code: 'unavailable' });
    await expect(reserve(next)({ ...quote(), accountDailyPicoUsd: 104n })).rejects.toMatchObject({
      code: 'budget_exceeded',
    });
    const uncertain = quote();
    await reserve(next)(uncertain);
    await f.command(path, { kind: 'withdraw', id: version }, 200);
    const history = path + '/usage';
    const current = await f.call('GET', history);
    expect(current.value.days).toMatchObject([{ calls: '2', costPicoUsd: '5', held: '1', heldPicoUsd: '100' }]);
    expect(JSON.stringify(current.value)).not.toContain(releaseId);
    expect((await f.call('GET', history, undefined, { other: true })).status).not.toBe(200);
    expect((await f.call('GET', '/v1/benchmarks/usage')).status).toBe(403);

    const operator = nativeOperator(f.system);
    const key = crypto.randomUUID();
    const decision = { evidenceId: crypto.randomUUID(), outcome: { kind: 'verified', ...usage } };
    const reconcile = () =>
      f.system.kernel.handle(
        new Request('https://content.test/v1/benchmarks/usage/' + uncertain.requestId + ':reconcile', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + operator.bearer,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
          },
          body: JSON.stringify(decision),
        }),
      );
    expect((await reconcile()).status).toBe(409);
    // Age the private fixture by a whole day so the UTC accounting bucket still matches.
    await f.pool.query(
      `UPDATE content.benchmark_sponsor_call SET day=day-1,created_at=created_at-interval '24 hours' WHERE account_id=$1`,
      [accountId],
    );
    await f.pool.query(`UPDATE content.benchmark_sponsor_day SET day=day-1 WHERE scope_id IN ($1,$2)`, [
      accountId,
      GLOBAL_CONTEXT,
    ]);
    for (let i = 0; i < 2; i++) {
      const resolved = await reconcile();
      expect(resolved.status).toBe(200);
      expect(await resolved.json()).toEqual({ id: uncertain.requestId, state: 'captured', costPicoUsd: '5' });
    }
    expect((await f.call('GET', history)).value.days).toMatchObject([
      {
        calls: '2',
        costPicoUsd: '10',
        inputTokens: '6',
        outputTokens: '4',
        held: '0',
        heldPicoUsd: '0',
      },
    ]);
  } finally {
    await f.close();
  }
}, 180000);
