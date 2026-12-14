import { afterAll, expect, test } from 'bun:test';
import type { Account } from '../../../../specs/community-driver.ts';
import { PageReadBudget, publicInverseVisit, readPage, type PageRead } from '../../src/presentation/reads.ts';
import globalRanges from '../../src/semantic/global-inbound-links-by-property.sql';
import emptyPeers from '../../src/semantic/global-empty-inverse-peers.sql';
import currentRelations from '../../src/semantic/current-relations-read.sql';
import releaseBodies from '../../src/semantic/definitions-read-bodies.sql';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { actorOf } from '../../src/request/access.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { encodeSession } from '../../src/tokens/session.ts';
import { closePublicInverseVisit } from '../../src/semantic/public-inverse.ts';
import readPending from '../../src/semantic/merge-read-projection-pending.sql';
import readIdentities from '../../src/semantic/read-related-identities.sql';
import readLabels from '../../src/semantic/read-related.sql';
import readRelated from '../../src/semantic/read-subject-related-states.sql';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  restartWorker,
  worker,
} from './community-driver.ts';
import { characterRequest, createCharacterWork } from './character-journey.ts';

afterAll(closeCommunityDrivers);

type Credits = {
  links: { subject: string; label: string; assertion: { value: { content: string } } }[];
  next: string | null;
};

test('readers browse a Character’s linked works in both directions and immediately lose a withdrawn credit', async () => {
  const driver = await createCommunityDriver();
  const { system, observer } = communityFixtureRuntime();
  const { subjectOwner, outsider } = await driver.provision();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, workId } = await createCharacterWork(driver, subjectOwner);
  const path = (id: string) => `/v1/subjects/${id}`;
  const ids = [workId];
  const title = (n: number, language: string) => (language === 'en' ? `Commentary ${n}` : `評點本 ${n}`);
  const browse = async (actor: Account | null, language: string, expected: string[], withdrawn?: string) => {
    const credits = await characterRequest<Credits>(driver, {
      actor,
      method: 'GET',
      path: `${path(characterId)}/links?property=schema%3Acharacter&language=${language}&limit=20`,
    });
    expect(credits.next).toBeNull();
    expect(credits.links.map(({ subject }) => subject).sort()).toEqual([...expected].sort());
    for (const link of credits.links) {
      expect(link.assertion.value.content).toBe(characterId);
      if (link.subject !== workId) expect(link.label).toBe(title(ids.indexOf(link.subject), language));
    }
    if (withdrawn) {
      expect(JSON.stringify(credits)).not.toContain(withdrawn);
      expect(JSON.stringify(credits)).not.toContain(title(ids.indexOf(withdrawn), language));
    }
    return credits;
  };
  const open = async (actor: Account | null, language: string) => {
    const page = await characterRequest<{
      reads: Record<string, { status: number; body?: Partial<Credits> & { subject?: { id: string } } }>;
    }>(driver, {
      actor,
      method: 'POST',
      path: '/v1/pages:read',
      body: { target: { subject: characterId }, languages: [language] },
    });
    expect(
      Object.values(page.reads).some(({ status, body }) => status === 200 && body?.subject?.id === characterId),
    ).toBeTrue();
    return page;
  };
  const visit = async () => {
    await settleJourneyEffects();
    for (const [actor, language] of [
      [null, 'zh-Hant'],
      [outsider, 'en'],
    ] as const) {
      const offered = 12;
      let started = 0;
      const samples: number[][] = [];
      try {
        while (started < offered) {
          started++;
          const offset = observer.records.length;
          const start = performance.now();
          const direct = await browse(actor, language, ids);
          const linked = performance.now(),
            pageOffset = observer.records.length;
          const overview = await open(actor, language);
          const end = performance.now();
          const calls = observer.records.slice(pageOffset);
          const lists = Object.values(overview.reads).filter(
            (item) => item.status === 200 && Array.isArray(item.body?.links),
          );
          expect(lists).toHaveLength(5);
          expect(lists.filter((item) => item.body!.links!.length === 0 && item.body!.next === null)).toHaveLength(4);
          expect(lists.find((item) => item.body!.links!.length)?.body?.links).toEqual(direct.links);
          expect(
            calls.filter(
              ({ statement }) => statement === emptyPeers.sql || statement === emptyPeers['~standard'].query.text,
            ),
          ).toHaveLength(1);
          expect(
            calls.filter(
              ({ statement }) => statement === globalRanges.sql || statement === globalRanges['~standard'].query.text,
            ),
          ).toHaveLength(1);
          // The fresh close checks every scanned holder, even across eight homes.
          // Its visible terminal Works still need summaries, but only the target
          // remains for the separate identity probe on this same snapshot.
          const current = calls.filter(
            ({ statement }) =>
              statement === currentRelations.sql || statement === currentRelations['~standard'].query.text,
          );
          expect(current).toHaveLength(1);
          const home = calls.filter(({ connectionId }) => connectionId === current[0]!.connectionId);
          const point = home.indexOf(current[0]!);
          const pending = home.findLastIndex(({ statement }, index) =>
            index < point && statement === readPending['~standard'].query.text,
          );
          expect(pending).toBeGreaterThanOrEqual(0);
          expect(home[point + 1]?.statement).toBe(releaseBodies.sql);
          expect(home[point + 2]?.statement).toBe(readIdentities.sql);
          expect(home[point + 2]?.parameters).toEqual([
            ...readIdentities['~standard'].query.encode({
              routes: [routeOf(characterId)!],
              subject_ids: [characterId],
              partition_nos: [partitionOf(routeOf(characterId)!)],
            }),
          ]);
          expect(home.slice(pending, point).some(({ statement }) => /^(?:BEGIN|COMMIT|ROLLBACK)\b/i.test(statement)))
            .toBeFalse();
          const statements = observer.records.slice(offset, pageOffset);
          samples.push([
            linked - start,
            pageOffset - offset,
            end - linked,
            observer.records.length - pageOffset,
            statements.filter(({ statement }) => statement === readRelated.sql).length,
            statements.filter(({ statement }) => statement === readPending['~standard'].query.text).length,
            statements.filter(({ statement }) => statement === readIdentities.sql).length,
            statements.filter(({ statement }) => statement === readLabels.sql).length,
          ]);
        }
      } finally {
        console.info(
          'character-credits',
          JSON.stringify({
            count: ids.length,
            reader: actor ? 'account' : 'guest',
            language,
            offered,
            started,
            failed: started - samples.length,
            unissued: offered - started,
            samples,
          }),
        );
      }
      // One related visibility batch and one pending-merge probe even
      // when each work belongs to a different partition.
      for (const sample of samples) expect(sample.slice(4)).toEqual([1, 1, 1, 0]);
    }
  };
  await visit();
  for (let n = 1; n < 8; n++) {
    const { subject } = await characterRequest<{ subject: { id: string } }>(
      driver,
      {
        actor: subjectOwner,
        method: 'POST',
        path: '/v1/subjects',
        body: {
          type: 'schema:Book',
          labels: { en: title(n, 'en'), 'zh-Hant': title(n, 'zh-Hant') },
          statements: {
            'schema:character': [
              { property: { id: 'schema:character' }, value: { type: 'value', content: characterId } },
            ],
          },
        },
      },
      201,
    );
    ids.push(subject.id);
  }
  await visit();
  const withdrawn = ids[3]!;
  for (const actor of [null, outsider]) {
    const { relations } = await characterRequest<{ relations: { target: string }[] }>(driver, {
      actor,
      method: 'GET',
      path: `${path(withdrawn)}/relations?property=schema%3Acharacter`,
    });
    expect(relations.map(({ target }) => target)).toEqual([characterId]);
  }
  // Keep the link projection stale throughout the removal and the next visit.
  await worker.stop();
  try {
    await characterRequest(driver, {
      actor: subjectOwner,
      method: 'POST',
      path: `${path(withdrawn)}:takedown`,
      body: { notice: { complaint: 'Withdrawn Character credit', received_at: new Date().toISOString() } },
    });
    for (const [actor, language] of [
      [null, 'zh-Hant'],
      [outsider, 'en'],
    ] as const) {
      const wire = JSON.stringify(await open(actor, language));
      expect(wire).not.toContain(withdrawn);
      expect(wire).not.toContain(title(3, language));
      await browse(
        actor,
        language,
        ids.filter((id) => id !== withdrawn),
        withdrawn,
      );
      await characterRequest(driver, { actor, method: 'GET', path: path(withdrawn) }, 404);
    }
  } finally {
    await restartWorker();
  }
}, 180_000);

test('a paged author credit proves different-sized empty lists only with the observed Subject home', async () => {
  const driver = await createCommunityDriver();
  const { system, kernel } = communityFixtureRuntime();
  const { subjectOwner, subject } = await driver.provision();
  const { authorId: id } = subject;
  await bootstrapProfile(system.database.pool, platformProfile());
  await characterRequest(
    driver,
    {
      actor: subjectOwner,
      method: 'POST',
      path: '/v1/subjects',
      body: {
        type: 'schema:Book',
        labels: { en: 'A second work by the same author' },
        statements: { 'schema:author': [{ property: { id: 'schema:author' }, value: { type: 'value', content: id } }] },
      },
    },
    201,
  );
  await settleJourneyEffects();
  const session = { ring: system.tokenKeys, scope: 'anonymous' };
  // A token for an unused partition could stall the ordinary projection wait.
  // Select a real covered checkpoint to isolate only the Subject-home mismatch.
  const {
    rows: [foreign],
  } = await system.database.pool.query<{ partition: number; epoch: number; position: string }>(
    `SELECT p.partition_no AS partition, p.epoch, c.position::text FROM core.consumer_checkpoint c
     JOIN core.partition p USING (partition_no)
     WHERE c.consumer='semantic_links' AND c.position>0 AND p.partition_no<>$1 AND p.write_state='active'
     ORDER BY p.partition_no LIMIT 1`,
    [partitionOf(routeOf(id)!)],
  );
  if (!foreign) throw new Error('Missing covered foreign home');
  const reads = {
    side: { kind: 'links', id, property: 'rezics:sideStoryOf', limit: 24 },
    works: { kind: 'links', id, property: 'schema:author', limit: 1 },
    version: { kind: 'links', id, property: 'rezics:alternativeVersion', limit: 3 },
  } as const;
  for (const otherHome of [false, true]) {
    const incoming = new Request('https://content.test/v1/pages:read');
    const budget = new PageReadBudget();
    const visit = publicInverseVisit(id, { kind: 'anonymous' }, incoming);
    const calls: string[] = [];
    const nativePeers = new Map<string, unknown>();
    const page = await readPage({
      incoming,
      session,
      budget,
      reads,
      inverse: { visit, unlikely: (property) => property !== 'schema:author' },
      async dispatch(request) {
        const property = new URL(request.url).searchParams.get('property')!;
        calls.push(property);
        const response = await kernel.handle(request);
        if (property !== 'schema:author') nativePeers.set(property, await response.clone().json());
        if (otherHome && property === 'schema:author')
          response.headers.set(
            SESSION_HEADER,
            encodeSession(session.ring, session.scope, [
              { partition: foreign.partition, epoch: foreign.epoch, position: BigInt(foreign.position) },
            ]),
          );
        return response;
      },
    });
    expect(calls[0]).toBe('schema:author');
    expect(calls).toHaveLength(otherHome ? 3 : 1);
    expect(budget.reads).toBe(3);
    expect(budget.cost).toBe(28);
    expect(page.results.works!.body).toMatchObject({ links: [expect.any(Object)], next: expect.any(String) });
    expect(nativePeers.size).toBe(otherHome ? 2 : 0);
    for (const key of ['side', 'version'] as const) {
      const item = page.results[key]!;
      expect(item.status).toBe(200);
      expect(item.body).toMatchObject({ links: [], next: null });
      // A fallback must preserve the native freshness even if the receiver is still behind.
      if (otherHome) expect(item.body).toEqual(nativePeers.get(reads[key].property));
      else
        expect(item.body).toEqual({
          links: [],
          next: null,
          freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
        });
    }
    expect(visit.complete()).toBe(otherHome);
    const guard = new Request(incoming);
    guard.headers.set(SESSION_HEADER, page.session!);
    const closed = await readPage({
      incoming: guard,
      session,
      reads: { guard: { kind: 'subject', id } },
      dispatch: (native) => visit.dispatch(native, async (bound) => kernel.handle(bound)),
    });
    expect(closed.results.guard!.status).toBe(200);
    expect(visit.complete()).toBeTrue();
  }
}, 180_000);

test('each property needs its own native Global proof and the page still needs a fresh closing reader', async () => {
  const driver = await createCommunityDriver();
  const { system, kernel, observer } = communityFixtureRuntime();
  const { subjectOwner, member, outsider } = await driver.provision();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, workId } = await createCharacterWork(driver, subjectOwner);
  await settleJourneyEffects();
  const session = { ring: system.tokenKeys, scope: 'anonymous' };
  const groups = ['rezics:sideStoryOf', 'wdt:P144', 'rezics:alternativeVersion', 'rezics:bangumiRelatedTo'];
  for (const mode of ['empty', 'populated', 'unbound', 'missing', 'denied', 'credential', 'detached', 'changed']) {
    const names = [...groups];
    // The last peer is a real row on Global, absent on the nil UUID context.
    if (mode === 'populated') names[3] = 'schema:character';
    if (mode === 'missing') names[3] = 'test:UnknownProperty';
    const reads: Record<string, PageRead> = {};
    for (const [i, property] of names.entries())
      reads[`g${i}`] = { kind: 'links', id: characterId, limit: 12, property };
    reads.alias = reads.g0!;
    const budget = new PageReadBudget();
    const request = new Request('https://content.test/v1/pages:read');
    const visit = publicInverseVisit(
      characterId,
      mode === 'credential'
        ? { kind: 'account', accountId: workId, clientId: 'test', authnEpoch: 1, requestedBy: null, scopes: [] }
        : { kind: 'anonymous' },
      request,
    );
    const offset = observer.records.length;
    const calls: string[] = [];
    const page = await readPage({
      incoming: request,
      session,
      budget,
      reads,
      inverse: { visit, unlikely: () => true },
      async dispatch(native) {
        calls.push(new URL(native.url).searchParams.get('property')!);
        if (mode === 'denied' && calls.length === 1) return Response.json({ code: 'not_found' }, { status: 404 });
        return kernel.handle(mode === 'unbound' ? new Request(native) : native);
      },
    });
    const grouped = ['empty', 'populated', 'detached', 'changed'].includes(mode);
    if (mode === 'populated') expect(calls).toEqual([names[0]!, 'schema:character']);
    else expect(calls).toHaveLength(grouped ? 1 : 4);
    const probes = observer.records
      .slice(offset)
      .filter(({ statement }) => statement === emptyPeers.sql || statement === emptyPeers['~standard'].query.text);
    expect(probes).toHaveLength(grouped ? 1 : 0);
    expect(budget.reads).toBe(4);
    expect(budget.cost).toBe(48);
    expect(page.results.alias).toBe(page.results.g0);
    expect(page.results.g0!.status).toBe(mode === 'denied' ? 404 : 200);
    expect(page.results.g3!.status).toBe(mode === 'missing' ? 400 : 200);
    if (mode === 'populated') expect(page.results.g3!.body).toMatchObject({ links: [{ subject: workId }], next: null });
    if (!grouped) {
      expect(visit.complete()).toBe(mode !== 'credential');
      continue;
    }
    for (const [key, child] of Object.entries(page.results)) {
      if (mode === 'populated' && key === 'g3') continue;
      expect(child.body).toEqual({
        links: [],
        next: null,
        freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
      });
    }
    expect(page.results.g0!.body).not.toBe(page.results.g1!.body);
    expect(visit.complete()).toBeFalse();
    const incoming = new Request(request);
    incoming.headers.set(SESSION_HEADER, page.session!);
    const closed = await readPage({
      incoming,
      session,
      reads: { guard: { kind: 'subject', id: characterId } },
      dispatch: (native) =>
        visit.dispatch(native, async (bound) => {
          if (mode === 'changed') request.headers.set('authorization', 'Bearer replaced');
          return kernel.handle(mode === 'detached' ? new Request(bound) : bound);
        }),
    });
    expect(closed.results.guard!.status).toBe(200);
    expect(visit.complete()).toBe(mode === 'empty' || mode === 'populated');
  }

  // Keep the same genuine bearer and same visible Subject. Model a changed
  // authenticated identity at the trusted handoff to the closing reader.
  for (const mode of ['identical', 'account', 'scope', 'client', 'epoch', 'delegation', 'mutated']) {
    const request = new Request('https://content.test/v1/pages:read', {
      headers: { authorization: `Bearer ${member.bearer}` },
    });
    const actor = await actorOf(system.access, request, {
      pool: system.database.pool,
      deadline: Date.now() + 30_000,
      signal: request.signal,
    });
    if (actor.kind !== 'account') throw new Error('Account required');
    const captured = { ...actor, scopes: [...actor.scopes] };
    const visit = publicInverseVisit(characterId, captured, request);
    const reads: Record<string, PageRead> = {};
    for (const [i, property] of groups.entries())
      reads[`g${i}`] = { kind: 'links', id: characterId, limit: 12, property };
    const signed = { ring: system.tokenKeys, scope: `account:${actor.accountId}` };
    let calls = 0;
    const page = await readPage({
      incoming: request,
      session: signed,
      reads,
      inverse: { visit, unlikely: () => true },
      async dispatch(child) {
        calls++;
        return kernel.handle(child);
      },
    });
    expect(calls).toBe(1);
    expect(visit.complete()).toBeFalse();
    if (mode === 'mutated') captured.scopes.push('extra:read');
    const incoming = new Request(request);
    incoming.headers.set(SESSION_HEADER, page.session!);
    const closed = await readPage({
      incoming,
      session: signed,
      reads: { guard: { kind: 'subject', id: characterId } },
      dispatch: (child) =>
        visit.dispatch(child, async (bound) => {
          if (mode !== 'identical' && mode !== 'mutated') {
            const changed = {
              ...actor,
              ...(mode === 'account' ? { accountId: outsider.id } : {}),
              ...(mode === 'scope' ? { scopes: [...actor.scopes, 'extra:read'] } : {}),
              ...(mode === 'client' ? { clientId: actor.clientId + '-other' } : {}),
              ...(mode === 'epoch' ? { authnEpoch: actor.authnEpoch + 1 } : {}),
              ...(mode === 'delegation' ? { requestedBy: actor.requestedBy ? null : outsider.id } : {}),
            };
            closePublicInverseVisit(bound, changed, characterId);
          }
          return kernel.handle(bound);
        }),
    });
    // Even a subsequent real success on the exact Request cannot repair a
    // different credential presented at the one-use boundary.
    expect(closed.results.guard!.status).toBe(200);
    expect(visit.complete()).toBe(mode === 'identical');
  }
}, 120_000);
