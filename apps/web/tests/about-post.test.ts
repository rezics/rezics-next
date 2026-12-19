import { afterEach, expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { ABOUT_POST } from '@rezics/definitions/about-post';
import { subjectBody } from '../src/features/pages/subject-read';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { bookShowcasePage, selectBookShowcase } from '../src/kernel/fake/book-showcase';
import { gameShowcasePage } from '../src/kernel/fake/game-showcase';
import { atlasIntroduction, book, bookRealm } from '../src/kernel/fixtures/book-showcase';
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
  expect(subjectIntroduction(bookShowcasePage(book.id, 'overview', { realm: bookRealm }), subject, 'en')).toBeUndefined();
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
  rows.push({ ...rows[2]!, rank: 'deprecated' });
  expect(subjectIntroduction(page, subject, 'en')).toMatchObject(gameIntroduction.en!);
  rows.push({ ...rows[2]!, id: 'ambiguous' });
  expect(subjectIntroduction(page, subject, 'en')).toBeUndefined();
});
