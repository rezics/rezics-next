import type { FakeRoute } from '../fake-modules';
import recording from '../recorded/library-copies.json';
import { storyAccountId, storyViewerId } from './identities';
import { updateStoryLoanCopy, hasOpenStoryLoan, resetLoansStoryMode, setLoansStoryMode } from './loans';
import { setCopiesStoryMode } from './copies-page-stories';

const edition = recording.copies[0]!;
const reference = {
  ...edition,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000851',
  kind: 'physical',
  location: 'Reading room · shelf B',
  source: 'Library sale',
  purchase: 'purchased',
  note: 'Blue cloth binding, gold star on the spine.',
};
const travelling = {
  ...edition,
  kind: 'physical',
  location: 'Hallway · shelf 3',
  purchase: null,
  note: 'Paperback with a red bookmark.',
};
export const pairedCopies = [reference, travelling] as const;
type Holding = (typeof pairedCopies)[number];
type Mode = 'purchase-conflict' | 'changed' | 'pair' | 'interrupted' | 'later' | 'pending';
const conflict = { status: 409, code: 'conflict' };
const missing = { status: 404, code: 'not_found' };
const unavailable = { status: 503, code: 'unavailable' };
const deletionId = '0192f3a0-6c1e-7b2a-9d4e-000000000852';

function scenario(mode: Mode) {
  const holdings = new Map(pairedCopies.map((copy) => [copy.id, { ...copy }]));
  let deleted: Holding | undefined;
  let retry: { key: string | null; id: string; body: string; copy: Holding } | undefined;
  let failSave = mode === 'interrupted';
  let failRead = failSave;
  if (mode === 'pending') failSave = true;
  const answer: NonNullable<FakeRoute['story']> = async ({ request }) => {
    const url = new URL(request.url);
    const owner = storyAccountId() === storyViewerId;
    if (url.pathname === '/v1/copy-loans') {
      if (!owner || !failRead) return;
      failRead = false;
      return unavailable;
    }
    if (request.method === 'GET' && url.pathname === '/v1/copies')
      return { status: 200, copies: owner ? [...holdings.values()] : [], next: null };
    if (!owner) return missing;
    const id = url.pathname.split('/')[3]?.replace(/:restore$/, '') ?? '';
    const copy = holdings.get(id);
    if (
      mode === 'purchase-conflict' &&
      request.method === 'PATCH' &&
      copy?.id === reference.id &&
      copy.revision === reference.revision
    ) {
      copy.revision++;
      copy.purchase = 'other';
      updateStoryLoanCopy(copy);
    }
    if (mode === 'changed' && copy?.id === travelling.id && copy.revision === travelling.revision) {
      copy.revision++;
      copy.note = 'Paperback with a repaired spine and a red bookmark.';
      updateStoryLoanCopy(copy);
    }
    if (request.method === 'GET')
      return copy
        ? {
            status: 200,
            copy: {
              ...copy,
              presentation: {
                meaning: 'known',
                kindLabel: 'Print',
                kindLabelLanguage: 'en',
                statusLabel: 'Owned',
                statusLabelLanguage: 'en',
                statusEditing: { state: 'supported', statuses: [{ id: 'owned', label: 'Owned', labelLanguage: 'en' }] },
                mediaCondition: { state: 'not_recorded' },
                packagingCondition: { state: 'not_recorded' },
                conditionEditing: { state: 'unavailable', currentness: 'current', reason: 'unsupported' },
              },
            },
          }
        : missing;
    if (request.method === 'DELETE') {
      if (!copy || Number(url.searchParams.get('revision')) !== copy.revision || hasOpenStoryLoan(id)) return conflict;
      deleted = copy;
      holdings.delete(id);
      return {
        status: 200,
        headers: {
          'library-copy-deletion-id': deletionId,
          'library-copy-deletion-revision': String(copy.revision + 1),
        },
      };
    }
    const body = await request.text();
    const input = JSON.parse(body);
    if (request.method === 'POST') {
      if (id) {
        if (!deleted || deleted.id !== id || input.deletionId !== deletionId || deleted.revision + 1 !== input.revision)
          return conflict;
        const restored = { ...deleted, revision: input.revision + 1 };
        holdings.set(id, restored);
        deleted = undefined;
        return { status: 200, copy: restored };
      }
      if (input.subjectId !== edition.subjectId) return missing;
      const added = { ...input, id: crypto.randomUUID(), revision: 1, subject: edition.subject };
      holdings.set(added.id, added);
      return { status: 201, copy: added };
    }
    const key = request.headers.get('idempotency-key');
    if (retry && retry.key === key)
      return key && retry.id === id && retry.body === body ? { status: 200, copy: retry.copy } : conflict;
    if (!copy || input.revision !== copy.revision) return conflict;
    const saved = { ...copy, ...input, revision: copy.revision + 1 };
    holdings.set(id, saved);
    updateStoryLoanCopy(saved);
    if (failSave) {
      failSave = false;
      retry = { key, id, body, copy: saved };
      // Give the reader time to try closing the editor before the lost acknowledgement.
      if (mode === 'pending') await new Promise((resolve) => setTimeout(resolve, 5000));
      return unavailable;
    }
    return { status: 200, copy: saved };
  };
  return answer;
}

let respond: FakeRoute['story'];
export function preparePairedCopies(mode: Mode) {
  setCopiesStoryMode('many');
  setLoansStoryMode(mode === 'later' ? 'later' : mode === 'interrupted' ? 'uncertain' : 'inventory');
  for (const copy of pairedCopies) updateStoryLoanCopy(copy);
  respond = scenario(mode);
  return () => {
    respond = undefined;
    resetLoansStoryMode();
  };
}
export const routes: FakeRoute[] = [
  ...['GET', 'PATCH', 'POST', 'DELETE'].map((method) => ({
    method,
    path: /^\/v1\/copies(?:\/[^/]+(?:\/\$restore)?)?$/,
    story: (context: Parameters<NonNullable<FakeRoute['story']>>[0]) => respond?.(context),
  })),
  { method: 'GET', path: '/v1/copy-loans', story: (context) => respond?.(context) },
];
