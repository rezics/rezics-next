import { expect, spyOn, test } from 'bun:test';
import type { Pool } from 'pg';
import { runCommand } from '../../src/command/command.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import type { EmptyRecoveryEnvelope } from '../../src/search/empty-recovery.ts';
import { readFreshness } from '../../src/search/freshness.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
import * as recovery from '../../src/search/recovery-freshness.ts';
import { createReleasedDiscoveryFixture, discoveryStatement } from '../support/released-discovery.ts';

test('empty Discovery and filtered Subject prefixes require one current frontier across both publications', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const native = fixture.search!;
    let pool!: Pool;
    const origin = await native.startDefaultSearchServer(() => {}, {
      httpPermits: 1,
      observeHttp(serverPool) {
        pool = serverPool;
        return async (_, handle) => handle();
      },
    });
    const tag = await fixture.createSubject('skos:Concept', 'Sea stories');
    const title = 'quincechroniclesa';
    const add = (name: string, amount: string) =>
      fixture.createSubject('schema:Book', name, {
        'schema:keywords': [discoveryStatement('schema:keywords', tag.id)],
        'schema:wordCount': [discoveryStatement('schema:wordCount', { amount, unit: '1' })],
      });
    const eligible = await add(title, '+100000');
    // A single rejected positive relation disqualifies a whole Suggest window.
    // Keep that independent prefix separate from the eligible spelling.
    const tooShort = await add('zqxchroniclesb', '+99999');
    await native.converge([eligible, tooShort], Date.now() + 320_000);
    const miss = 'quincechroniclesz';
    const visit = async (text = miss, emptyRecovery?: false) => {
      const response = await fetch(new URL('/v1/subjects:search', origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          representation: 'discovery-v1',
          text,
          languages: ['zh-Hant', 'en'],
          limit: 10,
          kindPage: { limit: 8 },
          filter: {
            and: [
              { type: { in: ['schema:Book'] } },
              { statement: { property: 'schema:keywords', in: [tag.id] } },
              { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
            ],
          },
          emptyRecovery,
          emptyRecoveryActions: [{ kind: 'edit-query' }],
        }),
      });
      const page = (await response.json()) as {
        as_of: string;
        hits: { key: { id: string } }[];
        emptyRecovery?: EmptyRecoveryEnvelope;
        code?: string;
      };
      // Only the known matching setup visit may wait for the original publication.
      if (
        text === title &&
        ((response.status === 503 && (page.code === 'index_not_ready' || page.code === 'semantic_not_ready')) ||
          (response.status === 200 && page.hits.length === 0))
      )
        return;
      expect(response.status).toBe(200);
      expect(page.hits.map(({ key }) => key.id)).toEqual(text === title ? [eligible.id] : []);
      return page;
    };
    const until = Date.now() + 120_000;
    while (!(await visit(title, false))) {
      if (Date.now() >= until) throw Error('Book publication did not settle');
      await Bun.sleep(250);
    }
    const {
      rows: [active],
    } = await fixture.inspect<{ generation: number }>(
      "SELECT generation::int FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 AND state='active'",
      [native.indexPrefix],
    );
    const pair = () =>
      Promise.all([native.freshness(), readFreshness(pool, discoveryConsumer(native.indexPrefix, active!.generation))]);
    const pauseCaughtUp = async () => {
      const deadline = Date.now() + 60_000;
      while ((await pair()).some((stream) => stream.behind)) {
        if (Date.now() >= deadline) throw Error('Consumer checkpoints did not settle');
        await Bun.sleep(250);
      }
      await native.indexing('paused');
      expect((await pair()).map((stream) => stream.behind)).toEqual([0, 0]);
    };
    await pauseCaughtUp();
    const read = recovery.readDiscoveryRecoveryFreshness;
    const observe = spyOn(recovery, 'readDiscoveryRecoveryFreshness');
    try {
      expect((await visit(title))?.hits).toHaveLength(1);
      expect((await visit(miss, false))?.emptyRecovery).toBeUndefined();
      expect(observe).not.toHaveBeenCalled();
      let opened = '';
      observe.mockImplementationOnce(async (...args) => {
        const observed = await read(...args);
        if (observed?.behind === 0) opened = observed.asOf.toISOString();
        return observed;
      });
      const settled = await visit();
      expect(settled?.as_of).toBe(opened);
      const label = title + ' — controlled discovery test case';
      expect(settled?.emptyRecovery).toEqual({
        status: 'ready',
        alternatives: [{ query: label, label }],
        actions: [{ kind: 'edit-query' }],
      });
      expect(observe).toHaveBeenCalledTimes(1);
      const unavailable: EmptyRecoveryEnvelope = {
        status: 'unavailable',
        alternatives: [],
        actions: [{ kind: 'edit-query' }],
      };
      expect((await visit('zqxchroniclesz'))?.emptyRecovery).toEqual({ ...unavailable, status: 'preparing' });
      observe.mockResolvedValueOnce(undefined);
      expect((await visit())?.emptyRecovery).toEqual(unavailable);
      // Only Search pauses. Other workers can advance a home while those
      // controls run. Establish the actual parent cut for each overlap.
      await native.indexing('running');
      await pauseCaughtUp();
      const interleave = async (pendingAt?: string) => {
        const sampled = Promise.withResolvers<{ behind: number; at: string }>();
        const release = Promise.withResolvers<void>();
        observe.mockImplementationOnce(async (...args) => {
          const observed = await read(...args);
          if (!observed) throw Error('Missing Discovery publication');
          sampled.resolve({ behind: observed.behind, at: observed.asOf.toISOString() });
          await release.promise;
          return observed;
        });
        const answer = visit();
        let at: string;
        try {
          const before = await Promise.race([
            sampled.promise,
            answer.then(() => {
              throw Error('Missing Discovery observation');
            }),
          ]);
          at = before.at;
          if (pendingAt) {
            expect(before.behind).toBeGreaterThan(0);
            expect(at).toBe(pendingAt);
          } else expect(before.behind).toBe(0);
          await runCommand(pool, { maintenance: true, partition: 0 }, async () => ({
            value: null,
            events: searchIdentityWriterChanged(),
          }));
        } finally {
          release.resolve();
        }
        const page = await answer;
        expect(page?.as_of).toBe(at);
        return page?.emptyRecovery;
      };
      expect(await interleave()).toEqual(unavailable);
      const [subject, discovery] = await pair();
      expect(subject.behind).toBeGreaterThan(0);
      expect(discovery.behind).toBeGreaterThan(0);
      expect(subject.asOf.getTime()).toBe(discovery.asOf.getTime());
      // A second event does not displace the first pending envelope.
      expect(await interleave(discovery.asOf.toISOString())).toEqual(settled?.emptyRecovery);
    } finally {
      observe.mockRestore();
    }
  } finally {
    await fixture.close();
  }
}, 600_000);
