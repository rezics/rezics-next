import { afterAll, expect, test } from 'bun:test';
import type { Realm } from '../../../../specs/community-driver.ts';
import type { Candidate, Subject } from '../../../../specs/semantic-driver.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import {
  aliasFact,
  aliasProperty,
  characterRequest,
  createCharacterWork,
  grantCharacterContribution,
  readCharacter,
  selectStatement,
} from './character-journey.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
} from './community-driver.ts';

afterAll(closeCommunityDrivers);

const intensive = process.env.REZICS_CHARACTER_REACH === '1';
const widths = intensive ? [1, 8, 64] : [2];
const spellings = ['Pao-yü', 'Jia Pao-yu', 'Jia Baoyu'];

type View = { realm?: Realm; pinned: boolean };
type Page = {
  context: { id: string; population: { kind: string; id?: string; title?: string } };
  reads: Record<string, { status: number; body?: { subject?: Subject } }>;
};
type Footprint = {
  revisions: number;
  work: number;
  publications: number;
  localHeads: number;
  events: number;
  workflows: number;
  frontier: number;
  witnesses: number;
};

function record(event: string, data: object) {
  if (intensive) console.info('character-reach', JSON.stringify({ event, ...data }));
}

test(
  'a Global correction reaches each inherited Character view and preserves every local selection',
  async () => {
    record('plan', { widths, surfaces: ['anonymous page', 'signed detail'], sweeps: 2 });
    const driver = await createCommunityDriver();
    const { owner, subjectOwner, outsider } = await driver.provision();
    const { observer, system } = communityFixtureRuntime();
    await bootstrapProfile(system.database.pool, platformProfile());
    const { characterId, statementId, workId } = await createCharacterWork(driver, subjectOwner);
    const initial = await readCharacter(driver, characterId);
    const citation = initial.statements[aliasProperty]![0]!.references;
    expect(citation[0]!.parts[0]!.value.content).toContain('https://zh.wikisource.org/');
    await grantCharacterContribution(driver, subjectOwner, owner);
    const subject = '/v1/subjects/' + characterId;
    const views: View[] = [{ pinned: false }];
    const candidates = () =>
      characterRequest<{ adoption: { head: number } | null; candidates: Candidate[] }>(driver, {
        method: 'GET',
        path: subject + '/candidates?' + new URLSearchParams({ context: GLOBAL_CONTEXT, property: aliasProperty }),
        actor: subjectOwner,
      });
    const footprint = async () =>
      (
        await queryCommunityDatabase<Footprint>(
          `SELECT
           (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$1::uuid) AS revisions,
           (SELECT count(*)::int FROM semantic.revision WHERE subject_id=$2::uuid) AS work,
           (SELECT count(*)::int FROM community.publication WHERE subject_id=$1::uuid) AS publications,
           (SELECT count(*)::int FROM semantic.adoption WHERE subject_id=$1::uuid AND context_id<>$3::uuid)
             AS "localHeads",
           (SELECT count(*)::int FROM core.outbox WHERE subject=$1::text) AS events,
           (SELECT count(*)::int FROM dbos.workflow_status) AS workflows,
           (SELECT count(*)::int FROM core.history_event_consumer
             WHERE consumer='community_realm_dependency_frontiers' AND state='open') AS frontier,
           (SELECT count(*)::int FROM community.realm_discovery_tuple_witness WHERE state<>'ready') AS witnesses`,
          [characterId, workId, GLOBAL_CONTEXT],
        )
      )[0]!;
    const measured = async <T>(operation: () => Promise<T>) => {
      const sql = observer.records.length;
      const cpu = process.cpuUsage();
      const start = performance.now();
      const result = await operation();
      const end = performance.now();
      const { user, system } = process.cpuUsage(cpu);
      return {
        result,
        start,
        end,
        cost: { ms: end - start, sql: observer.records.length - sql, cpuMs: (user + system) / 1000 },
      };
    };

    let current = statementId;
    for (const [round, width] of widths.entries()) {
      // Every Context and association is real. Use the addressed page for the witness.
      // A newly created Realm need not appear on the first page of the directory.
      const added = await measured(async () => {
        while (views.length <= width) {
          const ordinal = views.length;
          const title = 'Readers of the Red Chamber ' + ordinal;
          const create = <T>(path: string, body: unknown) =>
            characterRequest<T>(driver, { actor: owner, method: 'POST', path, body }, 201);
          const { context } = await create<{ context: { id: string } }>('/v1/contexts', { labels: { en: title } });
          const { realm } = await create<{ realm: Realm }>('/v1/realms', {
            title,
            visibility: 'public',
            contextId: context.id,
          });
          expect(realm.contextId).toBe(context.id);
          await create('/v1/realms/' + realm.realmId + '/publications', { subjectId: characterId });
          const pinned = ordinal % 4 === 2;
          if (pinned) await selectStatement(driver, characterId, owner, context.id, statementId);
          views.push({ realm, pinned });
        }
      });
      const pins = views.filter((view) => view.pinned).length;
      expect(new Set(views.map((v) => v.realm?.contextId ?? GLOBAL_CONTEXT)).size).toBe(width + 1);
      expect(new Set(views.map((v) => v.realm?.realmId)).size).toBe(width + 1);
      const setup = await measured(settleJourneyEffects);
      record('setup', { width, pins, added: added.cost, drain: setup.cost, effects: setup.result });
      const proposal = await measured(() =>
        characterRequest<{ candidate: string }>(
          driver,
          {
            actor: owner,
            method: 'POST',
            path: subject + '/candidates',
            body: { statement: aliasFact(spellings[round]!) },
          },
          201,
        ),
      );
      const { candidate } = proposal.result;
      const accept = await measured(() =>
        characterRequest(driver, {
          actor: subjectOwner,
          method: 'POST',
          path: subject + '/candidates/' + candidate + ':accept',
          body: { context: GLOBAL_CONTEXT, expected_head: null },
        }),
      );
      const list = await measured(candidates);
      await settleJourneyEffects();
      const before = await footprint();
      expect(before.publications).toBe(width);
      record('review', { width, proposal: proposal.cost, accept: accept.cost, list: list.cost, before });
      const sweep = async (phase: 'accepted' | 'selected', at: number) => {
        let changed = 0;
        for (const [ordinal, { realm, pinned }] of views.entries()) {
          const context = realm?.contextId ?? GLOBAL_CONTEXT;
          const expected = pinned ? statementId : phase === 'selected' ? candidate : current;
          const surfaces = ordinal % 2 === 0 ? ['page', 'detail'] : ['detail', 'page'];
          for (const surface of surfaces) {
            const item = { phase, width, ordinal, surface, pinned };
            let issued = false;
            let completed = false;
            try {
              issued = true;
              const visit = await measured(async () => {
                if (surface === 'detail')
                  return { entry: await readCharacter(driver, characterId, outsider, context, 'en') };
                const page = await characterRequest<Page>(driver, {
                  method: 'POST',
                  actor: null,
                  path: '/v1/pages:read',
                  body: {
                    target: { subject: characterId, ...(realm && { realm: realm.realmId }) },
                    languages: ['zh-Hant'],
                  },
                });
                const entry = Object.values(page.reads).find(
                  ({ status, body }) => status === 200 && body?.subject?.id === characterId,
                )?.body?.subject;
                return { entry, page };
              });
              completed = true;
              const { entry } = visit.result;
              if ('page' in visit.result && visit.result.page && realm) {
                expect(visit.result.page.context).toEqual({
                  id: context,
                  population: { kind: 'realm', id: realm.realmId, title: realm.title },
                });
              }
              expect(entry?.id).toBe(characterId);
              expect(entry?.context).toBe(context);
              const statements = entry?.statements[aliasProperty];
              expect(statements?.map((fact) => fact.id)).toEqual([expected]);
              expect(statements?.[0]?.references).toEqual(citation);
              record('read', {
                ...item,
                ...visit.cost,
                startMs: visit.start - at,
                observedMs: visit.end - at,
                changed: phase === 'selected' && expected !== (pinned ? statementId : current),
              });
            } catch (error) {
              record('failed', { ...item, issued, completed });
              throw error;
            }
          }
          if (phase === 'selected' && !pinned && current !== expected) changed++;
        }
        return changed;
      };
      // Acceptance alone cannot replace a selected statement. Acknowledgement
      // of the separate adoption starts the clock for the first eligible visit.
      expect(await sweep('accepted', accept.end)).toBe(0);
      const adoption = await measured(() =>
        characterRequest(driver, {
          actor: subjectOwner,
          method: 'POST',
          path: subject + ':adopt',
          body: {
            context: GLOBAL_CONTEXT,
            property: aliasProperty,
            mode: 'replace',
            selection: [{ candidate, rank: 'preferred' }],
            expected_head: list.result.adoption?.head ?? null,
          },
        }),
      );
      record('adopt', { width, ...adoption.cost });
      const changed = await sweep('selected', adoption.end);
      expect(changed).toBe(1 + width - pins);
      const drain = await measured(settleJourneyEffects);
      const after = await footprint();
      record('complete', {
        width,
        pins,
        changed,
        after,
        sinceAckMs: drain.end - adoption.end,
        drain: drain.cost,
        effects: drain.result,
      });
      expect(after).toMatchObject({
        revisions: before.revisions + 1,
        work: before.work,
        publications: before.publications,
        localHeads: before.localHeads,
        events: before.events + 1,
      });
      const history = await candidates();
      for (const id of new Set([statementId, current, candidate]))
        expect(history.candidates.find((row) => row.id === id)?.statement.references).toEqual(citation);
      current = candidate;
    }
    record('passed', {});
  },
  intensive ? 600_000 : 180_000,
);
