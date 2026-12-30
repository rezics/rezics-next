import { expect } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import resourceRoles from '../../../src/access/resource-roles.json';
import { resourceRoleCatalogue } from '../../../src/access/resource-roles.ts';
import { routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import type { standingFixture } from '../../access/standing-fixture.ts';
import { standingBearers } from './discussion-standing.ts';
import type { NativeHttpKernel } from './native-board-host.ts';

type Fixture = Awaited<ReturnType<typeof standingFixture>>;

export const moderationScopes = [
  'realm:read',
  'realm:manage',
  'realm:ban',
  'realm:publish',
  'realm:participate',
  'realm:join',
  'account:read',
];

export async function moderationBearers(fixture: Fixture, scope: 'realm' | 'all') {
  const catalogue = resourceRoleCatalogue(fixture.access);
  if (!catalogue) throw new Error('Fixture Access has no resource role catalogue');
  const roles = catalogue.roles as Map<string, readonly string[]>;
  for (const [role, actions] of Object.entries(resourceRoles.roles))
    if (scope === 'all' || role.startsWith('community.realm.')) roles.set(role, actions);
  const types = catalogue.types as Map<string, Readonly<{ owner?: string; standing: readonly string[] }>>;
  for (const [type, definition] of Object.entries(resourceRoles.types))
    if (scope === 'all' || type === 'community.realm') types.set(type, definition);
  await fixture.reset();
  const credentials = await standingBearers(fixture);
  await fixture.grant(fixture.actor, 'account:read', { route: routeOf(fixture.actor)!, id: fixture.actor });
  return credentials;
}

export const snapshot = (text: string) =>
  normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'moderation-paragraph' }, content: [{ type: 'text', text }] }],
    },
  });

export function moderationRequests(app: NativeHttpKernel, actor: string, credentials: ReadonlyMap<string, string>) {
  async function call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    key: string = randomUUID(),
    account: string | null = actor,
  ) {
    const response = await app.handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers: {
          ...(account === null ? {} : { authorization: `Bearer ${credentials.get(account)}` }),
          ...(method !== 'GET' ? { 'idempotency-key': JSON.stringify(key) } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return { response, body: response.status === 204 ? null : await response.json() };
  }
  async function create(text = 'Authored erasure sentinel', placeId: string = GLOBAL_CONTEXT, key?: string) {
    const result = await call(
      'POST',
      '/v1/threads',
      {
        title: 'Erasure title sentinel',
        body: snapshot(text),
        licence: 'MIT',
        subjectIds: [],
        placeId,
        visibility: 'published',
      },
      key,
    );
    expect(result.response.status, JSON.stringify(result.body)).toBe(201);
    return result.body.thread;
  }
  return { call, create };
}
