import { documentText, fromPlainText, parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';
import { isRecord } from './languages';

const path = new RegExp(
  '^/v1/accounts/' + knowledgeCreateAccount + '/knowledge/memos(?:/([0-9a-f-]+)(/history|:trash|:restore)?)?$',
);
const headers = { 'cache-control': 'private, no-store' };
const unavailable = { status: 503, code: 'service_unavailable', headers };
const missing = { status: 404, code: 'not_found', headers };
const invalid = { status: 400, code: 'invalid_request', headers };
const examples = [
  'Why does the pilot draw a box instead of a sheep?',
  'Look up the first French edition and compare the illustrations.',
  'The rose asks for a glass globe but is proud of her thorns. Read that scene again.',
  'A railway switchman who never takes the train.',
  'What changes if the traveller tells this story years later?',
  'Try ending the essay with the empty landscape.',
  'Check the dedication to Léon Werth.',
  'Two sunsets on the same day',
  'Find the passage about the sound of wheat.',
  'The lamplighter has no time left to sleep.',
  'Draw a map of the planets in order of the visit.',
  'Which colours disappear in the later edition?',
  'The geographer never leaves his desk.',
  'Compare the two drawings of the elephant.',
  'Reread the conversation in the garden.',
  'Could the well have existed before the walk?',
  'Write about the silence after the question.',
  'First impressions from the translation group',
  'Put the night train before the desert scene.',
  'A second reading of the opening paragraph',
  'Return the borrowed copy to the library.',
];
type Revision = { revisionId: string; savedAt: string; body: DocumentSnapshot; subjectIds: (string | null)[] };
type Entry = { memoId: string; versionId: string; createdAt: string; deletedAt: string | null; revisions: Revision[] };
function version(body: DocumentSnapshot, subjectIds: (string | null)[], savedAt = new Date().toISOString()): Revision {
  return { body, subjectIds, savedAt, revisionId: crypto.randomUUID() };
}
function entry(first: Revision): Entry {
  return {
    memoId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    createdAt: first.savedAt,
    deletedAt: null,
    revisions: [first],
  };
}
function summary({ revisionId, savedAt, body }: Revision) {
  return { revisionId, savedAt, excerpt: Array.from(documentText(body)).slice(0, 160).join('') };
}
function receipt(item: Entry) {
  return { memoId: item.memoId, revisionId: item.revisions[0]!.revisionId, versionId: item.versionId };
}
type Scenario = 'recent' | 'lost' | 'conflict' | 'list-failed';
function setup(mode: Scenario) {
  const items =
    mode === 'lost'
      ? []
      : examples.map((text, index) =>
          entry(
            version(
              fromPlainText(text),
              index === 0 ? [knowledgeCreateSubject.id, null] : [],
              new Date(Date.UTC(2026, 11, 26, 17, 25) - Math.min(index, 19) * 4_600_000).toISOString(),
            ),
          ),
        );
  return {
    items,
    lost: mode === 'lost',
    failedRead: mode === 'lost',
    conflict: mode === 'conflict',
    failedPage: mode === 'list-failed',
    commands: new Map<string, { content: string; value: ReturnType<typeof receipt> }>(),
  };
}
let active: ReturnType<typeof setup> | undefined;
export function prepareMemos(mode: Scenario) {
  const visit = setup(mode);
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

function page(items: unknown[], query: URLSearchParams) {
  const offset = Number(query.get('cursor') ?? 0);
  if (query.get('limit') !== '20' || !Number.isSafeInteger(offset) || offset < 0) return invalid;
  return {
    status: 200,
    items: items.slice(offset, offset + 20),
    next: items.length > offset + 20 ? String(offset + 20) : null,
    headers,
  };
}

const answer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = active;
  if (!visit) return;
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers };
  const id = match?.[1];
  const action = match?.[2];
  const item = visit.items.find((memo) => memo.memoId === id);
  const query = new URL(request.url).searchParams;
  if (request.method === 'GET') {
    if (!id) {
      if (visit.failedPage) {
        visit.failedPage = false;
        return unavailable;
      }
      const trash = query.get('state') === 'trashed';
      return page(
        visit.items
          .filter((memo) => Boolean(memo.deletedAt) === trash)
          .map((memo) => ({
            ...receipt(memo),
            ...summary(memo.revisions[0]!),
            createdAt: memo.createdAt,
            deletedAt: memo.deletedAt,
            restoreUntil: memo.deletedAt ? new Date(Date.parse(memo.deletedAt) + 30 * 86400000).toISOString() : null,
          })),
        query,
      );
    }
    if (!item || item.deletedAt) return missing;
    if (visit.failedRead) {
      visit.failedRead = false;
      return unavailable;
    }
    if (action === '/history') return page(item.revisions.map(summary), query);
    const rev = query.get('revisionId');
    const revision = rev ? item.revisions.find((r) => r.revisionId === rev) : item.revisions[0];
    if (!revision) return missing;
    const bytes = new TextEncoder().encode(serializeDocument(revision.body));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return { status: 200, ...receipt(item), ...revision, createdAt: item.createdAt, sha256, headers };
  }
  const key = request.headers.get('idempotency-key');
  const input: unknown = await request.json();
  if (!key || !isRecord(input) || active !== visit) return invalid;
  const content = JSON.stringify([request.url, request.method, input]);
  const prior = visit.commands.get(key);
  if (prior)
    return prior.content === content
      ? { status: 200, ...prior.value, headers }
      : { status: 422, code: 'idempotency_conflict', headers };
  let next: Entry;
  if (!id) {
    next = entry(version(parseDocument(input.body), []));
    visit.items.unshift(next);
  } else {
    if (!item) return missing;
    const last = item.revisions[0]!;
    if (visit.conflict && request.method === 'PUT') {
      visit.conflict = false;
      item.revisions.unshift(version(fromPlainText('A new reading from the other device.'), last.subjectIds));
      item.versionId = crypto.randomUUID();
    }
    if (item.versionId !== input.expectedVersionId) return { status: 412, code: 'precondition_failed', headers };
    if (action === ':trash') item.deletedAt = new Date().toISOString();
    else if (action === ':restore') item.deletedAt = null;
    else {
      const links = [...last.subjectIds];
      if (isRecord(input.link)) {
        if (typeof input.link.add === 'string' && !links.includes(input.link.add)) links.push(input.link.add);
        else if (typeof input.link.remove === 'number') links.splice(input.link.remove, 1);
        else return invalid;
      }
      item.revisions.unshift(version(input.body ? parseDocument(input.body) : last.body, links));
    }
    item.versionId = crypto.randomUUID();
    next = item;
  }
  const value = receipt(next);
  visit.commands.set(key, { content, value });
  if (visit.lost) {
    visit.lost = false;
    return unavailable;
  }
  return { status: 200, ...value, headers };
};
export const routes: FakeRoute[] = ['GET', 'PUT', 'POST'].map((method) => ({ method, path, story: answer }));
routes.push({
  method: 'GET',
  path: '/v1/subjects/previews',
  story: ({ request }) => {
    const { id: original, type, labels, cover } = knowledgeCreateSubject;
    if (!active || new URL(request.url).searchParams.get('ids') !== original) return;
    const language = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
    const value = Object.entries(labels).find(([key]) => key === language)?.[1] ?? labels.en;
    return {
      status: 200,
      previews: [
        { original, summary: { id: original, types: [type], label: { value, language }, cover }, artwork: [] },
      ],
      headers,
    };
  },
});
