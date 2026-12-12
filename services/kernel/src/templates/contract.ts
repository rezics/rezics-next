import { t } from 'elysia';

const closed = { additionalProperties: false } as const;
export const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
const numberParameter = t.Numeric({ minimum: 1, maximum: 2147483647, multipleOf: 1 });
const kind = t.Union([t.Literal('board'), t.Literal('document')]);
const visibility = t.Union([t.Literal('private'), t.Literal('realm'), t.Literal('public')]);
const source = t.Object({ id, revision }, closed);
const tag = t.String({ minLength: 1, maxLength: 48 });
const title = t.String({ minLength: 1, maxLength: 120 });
const language = t.String({ pattern: '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
const metadata = {
  title,
  description: t.String({ maxLength: 2000 }),
  tags: t.Array(tag, { maxItems: 12, uniqueItems: true }),
  subjectIds: t.Array(id, { maxItems: 16, uniqueItems: true }),
  language,
};
// The independent format schema is served by capabilities and checked by the installed engine.
const definition = t.Object(
  { format: t.Literal(1), body: t.Unknown(), fields: t.Array(t.Unknown(), { maxItems: 32 }) },
  closed,
);
const draft = t.Object({ ...metadata, definition }, closed);
const inputs = t.Record(
  t.String({ pattern: '^[a-zA-Z][a-zA-Z0-9_]{0,47}$' }),
  t.Union([
    t.String({ maxLength: 2000 }),
    t.Array(t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' }), { maxItems: 200 }),
  ]),
  { maxProperties: 32, additionalProperties: false },
);
const versioned = { id, version: revision };
const count = t.Integer({ minimum: 0 });
const date = t.String({ format: 'date-time' });
const card = {
  ...metadata,
  ...versioned,
  revision,
  kind,
  visibility,
  ownerId: id,
  realmId: t.Nullable(id),
  published: t.Nullable(revision),
  retired: t.Boolean(),
  editable: t.Boolean(),
  saved: t.Boolean(),
  uses: count,
  saves: count,
  updatedAt: date,
  source: t.Nullable(source),
};
export const templatePage = t.Object(
  {
    items: t.Array(t.Object(card, closed), { maxItems: 20 }),
    next: t.Nullable(t.String()),
    canManageRealm: t.Boolean(),
  },
  closed,
);
export const templateDetail = t.Object(
  {
    ...card,
    definition,
    inputSchema: t.Unknown(),
    latest: revision,
    nextHistory: t.Nullable(revision),
    history: t.Array(t.Object({ revision, title, kind, createdAt: date }, closed), { maxItems: 20 }),
  },
  closed,
);
export const templateParams = t.Object({ id }, closed);
export const detailQuery = t.Object(
  { revision: t.Optional(numberParameter), before: t.Optional(numberParameter) },
  closed,
);
export const listQuery = t.Object(
  {
    scope: t.Optional(t.Union([t.Literal('public'), t.Literal('mine'), t.Literal('saved'), t.Literal('realm')])),
    realmId: t.Optional(id),
    ownerId: t.Optional(id),
    subjectId: t.Optional(id),
    language: t.Optional(language),
    tag: t.Optional(tag),
    kind: t.Optional(kind),
    sort: t.Optional(t.Union([t.Literal('recent'), t.Literal('popular'), t.Literal('recommended')])),
    q: t.Optional(t.String({ maxLength: 200 })),
    cursor: t.Optional(t.String({ maxLength: 4096, minLength: 1 })),
  },
  closed,
);
export const capabilities = t.Object(
  {
    mode: t.Union([t.Literal('active'), t.Literal('read-only'), t.Literal('off')]),
    kinds: t.Array(kind),
    schema: t.Unknown(),
  },
  closed,
);
export const command = t.Union([
  t.Object({ action: t.Literal('create'), draft, realmId: t.Optional(id), source: t.Optional(source) }, closed),
  t.Object({ action: t.Literal('edit'), ...versioned, draft }, closed),
  t.Object({ action: t.Literal('publish'), ...versioned, revision, visibility }, closed),
  t.Object({ action: t.Literal('retire'), ...versioned }, closed),
  t.Object({ action: t.Literal('restore'), ...versioned }, closed),
  t.Object({ action: t.Literal('save'), id, saved: t.Boolean() }, closed),
  t.Object({ action: t.Literal('use'), id, revision, inputs }, closed),
]);
export const commandResult = t.Object({ ...versioned, revision, body: t.Optional(t.Unknown()) }, closed);
export const previewRequest = t.Object({ definition, inputs: t.Optional(inputs) }, closed);
export const previewResult = t.Object({ kind, inputSchema: t.Unknown(), body: t.Optional(t.Unknown()) }, closed);
export const archiveQuery = t.Object({ revision: t.Optional(numberParameter) }, closed);
export const archive = t.Object(
  {
    archiveVersion: t.Literal(1),
    id,
    revision,
    latest: revision,
    realmId: t.Nullable(id),
    formatVersion: revision,
    kind: t.String(),
    createdAt: date,
    draft: t.Object({ ...metadata, definition: t.Unknown() }, closed),
  },
  closed,
);
