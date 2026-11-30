import { afterAll, beforeAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import {
  compileViewerActionBindings,
  type ViewerActionBindings,
  type ViewerActionResources,
} from '../../src/access/viewer-actions.ts';
import {
  readViewerFacts,
  readViewerFactsPage,
  prepareViewerFacts,
  prepareViewerFactsForRecheck,
  viewerFactsCurrent,
} from '../../src/library/viewer-facts.ts';
import { readViewerPersonalActionsPage } from '../../src/library/viewer-personal-actions.ts';
import { subjectViewerActionResources } from '../../src/semantic/viewer-actions.ts';
import { createCollectionReads } from '../../src/library/collection-reads.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { readSubjectSummaryObservation } from '../../src/semantic/summaries.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { AccountActor, Actor } from '../../src/request/access.ts';
import { testTokens } from '../support/test-kernel.ts';
import { restartWorker, worker } from '../community/community-driver.ts';
import {
  createSourceStatisticLifecycleFixture,
  type SourceStatisticLifecycleFixture,
} from '../rating/source-statistic-lifecycle-fixture.ts';

let fixture: SourceStatisticLifecycleFixture;
let owner: AccountActor;
const deadline = () => Date.now() + 120_000;
const deps = () => ({ pool: fixture.database.pool, access: fixture.access });
const votePath = (id: string) => `/v1/subjects/${id}/ratings/${STANDARD_QUESTION_ID}/vote`;
const inputs = (ids: string[]) => ids.map((subjectId, index) => ({ rowKey: String(index), subjectId }));
const page = (ids: string[], actor = owner, question = STANDARD_QUESTION_ID) =>
  readViewerFactsPage(deps(), actor, inputs(ids), question, deadline());
const actionClock = () => new Date();
function personalDependencies(
  resources: ViewerActionResources = subjectViewerActionResources(),
  bindings: ViewerActionBindings = compileViewerActionBindings(fixture.app.routes),
) {
  return {
    pool: fixture.database.pool,
    viewerActionRuntime: () => ({ access: fixture.access, resources, bindings, clock: actionClock }),
  };
}
const personalPage = (
  rows: readonly { rowKey: string; subjectId: string; resourceType: string }[],
  actor = owner,
  runtime = personalDependencies(),
) => readViewerPersonalActionsPage(runtime, actor, rows, STANDARD_QUESTION_ID, deadline());

function collectionReads() {
  return createCollectionReads({
    ...deps(),
    routeKey: fixture.routeKey,
    tokens: testTokens(),
    viewerPersonalActions: (...args) => readViewerPersonalActionsPage(personalDependencies(), ...args),
  });
}

beforeAll(async () => {
  fixture = await createSourceStatisticLifecycleFixture({
    nativeFigures: true,
    additionalScopes: [
      'library_entry:read', 'library_entry:list', 'definitions:read', 'definitions:activate', 'moderation:hide',
    ],
  });
  fixture.database.pool.options.max = 1;
  const context = await fixture.identityCommand('rating:vote');
  owner = context.actor;
  await fixture.database.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     SELECT 0,$1,$2,action,tstzrange(now(),NULL,'[)'),$3 FROM unnest(ARRAY['definitions:read','definitions:activate','moderation:hide']) action`,
    [GLOBAL_SUBJECT_CONTEXT, owner.accountId, randomUUID()],
  );
}, 180_000);
afterAll(async () => {
  await fixture?.close();
}, 180_000);

async function vote(id: string, units: number | null) {
  const response = await fixture.request(
    units === null ? 'DELETE' : 'PUT',
    votePath(id),
    units === null ? {} : { body: { units } },
  );
  expect(response.status, await response.clone().text()).toBe(units === null ? 204 : 200);
}
async function entry(id: string, state: string) {
  await fixture.database.admin.query(
    `INSERT INTO library.entry
    (route,account_id,subject_id,state,revision,created_at,updated_at,transaction_id,incarnation_id)
    VALUES($1,$2,$3,$4,1,now(),now(),$5,$6)`,
    [routeOf(owner.accountId), owner.accountId, id, state, randomUUID(), randomUUID()],
  );
}
async function staged(id: string) {
  const prepared = await prepareViewerFacts(deps(), owner, inputs([id]), STANDARD_QUESTION_ID, deadline());
  const result = await withReadTransaction(
    fixture.database.pool,
    (client) => readViewerFacts(client, owner, prepared),
    deadline(),
  );
  expect(result.state).toBe('current');
  return prepared;
}

bunTest.serial(
  'native merge selection reaches survivor and redirected duplicate rows with exact Entry precedence',
  async () => {
    const [original, survivor, absent] = await Promise.all([
      fixture.createSubject(),
      fixture.createSubject(),
      fixture.createSubject(),
    ]);
    await entry(original, 'paused');
    await entry(survivor, 'planned');
    await vote(original, 7);
    await fixture.merge(original, survivor);
    expect(await page([original, survivor])).toMatchObject({ state: 'unavailable', retryable: true });
    await fixture.nativeFigures!.drain();
    const expectedVote = {
      state: 'present',
      units: 7,
      revision: 1,
    };
    expect(await page([original, survivor, survivor, absent])).toMatchObject({
      state: 'current',
      rows: [
        {
          rowKey: '0',
          subjectId: original,
          entry: { entryState: 'paused' },
          vote: expectedVote,
        },
        {
          rowKey: '1',
          subjectId: survivor,
          entry: { entryState: 'planned' },
          vote: expectedVote,
        },
        { rowKey: '2', subjectId: survivor, vote: expectedVote },
        { rowKey: '3', entry: { state: 'absent' }, vote: { state: 'absent' } },
      ],
    });
    expect(await page([original], { ...owner, accountId: fixture.nativeFigures!.globalVoters[1]!.id })).toMatchObject({
      state: 'current',
      rows: [{ entry: { state: 'absent' }, vote: { state: 'absent' } }],
    });
    const reads = collectionReads();
    expect(
      await reads.withViewerFacts(owner, { members: [{ id: 'admitted', subjectId: survivor }] }, deadline()),
    ).toMatchObject({ viewerFacts: { rows: [{ rowKey: 'admitted', vote: expectedVote }] } });
    await fixture.database.admin.query('DELETE FROM library.entry WHERE account_id=$1 AND subject_id=$2', [
      owner.accountId,
      original,
    ]);
    expect(await page([original])).toMatchObject({ state: 'current', rows: [{ entry: { entryState: 'planned' } }] });
    await fixture.database.admin.query(
      "UPDATE library.entry SET state='paused',revision=2 WHERE account_id=$1 AND subject_id=$2",
      [owner.accountId, survivor],
    );
    expect(await page([survivor])).toMatchObject({
      state: 'current',
      rows: [{ entry: { state: 'present', entryState: 'paused', revision: 2 } }],
    });
    await vote(survivor, 0);
    expect(await page([original, survivor])).toMatchObject({
      state: 'current',
      rows: [{ vote: { state: 'present', units: 0 } }, { vote: { state: 'present', units: 0 } }],
    });
    await vote(survivor, null);
    expect(await page([survivor, absent])).toMatchObject({
      state: 'current',
      rows: [{ vote: { state: 'absent' } }, { vote: { state: 'absent' } }],
    });
    expect(await page(Array(100).fill(survivor))).toMatchObject({ state: 'current', rows: expect.any(Array) });
    await expect(page(Array(101).fill(survivor))).rejects.toThrow('at most 100 rows');
    await expect(
      readViewerFactsPage(
        deps(),
        owner,
        [{ rowKey: 'x'.repeat(16_384), subjectId: survivor }],
        STANDARD_QUESTION_ID,
        deadline(),
      ),
    ).rejects.toThrow('16384');
  },
  180_000,
);

bunTest.serial(
  'selected row and account changes withhold stale assembly, while unchanged same-input visits complete',
  async () => {
    const id = await fixture.createSubject();
    await vote(id, 8);
    const unchanged = await staged(id);
    expect(await viewerFactsCurrent(deps(), owner, unchanged, deadline())).toBe(true);
    const changed = await staged(id);
    await vote(id, 9);
    expect(
      await withReadTransaction(fixture.database.pool, (client) => readViewerFacts(client, owner, changed), deadline()),
    ).toMatchObject({ state: 'unavailable', reason: 'currentness' });
    expect(await viewerFactsCurrent(deps(), owner, changed, deadline())).toBe(false);
    expect(await page([id])).toMatchObject({ state: 'current', rows: [{ vote: { units: 9 } }] });
    const scoped = await staged(id);
    expect(await viewerFactsCurrent(deps(), { ...owner, scopes: ['library_entry:read'] }, scoped, deadline())).toBe(
      false,
    );
    expect(await page([id], { ...owner, scopes: ['library_entry:read'] })).toMatchObject({
      state: 'current',
      rows: [{ vote: { state: 'unavailable', reason: 'scope' } }],
    });
    expect(await page([id], owner, id)).toMatchObject({
      state: 'current',
      rows: [{ vote: { state: 'unavailable', reason: 'question' } }],
    });
    const question = await staged(id);
    await fixture.database.admin.query('UPDATE rating.question SET revision=revision+1 WHERE id=$1', [
      STANDARD_QUESTION_ID,
    ]);
    try {
      expect(await viewerFactsCurrent(deps(), owner, question, deadline())).toBe(false);
    } finally {
      await fixture.database.admin.query('UPDATE rating.question SET revision=1 WHERE id=$1', [STANDARD_QUESTION_ID]);
    }
    const account = await staged(id);
    await fixture.database.admin.query('UPDATE access.account SET minimum_authn_epoch=2 WHERE account_id=$1', [
      owner.accountId,
    ]);
    try {
      expect(await viewerFactsCurrent(deps(), owner, account, deadline())).toBe(false);
    } finally {
      await fixture.database.admin.query('UPDATE access.account SET minimum_authn_epoch=1 WHERE account_id=$1', [
        owner.accountId,
      ]);
    }
  },
  180_000,
);

bunTest.serial(
  'paired viewer mapping visits reject an intervening native merge and retain duplicate and absent rows',
  async () => {
    const original = await fixture.createSubject();
    const survivor = await fixture.createSubject();
    const missing = newId(routeOf(original)! ^ 0x10);
    const actor = await fixture.access.authenticate(await fixture.bearerForScopes(['library_entry:read']), {
      pool: fixture.database.pool,
      deadline: deadline(),
    });
    if (actor.kind !== 'account') throw new Error('Expected authenticated library reader');
    const dependencies = { ...deps(), coLocatedHomes: true as const };
    const rows = inputs([original, survivor, missing, original]);
    await entry(original, 'planned');
    const observe = async () => {
      const prepared = await prepareViewerFactsForRecheck(dependencies, actor, rows, STANDARD_QUESTION_ID, deadline());
      const page = await withReadTransaction(
        fixture.database.pool,
        (client) => readViewerFacts(client, actor, prepared),
        deadline(),
      );
      expect(page).toMatchObject({
        state: 'current',
        rows: [
          { rowKey: '0', subjectId: original, entry: { entryState: 'planned' } },
          { rowKey: '1', subjectId: survivor, entry: { state: 'absent' } },
          { rowKey: '2', subjectId: missing, entry: { state: 'absent' } },
          { rowKey: '3', subjectId: original, entry: { entryState: 'planned' } },
        ],
      });
      return prepared;
    };
    expect(await viewerFactsCurrent(dependencies, actor, await observe(), deadline())).toBe(true);
    const prepared = await observe();
    expect(await viewerFactsCurrent(deps(), actor, prepared, deadline())).toBe(false);
    await fixture.merge(original, survivor);
    expect(await viewerFactsCurrent(dependencies, actor, prepared, deadline())).toBe(false);
  },
  180_000,
);

bunTest.serial(
  'late Subject disclosure loss refuses currentness and never exposes a concealed terminal',
  async () => {
    const id = await fixture.createSubject();
    await vote(id, 4);
    const prepared = await staged(id);
    const response = await fixture.request('POST', `/v1/subjects/${id}:hide`, {
      body: { reason: 'Current Subject disclosure' },
    });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await viewerFactsCurrent(deps(), owner, prepared, deadline())).toBe(false);
    expect(await page([id])).toMatchObject({
      state: 'unavailable',
      reason: 'identity',
      retryable: true,
    });
    const rows = { members: [{ id: 'concealed', subjectId: id }] };
    const reads = collectionReads();
    const concurrent = await reads.withViewerFacts(owner, rows, deadline());
    expect(concurrent.viewerFacts).toEqual({
      state: 'unavailable',
      reason: expect.stringMatching(/^(identity|currentness)$/),
      retryable: true,
    });
    // The earlier merge starts real identity-epoch publication in the Global home.
    // Hold the fixture's worker so the stable hidden identity can be checked separately.
    await worker.stop();
    try {
      const visible = await fixture.createSubject();
      const denied = await fixture.createSubject();
      await fixture.database.admin.query(
        `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
         VALUES($1,$2,$3,'subject:read','resource','(,)',$4)`,
        [routeOf(denied), denied, owner.accountId, randomUUID()],
      );
      const observe = (ids: string[], actor: Actor = owner) =>
        readSubjectSummaryObservation({ ...deps(), actor, routeKey: fixture.routeKey, deadline: deadline() }, ids);
      const publicSource = await observe([id]);
      expect(publicSource.summaries.get(id)).toBeNull();
      expect(new Set(publicSource.components.map((home) => home.partition))).toEqual(
        new Set([0, partitionOf(routeOf(id)!)]),
      );
      expect(await publicSource.current()).toBe(true);
      const concealed = await reads.withViewerFacts(owner, rows, deadline());
      expect(concealed.viewerFacts).toEqual({ state: 'unavailable', reason: 'identity', retryable: true });

      // Enter an unrelated Global write through the normal Subject command and its real routed receipt.
      const offGlobal = newId(0xffe0);
      const onGlobal = newId(1);
      const offGlobalSource = await observe([offGlobal]);
      const anonymous = await observe([offGlobal], { kind: 'anonymous' });
      const onGlobalSource = await observe([onGlobal]);
      const visibleSource = await observe([visible]);
      const deniedSource = await observe([denied]);
      expect(deniedSource.summaries.get(denied)).toBeNull();
      let globalKey: ReturnType<typeof randomUUID> | undefined;
      for (let attempt = 0; attempt < 131_072; attempt++) {
        const key = randomUUID();
        if (partitionOf(subjectTarget(fixture.routeKey, owner.accountId, key).route) === 0) {
          globalKey = key;
          break;
        }
      }
      if (!globalKey) throw new Error('Could not allocate an ordinary Subject receipt on the Global home');
      const unrelated = await fixture.createSubject(undefined, globalKey);
      expect(partitionOf(routeOf(unrelated)!)).toBe(0);
      expect(await offGlobalSource.current()).toBe(true);
      expect(await anonymous.current()).toBe(true);
      expect(await onGlobalSource.current()).toBe(false);
      expect(await visibleSource.current()).toBe(false);
      expect(await deniedSource.current()).toBe(false);
      expect(await publicSource.current()).toBe(partitionOf(routeOf(id)!) !== 0);

      const activation = (await fixture.database.admin.query<{ digest: string; head: number }>(
        'SELECT digest, head FROM semantic.definition_activation WHERE route = 0 ORDER BY head DESC LIMIT 1',
      )).rows[0]!;
      const reactivated = await fixture.request('POST', `/v1/definitions/releases/${activation.digest}:activate`, {
        body: { expected_head: activation.head },
      });
      expect(reactivated.status, await reactivated.clone().text()).toBe(200);
      expect(await offGlobalSource.current()).toBe(false);
      expect(await anonymous.current()).toBe(false);
    } finally {
      await restartWorker();
    }
  },
  180_000,
);

bunTest.serial(
  'personal action batches preserve duplicate disclosed rows and derive actions from live bindings',
  async () => {
    const id = await fixture.createSubject();
    await vote(id, 0);
    const rows = [
      { rowKey: 'home:first', subjectId: id, resourceType: 'schema:Book' },
      { rowKey: 'collection:second', subjectId: id, resourceType: 'schema:Book' },
    ];
    const writer = {
      ...owner,
      scopes: [...owner.scopes, 'library_entry:update', 'library_entry:delete'],
    };
    expect(await personalPage(rows, writer)).toMatchObject({
      state: 'current',
      rows: [
        {
          rowKey: 'home:first',
          subjectId: id,
          entry: { state: 'absent' },
          vote: { state: 'present', units: 0 },
          actions: {
            state: 'current',
            allowed: expect.arrayContaining([
              { action: 'library_entry:update', operations: expect.arrayContaining(['library_entry.put']) },
              {
                action: 'rating:vote',
                operations: expect.arrayContaining(['rating.vote_put', 'rating.vote_delete']),
              },
            ]),
          },
        },
        { rowKey: 'collection:second', subjectId: id, entry: { state: 'absent' } },
      ],
    });

    await entry(id, 'planned');
    await expect(
      readViewerPersonalActionsPage(
        personalDependencies(),
        { kind: 'anonymous' },
        rows,
        STANDARD_QUESTION_ID,
        deadline(),
      ),
    ).rejects.toThrow();
    const otherReader = { ...writer, accountId: fixture.nativeFigures!.globalVoters[1]!.id };
    expect(await personalPage(rows, otherReader)).toMatchObject({
      state: 'current',
      rows: [
        { entry: { state: 'absent' }, vote: { state: 'absent' } },
        { entry: { state: 'absent' }, vote: { state: 'absent' } },
      ],
    });

    const denied = await personalPage(rows, owner);
    expect(denied).toMatchObject({ state: 'current', rows: [{ actions: { state: 'current' } }] });
    if (denied.state !== 'current') throw new Error('Expected current personal facts');
    expect(denied.rows[0]!.actions).toMatchObject({ state: 'current' });
    expect(denied.rows[0]!.actions.state === 'current' ? denied.rows[0]!.actions.allowed : []).not.toContainEqual(
      expect.objectContaining({ action: 'library_entry:update' }),
    );

    const noActions = {
      ...owner,
      scopes: ['subject:read', 'library_entry:read', 'library_entry:list', 'definitions:read'],
    };
    expect(await personalPage(rows, noActions)).toMatchObject({
      state: 'current',
      rows: [{ actions: { state: 'current', allowed: [] } }],
    });

    const bindings = new Map(compileViewerActionBindings(fixture.app.routes));
    bindings.delete('schema:Book');
    const catalogueDenied = await personalPage(
      rows,
      writer,
      personalDependencies(subjectViewerActionResources(), bindings),
    );
    expect(catalogueDenied).toMatchObject({ state: 'current', rows: [{ actions: { state: 'current' } }] });
    if (catalogueDenied.state !== 'current' || catalogueDenied.rows[0]!.actions.state !== 'current')
      throw new Error('Expected current action catalogue result');
    expect(catalogueDenied.rows[0]!.actions.allowed).not.toContainEqual(
      expect.objectContaining({ action: 'library_entry:update' }),
    );

    expect(
      await personalPage([{ rowKey: 'unknown', subjectId: id, resourceType: 'schema:Unknown' }], writer),
    ).toMatchObject({
      state: 'current',
      rows: [{ entry: { state: 'absent' }, actions: { state: 'unavailable', reason: 'admission' } }],
    });

    const hundred = Array.from({ length: 100 }, (_, index) => ({
      rowKey: `duplicate:${index}`,
      subjectId: id,
      resourceType: 'schema:Book',
    }));
    const bounded = await personalPage(hundred, writer);
    expect(bounded).toMatchObject({ state: 'current', rows: expect.arrayContaining([{ rowKey: 'duplicate:99' }]) });
    await expect(personalPage([...hundred, hundred[0]!], writer)).rejects.toThrow('at most 100 rows');
    await expect(
      personalPage([{ rowKey: 'x'.repeat(16_384), subjectId: id, resourceType: 'schema:Book' }], writer),
    ).rejects.toThrow('16384');
  },
  240_000,
);

bunTest.serial(
  'personal action failures and changing mounted operations never publish stale permissions',
  async () => {
    const id = await fixture.createSubject();
    const writer = { ...owner, scopes: [...owner.scopes, 'library_entry:update'] };
    const rows = [{ rowKey: 'feed:1', subjectId: id, resourceType: 'schema:Book' }];
    const baseSubject = subjectViewerActionResources().get('semantic.subject')!;
    const failingResources = new Map(subjectViewerActionResources());
    failingResources.set('semantic.subject', {
      ...baseSubject,
      async read() {
        throw new Error('subject action dependency failed');
      },
    });
    expect(await personalPage(rows, writer, personalDependencies(failingResources))).toMatchObject({
      state: 'current',
      rows: [{ entry: { state: 'absent' }, actions: { state: 'unavailable', reason: 'dependency' } }],
    });

    const originalBindings = compileViewerActionBindings(fixture.app.routes);
    const changedBindings = new Map(originalBindings);
    changedBindings.set(
      'semantic.subject',
      (originalBindings.get('semantic.subject') ?? []).filter((binding) => binding.action !== 'rating:vote'),
    );
    let runtimeReads = 0;
    const changingRuntime = {
      pool: fixture.database.pool,
      viewerActionRuntime: () => {
        runtimeReads++;
        return {
          access: fixture.access,
          resources: subjectViewerActionResources(),
          bindings: runtimeReads >= 3 ? changedBindings : originalBindings,
          clock: actionClock,
        };
      },
    };
    expect(await personalPage(rows, writer, changingRuntime)).toMatchObject({
      state: 'current',
      rows: [{ actions: { state: 'unavailable', reason: 'currentness' } }],
    });
  },
  240_000,
);

bunTest.serial(
  'personal action finalization detects Entry, account, question and identity changes',
  async () => {
    const id = await fixture.createSubject();
    const survivor = await fixture.createSubject();
    const writer = { ...owner, scopes: [...owner.scopes, 'library_entry:update'] };
    const rows = [{ rowKey: 'feed:2', subjectId: id, resourceType: 'schema:Book' }];
    const book = subjectViewerActionResources().get('schema:Book')!;
    const withPreparation = (prepare: NonNullable<typeof book.prepare>) => {
      const resources = new Map(subjectViewerActionResources());
      resources.set('schema:Book', { ...book, prepare });
      return personalDependencies(resources);
    };

    await entry(id, 'planned');
    let changedEntry = false;
    const entryChange = withPreparation(async () => {
      if (!changedEntry) {
        changedEntry = true;
        await fixture.database.admin.query(
          'UPDATE library.entry SET revision=revision+1 WHERE account_id=$1 AND subject_id=$2',
          [owner.accountId, id],
        );
      }
      return book;
    });
    expect(await personalPage(rows, writer, entryChange)).toMatchObject({
      state: 'unavailable',
      reason: 'currentness',
    });
    await fixture.database.admin.query('DELETE FROM library.entry WHERE account_id=$1 AND subject_id=$2', [
      owner.accountId,
      id,
    ]);

    let fencedAccount = false;
    const accountChange = withPreparation(async () => {
      if (!fencedAccount) {
        fencedAccount = true;
        await fixture.database.admin.query('UPDATE access.account SET minimum_authn_epoch=2 WHERE account_id=$1', [
          owner.accountId,
        ]);
      }
      return book;
    });
    try {
      expect(await personalPage(rows, writer, accountChange)).toMatchObject({
        state: 'unavailable',
        reason: 'currentness',
      });
    } finally {
      await fixture.database.admin.query('UPDATE access.account SET minimum_authn_epoch=1 WHERE account_id=$1', [
        owner.accountId,
      ]);
    }

    let retiredQuestion = false;
    const questionChange = withPreparation(async () => {
      if (!retiredQuestion) {
        retiredQuestion = true;
        await fixture.database.admin.query('UPDATE rating.question SET revision=revision+1 WHERE id=$1', [
          STANDARD_QUESTION_ID,
        ]);
      }
      return book;
    });
    try {
      expect(await personalPage(rows, writer, questionChange)).toMatchObject({
        state: 'unavailable',
        reason: 'currentness',
      });
    } finally {
      await fixture.database.admin.query('UPDATE rating.question SET revision=1 WHERE id=$1', [STANDARD_QUESTION_ID]);
    }

    let merged = false;
    const identityChange = withPreparation(async () => {
      if (!merged) {
        merged = true;
        await fixture.merge(id, survivor);
      }
      return book;
    });
    try {
      expect(await personalPage(rows, writer, identityChange)).toMatchObject({
        state: 'unavailable',
        reason: 'currentness',
      });
    } finally {
      await fixture.nativeFigures!.drain();
    }
  },
  300_000,
);

bunTest.serial(
  'personal action responses enforce the complete serialized response cap',
  async () => {
    const id = await fixture.createSubject();
    const writer = { ...owner, scopes: [...owner.scopes, 'library_entry:update'] };
    const originalBindings = compileViewerActionBindings(fixture.app.routes);
    const bindings = new Map(originalBindings);
    const existing = [...(bindings.get('schema:Book') ?? [])];
    const update = existing.find((binding) => binding.action === 'library_entry:update')!;
    while (existing.length < 256)
      existing.push({
        ...update,
        operationId: `library_entry.test_${'x'.repeat(180)}_${existing.length}`,
      });
    bindings.set('schema:Book', existing);
    const rows = Array.from({ length: 100 }, (_, index) => ({
      rowKey: `large:${index}`,
      subjectId: id,
      resourceType: 'schema:Book',
    }));
    expect(
      await personalPage(rows, writer, personalDependencies(subjectViewerActionResources(), bindings)),
    ).toMatchObject({
      state: 'unavailable',
      reason: 'response_limit',
      retryable: false,
    });
  },
  240_000,
);
