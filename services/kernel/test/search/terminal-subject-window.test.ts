import { expect, test } from 'bun:test';
import pg from 'pg';
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { activeRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accessCheck, type Access } from '../../src/request/access.ts';
import { mergeSubjects } from '../../src/semantic/merges.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';

/** Observe the actual Search/Semantic/PG path. The mutation callback commits through the ordinary API
 * before PostgreSQL starts the terminal population statement's fresh snapshot. */
test.each([
  ['subjects', 'hide'],
  ['subjects', 'merge'],
  ['discovery', 'hide'],
  ['discovery', 'merge'],
  ['discovery', 'account addition'],
] as const)(
  'a sparse %s page checks every native row and refuses a committed %s',
  async (family, mutation) => {
    const mixed = family === 'discovery';
    const member = mixed ? 'hits' : 'subjects';
    let commandOwner: { access: Access; pool: pg.Pool } | undefined;
    const fixture = await createReleasedDiscoveryFixture({
      version: 1,
      search: 'native',
      ...(mixed ? { mixedDiscovery: true } : {}),
      observeNativeAccess(access, pool) {
        commandOwner = { access, pool };
      },
    });
    const original = pg.Client.prototype.query;
    type Trace = { roles: number; writes: string[]; finalReturned?: boolean; beforeFinal?: () => Promise<void> };
    const traces = new AsyncLocalStorage<Trace>();
    // An independent HTTP request owns a separate pool checkout, admission lifetime and credentials.
    const writer = new AsyncResource('independent-terminal-race-request');
    pg.Client.prototype.query = new Proxy(original, {
      apply(target, receiver, args) {
        const query = args[0];
        const statement = typeof query === 'string' ? query : query?.text;
        const active = traces.getStore();
        if (
          active &&
          (mixed
            ? statement?.includes('/* semantic.terminal-discovery-population */')
            : query?.name === 'semantic_terminal_population_v1')
        ) {
          active.roles++;
          if (mixed) {
            const compiled = JSON.parse(query.values[6]);
            if (query.values[9] === null) expect(Array.isArray(compiled)).toBe(true);
            else {
              expect(compiled).toEqual({ kinds: expect.any(Array), complete: expect.any(Boolean) });
              expect(query.values[11]).toEqual(expect.any(String));
            }
          }
          if (query.values?.[mixed ? 9 : 7] !== null) {
            const apply = active.beforeFinal;
            delete active.beforeFinal;
            const final = apply
              ? writer.runInAsyncScope(apply).then(() => Reflect.apply(target, receiver, args))
              : Reflect.apply(target, receiver, args);
            return final.then((result: unknown) => {
              active.finalReturned = true;
              return result;
            });
          }
        }
        if (
          active &&
          !active.finalReturned &&
          typeof statement === 'string' &&
          /\b(?:INSERT INTO|DELETE FROM|UPDATE)\s+(?:search|semantic)\./i.test(statement)
        )
          active.writes.push(statement);
        return Reflect.apply(target, receiver, args);
      },
    });
    try {
      await fixture.setup.openFeatures(['search', 'search_advanced']);
      await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
      if (mutation === 'merge') await fixture.grantAccount('alice', ['subject:merge'], GLOBAL_CONTEXT);
      const token = 'terminal' + crypto.randomUUID().replaceAll('-', '');
      const one = await fixture.createSubject('schema:Movie', token + ' 北海');
      const other = await fixture.createSubject('schema:Book', token + ' 北海');
      const destination =
        mutation === 'merge' ? await fixture.createSubject('schema:Movie', 'Another original identity') : undefined;
      const request = (type: string, kindCursor?: string) =>
        fixture.request('anonymous', 'POST', '/v1/subjects:search', {
          ...(mixed
            ? { representation: 'discovery-v1', kindPage: { limit: 1, ...(kindCursor ? { cursor: kindCursor } : {}) } }
            : {}),
          text: token + ' 北海',
          limit: 8,
          filter: { type: { in: [type] } },
        });
      const interleave = async (probe: Trace, type: string) => {
        const end = Date.now() + 90_000;
        for (;;) {
          probe.roles = 0;
          probe.writes.length = 0;
          const reply = await traces.run(probe, () => request(type));
          if (!mixed || !probe.beforeFinal || probe.finalReturned) return reply;
          if (Date.now() >= end)
            throw new Error(
              'Mixed native writer boundary was not reached: ' +
                JSON.stringify({ status: reply.status, code: reply.body.code, roles: probe.roles }),
            );
          await Bun.sleep(300);
        }
      };
      const until = Date.now() + 300_000;
      for (;;) {
        const sample: Trace = { roles: 0, writes: [] };
        const response = await traces.run(sample, () => request('schema:Movie'));
        if (response.status === 200 && sample.roles === 2) {
          expect(response.body[member]).toEqual([
            expect.objectContaining({
              ...(mixed ? { key: expect.objectContaining({ id: one.id }) } : { id: one.id }),
              matchEvidence: expect.objectContaining({ state: 'current' }),
            }),
          ]);
          expect(response.body.next).toBeNull();
          expect(sample.writes).toEqual([]);
          if (mixed) {
            const directory = response.body.kinds as { values: { count: { kind: string } }[]; next: string };
            expect(directory.next).toBeString();
            for (const _ of [0, 1]) {
              const span: Trace = { roles: 0, writes: [] };
              const second = await traces.run(span, () => request('schema:Movie', directory.next));
              expect(second.status, JSON.stringify(second.body)).toBe(200);
              expect(span.roles).toBe(2);
              expect(span.writes).toEqual([]);
              const following = second.body.kinds as { values: { count: { kind: string; unavailable: boolean } }[] };
              expect(following.values[0]!.count.kind > directory.values[0]!.count.kind).toBe(true);
              expect(following.values[0]!.count.unavailable).toBe(true);
            }
          }
          break;
        }
        if (Date.now() >= until)
          throw new Error(
            `Terminal native Search publication not ready (HTTP ${response.status}, ${sample.roles} roles)`,
          );
        await Bun.sleep(350);
      }
      const trace: Trace = { roles: 0, writes: [] };
      const empty = await traces.run(trace, () => request('schema:Person'));
      expect(empty.status).toBe(200);
      expect(empty.body[member]).toEqual([]);
      expect(empty.body.next).toBeNull();
      expect(trace.roles).toBe(2);
      // HTTP performs a separately authorized suggestion read for empty-result recovery after FINAL.
      expect(trace.finalReturned).toBe(true);
      expect(trace.writes).toEqual([]);
      if (!mixed) expect(empty.body.emptyRecovery).toBeDefined();
      if (mutation === 'account addition') {
        const picker = (cursor?: string, languages = ['en'], extra = {}) =>
          fixture.request('anonymous', 'POST', '/v1/subjects:search', {
            representation: 'discovery-v1',
            languages,
            kindPage: { limit: 1, metadataOnly: true, ...(cursor ? { cursor } : {}) },
            ...extra,
          });
        const metadataReads: Trace = { roles: 0, writes: [] };
        const first = await traces.run(metadataReads, () => picker());
        expect(first.status).toBe(200);
        expect(Object.keys(first.body).sort()).toEqual(['as_of', 'kinds']);
        const choices = first.body.kinds as { next: string; values: { id: string }[] };
        expect(choices.values).toHaveLength(1);
        expect(Object.keys(choices.values[0]!).sort()).toEqual(['icon', 'id', 'labels']);
        expect(choices.next).toBeString();
        const next = await traces.run(metadataReads, () => picker(choices.next));
        expect(next.status).toBe(200);
        expect((next.body.kinds as typeof choices).values[0]!.id > choices.values[0]!.id).toBe(true);
        expect(metadataReads.roles).toBe(0);
        expect(metadataReads.writes).toEqual([]);
        expect((await picker(choices.next, ['fr'])).status).toBe(400);
        expect((await picker(undefined, ['en'], { text: 'a title' })).status).toBe(400);
        const broad = (cursor?: string) =>
          fixture.request('anonymous', 'POST', '/v1/subjects:search', {
            representation: 'discovery-v1',
            sort: 'id',
            limit: 1,
            filter: { kind: { in: ['schema:Book', 'schema:Movie'] } },
            kindPage: { limit: 1, ...(cursor ? { cursor } : {}) },
          });
        const before = await broad();
        expect(before.status, JSON.stringify(before.body)).toBe(200);
        expect(before.body.next).toBeString();
        const oldDirectory = before.body.kinds as { next: string; values: { count: { kind: string } }[] };
        expect(oldDirectory.next).toBeString();
        const larger: Trace = { roles: 0, writes: [] };
        const after = await traces.run(larger, () => broad(oldDirectory.next));
        expect(after.status, JSON.stringify(after.body)).toBe(200);
        expect(larger.roles).toBe(0);
        expect(
          (after.body.kinds as { values: { count: { kind: string } }[] }).values[0]!.count.kind >
            oldDirectory.values[0]!.count.kind,
        ).toBe(true);
        const addition: Trace = {
          roles: 0,
          writes: [],
          async beforeFinal() {
            await fixture.setup.discoverableAccount();
          },
        };
        const beforeBirth = await interleave(addition, 'schema:Person');
        expect(addition.finalReturned).toBe(true);
        expect(addition.roles).toBe(2);
        expect([409, 503]).toContain(beforeBirth.status);
        expect(beforeBirth.body).not.toHaveProperty(member);
        const afterBirth = await traces.run({ roles: 0, writes: [] }, () => request('schema:Movie'));
        expect(afterBirth.status, JSON.stringify(afterBirth.body)).toBe(200);
        return;
      }
      if (destination) {
        if (!commandOwner) throw new Error('Native Semantic command owner unavailable');
        const { access, pool } = commandOwner;
        const boundary = { pool, deadline: Date.now() + 10_000 };
        const actor = await access.authenticate(fixture.personas.alice.bearer, boundary);
        const resource = { route: 0, id: GLOBAL_CONTEXT };
        const check = await accessCheck(access, actor, 'subject:merge', resource, boundary);
        const release = await activeRelease(pool);
        if (!release) throw new Error('Missing active release');
        const key = crypto.randomUUID();
        let merged = false;
        const merge: Trace = {
          roles: 0,
          writes: [],
          async beforeFinal() {
            // A public merge POST accepts an asynchronous job. Exercise the actual native redirect
            // transaction, with the signed-in writer's current platform grant, at this exact boundary.
            const result = await mergeSubjects(pool, {
              subjects: [one.id, destination.id],
              survivor: destination.id,
              actor,
              release,
              idempotencyKey: key,
              digest: createHash('sha256').update(key).digest(),
              deadline: boundary.deadline,
              authorization: {
                action: 'subject:merge',
                resource,
                denied: () => new Error('Native Subject merge denied'),
                async authorize(tx, attempt) {
                  if (!(await check(tx, attempt.time))) throw new Error('Native Subject merge denied');
                  return 'execute';
                },
              },
            });
            expect([result.redirected, result.survivor]).toEqual([one.id, destination.id]);
            merged = true;
          },
        };
        const moved = await interleave(merge, 'schema:Movie');
        expect(merged).toBe(true);
        expect(merge.finalReturned).toBe(true);
        expect(merge.roles).toBe(2);
        expect([409, 503]).toContain(moved.status);
        expect(moved.body).not.toHaveProperty(member);
        const canonical = await fixture.request('anonymous', 'GET', '/v1/subjects/' + one.id);
        expect(canonical.status).toBe(308);
        expect(canonical.body.redirect).toEqual({ from: one.id, to: destination.id });
        return;
      }
      const modified = {
        ...fixture.release.definition,
        catalogue: { ...fixture.release.definition.catalogue, version: `terminal-${crypto.randomUUID()}` },
      };

      const published = await fixture.request(
        'steward',
        'POST',
        '/v1/definitions/releases',
        { release: modified },
        discoveryKey(),
      );
      expect(published.status, JSON.stringify(published.body)).toBe(201);
      const newDigest = String(published.body.digest);
      let newHead = 0;
      const releaseChange: Trace = {
        roles: 0,
        writes: [],
        async beforeFinal() {
          const changed = await fixture.request(
            'steward',
            'POST',
            `/v1/definitions/releases/${newDigest}:activate`,
            { expected_head: fixture.release.activeHead },
            discoveryKey(),
          );
          expect(changed.status, JSON.stringify(changed.body)).toBe(200);
          newHead = Number(changed.body.head);
        },
      };
      const stale = await interleave(releaseChange, 'schema:Person');
      expect(releaseChange.roles).toBe(2);
      expect(newHead).toBeGreaterThan(0);
      expect([409, 503]).toContain(stale.status);
      expect(stale.body).not.toHaveProperty(member);
      const restored = await fixture.request(
        'steward',
        'POST',
        `/v1/definitions/releases/${fixture.release.digest}:activate`,
        { expected_head: newHead },
        discoveryKey(),
      );
      expect(restored.status, JSON.stringify(restored.body)).toBe(200);
      await fixture.search!.indexing('paused');
      const interleaved: Trace = {
        roles: 0,
        writes: [],
        async beforeFinal() {
          const hidden = await fixture.request(
            'editor',
            'POST',
            `/v1/subjects/${other.id}:hide`,
            { reason: 'Withdraw a genuine candidate before final disclosure' },
            discoveryKey(),
          );
          expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
        },
      };
      const withheld = await interleave(interleaved, 'schema:Person');
      expect(interleaved.roles).toBe(2);
      expect(interleaved.beforeFinal).toBeUndefined();
      expect([409, 503]).toContain(withheld.status);
      expect(withheld.body).not.toHaveProperty(member);
      expect(withheld.body).not.toHaveProperty('next');
      expect((await fixture.read(other)).status).toBe(404);
    } finally {
      pg.Client.prototype.query = original;
      writer.emitDestroy();
      await fixture.close();
    }
  },
  420_000,
);
