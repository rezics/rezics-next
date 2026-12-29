import {
  isLibraryId,
  isLibraryRef,
  type BindingEdit,
  type BindingLocation,
  type BindingSelection,
  type LibraryChoiceQuery,
} from '@rezics/library-contract';

function object(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}
function only(value: Record<string, unknown>, ...keys: string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}

function text(value: unknown, limit: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= limit &&
    value.isWellFormed() &&
    !/[\u0000-\u001f\u007f]/u.test(value)
  );
}
export function continuation(value: unknown): value is string | undefined {
  return value === undefined || text(value, 4096);
}
function instanceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(value);
}

export function location(value: unknown): value is BindingLocation {
  if (!object(value)) return false;
  if (value.kind === 'folder' || value.kind === 'file') return only(value, 'kind', 'path') && text(value.path, 4096);
  if (!instanceId(value.instanceId)) return false;
  if (value.kind === 'world') return only(value, 'kind', 'instanceId', 'world') && text(value.world, 255);
  return (
    only(value, 'kind', 'instanceId') && (value.kind === 'tool' || value.kind === 'game' || value.kind === 'minecraft')
  );
}

export function selection(value: unknown): value is BindingSelection {
  return (
    object(value) &&
    only(value, 'ref', 'bindingId', 'branch', 'commit') &&
    isLibraryRef(value.ref) &&
    (!('bindingId' in value) || isLibraryId(value.bindingId)) &&
    (!('branch' in value) || text(value.branch, 512)) &&
    (!('commit' in value) ||
      (typeof value.commit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value.commit)))
  );
}

export function choiceQuery(value: unknown): value is LibraryChoiceQuery {
  if (
    !object(value) ||
    !only(value, 'kind', 'instanceId', 'query', 'cursor') ||
    !continuation(value.cursor) ||
    ('query' in value && value.query !== '' && !text(value.query, 120))
  )
    return false;
  if (value.kind === 'world') return instanceId(value.instanceId);
  return !('instanceId' in value) && (value.kind === 'tool' || value.kind === 'game' || value.kind === 'minecraft');
}

function edit(value: unknown): value is BindingEdit {
  if (!object(value) || !isLibraryRef(value.ref)) return false;
  if (value.action === 'bind')
    return (
      only(value, 'action', 'ref', 'location', 'preferred') &&
      location(value.location) &&
      (!('preferred' in value) || typeof value.preferred === 'boolean')
    );
  if (
    !isLibraryId(value.id) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1
  )
    return false;
  if (value.action === 'replace')
    return only(value, 'action', 'ref', 'id', 'revision', 'location') && location(value.location);
  return (value.action === 'remove' || value.action === 'prefer') && only(value, 'action', 'ref', 'id', 'revision');
}

export function edits(value: unknown): value is BindingEdit[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 32 && Array.from(value).every(edit);
}
