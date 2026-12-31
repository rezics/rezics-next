import { acceptsProfileDecimal } from '@rezics/progress';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { lstat, opendir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  entryStates,
  type ActivityChoice,
  type ActivityItem,
  type ActivityView,
  type Delivery,
  type EntryState,
  type GameProgressUnit,
  type GameProgressUnits,
  type Run,
} from '../shared/activity-cloud';

export class ActivityError extends Error {}
export function requireActivity(
  condition: unknown,
  message = 'Activity data is incomplete. Review it again.',
): asserts condition {
  if (!condition) throw new ActivityError(message);
}
export function uuid(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
}
export function revision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
export function rating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 20;
}
function validUnits(units: unknown): units is GameProgressUnits {
  return (
    Array.isArray(units) &&
    ((units.length === 1 && (units[0] === 'minute' || units[0] === 'percent')) ||
      (units.length === 2 && units[0] === 'minute' && units[1] === 'percent'))
  );
}

function validAmount(value: string, unit: GameProgressUnit, total: string | null = null) {
  if (unit === 'percent') return total === null && acceptsProfileDecimal({ maximum: '100', precision: 2 }, value);
  return unit === 'minute' && acceptsProfileDecimal(total === null ? {} : { maximum: total }, value);
}

function validRun(row: Run, target: string) {
  if (
    !row ||
    !uuid(row.originId) ||
    !/^[^-]+-[^-]+-[47]...-[89ab]/.test(row.originId) ||
    row.targetId !== target ||
    !uuid(target) ||
    typeof row.startedAt !== 'string' ||
    typeof row.endedAt !== 'string'
  )
    return false;
  const elapsed = Date.parse(row.endedAt) - Date.parse(row.startedAt);
  return (
    elapsed > 0 &&
    elapsed <= 31 * 86400000 &&
    row.durationSeconds === Math.floor(elapsed / 1000) &&
    new Date(row.startedAt).toISOString() === row.startedAt &&
    new Date(row.endedAt).toISOString() === row.endedAt
  );
}
function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export async function localRun(root: string, originId: string) {
  requireActivity(uuid(originId));
  const folder = join(root, 'footprints');
  requireActivity((await lstat(folder)).isDirectory());
  const file = join(folder, originId + '.json');
  const info = await lstat(file);
  requireActivity(info.isFile() && info.size <= 1024);
  const row: Run = JSON.parse(await readFile(file, 'utf8'));
  requireActivity(validRun(row, row.targetId) && row.originId === originId && Object.keys(row).length === 5);
  const { targetId, startedAt, endedAt, durationSeconds } = row;
  return { originId, targetId, startedAt, endedAt, durationSeconds };
}

// Device capture predates account sign-in. Show only this Subject and never infer which account owns a run.
export async function localPage(root: string, subjectId: string, before: string | null, signal: AbortSignal) {
  const folder = join(root, 'footprints');
  const runs: Run[] = [];
  let skipped = 0;
  const key = (run: Run) => run.startedAt + run.originId;
  const info = await lstat(folder).catch((error) => {
    if (!missing(error)) throw error;
  });
  if (info) {
    requireActivity(info.isDirectory());
    for await (const file of await opendir(folder)) {
      signal.throwIfAborted();
      if (!file.isFile() || !file.name.endsWith('.json') || !uuid(file.name.slice(0, -5))) continue;
      try {
        const run = await localRun(root, file.name.slice(0, -5));
        if (run.targetId !== subjectId || (before && key(run) >= before)) continue;
        runs.push(run);
        runs.sort((a, b) => (key(a) < key(b) ? 1 : -1));
        if (runs.length > 21) runs.pop();
      } catch {
        skipped++;
      }
    }
  }
  const next = runs.length > 20 ? key(runs[19]!) : null;
  return { view: { kind: 'runs' as const, runs: runs.slice(0, 20), skipped }, next };
}

type Change =
  | { kind: 'upload'; run: Run }
  | { kind: 'retire'; id: string; revision: number; when: string | null }
  | { kind: 'library'; state: EntryState; revision: number | null; incarnationId: string | null }
  | { kind: 'start'; units: GameProgressUnits }
  | { kind: 'record'; sessionId: string; startedAt: string; amount: string; unit: GameProgressUnit; revision: number }
  | { kind: 'complete' | 'abandon'; sessionId: string; startedAt: string; revision: number }
  | { kind: 'rating'; units: number | null; revision: number | null };

export type Pending = {
  key: string;
  instanceId: string;
  subjectId: string;
  status: Delivery;
  change: Change;
};

export function selectChange(view: ActivityView, choice: ActivityChoice): Change {
  if (view.kind === 'runs' && choice.kind === 'upload') {
    const run = view.runs.find((item) => item.originId === choice.originId);
    requireActivity(run);
    return { kind: 'upload', run };
  }
  if (view.kind === 'history' && choice.kind === 'retire') {
    const record = view.records.find((item) => item.id === choice.id);
    requireActivity(record);
    return { kind: 'retire', id: record.id, when: record.when, revision: record.revision };
  }
  if (view.kind === 'library' && choice.kind === 'library') {
    requireActivity(choice.state !== view.entry?.state);
    return {
      kind: 'library',
      state: choice.state,
      revision: view.entry?.revision ?? null,
      incarnationId: view.entry?.incarnationId ?? null,
    };
  }
  if (view.kind === 'rating' && choice.kind === 'rating') {
    requireActivity(choice.units !== (view.vote?.units ?? null));
    return { kind: 'rating', units: choice.units, revision: view.vote?.revision ?? null };
  }
  if (view.kind === 'progress') {
    if (choice.kind === 'start') {
      requireActivity(validUnits(choice.units));
      return { kind: 'start', units: choice.units };
    }
    if (choice.kind === 'record' || choice.kind === 'complete' || choice.kind === 'abandon') {
      const session = view.sessions.find((row) => row.id === choice.sessionId);
      requireActivity(session?.state === 'active');
      const base = { sessionId: session.id, startedAt: session.startedAt, revision: session.revision };
      if (choice.kind !== 'record') return { kind: choice.kind, ...base };
      const measure = session.measures.find(({ unit }) => unit === choice.unit);
      requireActivity(session.mode === 'scalar_amount' && measure);
      requireActivity(
        validAmount(choice.amount, choice.unit, measure.total),
        choice.unit === 'percent'
          ? 'Enter a percentage from 0 to 100 with up to two decimal places.'
          : 'Enter minutes within the session range, with up to six decimal places.',
      );
      return { kind: 'record', ...base, amount: choice.amount, unit: choice.unit };
    }
  }
  throw new ActivityError('Choose an action from the current review.');
}

export function describe(item: Pending): ActivityItem {
  const { key, subjectId, instanceId, status, change } = item;
  requireActivity(
    uuid(key) &&
      uuid(subjectId) &&
      typeof instanceId === 'string' &&
      instanceId.length <= 120 &&
      ['queued', 'denied', 'conflict', 'uncertain', 'rejected'].includes(status),
  );
  let summary: string;
  switch (change.kind) {
    case 'upload':
      requireActivity(validRun(change.run, subjectId) && key === change.run.originId);
      summary = 'Upload private run ' + change.run.startedAt + ' · ' + change.run.durationSeconds + ' s';
      break;
    case 'retire':
      requireActivity(
        uuid(change.id) &&
          revision(change.revision) &&
          (change.when === null || (typeof change.when === 'string' && change.when.length <= 64)),
      );
      summary = 'Delete online Footprint · ' + (change.when ?? 'Date unknown') + ' · revision ' + change.revision;
      break;
    case 'library':
      requireActivity(
        typeof change.state === 'string' &&
          Object.hasOwn(entryStates, change.state) &&
          (change.revision === null || revision(change.revision)) &&
          (change.incarnationId === null || uuid(change.incarnationId)),
      );
      summary =
        'Library · ' +
        entryStates[change.state] +
        (change.revision ? ' · revision ' + change.revision : ' · new entry');
      break;
    case 'rating':
      requireActivity(
        (change.units === null || rating(change.units)) && (change.revision === null || revision(change.revision)),
      );
      summary =
        (change.units === null ? 'Clear global rating' : 'Global rating · ' + change.units / 2 + '/10') +
        (change.revision ? ' · revision ' + change.revision : ' · new vote');
      break;
    case 'start':
      requireActivity(validUnits(change.units));
      summary =
        'Start progress session · ' +
        change.units.map((unit) => (unit === 'minute' ? 'minutes' : 'percent')).join(' and ');
      break;
    case 'record':
    case 'abandon':
    case 'complete':
      requireActivity(
        uuid(change.sessionId) &&
          revision(change.revision) &&
          typeof change.startedAt === 'string' &&
          change.startedAt.length <= 64,
      );
      if (change.kind === 'record') requireActivity(validAmount(change.amount, change.unit));
      summary =
        (change.kind === 'record'
          ? 'Record ' + change.amount + (change.unit === 'percent' ? '%' : ' min')
          : change.kind === 'complete'
            ? 'Complete'
            : 'Abandon') +
        ' · session ' +
        change.startedAt +
        ' · revision ' +
        change.revision;
      break;
    default:
      throw new ActivityError('The queued change cannot be read.');
  }
  const reference = change.kind === 'retire' ? change.id : 'sessionId' in change ? change.sessionId : key;
  return { key, subjectId, instanceId, reference, status, summary };
}

export function destination({ subjectId, change }: Pending) {
  if ('sessionId' in change) return 'session/' + change.sessionId;
  if (change.kind === 'upload') return 'run/' + change.run.originId;
  if (change.kind === 'retire') return 'footprint/' + change.id;
  return change.kind + '/' + subjectId;
}

// One bounded, private file per API and account. The Library host owns the profile write lock.
export function outbox(root: string, service: string, accountId: string) {
  const owner = createHash('sha256')
    .update(JSON.stringify([service, accountId]))
    .digest('hex');
  const file = join(root, 'activity-' + owner + '.json');
  const rows: Pending[] = [];
  try {
    const info = lstatSync(file);
    requireActivity(info.isFile() && info.size <= 256 * 1024);
    const stored = JSON.parse(readFileSync(file, 'utf8'));
    requireActivity(stored.owner === owner && Array.isArray(stored.rows) && stored.rows.length <= 128);
    for (const row of stored.rows) {
      describe(row);
      rows.push(row);
    }
  } catch (error) {
    if (!missing(error))
      throw new ActivityError('Could not read the private activity queue. The original file was kept.');
  }
  return {
    rows,
    save(signal: AbortSignal) {
      signal.throwIfAborted();
      const contents = JSON.stringify({ owner, rows });
      requireActivity(
        rows.length <= 128 && Buffer.byteLength(contents) <= 256 * 1024,
        'Send or discard a queued change before adding more.',
      );
      const temporary = join(root, '.activity-' + randomUUID() + '.tmp');
      try {
        writeFileSync(temporary, contents, { flag: 'wx', flush: true, mode: 0o600 });
        renameSync(temporary, file);
      } finally {
        rmSync(temporary, { force: true });
      }
    },
  };
}
