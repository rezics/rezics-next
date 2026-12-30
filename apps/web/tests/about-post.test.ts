import { afterEach, expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { ABOUT_POST, aboutPostStatement } from '@rezics/definitions/about-post';
import { changeIntroductionLink } from '../src/features/catalogue/about-post-draft';
import type { StatementInput } from '../src/features/catalogue/statement-editor-contract';
import { editCandidateDraft, refreshCandidateDraft } from '../src/subject/candidate-draft';
import { introductionChoices } from '../src/subject/introduction-choices';
import { exactRevisionHref } from '../src/threads/exact-revision-href';
import { subjectBody } from '../src/features/pages/subject-read';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { bookShowcasePage, selectBookShowcase } from '../src/kernel/fake/book-showcase';
import { gameShowcasePage } from '../src/kernel/fake/game-showcase';
import { atlasIntroduction, book, bookId, bookRealm } from '../src/kernel/fixtures/book-showcase';
import { gameIntroduction } from '../src/kernel/fixtures/game-showcase';
import { subjectIntroduction } from '../src/subject/about-selection';

afterEach(() => selectBookShowcase());

test('the Book pin survives a new head and withdrawal never upgrades the citation', async () => {
  const page = bookShowcasePage();
  const subject = subjectBody(page)!.subject;
  const selected = subjectIntroduction(page, subject, 'en')!;
  expect(selected).toMatchObject(atlasIntroduction);
  const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const exact = () => client.posts({ id: selected.postId }).revisions({ revisionId: selected.revisionId }).get();
  const post = (await exact()).data!.post;
  if (post.availability !== 'available') throw new Error('Expected the published introduction');
  expect(post.subjectIds).toContain(book.id);
  const thread = (await client.threads({ id: post.threadId }).get()).data!.thread;
  const head = thread.firstPost;
  if (head.availability !== 'available') throw new Error('Expected the current discussion');
  expect(head.revisionId).not.toBe(selected.revisionId);
  selectBookShowcase('about-withdrawn');
  expect((await exact()).status).toBe(404);
  expect(subjectIntroduction(page, { ...subject, statements: {} }, 'en')).toBeUndefined();
  expect(
    subjectIntroduction(bookShowcasePage(book.id, 'overview', { realm: bookRealm }), subject, 'en'),
  ).toBeUndefined();
});

test('a chosen single-item introduction remains available on demand without displacing the item', () => {
  const page = gameShowcasePage();
  const subject = subjectBody(page)!.subject;
  const forType = (type: string) => ({ ...page, catalogue: { ...page.catalogue!, type } });
  for (const type of ['rezics:VideoWork', 'schema:Episode', 'schema:Chapter']) {
    expect(subjectIntroduction(forType(type), { ...subject, type }, 'en')).toMatchObject({
      ...gameIntroduction.en!,
      secondary: true,
    });
    expect(subjectIntroduction(forType(type), { ...subject, type, statements: {} }, 'en')).toBeUndefined();
  }
  for (const type of ['schema:VideoGame', 'schema:TVSeries', 'schema:BookSeries', 'schema:SoftwareApplication'])
    expect(subjectIntroduction(forType(type), { ...subject, type }, 'en')).toMatchObject({
      ...gameIntroduction.en!,
      secondary: false,
    });
});

test('preferred rank in one language cannot displace a translation or choose between ambiguous pins', () => {
  const page = gameShowcasePage();
  const subject = structuredClone(subjectBody(page)!.subject);
  const rows = subject.statements[ABOUT_POST]!;
  rows[0]!.rank = 'preferred';
  expect(subjectIntroduction(page, subject, 'zh-Hans')).toMatchObject(gameIntroduction['zh-Hans']!);
  expect(subjectIntroduction(page, subject, 'zh-Hans', 'en')).toMatchObject(gameIntroduction.en!);
  expect(subjectIntroduction(page, subject, 'zh-Hans', 'fr')).toBeUndefined();
  expect(subjectIntroduction(page, { ...subject, release: 'replaced' }, 'en')).toBeUndefined();
  for (let i = 0; i < 32; i++) rows.push({ ...rows[2]!, id: 'old-' + i, rank: 'deprecated' });
  expect(subjectIntroduction(page, subject, 'en')).toMatchObject(gameIntroduction.en!);
  rows.push({ ...rows[2]!, id: 'ambiguous' });
  expect(subjectIntroduction(page, subject, 'en')).toBeUndefined();
});

test('a pasted revision can supply its own citation without taking the site locale as the post language', () => {
  const draft: StatementInput = {
    property: { id: ABOUT_POST },
    value: { type: 'value', content: { text: '', language: 'en' } },
    references: [],
    rank: 'normal',
  };
  const origin = 'https://catalogue.example';
  const link = origin + exactRevisionHref(atlasIntroduction, 'fr');
  const first = changeIntroductionLink(draft, link, origin, 'ja');
  expect(aboutPostStatement(first)).toEqual({ ...atlasIntroduction, language: 'en' });
  const newer = { ...atlasIntroduction, revisionId: bookId(2141) };
  const replace = (statement: StatementInput) =>
    changeIntroductionLink(statement, exactRevisionHref(newer, 'en'), origin, 'ja');
  const cleared = changeIntroductionLink(first, '', origin, 'ja');
  expect(replace(cleared).references[0]?.parts[0]?.value).toEqual({
    type: 'value',
    content: origin + exactRevisionHref(newer, 'ja'),
  });
  const evidence = [
    { parts: [{ property: { id: 'schema:url' }, value: { type: 'value' as const, content: link + '#ref' } }] },
  ];
  expect(replace({ ...first, references: evidence }).references).toEqual(evidence);
  for (const input of [
    link.replace(origin, 'https://elsewhere.example'),
    link + '?head=true',
    link.split('/revisions/')[0]!,
  ])
    expect(aboutPostStatement(changeIntroductionLink(first, input, origin, 'ja'))).toBeUndefined();
});

test('choosing a replacement preserves other translations, omissions and stale draft conflicts', () => {
  const rows = subjectBody(gameShowcasePage())!.subject.statements[ABOUT_POST]!;
  const current = rows.map(({ id }) => ({ candidate: id, rank: 'normal' as const }));
  const choices = new Map(rows.map((statement) => [statement.id, { statement }]));
  const original = rows[2]!;
  choices.set('replacement', { statement: { ...original, id: 'replacement' } });
  const editor = introductionChoices(choices);
  const start = refreshCandidateDraft(undefined, current);
  expect(editor.canAdd(start, 'replacement', current.length)).toBe(true);
  const updated = editor.select(start, 'replacement');
  expect(refreshCandidateDraft(updated, current).selection).toEqual([
    ...current.slice(0, 2),
    { candidate: 'replacement', rank: 'normal' },
  ]);
  const removed = editCandidateDraft(updated, 'replacement', null);
  expect(refreshCandidateDraft(removed, current).selection).toEqual(current.slice(0, 2));
  choices.set('concurrent', { statement: { ...original, id: 'concurrent' } });
  const stale = refreshCandidateDraft(updated, [{ candidate: 'concurrent', rank: 'normal' }]);
  expect(editor.valid(stale)).toBe(false);
  expect(editor.valid(editor.select(stale, original.id))).toBe(true);
});
