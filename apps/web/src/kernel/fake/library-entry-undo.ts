import { pickText } from '@rezics/composition';
import type { BulkOperation, BulkOutcomes } from '../../library/bulk-operation-recovery-native';
import { storyAccountId, storyViewerId } from './identities';
import type { FakeRoute } from '../fake-modules.ts';
import type { KernelRecording } from '../fake.ts';
import recordedSubject from '../recorded/subject.json';
import { isLabelStoryBook, labelStoryBookSummary } from './library-label-assignments';
import { recordedBookState } from './library-entry-states.ts';

const outcomes: Record<string, string> = {
  'book-one': 'ok',
  [recordedSubject.subject.id]: 'ok',
  '01a17a3b-6b89-748f-a486-33c354ef3c9a': 'ok',
  '01a17ff1-d687-75b6-ac1f-86c0da7a09ef': 'ok',
  '01a17a3b-6bd9-706f-b395-987536454933': 'occupied',
  '01a17a3b-6bc3-764f-8727-7872d197bd93': 'stale',
  '01a17a3b-6bab-705b-935e-d6dc0cacd82d': 'expired',
};
type SubjectUndoVisit = {
  report?: { operation: BulkOperation; page: BulkOutcomes; restored: string[] };
  outcome: 'ok' | 'occupied' | 'stale' | 'expired';
  status: 'initial' | 'removed' | 'restored' | 'occupied';
};
let selected: SubjectUndoVisit | undefined;

export function prepareSubjectEntryUndo(outcome: SubjectUndoVisit['outcome']) {
  const visit: SubjectUndoVisit = { outcome, status: 'initial' };
  selected = visit;
  return () => {
    if (selected === visit) selected = undefined;
  };
}

export function prepareRemovalReport(operation: BulkOperation, page: BulkOutcomes) {
  const visit: SubjectUndoVisit = { outcome: 'ok', status: 'removed', report: { operation, page, restored: [] } };
  selected = visit;
  return () => {
    if (selected === visit) selected = undefined;
  };
}
export function restoredReportEntries() {
  return selected?.report?.restored;
}

function subjectVisit(id: string) {
  return id === recordedSubject.subject.id ? selected : undefined;
}

function subjectEntry(request: Request, visit: SubjectUndoVisit) {
  const locale = request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
  const label = pickText(recordedSubject.subject.labels, locale);
  return {
    subjectId: recordedSubject.subject.id,
    subject: { ...recordedSubject.summary, label: { language: label.lang ?? 'en', value: label.text } },
    state: recordedBookState(visit.status === 'occupied' ? 2 : 0),
    revision: visit.status === 'occupied' ? 15 : visit.status === 'restored' ? 13 : 11,
    incarnationId: '0192f3a0-6c1e-7b2a-9d4e-000000000099',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
}

function known(subjectId: string): boolean {
  return Object.hasOwn(outcomes, subjectId);
}
function currentEntry(subjectId: string, recordings: Record<string, KernelRecording>) {
  type RecordedEntry = { subjectId: string; state?: string; subject?: Record<string, unknown> | null };
  const entries = ['library-entries', 'library-continue-entries'].flatMap(
    (name) => (recordings[name]?.libraryEntries as RecordedEntry[] | undefined) ?? [],
  );
  const recorded = entries.find((entry) => entry.subjectId === subjectId);
  return {
    subjectId,
    ...(recordedBookState(0) ? { state: recordedBookState(0) } : recorded?.state ? { state: recorded.state } : {}),
    revision: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    subject: recorded?.subject
      ? { ...recorded.subject, id: subjectId }
      : subjectId === 'book-one'
        ? { id: subjectId, type: 'book', label: 'A book' }
        : null,
  };
}
const remove: FakeRoute['story'] = ({ match }) => {
  const id = decodeURIComponent(match![1]!);
  if (!known(id)) return;
  const visit = subjectVisit(id);
  if (visit) visit.status = 'removed';
  const outcome = visit?.outcome ?? outcomes[id];
  return {
    status: 204,
    headers: { 'Library-Entry-Deletion-Id': `undo-${outcome}`, 'Library-Entry-Deletion-Revision': '12' },
  };
};
const read: FakeRoute['story'] = ({ request, match, recordings }) => {
  const id = decodeURIComponent(match![1]!);
  if (!known(id)) return;
  const visit = subjectVisit(id);
  if (visit?.status === 'removed') return { status: 404, code: 'not_found' };
  if (visit) return { status: 200, libraryEntry: subjectEntry(request, visit) };
  return {
    status: 200,
    libraryEntry: {
      ...currentEntry(id, recordings),
      ...(isLabelStoryBook(id) ? { subject: labelStoryBookSummary(request) } : {}),
      state: recordedBookState(2),
      revision: 15,
    },
  };
};
const restore: FakeRoute['story'] = async ({ request, match, recordings }) => {
  const id = decodeURIComponent(match![1]!);
  if (!known(id)) return;
  const visit = subjectVisit(id);
  const { deletionId, revision } = (await request.json()) as { deletionId: string; revision: number };
  if (revision !== 12 || !/^undo-(ok|occupied|stale|expired)$/.test(deletionId))
    return { status: 409, code: 'library_entry_restore_stale' };
  const reason = deletionId.slice(5);
  if (reason !== 'ok') {
    if (visit && reason === 'occupied') visit.status = 'occupied';
    return { status: 409, code: `library_entry_restore_${reason}`, title: `library_entry_restore_${reason}` };
  }
  if (visit?.report) {
    if (storyAccountId() !== storyViewerId) return { status: 403, code: 'forbidden' };
    const effect = visit.report.page.outcomes.find((row) => row.subjectId === id && row.state === 'applied');
    if (
      visit.status !== 'removed' ||
      effect?.deletion?.deletionId !== deletionId ||
      effect.deletion.revision !== revision
    )
      return { status: 409, code: 'library_entry_restore_stale' };
    visit.report.restored.push(id);
  }
  if (visit) visit.status = 'restored';
  return {
    status: 200,
    libraryEntry: visit ? subjectEntry(request, visit) : { ...currentEntry(id, recordings), revision: 7 },
  };
};
// Auto-discovered by fake-modules.ts; no recorded response or earlier module registration changes.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/libraryOperations\/([^/]+)(\/outcomes)?$/,
    story: ({ match, request }) => {
      const report = selected?.report;
      if (!report || match?.[1] !== report.operation.id) return;
      if (storyAccountId() !== storyViewerId) return { status: 403, code: 'forbidden' };
      if (!match[2]) return { status: 200, operation: report.operation };
      const params = new URL(request.url).searchParams;
      if (params.get('limit') !== '20' || params.has('cursor')) return { status: 400, code: 'invalid_request' };
      return { status: 200, ...report.page };
    },
  },
  { method: 'DELETE', path: /^\/v1\/libraryEntries\/([^/]+)$/, story: remove, fixture: remove },
  { method: 'GET', path: /^\/v1\/libraryEntries\/([^/]+)$/, story: read, fixture: read },
  { method: 'POST', path: /^\/v1\/libraryEntries\/([^/]+):restore$/, story: restore, fixture: restore },
];
