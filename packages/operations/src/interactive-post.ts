import { Type as t, type Static, type TSchema } from 'typebox';

export const INTERACTIVE_CHUNK_BYTES = 1024 * 1024;
export const INTERACTIVE_PAGE_SIZE = 16;
const obj = <P extends Record<string, TSchema>>(fields: P) => t.Object(fields, { additionalProperties: false });
const maybe = <S extends TSchema>(value: S) => t.Union([value, t.Null()]);
const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const id = t.String({ pattern: identifier.source });
const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
const bytes = t.Integer({ minimum: 1, maximum: 16 * 1024 * 1024 });
export const INTERACTIVE_SOURCE_BYTES = 16 * 1024 * 1024 + 128 * 1024;
const source = obj({ byteCount: t.Integer({ minimum: 1, maximum: INTERACTIVE_SOURCE_BYTES }), sha256 });
const output = obj({ byteCount: bytes, sha256 });
const web = { kind: t.Literal('web'), version: t.Literal(1), packageVersionId: id, coverImageId: t.Optional(id) };
export const InteractivePresentationSchema = obj({ ...web, byteCount: bytes });
export const InteractiveAttachmentSchema = obj({ ...web, approvalId: t.Optional(id) });
export type InteractivePresentation = Static<typeof InteractivePresentationSchema>;
export type InteractiveAttachment = Static<typeof InteractiveAttachmentSchema>;

const validId = (v: unknown) => typeof v === 'string' && identifier.test(v);
export function isInteractiveAttachment(input: unknown): input is InteractiveAttachment {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const item = input as Record<string, unknown>;
  return (
    item.kind === 'web' &&
    item.version === 1 &&
    validId(item.packageVersionId) &&
    (item.coverImageId === undefined || validId(item.coverImageId)) &&
    (item.approvalId === undefined || validId(item.approvalId)) &&
    Object.keys(item).every((key) => Object.hasOwn(InteractiveAttachmentSchema.properties, key))
  );
}

export function isInteractivePresentation(input: unknown): input is InteractivePresentation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const item = input as Record<string, unknown>;
  return (
    item.kind === 'web' &&
    item.version === 1 &&
    validId(item.packageVersionId) &&
    (item.coverImageId === undefined || validId(item.coverImageId)) &&
    typeof item.byteCount === 'number' &&
    Number.isSafeInteger(item.byteCount) &&
    item.byteCount >= 1 &&
    item.byteCount <= 16 * 1024 * 1024 &&
    Object.keys(item).every((key) => Object.hasOwn(InteractivePresentationSchema.properties, key))
  );
}

const target = t.Union([
  obj({
    kind: t.Literal('opening'),
    placeId: id,
    idempotencyKey: t.String({ minLength: 1, maxLength: 255, pattern: '^[ -~]+$' }),
  }),
  obj({ kind: t.Literal('reply'), threadId: id, parentId: maybe(id) }),
  obj({ kind: t.Literal('edit'), threadId: id, postId: id, baseRevisionId: id }),
]);
export type InteractiveTarget = Static<typeof target>;

const author = { purpose: t.Literal('author'), packageVersionId: id };
const reviewer = { purpose: t.Literal('review'), approvalId: id };
export const InteractiveLaunchSchema = t.Union([
  obj({ purpose: t.Literal('read'), threadId: id, postId: id, revisionId: id }),
  obj(author),
  obj(reviewer),
]);
const hashes = t.Array(t.String({ pattern: '^[A-Za-z0-9+/]{43}=$' }), { maxItems: 48 });
export const INTERACTIVE_COVER_BYTES = 16 * 1024 * 1024;
export const InteractiveCoverRequestSchema = obj({
  approvalId: id,
  expectedVersion: t.Integer({ minimum: 1, maximum: 2147483647 }),
});
export const InteractiveCoverSchema = obj({
  key: t.String({ minLength: 1, maxLength: 256 }),
  byteCount: t.Integer({ minimum: 1, maximum: INTERACTIVE_COVER_BYTES }),
  sha256,
  mediaType: t.Literal('image/webp'),
});
export type InteractiveCoverRequest = Static<typeof InteractiveCoverRequestSchema>;
export type InteractiveCover = Static<typeof InteractiveCoverSchema>;
export const InteractiveAdmissionSchema = obj({
  packageVersionId: id,
  key: t.String({ minLength: 1, maxLength: 256 }),
  byteCount: bytes,
  sha256,
  scriptHashes: hashes,
  styleHashes: hashes,
});
export type InteractiveLaunch = Static<typeof InteractiveLaunchSchema>;
export type InteractiveAdmission = Static<typeof InteractiveAdmissionSchema>;

/** Admission is private to the transport and never goes through the website JSON proxy. */
export const interactiveOperations = {
  begin: 'write',
  append: 'write',
  seal: 'write',
  cancel: 'write',
  status: 'read',
  uploads: 'read',
  submit: 'write',
  list: 'read',
  inspect: 'read',
  source: 'read',
  decide: 'write',
  withdraw: 'write',
} as const;

export type InteractiveOperation = keyof typeof interactiveOperations;
export function interactiveBodyLimit(op: InteractiveOperation | 'admission' | 'launch' | 'cover') {
  if (op === 'append') return 1_410_000;
  if (op === 'submit') return 2 * 1024 * 1024 + 65536;
  return 32_768;
}

export function interactiveSchemas() {
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const page = <S extends TSchema>(entry: S, maximum = INTERACTIVE_PAGE_SIZE) =>
    obj({ items: t.Array(entry, { maxItems: maximum }), next: maybe(cursor) });
  const date = t.String({ maxLength: 40 });
  const index = t.Integer({ minimum: 0, maximum: 16 });
  const version = t.Integer({ minimum: 1, maximum: 2147483647 });
  const role = t.Enum(['author', 'reviewer']);
  const state = t.Enum(['pending', 'approved', 'rejected', 'published', 'suspended', 'withdrawn']);
  const key = obj({ packageVersionId: id });
  const chunk = { index, base64: t.String({ minLength: 4, maxLength: 1398104 }), sha256 };
  const upload = obj({
    packageVersionId: id,
    threadId: id,
    target,
    state: t.Enum(['uploading', 'sealed', 'cancelled']),
    nextIndex: t.Integer({ minimum: 0, maximum: 17 }),
    source,
    output,
    expiresAt: maybe(date),
  });
  const title = t.String({ minLength: 1, maxLength: 1024 });
  const reason = t.String({ minLength: 1, maxLength: 1024 });
  const text = {
    body: t.Unknown(),
    licence: t.String({ minLength: 1, maxLength: 128 }),
    subjectId: t.Optional(id),
    subjectIds: t.Optional(t.Array(id, { maxItems: 128, uniqueItems: true })),
    mediaIds: t.Optional(t.Array(id, { maxItems: 32, uniqueItems: true })),
    coverImageId: t.Optional(id),
  };
  const summary = obj({
    approvalId: id,
    packageVersionId: id,
    threadId: id,
    authorId: id,
    placeId: id,
    state,
    version,
    title: maybe(title),
    excerpt: t.String({ maxLength: 320 }),
    reason: maybe(reason),
    source,
    output,
    createdAt: date,
    updatedAt: date,
    postId: maybe(id),
    revisionId: maybe(id),
  });
  const requests = {
    begin: obj({ target, source, output }),
    append: obj({ packageVersionId: id, ...chunk }),
    seal: key,
    cancel: key,
    status: key,
    uploads: obj({ cursor: t.Optional(cursor) }),
    submit: obj({ packageVersionId: id, target, title: t.Optional(title), ...text }),
    list: obj({ role, cursor: t.Optional(cursor), state: t.Optional(state) }),
    inspect: obj({ role, approvalId: id }),
    source: t.Union([obj({ ...author, index }), obj({ ...reviewer, index })]),
    decide: obj({
      approvalId: id,
      expectedVersion: version,
      decision: t.Enum(['approve', 'reject', 'suspend', 'restore']),
      reason,
    }),
    withdraw: obj({ approvalId: id, expectedVersion: version }),
  } satisfies Record<InteractiveOperation, TSchema>;
  const responses = {
    begin: upload,
    append: upload,
    seal: upload,
    cancel: upload,
    status: upload,
    uploads: page(upload, 24),
    submit: summary,
    list: page(summary),
    inspect: obj({
      ...summary.properties,
      ...text,
      draft: t.Optional(t.Literal(true)),
      earlier: t.Optional(t.Literal(true)),
      target: t.Union([target, obj({ kind: t.Literal('opening'), placeId: id })]),
    }),
    source: obj(chunk),
    decide: summary,
    withdraw: summary,
  } satisfies Record<InteractiveOperation, TSchema>;
  return { requests, responses };
}

type Schemas = ReturnType<typeof interactiveSchemas>;
export type InteractiveRequest = { [K in InteractiveOperation]: Static<Schemas['requests'][K]> };
export type InteractiveResponse = { [K in InteractiveOperation]: Static<Schemas['responses'][K]> };
export type InteractiveUpload = InteractiveResponse['status'];
export type InteractiveSummary = InteractiveResponse['submit'];
export type InteractiveSubmission = InteractiveResponse['inspect'];
export type InteractiveCall = <K extends InteractiveOperation>(
  op: K,
  input: InteractiveRequest[K],
  options?: { signal?: AbortSignal; idempotencyKey?: string },
) => Promise<InteractiveResponse[K]>;
