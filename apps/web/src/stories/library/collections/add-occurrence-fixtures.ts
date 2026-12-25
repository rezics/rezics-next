import { createStoryFetch } from '../../../../.storybook/cloudflare-workers';
import { createStoryRecordedKernelFetch } from '../../../kernel/fake';
import { setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import collection from '../../../kernel/recorded/library-collection.json';
import recorded from '../../../kernel/recorded/library-collection-members.json';

// These local HTTP responses exercise the owner form and BFF with recorded read fixtures.
const id = collection.collection.id;
export const addedOccurrenceId = '01a17a3b-6ea0-7370-82d5-f4ccb3199f99';
export const originalOccurrence = recorded.members[0]!;
export const longSubjectTitle = `Selected subject 0 — ${'A long reading title 閱讀 読書 '.repeat(10)}${'界'.repeat(180)}`;
export const longOccurrenceNote = `  Exact occurrence note 0\n\t${'界'.repeat(971)}\n `;
type Outcome = 'accepted' | 'refused' | 'uncertain' | 'lost' | 'reload' | 'pending';
type Command = { target: { family: 'subject'; id: string }; note?: string };
type Fixture = {
  calls: string[];
  posts: { body: Command; key: string | null; authorization: string | null }[];
  reloads: number;
  release: () => void;
};
export let addOccurrenceFixture: Fixture;

export function supplyAddOccurrence(outcome: Outcome) {
  setCollectionStoryMode('private', true);
  const previous = globalThis.fetch;
  const recordedFetch = createStoryRecordedKernelFetch();
  let accepted = false;
  let failedReload = false;
  let created: typeof originalOccurrence | undefined;
  let release = () => {};
  addOccurrenceFixture = { calls: [], posts: [], reloads: 0, release: () => release() };
  const current = addOccurrenceFixture;
  const kernel = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    current.calls.push(`${request.method} ${path}`);
    if (path === `/v1/collections/${id}/members` && request.method === 'POST') {
      const body = (await request.json()) as Command;
      const key = request.headers.get('idempotency-key');
      current.posts.push({ body, key, authorization: request.headers.get('authorization') });
      if (outcome === 'pending')
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (current.posts.length === 1) {
        if (outcome === 'refused') return Response.json({ code: 'collection_full' }, { status: 409 });
        if (outcome === 'uncertain') return Response.json({ code: 'unavailable' }, { status: 503 });
        if (outcome === 'lost') throw new Error('Supplied lost response');
      }
      // One supplied occurrence per key, including a subject already in the recorded Collection.
      if (!accepted)
        created = {
          ...originalOccurrence,
          id: addedOccurrenceId,
          target: body.target,
          subjectId: body.target.id,
          note: body.note ?? null,
          subject: { ...originalOccurrence.subject, label: { value: longSubjectTitle, language: 'en' } },
        };
      accepted = true;
      return Response.json({ member: created }, { status: 201 });
    }
    if (accepted && path === `/v1/collections/${id}` && request.method === 'GET') {
      current.reloads++;
      if (outcome === 'reload' && !failedReload) {
        failedReload = true;
        return Response.json({ code: 'unavailable' }, { status: 503 });
      }
    }
    const response = await recordedFetch(request);
    if (accepted && response.ok && request.method === 'GET') {
      if (path === `/v1/collections/${id}/members`) {
        const page = (await response.json()) as typeof recorded;
        return Response.json({ ...page, members: [...page.members, created!] });
      }
      if (path === `/v1/collections/${id}`) {
        const page = (await response.json()) as typeof collection;
        return Response.json({
          ...page,
          collection: {
            ...page.collection,
            memberCount: page.collection.memberCount + 1,
            revision: page.collection.revision + 1,
          },
        });
      }
    }
    return response;
  }) as typeof fetch;
  const bridge = createStoryFetch(previous, kernel);
  const transport = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === window.location.origin && url.pathname === '/api/search/suggestions') {
      current.calls.push(`GET ${url.pathname}${url.search}`);
      return Response.json({
        subjects: [
          {
            id: originalOccurrence.subjectId,
            type: 'schema:Book',
            labels: { en: longSubjectTitle },
            facts: {},
            summary: null,
          },
        ],
        types: { 'schema:Book': { en: 'Book' } },
      });
    }
    return bridge(input, init);
  }) as typeof fetch;
  globalThis.fetch = transport;
  return () => {
    release();
    if (globalThis.fetch === transport) globalThis.fetch = previous;
  };
}
