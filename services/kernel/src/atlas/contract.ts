import { t } from 'elysia';
import { atlasSchema, type AtlasDefinition } from '@rezics/document/atlas';

const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
const numberParameter = t.Numeric({ minimum: 1, maximum: 2147483647, multipleOf: 1 });
const visibility = t.Union([t.Literal('private'), t.Literal('realm'), t.Literal('public')]);
const title = t.String({ minLength: 1, maxLength: 100 });
const metadata = {
  title,
  description: t.String({ maxLength: 2000 }),
  subjectIds: t.Array(id, { maxItems: 16, uniqueItems: true }),
};
const source = t.Object({ id, revision }, closed);
const versioned = { id, version: revision };
const date = t.String({ format: 'date-time' });
const card = {
  ...metadata,
  ...versioned,
  revision,
  visibility,
  ownerId: id,
  realmId: t.Nullable(id),
  published: t.Nullable(revision),
  retired: t.Boolean(),
  editable: t.Boolean(),
  updatedAt: date,
  source: t.Nullable(source),
};
export const atlasList = t.Object(
  {
    items: t.Array(t.Object(card, closed), { maxItems: 20 }),
    next: t.Nullable(t.String()),
    canManageRealm: t.Boolean(),
  },
  closed,
);
export const params = t.Object({ id }, closed);
export const detailQuery = t.Object(
  { revision: t.Optional(numberParameter), before: t.Optional(numberParameter), published: t.Optional(t.Literal('1')) },
  closed,
);
export const listQuery = t.Object(
  {
    scope: t.Optional(t.Union([t.Literal('public'), t.Literal('mine'), t.Literal('realm')])),
    realmId: t.Optional(id),
    subjectId: t.Optional(id),
    q: t.Optional(t.String({ maxLength: 200 })),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
  },
  closed,
);
export const commandResult = t.Object({ ...versioned, revision }, closed);

export function createAtlasSchemas() {
  const definition = t.Unsafe<AtlasDefinition>(atlasSchema);
  const draft = t.Object({ ...metadata, definition }, closed);
  const atlasDetail = t.Object(
    {
      ...card,
      definition,
      latest: revision,
      history: t.Array(t.Object({ revision, title, createdAt: date }, closed), { maxItems: 20 }),
      nextHistory: t.Nullable(revision),
    },
    closed,
  );
  const command = t.Union([
    t.Object({ action: t.Literal('create'), draft, realmId: t.Optional(id), source: t.Optional(source) }, closed),
    t.Object({ action: t.Literal('edit'), ...versioned, draft }, closed),
    t.Object({ action: t.Literal('publish'), ...versioned, revision, visibility }, closed),
    t.Object({ action: t.Literal('retire'), ...versioned }, closed),
    t.Object({ action: t.Literal('restore'), ...versioned }, closed),
  ]);
  return { atlasDetail, command };
}
