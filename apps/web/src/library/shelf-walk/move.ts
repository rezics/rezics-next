import { getLocale } from '../../paraglide/runtime.js';
import { readCopyDetailCurrent, updateCopy } from '../copies-actions';
import { copiesAddress, sameCopiesAddress } from '../copies-query';
import type { CopiesOrigin } from '../copies-page';
import type { CopyItem } from '../copies-read';
import { readCopyLoanSummaries } from '../loans-actions';
import type { Sheet } from './walk';

export const MOVE_LIMIT = 12;
export type Picked = Pick<CopyItem, 'id' | 'revision' | 'note' | 'subject'>;
export type Result =
  | 'ready'
  | 'withheld'
  | 'unavailable'
  | 'stale'
  | 'loan'
  | 'unknown'
  | 'failed'
  | 'moved'
  | 'found'
  | 'retry';
export type Row = { copy: Picked; result: Result; current?: string | null };
export type Command = {
  headers: Headers;
  data: { id: string; revision: number; location: string; idempotencyKey: string };
};

export function stillSeen(sheet: Sheet, copy: Picked) {
  return sheet.pages.slice(0, sheet.through + 1).some((page) => {
    const entry = page.entries.get(copy.id);
    return entry?.revision === copy.revision && entry.outcome === 'here';
  });
}

export async function loanCheck(origin: CopiesOrigin, copyIds: string[]) {
  if (!origin.isCurrent('copy.list')) return;
  const value = await readCopyLoanSummaries({ data: { copyIds } }).catch(() => null);
  if (!value || !origin.isCurrent('copy.list') || value.sessionSubject !== origin.viewer) return;
  const open = new Set(value.open.map((item) => item.copyId));
  if (open.size !== value.open.length || !value.open.every((item) => copyIds.includes(item.copyId))) return;
  return open;
}

export async function inspect(
  origin: CopiesOrigin,
  copy: Picked,
  source: string,
  target: string,
  open: Set<string> | undefined,
  uncertain: boolean,
): Promise<Row> {
  const unavailable: Row = { copy, result: uncertain ? 'unknown' : 'unavailable' };
  if (!origin.viewer || !origin.isCurrent('copy.get')) return unavailable;
  const address = copiesAddress({}, getLocale());
  const answer = await readCopyDetailCurrent({ data: { id: copy.id } }).catch(() => null);
  if (
    !origin.isCurrent('copy.get') ||
    !answer ||
    answer.sessionSubject !== origin.viewer ||
    answer.id !== copy.id ||
    !sameCopiesAddress(answer.requested, address)
  )
    return unavailable;
  if (!answer.result.ok) return answer.result.reason === 'forbidden' ? { copy, result: 'withheld' } : unavailable;
  const fresh = answer.result.copy;
  if (fresh.id !== copy.id) return unavailable;
  if (!fresh.subject || fresh.subject.id !== copy.subject?.id) return { copy, result: 'withheld' };
  if (fresh.location === target) return { copy, result: 'found' };
  if (
    fresh.kind !== 'physical' ||
    fresh.status !== 'owned' ||
    fresh.disposedOn !== null ||
    fresh.location !== source ||
    fresh.revision !== copy.revision
  )
    return { copy, result: 'stale', current: fresh.location };
  if (!open) return unavailable;
  if (open.has(copy.id)) return { copy, result: 'loan' };
  return { copy, result: uncertain ? 'retry' : 'ready' };
}

export async function send(command: Command): Promise<Result> {
  const { data } = command;
  const reply = await updateCopy(command).catch(() => null);
  if (!reply) return 'unknown';
  if (!reply.ok) {
    if (reply.reason === 'unavailable') return 'unknown';
    if (reply.reason === 'conflict') return 'stale';
    return reply.reason === 'forbidden' || reply.reason === 'closed' ? 'withheld' : 'failed';
  }
  const saved = reply.copy;
  return saved.id === data.id && saved.revision === data.revision + 1 && saved.location === data.location
    ? 'moved'
    : 'unknown';
}
