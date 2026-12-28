import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createKernelClient, type RatingQuestionDirectory, type RatingQuestionDirectoryQuery } from '@rezics/client';
import type { Account, Method } from '../../../../specs/community-driver.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { ProblemError } from '../../src/http/problem.ts';
import type { Access, Actor } from '../../src/request/access.ts';
import { readSelectedQuestionDirectory } from '../../src/rating/question-directory.ts';
import { routeOf } from '../../src/route/route.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
} from '../community/community-driver.ts';

function afterSecondPreparation(access: Access, action: string, work: () => Promise<void>): Access {
  const prepare = access.prepare;
  if (!prepare) throw new Error('The native Access fixture has no preparation hook');
  let matching = 0;
  return new Proxy(access, {
    get(target, property, receiver) {
      if (property === 'prepare')
        return async (...args: Parameters<NonNullable<Access['prepare']>>) => {
          const evidence = await prepare.apply(target, args);
          if (args[1] === action && ++matching === 2) await work();
          return evidence;
        };
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

test('selected question pages requalify the caller and lifecycle after native source reads', async () => {
  const driver = await createCommunityDriver();
  try {
    const fixture = await driver.provision();
    const { system, kernel } = communityFixtureRuntime();
    const call = (method: Method, path: string, actor: Account | null, body?: unknown, key = randomUUID()) =>
      driver.request({ method, path, actor, body, key: JSON.stringify(key) });
    const json = async (response: Response, status = 200): Promise<any> => {
      if (response.status !== status) throw new Error(`${response.status}: ${await response.text()}`);
      return response.json();
    };
    const deadline = () => Date.now() + 30_000;
    const actor = (account: Account) =>
      system.access.authenticate(account.bearer, { pool: system.database.pool, deadline: deadline() });
    const page = (access: Access, caller: Actor, realmId?: string, after: string | null = null, generation?: string) =>
      readSelectedQuestionDirectory(
        { pool: system.database.pool, access },
        caller,
        {
          after,
          limit: 20,
          ...(realmId === undefined ? {} : { realmId }),
          ...(generation === undefined ? {} : { lifecycleGeneration: generation }),
        },
        deadline(),
      );

    const realm = (
      await json(
        await call('POST', '/v1/realms', fixture.owner, {
          title: 'Protected questions',
          visibility: 'protected',
          contextId: fixture.contextId,
        }),
        201,
      )
    ).realm as { realmId: string };
    const realmId = realm.realmId;
    const memberPath = `/v1/realms/${realmId}/members`;
    await json(await call('POST', memberPath, fixture.owner, { accountId: fixture.member.id }), 202);
    await driver.settle();
    const realmResource = { route: routeOf(realmId), id: realmId };
    await json(
      await call('POST', '/v1/grants', fixture.owner, {
        resource: realmResource,
        subject: { kind: 'account', id: fixture.member.id },
        actions: ['realm:manage'],
        valid: '(,)',
      }),
      201,
    );

    let mounted = kernel;
    const client = createKernelClient('https://content.test', {
      headers: { authorization: `Bearer ${fixture.member.bearer}` },
      fetch: ((input, init) => mounted.handle(new Request(input, init))) as typeof fetch,
    });
    const definition = {
      meaning: 'Assess this work using its stated scale.',
      label: 'Canonical question wording',
      grain: 'work' as const,
      scale: { min: 0, max: 10, displayStep: 1 },
    };
    const question = (await json(
      await call('POST', `/v1/realms/${realmId}/rating-questions`, fixture.member, definition),
      201,
    )) as { id: string };
    const member = await actor(fixture.member);
    const beforeLabel = await page(system.access, member, realmId);
    expect(beforeLabel.ratingQuestions[0]).toMatchObject({
      id: question.id,
      revision: 1,
      label: definition.label,
      canonicalLabel: definition.label,
      labelRevision: 1,
      grain: 'work',
      scale: definition.scale,
    });

    // The same caption can describe distinct measurements. Resume through the
    // tie by ID and bind even the literal, pre-normalization prefix.
    const createKey = { headers: { 'idempotency-key': JSON.stringify(randomUUID()) } };
    const author = client.realms({ realmId })['rating-questions'];
    const created = await author.post(definition, createKey);
    expect(created.status).toBe(201);
    expect((await author.post(definition, createKey)).data).toEqual(created.data);
    const directory = client['rating-questions'];
    const work = { realm: realmId, grain: 'work', limit: 1 } as const;
    const names = { ...work, prefix: 'ＣANON' } satisfies RatingQuestionDirectoryQuery;
    const tied = (await directory.get({ query: names })).data!;
    expect(tied.next).toBeString();
    const resume = { ...names, cursor: tied.next! };
    const last = (await directory.get({ query: resume })).data!;
    expect([...tied.ratingQuestions, ...last.ratingQuestions].map(({ id }) => id)).toEqual(
      [question.id, created.data!.id].sort(),
    );
    expect(last.next).toBeNull();
    for (const query of [
      { ...resume, prefix: 'canon' },
      { ...resume, grain: 'release' as const },
      { ...work, cursor: resume.cursor },
      { realm: realmId, limit: 1, cursor: resume.cursor },
    ])
      expect((await directory.get({ query })).error?.value).toMatchObject({ code: 'invalid_cursor' });
    for (const filter of ['prefix=x&prefix=y', 'grain=work&grain=work', 'prefix=%00', 'prefix=' + 'ﬀ'.repeat(33)])
      expect((await call('GET', `/v1/rating-questions?realm=${realmId}&${filter}`, fixture.member)).status).toBe(400);

    const relabelDuringRead = afterSecondPreparation(system.access, 'realm:read', async () => {
      const result = await directory({ questionId: question.id }).label.put(
        { expectedLabelRevision: 1, label: 'Corrected display caption' },
        { headers: { 'idempotency-key': JSON.stringify(randomUUID()) } },
      );
      expect(result.status).toBe(200);
    });
    await expect(
      readSelectedQuestionDirectory(
        { pool: system.database.pool, access: relabelDuringRead },
        member,
        { realmId, after: null, limit: 1, names: { grain: 'work', prefix: names.prefix, afterName: null } },
        deadline(),
      ),
    ).rejects.toMatchObject({ code: 'invalid_cursor' });
    const corrected = await page(system.access, member, realmId, undefined, beforeLabel.lifecycleGeneration);
    expect(corrected.lifecycleGeneration).toBe(beforeLabel.lifecycleGeneration);
    const relabelled = corrected.ratingQuestions.find(({ id }) => id === question.id);
    expect(relabelled).toMatchObject({
      revision: 1,
      label: 'Corrected display caption',
      canonicalLabel: definition.label,
      labelRevision: 2,
      grain: 'work',
      scale: definition.scale,
    });

    expect((await directory.get({ query: resume })).error?.value).toMatchObject({ code: 'invalid_cursor' });
    expect((await directory.get({ query: names })).data).toEqual({ ratingQuestions: [created.data], next: null });
    expect((await directory.get({ query: { ...work, prefix: 'correct' } })).data).toEqual({
      ratingQuestions: [relabelled],
      next: null,
    });
    const crossRealm = (await directory.work.get({ query: { prefix: 'corrected display' } })).data!;
    expect(crossRealm.rows).toEqual([
      {
        question: relabelled,
        community: { id: realmId, title: 'Protected questions', address: null, summary: '' },
      },
    ]);
    expect((await client.realms.$labels.post({ ids: [realmId] })).data).toEqual({
      realms: [crossRealm.rows[0]!.community],
    });
    expect((await directory.get({ query: { ...work, prefix: 'C%' } })).data).toEqual({
      ratingQuestions: [],
      next: null,
    });
    const browse = (await directory.get({ query: work })).data!;
    expect(browse.ratingQuestions).toEqual([created.data]);
    expect(browse.next).toBeString();
    const first = await directory.get({ query: { realm: realmId, limit: 1 } });
    expect(first.status).toBe(200);
    const selected: RatingQuestionDirectory = first.data!;
    expect(selected.ratingQuestions).toHaveLength(1);
    expect(selected.next).toBeString();
    const rawFirst = selected.ratingQuestions[0]!;
    const point = directory({ questionId: rawFirst.id });
    expect((await point.get()).data).toEqual(rawFirst);
    expect(
      (
        await point.$retire.post(
          { expectedLifecycleRevision: 1 },
          {
            headers: { 'idempotency-key': JSON.stringify(randomUUID()) },
          },
        )
      ).status,
    ).toBe(200);
    expect((await directory.get({ query: { realm: realmId, limit: 1, cursor: selected.next! } })).status).toBe(400);
    expect((await directory.get({ query: { ...work, cursor: browse.next! } })).status).toBe(400);
    const restart = await directory.get({ query: { realm: realmId, limit: 1 } });
    expect(restart.status).toBe(200);
    expect(restart.data?.ratingQuestions).toEqual([]);
    expect(restart.data?.next).toBeString();
    const continuation = { query: { realm: realmId, limit: 1, cursor: restart.data!.next! } };
    const resumed = await directory.get(continuation);
    expect(resumed.status).toBe(200);
    expect(resumed.data?.ratingQuestions).toHaveLength(1);
    expect((await directory.get(continuation)).data).toEqual(resumed.data);
    expect((await directory.get({ query: work })).data).toEqual(resumed.data);
    expect(
      (await directory.work.get({ query: { prefix: 'c' } })).data?.rows
        .filter(({ community }) => community.id === realmId)
        .map(({ question }) => question),
    ).toEqual(resumed.data!.ratingQuestions);
    // Restore the raw first row so the observation races below select active definitions.
    await json(
      await call('POST', `/v1/rating-questions/${rawFirst.id}:restore`, fixture.member, {
        expectedLifecycleRevision: 2,
      }),
    );
    expect((await directory.get({ query: { ...work, prefix: '' } })).data?.next).toBeString();

    const unavailable = afterSecondPreparation(system.access, 'realm:read', async () => {
      throw new ProblemError('partition_unavailable');
    });
    const frontier = await directory.get({ query: { realm: realmId, limit: 1 } });
    const retryInput = { query: { realm: realmId, limit: 1, cursor: frontier.data!.next! } };
    const expectedRetry = await directory.get(retryInput);
    mounted = createKernel({
      pool: system.database.pool,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      access: unavailable,
    });
    const failed = await directory.get(retryInput);
    expect(failed.status).toBe(503);
    expect(failed.error?.value).toMatchObject({ code: 'partition_unavailable', retryable: true });
    expect(failed.data).toBeNull();
    expect((await directory.get(retryInput)).data).toEqual(expectedRetry.data);
    mounted = kernel;
    const concealed = await directory.get({
      query: { ...work, prefix: 'missing' },
      headers: { authorization: `Bearer ${fixture.outsider.bearer}` },
    });
    expect(concealed.status).toBe(404);
    expect(concealed.error?.value).toMatchObject({ code: 'not_found' });

    const readGrant = {
      resource: realmResource,
      subject: { kind: 'account', id: fixture.outsider.id },
      actions: ['realm:read'],
      valid: '(,)',
    };
    await json(await call('POST', '/v1/grants', fixture.owner, readGrant), 201);
    const outsider = await actor(fixture.outsider);
    expect((await page(system.access, outsider, realmId)).ratingQuestions[0]?.id).toBe(question.id);
    const revokedAccess = afterSecondPreparation(system.access, 'realm:read', async () => {
      await json(await call('POST', '/v1/grants:revoke', fixture.owner, readGrant));
    });
    await expect(page(revokedAccess, outsider, realmId)).rejects.toMatchObject({ code: 'not_found' });

    const retirementAccess = afterSecondPreparation(system.access, 'realm:read', async () => {
      await json(
        await call('POST', `/v1/rating-questions/${question.id}:retire`, fixture.member, {
          expectedLifecycleRevision: rawFirst.id === question.id ? 3 : 1,
        }),
      );
    });
    await expect(page(retirementAccess, member, realmId)).rejects.toMatchObject({ code: 'invalid_cursor' });
    const historical = await json(await call('GET', `/v1/rating-questions/${question.id}`, fixture.member));
    expect(historical).toMatchObject({
      revision: 1,
      label: 'Corrected display caption',
      canonicalLabel: definition.label,
      lifecycle: { state: 'retired', revision: rawFirst.id === question.id ? 4 : 2 },
    });
    expect((await page(system.access, member, realmId)).ratingQuestions.map(({ id }) => id)).toEqual([
      created.data!.id,
    ]);

    // An earlier page of matching releases must not hide a later Work question.
    await system.database.pool.query(
      `INSERT INTO rating.question
         (id, owner_id, realm_id, revision, meaning, label, grain, minimum_units, maximum_units, step_units)
       SELECT ($1 || lpad(to_hex(n), 8, '0'))::uuid, $2, $3, 1, 'Judge this edition', 'Canonical edition',
              'release', 0, 10, 1
       FROM generate_series(1, 21) AS n`,
      [`00000001-0000-7000-8000-${routeOf(realmId)!.toString(16).padStart(4, '0')}`, fixture.member.id, realmId],
    );
    expect((await directory.get({ query: names })).data).toEqual({ ratingQuestions: [created.data], next: null });
    const all = { realm: realmId, prefix: names.prefix };
    const editions = (await directory.get({ query: all })).data!;
    expect(editions.ratingQuestions.map(({ grain }) => grain)).toEqual(Array(20).fill('release'));
    const combined = (await directory.get({ query: { ...all, cursor: editions.next! } })).data!;
    expect(combined.ratingQuestions.map(({ grain }) => grain)).toEqual(['release', 'work']);
    expect(combined.next).toBeNull();

    const globalCaller = await actor(fixture.member);
    const afterLast = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
    expect(await page(system.access, globalCaller, undefined, afterLast)).toMatchObject({
      ratingQuestions: [],
      after: null,
      hasMore: false,
    });
    // Authentication has already captured the account. Change the authority checked on the final Global read.
    let deniedAtRecheck = false;
    const globalAccess = afterSecondPreparation(system.access, 'definitions:read', async () => {
      const denial = await system.database.pool.query(
        `INSERT INTO access.resource_denial (route, resource_id, subject_id, action, reason, valid, transaction_id)
         VALUES ($1, $2, $3, 'definitions:read', 'resource', '(,)'::tstzrange, $4)`,
        [GLOBAL_CONTEXT.route, GLOBAL_CONTEXT.id, fixture.member.id, randomUUID()],
      );
      deniedAtRecheck = denial.rowCount === 1;
    });
    await expect(page(globalAccess, globalCaller, undefined, afterLast)).rejects.toMatchObject({ code: 'not_found' });
    expect(deniedAtRecheck).toBe(true);
  } finally {
    await driver.close();
    await closeCommunityDrivers();
  }
}, 600_000);
