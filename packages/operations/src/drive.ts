import { Type as t, type Static, type TSchema } from 'typebox';

export const DRIVE_CHUNK_BYTES = 1024 * 1024;
export const DRIVE_PAGE_SIZE = 24;
export const DRIVE_ACTIONS = [
  'read',
  'write',
  'upload',
  'share',
  'publish',
  'transfer',
  'review',
  'admin',
  'download',
  'anonymous',
] as const;
export const DRIVE_CATEGORIES = [
  'post',
  'book',
  'knowledge',
  'avatar',
  'realm',
  'zone',
  'wiki',
  'music',
  'video',
  'save',
  'drive',
  'game',
  'model',
  'package',
] as const;
export type DriveCategory = (typeof DRIVE_CATEGORIES)[number];
export type DriveAction = (typeof DRIVE_ACTIONS)[number];
export type DriveProject = 'game' | 'model' | 'package';

export const DRIVE_READS = [
  'capabilities',
  'list',
  'get',
  'versions',
  'uploads',
  'status',
  'links',
  'resolve',
  'read',
  'usage',
  'resources',
  'changes',
  'traffic',
] as const;
export function isDriveRead(operation: keyof DriveRequest) {
  return DRIVE_READS.some((read) => read === operation);
}

export function driveSchemas() {
  const obj = <P extends Record<string, TSchema>>(fields: P) => t.Object(fields, { additionalProperties: false });
  const maybe = <S extends TSchema>(value: S) => t.Union([value, t.Null()]);
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
  const name = t.String({ minLength: 1, maxLength: 180 });
  const text = t.String({ minLength: 1, maxLength: 512 });
  const category = t.Enum([...DRIVE_CATEGORIES]);
  const date = t.String({ maxLength: 40 });
  const number = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
  const position = t.String({ pattern: '^[0-9]{1,19}$' });
  const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
  const bytes = t.Integer({ minimum: 1, maximum: 128 * 1024 ** 3 });
  const base64 = t.String({ minLength: 4, maxLength: 4 * Math.ceil(DRIVE_CHUNK_BYTES / 3) });
  const project = t.Enum(['game', 'model', 'package']);
  const page = { cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })) };
  const paged = <S extends TSchema>(item: S) =>
    obj({ items: t.Array(item, { maxItems: DRIVE_PAGE_SIZE }), next: maybe(t.String()) });
  const version = obj({ id, fileId: id, bytes, sha256, createdAt: date });
  const node = obj({
    id,
    parentId: maybe(id),
    name,
    kind: t.Enum(['folder', 'project', 'file']),
    category,
    projectId: maybe(id),
    revision: number,
    modifiedAt: date,
    trashedAt: maybe(date),
    version: maybe(version),
  });
  const upload = obj({
    id,
    fileId: maybe(id),
    parentId: maybe(id),
    name,
    sha256,
    bytes,
    nextIndex: number,
    expiresAt: date,
  });
  const metadata = {
    label: name,
    license: text,
    credit: text,
    dependencies: t.Array(id, { maxItems: 32, uniqueItems: true }),
  };
  const link = obj({
    id,
    name,
    nodeId: id,
    version: maybe(version),
    transferBytes: maybe(number),
    transferFiles: maybe(number),
    kind: t.Enum(['share', 'release', 'transfer']),
    state: t.Enum(['pending', 'active', 'rejected', 'revoked', 'accepted']),
    senderId: maybe(id),
    recipientId: maybe(id),
    expiresAt: maybe(date),
    anonymous: t.Boolean(),
    release: maybe(obj(metadata)),
  });
  const policy = { mode: t.Enum(['enforce', 'warn', 'observe']), limitBytes: maybe(number), limitFiles: maybe(number) };
  const usage = {
    category,
    usedBytes: number,
    physicalBytes: number,
    reservedBytes: number,
    files: number,
    reservedFiles: number,
  };
  const scope = { ownerKind: t.Enum(['account', 'realm', 'zone', 'platform']), ownerId: id };
  const target = { id, revision: number };
  const done = obj({ done: t.Boolean() });
  const requests = {
    capabilities: obj({}),
    list: obj({
      parentId: t.Optional(maybe(id)),
      search: t.Optional(name),
      trash: t.Optional(t.Boolean()),
      sort: t.Optional(t.Enum(['name', 'modified', 'size'])),
      direction: t.Optional(t.Enum(['asc', 'desc'])),
      ...page,
    }),
    get: obj({ id }),
    folder: obj({ name, parentId: maybe(id), project: t.Optional(project) }),
    edit: obj({ ...target, name, parentId: maybe(id) }),
    trash: obj(target),
    restore: obj(target),
    versions: obj({ fileId: id, ...page }),
    removeVersion: obj({ versionId: id }),
    begin: obj({ name, parentId: maybe(id), bytes, sha256, replace: t.Optional(obj(target)) }),
    uploads: obj(page),
    status: obj({ id }),
    cancel: obj({ id }),
    append: t.Union([obj({ id, index: number, base64, sha256 }), obj({ id, index: number, sourceVersionId: id })]),
    complete: obj({ id }),
    share: obj({ versionId: id, recipientId: id, expiresAt: t.Optional(date) }),
    publish: obj({ versionId: id, ...metadata, anonymous: t.Boolean(), rightsConfirmed: t.Literal(true) }),
    review: obj({ id, sha256, approve: t.Boolean() }),
    revoke: obj({ id }),
    links: obj({ queue: t.Enum(['sent', 'received', 'review', 'published']), fileId: t.Optional(id), ...page }),
    resolve: obj({ id }),
    read: obj({ versionId: id, index: number, shareId: t.Optional(id) }),
    transfer: obj({ ...target, recipientId: id }),
    decide: obj({ id, accept: t.Boolean() }),
    usage: obj({ scope: t.Optional(obj(scope)) }),
    resources: obj({ category, ...page, scope: t.Optional(obj(scope)) }),
    changes: obj({ since: position }),
    policy: obj({ accountId: maybe(id), category, ...policy }),
    traffic: obj({ day: t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }) }),
  };
  const responses = {
    capabilities: obj({ accountId: id, actions: t.Array(t.Enum([...DRIVE_ACTIONS])), sequence: position }),
    list: paged(node),
    get: node,
    folder: node,
    edit: node,
    trash: done,
    restore: node,
    versions: paged(version),
    removeVersion: done,
    begin: upload,
    uploads: paged(upload),
    status: upload,
    cancel: done,
    append: obj({ nextIndex: number }),
    complete: version,
    share: link,
    publish: link,
    review: done,
    revoke: done,
    links: paged(link),
    resolve: link,
    read: obj({ index: number, sha256, base64 }),
    transfer: link,
    decide: done,
    usage: obj({
      ...scope,
      items: t.Array(obj({ ...usage, ...policy, resources: number, warning: t.Boolean() })),
      contributions: t.Array(obj({ category, files: number, bytes: number })),
    }),
    resources: paged(obj({ ...usage, resourceId: id, name: maybe(name) })),
    changes: obj({
      items: t.Array(obj({ sequence: position, id, change: t.Enum(['update', 'remove', 'reset']) })),
      sequence: position,
      more: t.Boolean(),
    }),
    policy: done,
    traffic: obj({ items: t.Array(obj({ category, operation: t.String(), requests: number, bytes: number })) }),
  } satisfies Record<keyof typeof requests, TSchema>;
  return { requests, responses };
}
type Schemas = ReturnType<typeof driveSchemas>;
export type DriveRequest = { [K in keyof Schemas['requests']]: Static<Schemas['requests'][K]> };
export type DriveResponse = { [K in keyof Schemas['responses']]: Static<Schemas['responses'][K]> };
export type DriveOperation = keyof DriveRequest;
export type DriveNode = DriveResponse['get'];
export type DriveVersion = DriveResponse['complete'];
export type DriveLink = DriveResponse['resolve'];
export type DriveUpload = DriveResponse['begin'];
export type DriveCall = <K extends DriveOperation>(
  op: K,
  input: DriveRequest[K],
  key?: string,
) => Promise<DriveResponse[K]>;
