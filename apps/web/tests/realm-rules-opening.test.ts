import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import * as v from 'valibot';
import { rulesLicence, rulesOpeningSchema } from '../src/community/realm-rules-authoring/contract';
import { prepareRealmRules, publishRealmRulesOpening } from '../src/community/realm-rules-authoring/native';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realmId = id(1);
const expectedHead = id(2);
const authorId = id(3);
const threadId = id(4);
const postId = id(5);
const revisionId = id(6);
const body = fromPlainText('Keep discussion focused on the Subject.', 'text');
const command = { realmId, expectedHead, idempotencyKey: id(7), title: 'Realm rules', body };
const signal = new AbortController().signal;
const post = {
  id: postId,
  revisionId,
  threadId,
  authorId,
  visibility: 'published',
  availability: 'available',
  body,
  licence: rulesLicence,
  sha256: 'a'.repeat(64),
};
const thread = {
  id: threadId,
  title: command.title,
  authorId,
  kind: 'discussion',
  placeId: realmId,
  visibility: 'published',
  firstPost: post,
};

test('Realm rules publication sends an exact text opening and acknowledges the immutable post revision', async () => {
  const seen: Request[] = [];
  const client = createKernelClient('https://rules.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      seen.push(request);
      return Response.json({ thread, post }, { status: 201 });
    }) as typeof fetch,
  });
  const result = await publishRealmRulesOpening(client, 'Bearer editor', command, signal);
  expect(result).toMatchObject({
    ok: true,
    value: { postId, revisionId, authorId, title: command.title, body, licence: rulesLicence, sha256: post.sha256 },
  });
  expect(seen).toHaveLength(1);
  const request = seen[0]!;
  expect(new URL(request.url).pathname).toBe(`/v1/realms/${realmId}/rules-openings`);
  expect(request.method).toBe('POST');
  expect(request.headers.get('authorization')).toBe('Bearer editor');
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.idempotencyKey));
  expect(await request.json()).toEqual({ expectedHead, title: command.title, body });
});

test('Rules preparation receives the Realm head and publication rejects a mismatched source revision', async () => {
  const calls: string[] = [];
  const client = createKernelClient('https://rules.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      if (request.method === 'GET')
        return Response.json({
          realm: { realmId, head: expectedHead },
          current: { state: 'none', reference: null },
          actions: { create: { state: 'allowed' }, edit: { state: 'denied' }, attach: { state: 'allowed' } },
        });
      return Response.json({ thread, post: { ...post, revisionId: id(8) } }, { status: 201 });
    }) as typeof fetch,
  });
  expect(await prepareRealmRules(client, 'Bearer editor', realmId, signal)).toMatchObject({
    kind: 'ready',
    value: { realm: { realmId, head: expectedHead }, current: { state: 'none' } },
  });
  expect(await publishRealmRulesOpening(client, 'Bearer editor', command, signal)).toEqual({
    ok: false,
    reason: 'unavailable',
  });
  expect(calls).toEqual([`GET /v1/realms/${realmId}/rulesAuthoring`, `POST /v1/realms/${realmId}/rules-openings`]);
});

test('Rules input admits only bounded Text and cannot carry opening media or a Board', () => {
  expect(v.safeParse(rulesOpeningSchema, command).success).toBe(true);
  expect(v.safeParse(rulesOpeningSchema, { ...command, body: fromPlainText('Rules', 'blocks') }).success).toBe(false);
  expect(
    v.safeParse(rulesOpeningSchema, { ...command, body: fromPlainText('界'.repeat(24_000), 'text') }).success,
  ).toBe(false);
  expect(v.safeParse(rulesOpeningSchema, { ...command, mediaIds: [postId] }).success).toBe(false);
  expect(v.safeParse(rulesOpeningSchema, { ...command, boardId: id(8) }).success).toBe(false);
});
