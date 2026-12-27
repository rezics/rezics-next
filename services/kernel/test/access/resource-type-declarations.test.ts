import { afterAll, expect, spyOn, test } from 'bun:test';
import type { Pool } from 'pg';
import { initializeResourceGrants } from '../../src/access/resource-initialization.ts';
import { parentCreationAuthorization } from '../../src/access/parent-creation.ts';
import {
  assertDeclaredResourceTypes,
  explainUnresolvedResourceType,
  installResourceRoleCatalogue,
  resolveResourceRoles,
} from '../../src/access/resource-roles.ts';
import { runCommand } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { createApp } from '../../src/http/app.ts';
import { createKernelActionCatalogue } from '../../src/http/kernel.ts';
import { problemResponse } from '../../src/http/problem.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import * as permission from '../../src/access/permission.ts';
import type { Access, AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const cataloguePool = createPool('postgres://kernel.invalid/resource-types');
const dependencies = { pool: cataloguePool, routeKey: new Uint8Array(32), receiptKeys: testReceiptKeys() };
afterAll(() => cataloguePool.end());

function declaredRoute(action: string, type: string) {
  return {
    operationId: action.replace(':', '.'),
    'x-exposure': 'public',
    'x-action': action,
    security: [{ bearerAuth: [] }],
    'x-resource-types': [type],
  };
}

test('an unresolved type is allowed until a mounted command declares it', () => {
  const app = createApp({ pool: cataloguePool }).post(
    '/fixture/report',
    { detail: declaredRoute('fixture:declare', 'content.report') },
    () => null,
  );
  const actions = actionCatalogue(app);
  expect(() => assertDeclaredResourceTypes(app, undefined, actions)).not.toThrow();
  expect(actions.get('fixture:declare')?.['x-resource-types']).toEqual(['content.report']);
  expect(explainUnresolvedResourceType(actions, 'content.report')).toBeUndefined();
  expect(explainUnresolvedResourceType(actions, 'library.collection')).toEqual({
    type: 'library.collection',
    missingRoles: ['library.collection.owner'],
    unmountedActions: ['collection:delete', 'collection:read', 'collection:update'],
  });

  const mounted = app.post(
    '/fixture/collections',
    { detail: declaredRoute('collection:create', 'library.collection') },
    () => null,
  );
  expect(() => assertDeclaredResourceTypes(mounted, undefined, actionCatalogue(mounted))).toThrow(
    /library\.collection.*library\.collection\.owner.*collection:delete.*collection:read.*collection:update/,
  );
});

test('Kernel composition refuses an unresolved resource declared by a mounted module', () => {
  expect(() =>
    createKernelActionCatalogue({
      ...dependencies,
      resourceRoles: {
        roles: { 'fixture.owner': ['fixture:unmounted'] },
        types: { 'fixture.item': { owner: 'fixture.owner', standing: [] } },
      },
      modules: [
        (app) => {
          app.post('/fixture/item', { detail: declaredRoute('fixture:create', 'fixture.item') }, () => null);
        },
      ],
    }),
  ).toThrow(/fixture\.item.*fixture\.owner.*fixture:unmounted/);
});

test('initializing a resource type the command did not declare is a programming error and writes nothing', async () => {
  const route = 0x2345;
  const actor: AccountActor = {
    kind: 'account',
    accountId: newId(route),
    clientId: 'fixture',
    scopes: ['subject:create'],
    requestedBy: null,
    authnEpoch: 1,
  };
  const parent = { route, id: newId(route) };
  const child = { route, id: newId(route) };
  const actions = new Map([['subject:create', { anonymous: false, 'x-resource-types': ['content.board'] as const }]]);
  const access = {
    authenticate: async () => {
      throw new Error('unused');
    },
    prepare: async () => ({}),
    authorize: async () => true,
  } as Access;
  installResourceRoleCatalogue(access, resolveResourceRoles(actions));
  const queries: string[] = [];
  const client = {
    query(queryOrConfig: unknown) {
      const text =
        typeof queryOrConfig === 'string' ? queryOrConfig : ((queryOrConfig as { text?: string }).text ?? '');
      queries.push(text);
      return { rows: [{ at: '2026-01-01T00:00:00.000Z' }], rowCount: 1 };
    },
    release() {},
  };
  const database = { connect: async () => client, query: client.query.bind(client) } as unknown as Pool;
  let validated = false;
  const deadline = spyOn(permission, 'permissionEvidenceDeadline').mockReturnValue(Date.now() + 60_000);
  try {
    const error = await runCommand(
      database,
      {
        partition: partitionOf(route),
        deadline: Date.now() + 5_000,
        clock: () => new Date('2026-01-01T00:00:00.000Z'),
        principal: { kind: 'account', id: actor.accountId },
        basis: { clientId: actor.clientId, requestedBy: null },
        authorization: parentCreationAuthorization({
          access,
          actor,
          action: 'subject:create',
          parent: { resource: parent, validate: async () => true },
          context: {
            pool: database,
            deadline: Date.now() + 5_000,
            resource: child,
            creation: {
              validate: async () => {
                validated = true;
                return true;
              },
            },
          },
        }),
      },
      async (tx) => {
        await initializeResourceGrants(tx, { resource: child, type: 'content.post', creator: actor.accountId });
        return { value: child, events: [{ type: 'com.rezics.fixture.created.v1', data: {} }] };
      },
    ).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(TypeError);
    expect(error).toMatchObject({ message: 'Resource type content.post is not declared by subject:create' });
    expect(problemResponse(error, { method: 'POST', id: 'resource-type' }).status).toBe(500);
    expect(validated).toBe(false);
    expect(
      queries.some((query) => query.includes('resource_initialization') || query.includes('resource_role_grant')),
    ).toBe(false);
  } finally {
    deadline.mockRestore();
  }
});

test('production creation actions declare their own initialized resources and all mounted types resolve', () => {
  const actions = createKernelActionCatalogue(dependencies);
  const creations = {
    'realm:create': ['community.realm', 'content.board'],
    'thread:create': ['content.thread', 'content.post'],
    'post:create': ['content.post'],
    'post:revise': ['content.edition'],
    'manuscript:create': ['content.manuscript'],
    'media:create': ['content.media'],
    'offer:create': ['commerce.offer'],
    'collection:create': ['library.collection'],
    'subject:create': ['semantic.subject', 'semantic.revision'],
    'context:create': ['semantic.context'],
    'zone:create': ['semantic.zone'],
  };
  for (const [action, types] of Object.entries(creations))
    expect(actions.get(action)?.['x-resource-types']).toEqual(expect.arrayContaining(types));
  const roles = resolveResourceRoles(actions);
  for (const metadata of actions.values())
    for (const type of metadata['x-resource-types'] ?? []) expect(roles.types.has(type)).toBe(true);
});
