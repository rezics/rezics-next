import { expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText, normalizeDocument, subjectDefinition, withDocumentIds } from '@rezics/document';
import { FEED_PROSE_LIMIT, type FeedContentSummary } from '../../src/content/contract/feed.ts';
import {
  feedAuthor,
  feedExcerpt,
  feedIntroduction,
  feedParentPresentation,
  projectFeedPostProse,
  readFeedProse,
} from '../../src/content/feed-summary.ts';
import type { AccountDiscoverySummary } from '../../src/search/discovery.ts';

test('Feed excerpts use disclosed native text and stop before a grapheme crosses 160 code points', () => {
  const excerpt = (text: string) => feedExcerpt({ availability: 'available', body: fromPlainText(text) });
  expect(excerpt('  First paragraph\n\nSecond <script> & text  ')).toBe('First paragraph Second <script> & text');
  expect(excerpt('a'.repeat(158) + 'e\u0301x')).toBe('a'.repeat(158) + 'e\u0301');
  expect(excerpt('a'.repeat(159) + 'e\u0301x')).toBe('a'.repeat(159));
  expect(excerpt('a'.repeat(159) + '👩‍👩‍👧‍👦x')).toBe('a'.repeat(159));
  expect(excerpt('😀'.repeat(161))).toBe('😀'.repeat(160));
  expect(excerpt(' \n ')).toBeUndefined();
  for (const availability of ['withheld', 'erased'] as const)
    expect(feedExcerpt({ availability, body: null })).toBeUndefined();
});

test('an introduction keeps the selected revision and all opening paragraphs, including after photos', () => {
  const pin = { language: 'en', postId: 'guide', revisionId: 'selected' };
  const revision = { postId: pin.postId, revisionId: pin.revisionId };
  expect(feedIntroduction(fromPlainText(''), pin)).toEqual({ language: 'en', revision });
  expect(feedIntroduction(fromPlainText('A short premise.'), pin)).toEqual({
    language: 'en',
    text: 'A short premise.',
    revision,
  });
  const mixed = fromMarkdown(
    '![Chart](/media/map)\n\nOn the quay.\n\n### At dusk\n\n> Quoted review\n\n![Coast](/media/sea)\n\nThe *tide* turns.',
  );
  expect(feedIntroduction(mixed, pin)).toEqual({
    language: 'en',
    text: 'On the quay.\nThe tide turns.',
    revision,
  });
  expect(feedParentPresentation(mixed).excerpt).toBe('On the quay. The tide turns.');
});

test('a selected reply replaces provisional review text and expands only at a real boundary', () => {
  const summary: FeedContentSummary = { excerpt: 'Old review text' };
  const reply = { id: 'reply', revisionId: 'r2' };
  const revision = { postId: reply.id, revisionId: reply.revisionId };
  const start = 'A'.repeat(FEED_PROSE_LIMIT - 1);
  projectFeedPostProse(summary, { ...reply, body: fromPlainText(start + 'e\u0301') });
  expect(summary).toEqual({ revision, excerpt: start, truncated: true });
  projectFeedPostProse(summary, { ...reply, body: fromPlainText(start + '😀') });
  expect(summary).toEqual({ revision, excerpt: start + '😀' });
  projectFeedPostProse(summary, { ...reply, body: fromMarkdown('Do >!not!< enter.\n\nOne more line.') });
  expect(summary).toEqual({
    revision,
    excerpt: 'Do … enter.\nOne more line.',
    truncated: true,
  });
  projectFeedPostProse(summary, { ...reply, body: fromMarkdown('>!The ending!<') });
  expect(summary).toEqual({ revision, truncated: true });
  projectFeedPostProse(summary, { ...reply, body: fromMarkdown('![A harbour chart](/media/map)') });
  expect(summary).toEqual({ revision });
});

test('only visible, exact inline Subject occurrences become links and spoiler targets are never requested', async () => {
  const book = '00000000-0000-7000-8000-000000000001';
  const redirected = '00000000-0000-7000-8000-000000000002';
  const hidden = '00000000-0000-7000-8000-000000000003';
  const mention = (subjectId: string, label: string) => ({
    type: 'extensionInline',
    attrs: { definition: subjectDefinition, version: '1', payload: { subjectId, label }, fallback: 'Generic title' },
  });
  const prefix = '📚 Dawn means ';
  const body = normalizeDocument({
    ...fromPlainText('', 'blocks'),
    doc: withDocumentIds({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: prefix },
            mention(book, 'Dawn'),
            { type: 'text', text: ' in ' },
            mention(redirected, 'Another book'),
            { type: 'text', text: ' and ' },
            { ...mention(hidden, 'The ending'), marks: [{ type: 'spoiler' }] },
          ],
        },
      ],
    }),
  });
  const requested: string[][] = [];
  const displayed = { id: book, label: { value: 'A different catalogue title' } };
  const prose = await readFeedProse([body, body], async (ids) => {
    requested.push([...ids]);
    return new Map([
      [book, displayed],
      [redirected, displayed],
    ]);
  });
  expect(requested).toEqual([[book, redirected]]);
  expect(prose.get(body)).toEqual({
    text: prefix + 'Dawn in … and …',
    subjectMentions: [{ subjectId: book, label: 'Dawn', offset: prefix.length }],
    truncated: true,
  });
});

test('Feed identities project only the current Account summary and never synthesize identifiers', () => {
  expect(feedAuthor(null)).toBeUndefined();
  expect(feedAuthor(undefined)).toBeUndefined();
  const account: AccountDiscoverySummary = {
    id: 'hidden-id',
    accountKind: 'actor',
    displayName: 'Reader',
    handle: 'reader',
    avatar: null,
    automated: false,
    operatorId: null,
    verifiedAgent: null,
  };
  expect(feedAuthor(account)).toEqual({ displayName: 'Reader', handle: 'reader', avatar: null });
  expect(feedAuthor({ ...account, handle: null, displayName: null })).toEqual({
    displayName: null,
    handle: null,
    avatar: null,
  });
});
