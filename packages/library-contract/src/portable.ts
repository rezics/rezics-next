import type {
  LibraryDraft,
  LibraryPage,
  LibraryQuery,
  LibraryReceipt,
  LibraryRef,
  LibraryResource,
  LibraryResourceKind,
  LibraryScope,
  LibraryTarget,
  LibraryTargetKind,
  LibraryWrite,
} from './types.ts';

export const libraryQueryLimit = 120;

export const resourceKinds = [
  'project',
  'repository',
  'game',
  'software',
  'asset',
  'book',
  'other',
] as const satisfies readonly LibraryResourceKind[];
export const targetKinds = [
  'folder',
  'file',
  'repository',
  'game',
  'tool',
  'minecraft',
  'world',
  'link',
  'roblox',
] as const satisfies readonly LibraryTargetKind[];

const identity = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const subject = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isLibraryId(input: unknown): input is string {
  return typeof input === 'string' && identity.test(input);
}

/** RFC 9562 UUIDv7 with a random payload. No ordering assumption within a millisecond. */
export function newLibraryId(): string {
  const id = crypto.randomUUID();
  const time = Date.now().toString(16).padStart(12, '0');
  return time.slice(0, 8) + '-' + time.slice(8) + '-7' + id.slice(15);
}

/** Keep relative paths as draft hints. A destination repository must be chosen explicitly. */
export function prepareLibraryCopy(
  source: Pick<LibraryResource, 'id' | 'targets'>,
  from: LibraryScope,
  to: LibraryScope,
) {
  if (from === to) throw new Error('Choose another library.');
  const promote = from === 'local' && to === 'personal';
  return {
    id: promote ? source.id : newLibraryId(),
    targets: source.targets.map(({ repositoryId: _repository, ...target }) => ({
      ...target,
      id: promote ? target.id : newLibraryId(),
    })),
  };
}

export function isLibraryScope(value: unknown): value is LibraryScope {
  if (value === 'local' || value === 'personal') return true;
  if (typeof value !== 'string' || !value.startsWith('organization:')) return false;
  return subject.test(value.slice('organization:'.length));
}

function record(value: unknown, allowed: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Object.keys(value).every((key) => allowed.includes(key))
  );
}

function bounded(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= max &&
    value.trim() === value &&
    !/[\u0000-\u001f\u007f]/u.test(value) &&
    value.isWellFormed()
  );
}
function revision(value: unknown, min = 1): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}
function contains(list: readonly string[], value: unknown): value is string {
  return typeof value === 'string' && list.includes(value);
}

export const maxComponentDepth = 32;

export function isLibraryRelativePath(value: unknown): value is string {
  if (!bounded(value, 512) || /[\\:*?"<>|]/u.test(value)) return false;
  const segments = value.split('/');
  return (
    segments.length <= maxComponentDepth &&
    segments.every(
      (part) =>
        bounded(part, 160) && !part.endsWith('.') && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  );
}

/** URLs are browser destinations. No redirects are followed during discovery or saving. */
export function isLibraryUrl(value: unknown, roblox = false): value is string {
  if (!bounded(value, 2048) || !/^https:\/\/[^\s\\?#@]+$/u.test(value)) return false;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password || url.protocol !== 'https:') return false;
    return !roblox || /^https:\/\/www\.roblox\.com\/games\/[1-9]\d{0,19}(?:\/[A-Za-z0-9_-]+)?\/?$/.test(value);
  } catch {
    return false;
  }
}

export function isLibraryTarget(value: unknown): value is LibraryTarget {
  if (
    !record(value, ['id', 'kind', 'name', 'relativePath', 'repositoryId', 'url']) ||
    !isLibraryId(value.id) ||
    !bounded(value.name, 160) ||
    !contains(targetKinds, value.kind)
  )
    return false;
  if ('url' in value) {
    if (!['roblox', 'link', 'repository'].includes(value.kind) || !isLibraryUrl(value.url, value.kind === 'roblox'))
      return false;
  } else if (value.kind === 'link' || value.kind === 'roblox') return false;
  if ('relativePath' in value || 'repositoryId' in value) {
    return (
      (value.kind === 'folder' || value.kind === 'file') &&
      isLibraryId(value.repositoryId) &&
      isLibraryRelativePath(value.relativePath)
    );
  }
  return true;
}

const fields = ['kind', 'name', 'description', 'subjectId', 'tags', 'targets'];
function definition(value: Record<string, unknown>): boolean {
  if (!bounded(value.name, 160) || !contains(resourceKinds, value.kind)) return false;
  if (
    'description' in value &&
    (typeof value.description !== 'string' ||
      !value.description.isWellFormed() ||
      value.description.length > 2048 ||
      value.description.includes('\0'))
  )
    return false;
  if ('subjectId' in value && (typeof value.subjectId !== 'string' || !subject.test(value.subjectId))) return false;
  if (
    'tags' in value &&
    (!Array.isArray(value.tags) ||
      value.tags.length > 32 ||
      !Array.from(value.tags).every((tag) => bounded(tag, 64)) ||
      new Set(value.tags).size !== value.tags.length)
  )
    return false;
  if (!Array.isArray(value.targets) || value.targets.length > 64) return false;
  let roots = 0;
  const ids = new Set<string>();
  for (const target of value.targets) {
    if (!isLibraryTarget(target) || ids.has(target.id)) return false;
    ids.add(target.id);
    if (target.kind === 'repository') roots++;
  }
  return roots === (value.kind === 'repository' ? 1 : 0);
}

export function isLibraryDraft(value: unknown): value is LibraryDraft {
  return record(value, fields) && definition(value);
}
export function isLibraryResource(value: unknown): value is LibraryResource {
  return (
    record(value, [...fields, 'id', 'revision']) &&
    isLibraryId(value.id) &&
    revision(value.revision) &&
    definition(value)
  );
}
export function isLibraryRef(value: unknown): value is LibraryRef {
  return (
    record(value, ['scope', 'resourceId', 'targetId', 'revision']) &&
    isLibraryScope(value.scope) &&
    isLibraryId(value.resourceId) &&
    (!('targetId' in value) || isLibraryId(value.targetId)) &&
    (!('revision' in value) || revision(value.revision))
  );
}
function cursor(value: unknown) {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\u0000-\u001f\u007f]/u.test(value);
}
export function isLibraryQuery(value: unknown): value is LibraryQuery {
  return (
    record(value, ['scope', 'query', 'kind', 'repositoryId', 'limit', 'cursor']) &&
    isLibraryScope(value.scope) &&
    (!('repositoryId' in value) || isLibraryId(value.repositoryId)) &&
    (!('kind' in value) || contains(resourceKinds, value.kind)) &&
    (!('limit' in value) || (revision(value.limit) && value.limit <= 50)) &&
    (!('cursor' in value) || cursor(value.cursor)) &&
    (!('query' in value) || value.query === '' || bounded(value.query, libraryQueryLimit))
  );
}
export function isLibraryPage(value: unknown): value is LibraryPage {
  return (
    record(value, ['items', 'next']) &&
    (value.next === null || cursor(value.next)) &&
    Array.isArray(value.items) &&
    value.items.length <= 50 &&
    Array.from(value.items).every(isLibraryResource)
  );
}
export function isLibraryWrite(value: unknown): value is LibraryWrite {
  return (
    record(value, ['scope', 'id', 'expectedRevision', 'commandId', 'draft']) &&
    isLibraryScope(value.scope) &&
    isLibraryId(value.id) &&
    isLibraryId(value.commandId) &&
    revision(value.expectedRevision, 0) &&
    (value.draft === null ? value.expectedRevision > 0 : isLibraryDraft(value.draft))
  );
}
export function isLibraryReceipt(value: unknown): value is LibraryReceipt {
  return record(value, ['id', 'revision']) && isLibraryId(value.id) && revision(value.revision);
}
export function matchesLibraryQuery(resource: LibraryResource, query: LibraryQuery): boolean {
  if (query.kind && query.kind !== resource.kind) return false;
  if (query.repositoryId && !resource.targets.some((target) => target.repositoryId === query.repositoryId))
    return false;
  const term = query.query?.toLowerCase();
  return (
    !term ||
    [resource.name, resource.description, ...(resource.tags ?? []), ...resource.targets.map((t) => t.name)].some(
      (field) => field?.toLowerCase().includes(term),
    )
  );
}
