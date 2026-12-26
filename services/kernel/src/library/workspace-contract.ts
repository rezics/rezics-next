import { Type as t, type Static } from 'typebox';

const closed = { additionalProperties: false } as const;
export const workspaceChunkSize = 256 * 1024;
export const workspaceFileSize = 64 * 1024 ** 2;
export const account = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
export const entry = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const label = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '^[^\\x00-\\x1f\\x7f]+$' });
const rev = t.Integer({ minimum: 1, maximum: 2147483646 });
const project = label(96);
const seats = t.Integer({ minimum: 1, maximum: 10000 });
const hash = t.String({ pattern: '^[0-9a-f]{64}$' });
const pin = {
  name: t.String({ pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,126}[a-zA-Z0-9]$' }),
  sha256: hash,
  size: t.Integer({ minimum: 1, maximum: 2147483648 }),
};
const usage = {
  tags: t.Array(label(64), { maxItems: 32, uniqueItems: true }),
  projects: t.Array(project, { maxItems: 32, uniqueItems: true }),
  notes: t.String({ maxLength: 1024 }),
};
const fields = {
  title: label(144),
  kind: label(48),
  version: label(144),
  subjectId: t.Optional(account),
  targetId: t.Optional(account),
  source: t.Union([t.Literal('internal'), t.Literal('reference'), t.Literal('purchase')]),
  terms: t.String({ minLength: 1, maxLength: 2048 }),
  files: t.Array(t.Object(pin, closed), { maxItems: 16 }),
  ...usage,
};
const record = t.Object(fields, closed);
const seat = t.Object({ memberId: account, project, expiresAt: t.Union([label(40), t.Null()]) }, closed);
export const workspaceFilter = t.Object(
  {
    ownerId: account,
    after: t.Optional(entry),
    entryId: t.Optional(entry),
    query: t.Optional(label(96)),
    project: t.Optional(project),
    tag: t.Optional(label(64)),
    subjectId: t.Optional(account),
    sha256: t.Optional(hash),
    view: t.Optional(
      t.Literal('licenses', {
        description: 'List eligible purchases in place of workspace records. Omit record filters.',
      }),
    ),
    before: t.Optional(
      t.String({ ...account, description: 'Page eligible purchases before this order. Requires view=licenses.' }),
    ),
    orderId: t.Optional(
      t.String({
        ...account,
        description: 'Resolve one eligible purchase. Requires view=licenses and excludes before.',
      }),
    ),
  },
  closed,
);
const licenseChoice = t.Object(
  {
    orderId: account,
    title: fields.title,
    kind: fields.kind,
    version: fields.version,
    seats,
    createdAt: label(40),
  },
  closed,
);
const row = t.Object(
  {
    entryId: entry,
    revision: rev,
    item: record,
    seatLimit: seats,
    draftCount: t.Integer({ minimum: 0, maximum: 512 }),
    assigned: t.Array(seat),
    mine: t.Union([seat, t.Null()]),
    status: t.Union([t.Literal('internal'), t.Literal('reference'), t.Literal('settled'), t.Literal('unavailable')]),
    updatedAt: label(40),
    copies: t.Array(t.Object({ sha256: hash, received: t.Integer({ minimum: 0 }) }, closed)),
    catalogue: t.Optional(t.String({ maxLength: 262144 })),
  },
  closed,
);
export const workspacePage = t.Object(
  {
    ownerId: account,
    role: t.Union([t.Literal('owner'), t.Literal('curator'), t.Literal('member')]),
    organization: t.Boolean(),
    curators: t.Array(account),
    licenses: t.Optional(
      t.Object(
        {
          orders: t.Array(licenseChoice, { maxItems: 12 }),
          next: t.Union([account, t.Null()]),
        },
        closed,
      ),
    ),
    items: t.Array(row, { maxItems: 12 }),
    next: t.Union([entry, t.Null()]),
  },
  closed,
);
const existing = { ownerId: account, entryId: entry, revision: rev };
export const workspaceCommand = t.Union([
  t.Object(
    {
      op: t.Literal('add'),
      ownerId: account,
      entryId: entry,
      item: record,
      seatLimit: seats,
      catalogue: t.Optional(t.String({ maxLength: 262144 })),
    },
    closed,
  ),
  t.Object({ op: t.Literal('link'), ownerId: account, entryId: entry, orderId: account, ...usage }, closed),
  t.Object({ op: t.Literal('edit'), ...existing, ...usage }, closed),
  t.Object({ op: t.Literal('assign'), ...existing, ...seat.properties }, closed),
  t.Object({ op: t.Literal('revoke'), ...existing, memberId: account }, closed),
  t.Object({ op: t.Literal('curator'), ownerId: account, memberId: account, allow: t.Boolean() }, closed),
  t.Object({ op: t.Literal('remove'), ...existing }, closed),
  t.Object({ op: t.Literal('reset'), ...existing, sha256: hash }, closed),
]);
export const workspaceReceipt = t.Object(
  { entryId: t.Union([entry, t.Null()]), revision: t.Integer({ minimum: 0 }), op: label(16) },
  closed,
);
const read = { ...existing, sha256: hash, offset: t.Integer({ minimum: 0, maximum: workspaceFileSize - 1 }) };
export const workspaceRead = t.Object({ ...read, project: t.Optional(project) }, closed);
export const workspaceWrite = t.Object({ ...read, data: t.String({ minLength: 4, maxLength: 350000 }) }, closed);
export const workspaceProgress = t.Object({ received: t.Integer({ minimum: 0, maximum: workspaceFileSize }) }, closed);
export const workspaceBytes = t.Object(
  { sha256: hash, size: t.Integer(), offset: t.Integer(), data: t.String({ maxLength: 350000 }) },
  closed,
);
export type WorkspaceItem = Static<typeof record>;
export type WorkspaceFilter = Static<typeof workspaceFilter>;
export type WorkspaceCommand = Static<typeof workspaceCommand>;
export type WorkspacePage = Static<typeof workspacePage>;
export type WorkspaceReceipt = Static<typeof workspaceReceipt>;
export type WorkspaceRead = Static<typeof workspaceRead>;
export type WorkspaceWrite = Static<typeof workspaceWrite>;
