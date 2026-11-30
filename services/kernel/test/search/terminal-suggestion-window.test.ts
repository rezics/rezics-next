import { expect, test } from 'bun:test';
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import pg from 'pg';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, type CreatedSubject } from '../support/released-discovery.ts';

test('a native prefix has an independent read-only window and detects a withdrawal outside an empty ranking', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  type Trace = { roles: number; writes: string[]; beforeFinal?: () => Promise<void> };
  const requests = new AsyncLocalStorage<Trace>();
  const writer = new AsyncResource('prefix-writer');
  const original = pg.Client.prototype.query;
  pg.Client.prototype.query = new Proxy(original, {
    apply(target, receiver, args) {
      const trace = requests.getStore();
      const q = args[0];
      if (trace && q?.name === 'semantic_terminal_suggestion_population_v1') {
        trace.roles++;
        if (q.values[7] !== null && trace.beforeFinal) {
          const action = trace.beforeFinal;
          delete trace.beforeFinal;
          return writer.runInAsyncScope(action).then(() => Reflect.apply(target, receiver, args));
        }
      }
      const sql = typeof q === 'string' ? q : q?.text;
      if (trace && typeof sql === 'string' && /\b(?:INSERT INTO|DELETE FROM|UPDATE)\s+(?:search|semantic)\./i.test(sql))
        trace.writes.push(sql);
      return Reflect.apply(target, receiver, args);
    },
  });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    const prefix = 'nativeprefix' + crypto.randomUUID().replaceAll('-', '');
    const labels = { en: prefix + 'suffix', ja: '日本語の作品名' };
    const created = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Movie', labels },
      discoveryKey(),
    );
    expect(created.status).toBe(201);
    const subject = created.body.subject as CreatedSubject;
    const request = (text: string, trace: Trace, language?: string) =>
      requests.run(trace, () =>
        fixture.request(
          'anonymous',
          'GET',
          '/v1/subjects:suggest?q=' +
            encodeURIComponent(text) +
            '&limit=10' +
            (language ? '&languages=' + language : ''),
        ),
      );
    const until = Date.now() + 300_000;
    for (;;) {
      const trace: Trace = { roles: 0, writes: [] };
      const response = await request(prefix, trace);
      if (
        trace.roles === 2 &&
        response.status === 200 &&
        (response.body.subjects as { id: string }[]).some((row) => row.id === subject.id)
      ) {
        const hits = response.body.subjects as { id: string; labels: Record<string, string> }[];
        expect(hits.find((hit) => hit.id === subject.id)?.labels).toEqual(labels);
        expect(trace.writes).toEqual([]);
        break;
      }
      if (Date.now() > until) throw Error('Native suggestion publication did not serve its prefix');
      await Bun.sleep(350);
    }
    const chosen: Trace = { roles: 0, writes: [] };
    const japanese = await request(prefix, chosen, 'ja');
    expect(japanese.status).toBe(200);
    const selected = japanese.body.subjects as { id: string; labels: Record<string, string> }[];
    expect(selected.find((hit) => hit.id === subject.id)?.labels).toEqual({ ja: labels.ja });
    expect(chosen).toEqual({ roles: 2, writes: [] });
    const missing = 'absent' + crypto.randomUUID().replaceAll('-', '');
    const clean: Trace = { roles: 0, writes: [] };
    const empty = await request(missing, clean);
    expect(empty.status).toBe(200);
    expect(empty.body.subjects).toEqual([]);
    expect(clean).toEqual({ roles: 2, writes: [] });
    let withdrawn = false;
    const race: Trace = {
      roles: 0,
      writes: [],
      async beforeFinal() {
        const hidden = await fixture.request(
          'editor',
          'POST',
          '/v1/subjects/' + subject.id + ':hide',
          { reason: 'Change public prefix coverage before disclosure' },
          discoveryKey(),
        );
        expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
        withdrawn = true;
      },
    };
    const changed = await request(missing, race);
    expect(withdrawn).toBe(true);
    expect(race.roles).toBe(2);
    expect([409, 503]).toContain(changed.status);
    expect(changed.body).not.toHaveProperty('subjects');
    expect((await fixture.read(subject)).status).toBe(404);
  } finally {
    pg.Client.prototype.query = original;
    writer.emitDestroy();
    await fixture.close();
  }
}, 420_000);
