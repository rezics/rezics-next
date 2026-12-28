import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import {
  type PathFamily,
  PATH_FAMILIES,
  PATH_GRANT_LIMIT,
  PATH_MAX_BYTES,
  PATH_PAGE_SIZE,
} from '@rezics/operations/paths';

export function pathSchemas() {
  return memoizedValue(pathSchemas, () => {
    const closed = { additionalProperties: false } as const;
    const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
    const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
    const title = t.String({ minLength: 1, maxLength: 120 });
    const path = t.String({ minLength: 1, maxLength: PATH_MAX_BYTES });
    const policy = t.Union([t.Literal('exact'), t.Literal('folded'), t.Literal('npm')]);
    const visibility = t.Union([t.Literal('public'), t.Literal('private')]);
    const role = t.Union([t.Literal('editor'), t.Literal('reader')]);
    const grants = t.Array(t.Object({ accountId: id, role }, closed), { maxItems: PATH_GRANT_LIMIT });
    const after = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
    const next = t.Nullable(t.String({ maxLength: 4096 }));
    const family = t.Unsafe<PathFamily>(t.Union(PATH_FAMILIES.map((value) => t.Literal(value))));
    const targetId = t.String({ minLength: 1, maxLength: 256 });
    const identity = { family, id: targetId, zoneId: t.Optional(id) };
    const target = t.Object(
      {
        ...identity,
        title: t.Optional(t.Nullable(t.String())),
        threadId: t.Optional(id),
        handle: t.Optional(t.String()),
        route: t.Optional(t.String()),
      },
      closed,
    );
    const namespace = t.Object(
      { id, ownerId: id, title, policy, visibility, version: revision, role: t.Union([t.Literal('owner'), role]), grants },
      closed,
    );
    const namespaceKind = t.Optional(t.Literal('zone'));
    const binding = t.Object(
      { namespaceId: id, namespaceKind, path, target, primary: t.Boolean(), revision },
      closed,
    );
    const namespacePage = t.Object({ items: t.Array(namespace, { maxItems: PATH_PAGE_SIZE }), next }, closed);
    const bindingPage = t.Object(
      { items: t.Array(binding, { maxItems: PATH_PAGE_SIZE }), next, canEdit: t.Optional(t.Boolean()) },
      closed,
    );
    const namespaceQuery = t.Object({ id }, closed);
    const inventoryQuery = t.Object({ ownerId: t.Optional(id), after }, closed);
    const resolveQuery = t.Object(
      { namespaceId: t.Optional(id), namespaceKind, path: t.String({ minLength: 1, maxLength: PATH_MAX_BYTES + 72 }) },
      closed,
    );
    const bindingQuery = t.Object(
      {
        namespaceId: id,
        after,
        prefix: t.Optional(t.String({ maxLength: PATH_MAX_BYTES })),
        family: t.Optional(family),
        id: t.Optional(targetId),
        zoneId: t.Optional(id),
      },
      closed,
    );
    const address = { namespaceId: id, path };
    const edit = { ...address, revision };
    const command = t.Union([
      t.Object({ action: t.Literal('create'), title, policy, visibility, ownerId: t.Optional(id) }, closed),
      t.Object({ action: t.Literal('update'), id, title, version: revision, visibility, grants }, closed),
      t.Object({ action: t.Literal('claim'), ...address, target: t.Object(identity, closed) }, closed),
      t.Object({ action: t.Literal('rename'), ...edit, newPath: path }, closed),
      t.Object({ action: t.Literal('primary'), ...edit }, closed),
      t.Object({ action: t.Literal('retire'), ...edit }, closed),
    ]);
    const outcome = t.Union([namespace, binding, t.Object({ retired: t.Literal(true) }, closed)]);
    return {
      binding,
      bindingPage,
      bindingQuery,
      command,
      inventoryQuery,
      namespace,
      namespacePage,
      namespaceQuery,
      outcome,
      resolveQuery,
    };
  });
}
export type PathCommand = Static<ReturnType<typeof pathSchemas>['command']>;
export type BindingQuery = Static<ReturnType<typeof pathSchemas>['bindingQuery']>;
