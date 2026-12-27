import { expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from '../content/realm-board-create-support.ts';

test('a Realm without a catalogue can endorse an unclassified Book and withdraw one exact property', async () => {
  const world = await realmBoardWorld();
  try {
    const { owner, conceptId, checked, call } = world;
    const bookId = await world.subject('schema:Book');
    const { realm } = await checked('POST', '/v1/realms', {
      title: 'Night Ferry Readers',
      summary: 'Reading together',
      visibility: 'public',
    });
    expect(realm.contextId).toBeNull();
    const path = '/v1/realms/' + realm.realmId + '/bookLabels';
    const genre = { bookId, property: 'schema:genre' };
    const pair = { ...genre, conceptId };
    const url = (selection: Record<string, string>) => path + '?' + new URLSearchParams(selection);
    const gate = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: owner.accountId },
      actions: ['gate:realm_book_labels'],
      valid: '(,)',
    };
    expect((await call('GET', url(genre))).value.code).toBe('platform_closed');
    await checked('POST', '/v1/grants', gate);
    const reduced = await world.person(['realm:read']);
    await checked('POST', '/v1/grants', { ...gate, subject: { kind: 'account', id: reduced.accountId } });
    await checked('GET', url(pair), undefined, 403, { bearer: reduced.bearer });
    const review = await call('GET', url(pair));
    expect(review.response.headers.get('cache-control')).toBe('private, no-store');
    expect(review.value).toMatchObject({
      realm: { id: realm.realmId },
      anchor: { id: bookId },
      canManage: true,
      items: [{ target: { id: conceptId }, decisionId: null, endorsed: false }],
    });
    const endorse = {
      ...pair,
      action: 'endorse',
      expectedRealmHead: review.value.realm.head,
      expectedDecisionId: null,
    };
    await checked('POST', path, { ...endorse, action: 'withdraw' }, 409);
    await checked('POST', path, { ...endorse, conceptId: world.schemeId }, 403);
    await checked('POST', path, { ...endorse, bookId: world.schemeId }, 403);
    const key = crypto.randomUUID();
    const first = await checked('POST', path, endorse, 200, { key });
    expect(await checked('POST', path, endorse, 200, { key })).toEqual(first);
    await checked('POST', path, endorse, 409);
    const topic = { ...endorse, property: 'schema:keywords' };
    await checked('POST', path, topic, 422, { key });
    const other = await checked('POST', path, topic, 200);
    const reverse = url({ conceptId, property: genre.property });
    expect((await checked('GET', reverse, undefined, 200)).items).toMatchObject([
      { target: { id: bookId }, decisionId: first.decisionId },
    ]);
    const peer = '/v1/realms/' + world.realm.realmId + '/bookLabels?' + new URLSearchParams(genre);
    expect((await checked('GET', peer, undefined, 200)).items).toEqual([]);

    const reader = await world.person();
    const account = { kind: 'account', id: reader.accountId };
    const credential = { bearer: reader.bearer };
    await checked('POST', '/v1/grants', { ...gate, subject: account });
    const withdraw = { ...endorse, action: 'withdraw', expectedDecisionId: first.decisionId };
    expect((await checked('GET', url(genre), undefined, 200, credential)).canManage).toBe(false);
    await checked('POST', path, withdraw, 403, credential);
    const manage = {
      ...gate,
      subject: account,
      actions: ['realm:manage'],
      resource: { id: realm.realmId, route: routeOf(realm.realmId) },
    };
    await checked('POST', '/v1/grants', manage);
    const retry = { ...credential, key: crypto.randomUUID() };
    const removed = await checked('POST', path, withdraw, 200, retry);
    // A public reader with only a management grant loses the independent read
    // when the Realm becomes protected. It must also block an old receipt.
    const updated = await checked('PATCH', '/v1/realms/' + realm.realmId, { visibility: 'protected' }, 200, {
      headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
    });
    await checked('GET', url(pair), undefined, 404, credential);
    await checked('POST', path, withdraw, 403, retry);
    await checked('POST', '/v1/grants', { ...manage, actions: ['realm:read'] });
    expect(await checked('POST', path, withdraw, 200, retry)).toEqual(removed);
    await checked('POST', '/v1/grants:revoke', manage, 200);
    await checked('POST', path, withdraw, 403, retry);
    expect((await checked('GET', url(pair), undefined, 200, credential)).items[0]).toMatchObject({
      endorsed: false,
      decisionId: null,
    });
    expect((await checked('GET', reverse, undefined, 200)).items).toEqual([]);
    expect(
      (await checked('GET', url({ ...genre, property: topic.property }), undefined, 200)).items[0].decisionId,
    ).toBe(other.decisionId);
    await checked('POST', path, endorse, 409);
    const restore = { ...endorse, expectedDecisionId: removed.decisionId };
    await checked('POST', path, restore, 409);
    await checked('POST', path, { ...restore, expectedRealmHead: updated.realm.headRevisionId }, 200);
    const { rows } = await world.db.pool.query(
      `SELECT b.principal_id, e.data
       FROM community.realm_book_label_decision d
       JOIN editorial.write_basis b ON b.partition_no = d.route / 16 AND b.transaction_id = d.recorded_transaction_id
       JOIN core.outbox e ON (e.partition_no,e.position) = (b.partition_no,b.position)
       WHERE d.route = $1 AND d.decision_id = $2 AND e.type = 'com.rezics.community.book-label.decided.v1'`,
      [routeOf(realm.realmId), removed.decisionId],
    );
    expect(rows).toEqual([
      { principal_id: reader.accountId, data: { realmId: realm.realmId, decisionId: removed.decisionId } },
    ]);
    await checked('POST', '/v1/grants', {
      ...gate,
      actions: ['moderation:hide'],
      resource: { id: conceptId, route: routeOf(conceptId) },
    });
    await checked('POST', '/v1/subjects/' + conceptId + ':hide', { reason: 'Withdraw access to this Concept' }, 200);
    await checked('POST', path, endorse, 403, { key });
    expect((await checked('GET', url(genre), undefined, 200)).items).toEqual([]);
    await checked('GET', reverse, undefined, 404);
  } finally {
    await world.close();
  }
}, 120_000);

test('Realm labels keep a sparse cursor tied to the viewer, direction, Realm and property', async () => {
  const world = await realmBoardWorld();
  try {
    const { checked, realm, owner } = world;
    const bookId = await world.subject('schema:Book');
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: owner.accountId },
      actions: ['gate:realm_book_labels'],
      valid: '(,)',
    };
    await checked('POST', '/v1/grants', grant);
    const path = '/v1/realms/' + realm.realmId + '/bookLabels';
    const property = 'schema:keywords';
    const list = path + '?' + new URLSearchParams({ property, bookId });
    const ids = [world.conceptId];
    while (ids.length < 13) ids.push(await world.subject('skos:Concept', world.schemeId));
    ids.sort();
    for (const conceptId of ids)
      await checked(
        'POST',
        path,
        {
          bookId,
          property,
          conceptId,
          expectedDecisionId: null,
          expectedRealmHead: realm.headRevisionId,
          action: 'endorse',
        },
        200,
      );
    const concealed = ids[11]!;
    await checked('POST', '/v1/grants', {
      ...grant,
      resource: { id: concealed, route: routeOf(concealed) },
      actions: ['moderation:hide'],
    });
    await checked('POST', '/v1/subjects/' + concealed + ':hide', { reason: 'Hide the last examined Concept' }, 200);
    const first = await checked('GET', list, undefined, 200);
    expect(first.items.map((row: { target: { id: string } }) => row.target.id)).toEqual(ids.slice(0, 11));
    expect(JSON.stringify(first)).not.toContain(concealed);
    const continuation = list + '&cursor=' + encodeURIComponent(first.next);
    expect(await checked('GET', continuation, undefined, 200)).toMatchObject({
      next: null,
      items: [{ target: { id: ids[12] } }],
    });
    const reader = await world.person();
    await checked('POST', '/v1/grants', { ...grant, subject: { kind: 'account', id: reader.accountId } });
    await checked('GET', continuation, undefined, 400, { bearer: reader.bearer });
    await checked(
      'GET',
      path + '?' + new URLSearchParams({ property, conceptId: ids[0]!, cursor: first.next }),
      undefined,
      400,
    );
    await checked(
      'GET',
      path + '?' + new URLSearchParams({ property: 'schema:genre', bookId, cursor: first.next }),
      undefined,
      400,
    );
    const { realm: other } = await checked('POST', '/v1/realms', {
      title: 'Reading together',
      summary: 'Another Realm',
      visibility: 'public',
      contextId: realm.contextId,
    });
    await checked('GET', continuation.replace(realm.realmId, other.realmId), undefined, 400);
    expect((await checked('GET', list.replace(realm.realmId, other.realmId), undefined, 200)).items).toEqual([]);
  } finally {
    await world.close();
  }
}, 120_000);
