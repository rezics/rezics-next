import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { createReactionRelayBase, type ReactionRelayBase } from '../content/reaction-relay-convergence-fixture.ts';

let world: ReactionRelayBase;
beforeAll(async () => {
  world = await createReactionRelayBase();
}, 120_000);
afterAll(async () => {
  await world?.system.close();
});

const empty = { avatarMediaId: null, bannerMediaId: null, rules: null } as const;
const key = () => crypto.randomUUID();
async function realmHead(realmId: string) {
  const result = await world.call('GET', `/v1/realms/${realmId}`, { bearer: world.author.bearer });
  expect(result.response.status, result.text).toBe(200);
  return result.value!.realm;
}
async function patch(realmId: string, head: string, body: unknown, commandKey = key()) {
  return world.call('PATCH', `/v1/realms/${realmId}`, {
    bearer: world.author.bearer,
    key: commandKey,
    body,
    headers: { 'if-match': JSON.stringify(head) },
  });
}

test.serial(
  'actual Realm presentation settings pin native rules through CAS and ordinary authoring',
  async () => {
    const target = await world.createRealmTarget('Pinned native rules', 'public');
    const initial = await realmHead(target.realmId);
    expect(initial.presentation).toEqual(empty);
    const source = await world.call('GET', `/v1/posts/${target.postId}`, { bearer: world.author.bearer });
    expect(source.response.status, source.text).toBe(200);
    const original = source.value!.post;
    const pin = { postId: original.id, revisionId: original.revisionId };
    const presentation = { ...empty, rules: pin };
    const commandKey = key();
    const adopted = await patch(target.realmId, initial.headRevisionId, { summary: '', presentation }, commandKey);
    expect(adopted.response.status, adopted.text).toBe(200);
    expect(adopted.value!.realm.presentation).toEqual(presentation);
    const head = adopted.value!.realm.headRevisionId;
    const replay = await patch(target.realmId, initial.headRevisionId, { summary: '', presentation }, commandKey);
    expect(replay.response.status, replay.text).toBe(200);
    expect(replay.value!.realm.headRevisionId).toBe(head);
    expect((await patch(target.realmId, initial.headRevisionId, { presentation })).response.status).toBe(412);

    // Original native post authoring stays independent of the Realm pin.
    const edited = await world.call('POST', `/v1/posts/${target.postId}/revisions`, {
      bearer: world.author.bearer,
      key: key(),
      body: { body: fromPlainText('Later rules are not adopted') },
      headers: { 'if-match': JSON.stringify(original.revisionId) },
    });
    expect(edited.response.status, edited.text).toBe(200);
    expect(edited.value!.post.revisionId).not.toBe(pin.revisionId);
    const after = await world.call('GET', `/v1/realms/${target.realmId}/presentation`);
    expect(after.response.status, after.text).toBe(200);
    const rules = after.value!.community.rules;
    expect(rules).toMatchObject({
      state: 'available',
      value: { ...pin, licence: original.licence, sha256: original.sha256 },
    });
    expect(serializeDocument(rules.value.body)).toBe(serializeDocument(original.body));
    const deniedEdit = await world.call('POST', `/v1/posts/${target.postId}/revisions`, {
      bearer: world.other.bearer,
      key: key(),
      body: { body: fromPlainText('Unrelated editor') },
      headers: { 'if-match': JSON.stringify(edited.value!.post.revisionId) },
    });
    expect([403, 404]).toContain(deniedEdit.response.status);

    const preserved = await patch(target.realmId, head, { title: 'Current Realm presentation' });
    expect(preserved.response.status, preserved.text).toBe(200);
    expect(preserved.value!.realm.presentation).toEqual(presentation);
    const home = await world.call('GET', `/v1/realms/${target.realmId}/presentation`);
    expect(home.response.status, home.text).toBe(200);
    expect(home.value!.community).toMatchObject({
      realmId: target.realmId,
      name: 'Current Realm presentation',
      description: '',
      rules: { state: 'available', value: pin },
    });

    // A different Realm cannot adopt this exact source, even with its own management role.
    const foreign = await world.createRealmTarget('Separate rules authority', 'public');
    const foreignHead = await realmHead(foreign.realmId);
    expect((await patch(foreign.realmId, foreignHead.headRevisionId, { presentation })).response.status).toBe(400);
    expect(
      (await patch(target.realmId, preserved.value!.realm.headRevisionId, { presentation: { rules: pin } })).response
        .status,
    ).toBe(400);
    expect(
      (
        await patch(target.realmId, preserved.value!.realm.headRevisionId, {
          presentation: { ...presentation, extra: true },
        })
      ).response.status,
    ).toBe(400);
  },
  120_000,
);
