import type { KernelClient } from '@rezics/client';
import type { WorkbenchQueueKind } from './scope';

/** Installed response vocabulary; memberships and readable Boards supply no open advice. */
export type ModerationDirectoryPage = NonNullable<
  Awaited<ReturnType<KernelClient['me']['moderation-directory']['get']>>['data']
> & { rejectedCursor?: true };
export type ModerationDirectoryItem = Extract<ModerationDirectoryPage, { state: 'ready' }>['items'][number];

export type ModerationDirectoryInput = { cursor?: string; realmId?: string; limit: 20 };
export type ModerationDirectorySource = (
  input: ModerationDirectoryInput,
  signal?: AbortSignal,
) => Promise<ModerationDirectoryPage>;

/** An explicitly unbound supplied source stays unavailable; production uses the installed native adapter. */
export const nativeModerationDirectoryUnavailable: ModerationDirectorySource = async () => ({
  state: 'unavailable',
  items: [],
  next: null,
});

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}
function item(value: unknown): ModerationDirectoryItem | null {
  if (!object(value) || !object(value.scope) || !object(value.viewer) || !text(value.label, 1024)) return null;
  const scope =
    value.scope.kind === 'publication' && text(value.scope.id, 128)
      ? { kind: 'publication' as const, id: value.scope.id }
      : value.scope.kind === 'catalogue'
        ? { kind: 'catalogue' as const }
        : null;
  if (!scope || !['permitted', 'denied', 'unavailable'].includes(String(value.viewer.open))) return null;
  if (
    !Array.isArray(value.queues) ||
    value.queues.length < 1 ||
    value.queues.length > 3 ||
    new Set(value.queues).size !== value.queues.length ||
    value.queues.some(
      (queue) =>
        !['reports', 'appeals', 'resolved'].includes(queue) || (scope.kind === 'catalogue' && queue === 'appeals'),
    )
  )
    return null;
  const parent =
    value.parent === null
      ? null
      : object(value.parent) && text(value.parent.id, 128) && text(value.parent.label, 1024)
        ? { id: value.parent.id, label: value.parent.label }
        : undefined;
  if (parent === undefined || (scope.kind === 'catalogue' && parent !== null)) return null;
  const viewer = { open: value.viewer.open as ModerationDirectoryItem['viewer']['open'] };
  return scope.kind === 'catalogue'
    ? { scope, label: value.label, parent: null, queues: [...value.queues] as ('reports' | 'resolved')[], viewer }
    : { scope, label: value.label, parent, queues: [...value.queues] as WorkbenchQueueKind[], viewer };
}

/** Bound retained browser data and copy only the public fields. These are consumer limits,
 * not evidence of bounded upstream candidate selection, Access work or projection upkeep.
 */
export function moderationDirectoryPage(value: unknown, now = Date.now()): ModerationDirectoryPage {
  const unavailable: ModerationDirectoryPage = { state: 'unavailable', items: [], next: null };
  if (!object(value)) return unavailable;
  if (value.state !== 'ready') {
    if (value.state === 'stale' && value.rejectedCursor === true)
      return { state: 'stale', items: [], next: null, rejectedCursor: true };
    return ['preparing', 'unavailable', 'denied', 'stale'].includes(String(value.state))
      ? { state: value.state as 'preparing' | 'unavailable' | 'denied' | 'stale', items: [], next: null }
      : unavailable;
  }
  if (!text(value.source, 256) || !text(value.validUntil, 40) || !Number.isFinite(Date.parse(value.validUntil)))
    return unavailable;
  const until = Date.parse(value.validUntil);
  if (until <= now) return { state: 'stale', items: [], next: null };
  if (
    until > now + 180000 ||
    !Array.isArray(value.items) ||
    value.items.length > 20 ||
    (value.next !== null && !text(value.next, 4096))
  )
    return unavailable;
  const items: ModerationDirectoryItem[] = [];
  const scopes = new Map<string, ModerationDirectoryItem>();
  for (const candidate of value.items) {
    const entry = item(candidate);
    if (!entry) return unavailable;
    const key = entry.scope.kind === 'publication' ? `publication:${entry.scope.id}` : 'catalogue';
    // Several raw references can resolve to the same publication place.
    const previous = scopes.get(key);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(entry)) return unavailable;
      continue;
    }
    scopes.set(key, entry);
    items.push(entry);
  }
  return {
    state: 'ready',
    items,
    next: value.next as string | null,
    source: value.source,
    validUntil: value.validUntil,
  };
}
