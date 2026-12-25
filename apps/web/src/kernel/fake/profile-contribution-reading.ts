import { fromPlainText } from '@rezics/document';

/** Prepared owner-shaped examples, not evidence of native context admission or producer delivery. */
export function preparedProfileContributions() {
  const account = '01a1a000-0000-7000-8000-000000000001';
  const thread = '01a1a000-0000-7000-8000-000000000002';
  const post = '01a1a000-0000-7000-8000-000000000003';
  const revision = '01a1a000-0000-7000-8000-000000000004';
  const base = {
    availability: 'available',
    visibility: 'published',
    authorId: account,
    createdAt: '2026-11-01T09:00:00Z',
  };
  const reply = {
    ...base,
    id: post,
    revisionId: revision,
    threadId: thread,
    parentId: 'prepared-parent',
    thread: { id: thread, title: 'Two readings of the same scene' },
    body: fromPlainText('The light in the window made me think he had come home before.', 'blocks'),
    parentContext: {
      kind: 'reply',
      parent: {
        state: 'available',
        id: 'prepared-parent',
        revisionId: 'prepared-parent-revision',
        excerpt: 'The lamp is still burning when the narrator returns.',
        spoiler: true,
        language: 'en',
        author: { id: account, displayName: 'Jonah Finch', handle: 'jfinch' },
      },
    },
  };
  const review = {
    ...base,
    id: thread,
    kind: 'review',
    title: 'What the ending changes',
    firstPost: {
      ...base,
      id: '01a1a000-0000-7000-8000-000000000005',
      revisionId: '01a1a000-0000-7000-8000-000000000006',
      body: fromPlainText('The first letter reads differently once you know who wrote the last one.', 'blocks'),
    },
    reviewContext: {
      target: {
        state: 'available',
        subject: { id: 'prepared-work', kind: 'schema:Book', label: { value: 'Letters from B-612', language: 'en' } },
      },
      citation: {
        state: 'available',
        question: {
          id: 'prepared-question',
          revision: 3,
          label: 'How does the ending hold up?',
          scale: { min: 0, max: 100, displayStep: 1 },
        },
        voteRevision: 7,
        units: 80,
      },
    },
    conversationActivity: {
      state: 'current',
      cohort: 'public',
      count: { kind: 'lower-bound', value: 12 },
      lastActivityAt: '2026-11-02T10:00:00Z',
    },
  };
  return { account, reply, review };
}
