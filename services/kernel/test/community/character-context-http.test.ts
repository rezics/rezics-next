import { afterAll, expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { publicInverseVisit, readPage, type PageRead } from '../../src/presentation/reads.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { actorOf } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { Subject } from '../../../../specs/semantic-driver.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { LINKS_PROJECTED } from '../../src/semantic/events.ts';
import emptyPeers from '../../src/semantic/global-empty-inverse-peers.sql';
import { armRelationReceiver, settleRelationReceiver } from '../../src/semantic/relation-receiver-coverage.ts';
import listOutboundLinks from '../../src/semantic/list-outbound-links-by-property.sql';
import privateLinks from '../../src/semantic/private-links.sql';
import readSources from '../../src/semantic/read-subject-property-sources.sql';
import readSlots from '../../src/semantic/slots-read-operations.sql';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import { closeCommunityDrivers, communityFixtureRuntime, createCommunityDriver } from './community-driver.ts';
import {
  aliasProperty,
  characterRequest,
  createCharacterWork,
  grantCharacterContribution,
  readCharacter,
  selectStatement,
} from './character-journey.ts';
import { adoptCharacter } from './character-realm.ts';

afterAll(closeCommunityDrivers);

test('a fandom can add a local Character relation while another reader has an empty preview open', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner } = await driver.provision();
  const { observer, system, kernel } = communityFixtureRuntime();
  const { characterId, statementId } = await createCharacterWork(driver, subjectOwner);
  const context = (await adoptCharacter(driver, owner, characterId, 'Community readings')).realm.contextId;
  await selectStatement(driver, characterId, owner, context, statementId);
  await settleJourneyEffects();
  const property = 'rezics:relatedCharacterIdentity';
  for (const [actor, language] of [
    [null, 'zh-Hant'],
    [owner, 'en'],
  ] as const) {
    const offered = 12;
    let started = 0;
    const samples: number[][] = [];
    try {
      while (started < offered) {
        started++;
        const offset = observer.records.length;
        const start = performance.now();
        const entry = await readCharacter(driver, characterId, actor, context, language);
        const ms = performance.now() - start;
        const statements = observer.records.slice(offset).map(({ statement }) => statement);
        const count = (sql: string) => statements.filter((statement) => statement === sql).length;
        expect(entry.statements[aliasProperty]!.map(({ id }) => id)).toEqual([statementId]);
        expect(entry.statements[property] ?? []).toEqual([]);
        samples.push([
          ms,
          statements.length,
          count(readSources['~standard'].query.text),
          count(listOutboundLinks['~standard'].query.text),
          count(privateLinks['~standard'].query.text),
        ]);
      }
    } finally {
      console.info(
        'character-context',
        JSON.stringify({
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
    // One exact source probe replaces all of this empty holder's ordered
    // merges and additional private listings, including the signed visits.
    for (const sample of samples) expect(sample.slice(2)).toEqual([1, 0, 0]);
  }

  const target = (
    await characterRequest<{ subject: Subject }>(
      driver,
      {
        actor: subjectOwner,
        method: 'POST',
        path: '/v1/subjects',
        body: { type: 'wd:Q95074', labels: { en: 'The stone of the story' } },
      },
      201,
    )
  ).subject.id;
  const path = `/v1/subjects/${characterId}`;
  const { candidate } = await characterRequest<{ candidate: string }>(
    driver,
    {
      actor: subjectOwner,
      method: 'POST',
      path: `${path}/candidates`,
      body: {
        statement: {
          property: { id: property },
          value: { type: 'value', content: target },
          references: [
            {
              parts: [
                {
                  property: { id: 'schema:url' },
                  value: { type: 'value', content: 'https://example.test/reader-interpretation' },
                },
              ],
            },
          ],
        },
      },
    },
    201,
  );
  await characterRequest(driver, {
    actor: owner,
    method: 'POST',
    path: `${path}/candidates/${candidate}:accept`,
    body: { context, expected_head: null },
  });
  await settleJourneyEffects();

  // A local-only credit must keep its own read even when every Global range is empty.
  const incomingLinks = async (closingContext?: string) => {
    const incoming = new Request('https://content.test/v1/pages:read');
    const visit = publicInverseVisit(target, { kind: 'anonymous' }, incoming, context);
    const session = { ring: system.tokenKeys, scope: 'anonymous' };
    const reads: Record<string, PageRead> = {};
    const properties = ['rezics:sideStoryOf', 'wdt:P144', 'rezics:alternativeVersion', property];
    for (const [index, name] of properties.entries())
      reads[name === property ? 'local' : 'peer' + index] = {
        kind: 'links',
        id: target,
        property: name,
        context,
        limit: 12,
      };
    let calls = 0;
    const page = await readPage({
      incoming,
      session,
      reads,
      inverse: { visit, unlikely: () => true },
      async dispatch(request) {
        calls++;
        return kernel.handle(request);
      },
    });
    if (calls < properties.length) {
      expect(visit.complete()).toBeFalse();
      const guard = new Request(incoming);
      guard.headers.set(SESSION_HEADER, page.session!);
      const closed = await readPage({
        incoming: guard,
        session,
        reads: { guard: { kind: 'subject', id: target, ...(closingContext && { context: closingContext }) } },
        dispatch: (request) => visit.dispatch(request, async (child) => kernel.handle(child)),
      });
      expect(closed.results.guard!.status).toBe(200);
      expect(visit.complete()).toBe(closingContext === context);
    }
    return { calls, local: page.results.local };
  };
  expect(await incomingLinks(context)).toMatchObject({ calls: 1, local: { status: 200, body: { links: [] } } });
  // The same authorized Subject in Global cannot close a community observation.
  expect((await incomingLinks()).calls).toBe(1);

  // The same empty range needs current coverage on both snapshots. Arm it
  // between them, then settle it between the next pair in the opposite order.
  const route = routeOf(target)!;
  const publication = { id: newId(route), generation: 1 };
  const ranges = [{ route, subject: target, inbound: true, property }];
  for (const change of [armRelationReceiver, settleRelationReceiver]) {
    const seek = observer.hold({ statement: emptyPeers['~standard'].query.text }, 'after');
    const opening = incomingLinks(context);
    try {
      await Promise.race([
        seek.entered,
        opening.then(() => {
          throw new Error('Missing scoped inverse probe');
        }),
      ]);
      await runCommand(system.database.pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
        expect(await change(tx, publication, ranges)).toBeTrue();
        return { value: null, events: [{ type: LINKS_PROJECTED, data: { subjects: [target] } }] };
      });
    } finally {
      seek.release();
    }
    const page = await opening;
    expect(page.calls).toBe(2);
    expect(page.local!.status).toBe(change === armRelationReceiver ? 503 : 200);
  }
  expect((await incomingLinks(context)).calls).toBe(1);

  // The holder and its relation checks must agree on one authorized snapshot.
  const barrier = observer.hold({ statement: readSlots['~standard'].query.text }, 'after');
  const pending = readCharacter(driver, characterId, null, context);
  try {
    await Promise.race([
      barrier.entered,
      pending.then(() => {
        throw new Error('Missing holder snapshot');
      }),
    ]);
    await characterRequest(driver, {
      actor: owner,
      method: 'POST',
      path: `${path}:adopt`,
      body: {
        context,
        property,
        target,
        mode: 'replace',
        expected_head: null,
        selection: [{ candidate, rank: 'normal' }],
      },
    });
  } finally {
    barrier.release();
  }
  expect((await pending).statements[property] ?? []).toEqual([]);
  await settleJourneyEffects();
  expect(await incomingLinks(context)).toMatchObject({
    calls: 2,
    local: { status: 200, body: { links: [{ subject: characterId, statement: candidate }] } },
  });
  for (const actor of [null, owner]) {
    const entry = await readCharacter(driver, characterId, actor, context);
    expect(entry.statements[property]?.map(({ id }) => id)).toEqual([candidate]);
    expect((await readCharacter(driver, characterId, actor)).statements[property] ?? []).toEqual([]);
  }
}, 180_000);

test('a Context reading keeps private account assertions isolated across disclosure and retraction', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner, outsider, contextId } = await driver.provision();
  const { system, kernel, observer } = communityFixtureRuntime();
  const target = (
    await ensureAccountAgent(system.database.pool, { account: owner.id, kind: 'person', name: 'Author of the reading' })
  ).subject.id;
  await grantCharacterContribution(driver, subjectOwner, owner);
  const person = (
    await characterRequest<{ subject: Subject }>(
      driver,
      {
        actor: subjectOwner,
        method: 'POST',
        path: '/v1/subjects',
        body: { type: 'schema:Person', labels: { en: 'Pen name' } },
      },
      201,
    )
  ).subject.id;
  const property = 'rezics:penNameOf';
  const { candidate } = await characterRequest<{ candidate: string }>(
    driver,
    {
      actor: owner,
      method: 'POST',
      path: `/v1/subjects/${person}/candidates`,
      body: { statement: { property: { id: property }, value: { type: 'value', content: target }, references: [] } },
    },
    201,
  );
  const verify = async (disclosed: boolean, privateAccess: boolean) => {
    await settleJourneyEffects();
    for (const actor of [null, outsider, owner, subjectOwner]) {
      const subject = await readCharacter(driver, person, actor, contextId);
      const allowed = disclosed || (privateAccess && (actor === owner || actor === subjectOwner));
      expect((subject.statements[property] ?? []).map(({ id }) => id)).toEqual(allowed ? [candidate] : []);
      if (!allowed) expect(JSON.stringify(subject)).not.toContain(target);
    }
    // An ordinary account reader can see its private inverse. Even an exact
    // mounted request with the same credentials cannot join a public set here.
    const request = new Request(`https://content.test/v1/subjects/${target}/links?property=${property}&limit=2`, {
      headers: { authorization: `Bearer ${owner.bearer}` },
    });
    const actor = await actorOf(system.access, request, {
      pool: system.database.pool,
      deadline: Date.now() + 30_000,
      signal: request.signal,
    });
    const visit = publicInverseVisit(target, actor, request);
    const offset = observer.records.length;
    const response = await visit.dispatch(request, async (native) => kernel.handle(native), [
      { property, limit: 2 },
      { property: 'rezics:alternativeVersion', limit: 12 },
    ]);
    expect(response.status).toBe(200);
    const { links } = (await response.json()) as { links: { statement: string }[] };
    expect(links.map(({ statement }) => statement)).toEqual(disclosed || privateAccess ? [candidate] : []);
    expect(
      observer.records
        .slice(offset)
        .some(({ statement }) => statement === emptyPeers.sql || statement === emptyPeers['~standard'].query.text),
    ).toBeFalse();
  };
  await verify(false, true);
  await characterRequest(driver, { actor: owner, method: 'POST', path: `/v1/statements/${candidate}/disclose` });
  await verify(true, false);
  await characterRequest(driver, { actor: owner, method: 'POST', path: `/v1/statements/${candidate}/retract` });
  await verify(false, false);
}, 180_000);
