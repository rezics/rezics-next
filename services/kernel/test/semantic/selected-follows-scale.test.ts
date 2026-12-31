import { expect, test } from 'bun:test';
import type { Subject } from '../../../../specs/semantic-driver.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

test('ordinary Book edits ignore unrelated slots, retain a large path and invalidate a changed prefix', async () => {
  const native = await createReleasedDiscoveryFixture({ version: 1 });
  const property = 'wdt:P155';
  const book = 'schema:Book';
  try {
    const leaves = [];
    for (let index = 0; index < 18; index++) leaves.push(await native.createSubject(book, 'Prior work ' + index));
    const hub = await native.createSubject(book, 'Collected continuations', {
      [property]: leaves.map(({ id }) => discoveryStatement(property, id)),
    });

    // More than sixteen unrelated native slots exist before this ordinary accepted correction.
    const separate = await native.createSubject(book, 'Unrelated sequel');
    const previous = await native.createSubject(book, 'Unrelated original');
    await native.adopt(separate, discoveryStatement(property, previous.id));
    const source = await native.createSubject(book, 'Later sequel');
    const path = '/v1/subjects/' + source.id;
    const proposal = await native.request(
      'editor',
      'POST',
      path + '/candidates',
      {
        statement: discoveryStatement(property, hub.id),
      },
      discoveryKey(),
    );
    expect(proposal.status).toBe(201);
    const candidate = proposal.body.candidate as string;
    const accepted = await native.request(
      'acceptor',
      'POST',
      path + '/candidates/' + candidate + ':accept',
      {
        context: GLOBAL_CONTEXT,
        expected_head: null,
      },
      discoveryKey(),
    );
    expect(accepted.status).toBe(200);
    const key = discoveryKey();
    const attempt = () =>
      native.request(
        'acceptor',
        'POST',
        path + ':adopt',
        {
          context: GLOBAL_CONTEXT,
          property,
          target: hub.id,
          expected_head: null,
          mode: 'replace',
          selection: [{ candidate, rank: 'normal' }],
        },
        key,
      );
    const selected = async () => {
      const read = await native.read(source, 'anonymous');
      expect(read.status).toBe(200);
      return ((read.body.subject as Subject).statements[property] ?? []).map((statement) => statement.value.content);
    };
    const pending = await attempt();
    expect([pending.status, pending.body.code]).toEqual([503, 'transaction_retry_exhausted']);
    expect(await selected()).toEqual([]);
    const reverse = await native.adopt(hub, discoveryStatement(property, source.id));
    expect((await attempt()).status).toBe(409);
    expect(await selected()).toEqual([]);

    const removed = await native.request(
      'acceptor',
      'POST',
      '/v1/subjects/' + hub.id + ':adopt',
      {
        context: GLOBAL_CONTEXT,
        property,
        target: source.id,
        expected_head: reverse.adoptionHead,
        mode: 'replace',
        selection: [],
      },
      discoveryKey(),
    );
    expect(removed.status).toBe(200);
    expect((await attempt()).status).toBe(503);
    expect(await selected()).toEqual([]);
    const published = await attempt();
    expect(published.status).toBe(200);
    expect((await attempt()).body.adoption).toEqual(published.body.adoption);
    await native.catchUp([source, hub]);
    expect(await selected()).toEqual([hub.id]);
    const inverse = await native.request(
      'anonymous',
      'GET',
      '/v1/subjects/' + hub.id + '/links?property=wdt%3AP155&type=schema%3ABook&language=en',
    );
    expect(inverse.status).toBe(200);
    expect((inverse.body.links as { subject: string }[]).map(({ subject }) => subject)).toEqual([source.id]);
  } finally {
    await native.close();
  }
}, 360_000);
