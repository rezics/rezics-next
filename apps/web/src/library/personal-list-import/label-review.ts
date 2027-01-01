import type { KernelClient } from '@rezics/client';
import type { VndbRow } from './contract';
import { requireVndbId, requireVndbOrdinal } from './requests';

type Labels = ReturnType<KernelClient['libraryImports']['vndb']>['labels'];
export type LabelReview = Parameters<Labels['$review']['post']>[0];
export type LabelPage = NonNullable<Awaited<ReturnType<Labels['get']>>['data']>;
export type LabelCommand =
  | { kind: 'page'; after: number }
  | { kind: 'review'; key: string; body: LabelReview }
  | { kind: 'apply'; body: Parameters<Labels['$apply']['post']>[0] }
  | { kind: 'cancel'; key: string; body: Parameters<Labels['$cancel']['post']>[0] };
export type LabelResponse =
  | { kind: 'page'; page: LabelPage; names: Record<string, string> }
  | { kind: 'saved'; previewId: string; stopped?: 'cancelled' | 'deadline' | null }
  | { kind: 'absent' | 'denied' | 'refused' | 'unknown' };

const states = new Set(['Playing', 'Finished', 'Stalled', 'Dropped', 'Wishlist']);
export function labelSources(row: VndbRow) {
  if (
    row.kind !== 'vn' ||
    !row.decision?.targetId ||
    row.decision.action === 'skip' ||
    ['ambiguous', 'unavailable', 'unsupported'].includes(row.match.status)
  )
    return [];
  return [...new Set(row.labels.filter((name) => name && !states.has(name)))];
}

export function labelCommand(command: LabelCommand): LabelCommand {
  const invalid = () => {
    throw new Error('Invalid VNDB label selection');
  };
  const index = (n: number) => Number.isInteger(n) && n >= 0 && n < 64;
  if (command.kind === 'page') {
    if (command.after !== -1 && !index(command.after)) invalid();
    return { kind: 'page', after: command.after };
  }
  if (command.kind === 'apply') {
    const { previewId, items } = command.body;
    if (
      !Array.isArray(items) ||
      !items.length ||
      items.length > 8 ||
      !items.every(index) ||
      new Set(items).size !== items.length
    )
      invalid();
    return { kind: 'apply', body: { previewId: requireVndbId(previewId), items } };
  }
  const key = requireVndbId(command.key);
  if (command.kind === 'cancel')
    return { kind: 'cancel', key, body: { previewId: requireVndbId(command.body.previewId) } };
  if (command.kind !== 'review') invalid();
  const { rows, mappings } = command.body;
  if (
    !Array.isArray(rows) ||
    !Array.isArray(mappings) ||
    !rows.length ||
    !mappings.length ||
    rows.length > 8 ||
    mappings.length > 8
  )
    invalid();
  return {
    kind: 'review',
    key,
    body: {
      rows: rows.map(({ ordinal, reviewId }) => ({
        ordinal: requireVndbOrdinal(ordinal),
        reviewId: requireVndbId(reviewId),
      })),
      mappings: mappings.map(({ source, target }) => {
        if (typeof source !== 'string' || !source || source.length > 1024 || states.has(source)) invalid();
        if ('name' in target) {
          if (typeof target.name !== 'string' || !target.name || target.name.length > 200) invalid();
          return { source, target: { name: target.name } };
        }
        if (!Number.isSafeInteger(target.revision) || target.revision < 1) invalid();
        return { source, target: { labelId: requireVndbId(target.labelId), revision: target.revision } };
      }),
    },
  };
}

/** Once a write is acknowledged, losing the page read must not turn it into a second write. */
export async function dispatchLabelReview(
  command: LabelCommand,
  cursor: number,
  current: () => boolean,
  send: (command: LabelCommand) => Promise<LabelResponse>,
) {
  const after = command.kind === 'page' ? command.after : command.kind === 'review' ? -1 : cursor;
  async function request(value: LabelCommand): Promise<LabelResponse> {
    try {
      return await send(value);
    } catch {
      return { kind: 'unknown' };
    }
  }
  if (!current()) return;
  const result = await request(command);
  if (!current()) return;
  const read = result.kind === 'saved' ? await request({ kind: 'page', after }) : result;
  if (!current()) return;
  return { after, result, read, retry: result.kind === 'unknown' && command.kind !== 'page' ? command : null };
}
