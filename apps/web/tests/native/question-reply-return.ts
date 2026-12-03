import { expect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import { communityKernel } from '../../scripts/first-public-scope-walk.ts';
import type { Json } from '../../scripts/semantic-first-public-native.ts';
import { readInbox } from './native-notifications-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export type QuestionJourneyInput = {
  activate: (locator: Locator) => Promise<void>;
  typeText: (locator: Locator, text: string) => Promise<void>;
};
type Question = {
  threadId: string;
  openingPostId: string;
  title: string;
  threadUrl: string;
  boardUrl: string;
};
type Reply = { id: string; revisionId: string };

const hydrated = (page: Page) => page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
const replyRow = (page: Page, id: string) => page.locator(`[id="post-${id}"]`);
const acceptedCard = (page: Page) => page.locator('[data-slot="thread-accepted-answer"]');
const canonical = (href: string) => {
  const url = new URL(href);
  url.searchParams.sort();
  return url.href;
};

export async function answerQuestionAndReturn({
  stack,
  origins,
  asker,
  responder,
  aliceId,
  bobId,
  boardId,
  question,
  input,
  stage,
}: {
  stack: NativeWebStack;
  origins: Parameters<typeof communityKernel>[0];
  asker: Page;
  responder: Page;
  aliceId: string;
  bobId: string;
  boardId: string;
  question: Question;
  input: QuestionJourneyInput;
  stage: (name: string) => void;
}) {
  const { threadId, openingPostId, title, threadUrl, boardUrl } = question;
  const { activate, typeText } = input;
  const marker = crypto.randomUUID().slice(0, 8);
  const original = `Original answer ${marker}`;
  const neighbor = `Another answer ${marker}`;
  const edited = `Edited answer ${marker}`;
  const readReply = async (text: string) => {
    const { status, value } = await communityKernel(origins, 'GET', `/v1/threads/${threadId}/posts`);
    const matches = Array.isArray(value.posts)
      ? (value.posts as Json[]).filter(
          (post) =>
            post.threadId === threadId &&
            post.boardId === boardId &&
            post.parentId === openingPostId &&
            post.authorId === bobId &&
            post.visibility === 'published' &&
            post.availability === 'available' &&
            JSON.stringify(post.body)?.includes(JSON.stringify(text)),
        )
      : [];
    const [match] = matches;
    if (status !== 200 || matches.length !== 1 || typeof match?.id !== 'string' || typeof match.revisionId !== 'string')
      throw new Error(`Expected one current native reply on the question (HTTP ${status})`);
    return { id: match.id, revisionId: match.revisionId } satisfies Reply;
  };
  const publishReply = async (text: string) => {
    await activate(replyRow(responder, openingPostId).getByRole('button', { name: 'Reply to this post', exact: true }));
    const composer = responder.getByRole('region', { name: 'Reply', exact: true });
    await typeText(composer.getByRole('textbox', { name: 'Reply', exact: true }), text);
    await activate(composer.getByRole('button', { name: 'Send', exact: true }));
    await responder.locator('[id^="post-"]').getByText(text, { exact: true }).waitFor();
    const current = await readReply(text);
    await expect(replyRow(responder, current.id)).toContainText(text);
    return current;
  };

  stage('B writes two distinct replies on the mounted question');
  await responder.goto(threadUrl, { waitUntil: 'domcontentloaded' });
  await hydrated(responder);
  await expect(responder.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const reply = await publishReply(original);
  const other = await publishReply(neighbor);
  if (reply.id === other.id) throw new Error('The two published replies had the same Post ID');

  stage('A accepts the first exact reply revision');
  await asker.reload({ waitUntil: 'domcontentloaded' });
  await hydrated(asker);
  await expect(replyRow(asker, other.id)).toContainText(neighbor);
  await activate(replyRow(asker, reply.id).getByRole('button', { name: 'Accept as answer', exact: true }));
  await expect(asker.locator('[data-slot="thread-answer-confirmation"]')).toHaveText('Answer accepted.');
  const exactRevisionPath = `/en/posts/${reply.id}/revisions/${reply.revisionId}`;
  const chosenLink = acceptedCard(asker).getByRole('link', { name: 'Open accepted reply', exact: true });
  const chosen = new URL((await chosenLink.getAttribute('href')) ?? '/', asker.url());
  if (chosen.pathname !== exactRevisionPath) throw new Error('The accepted card pointed to a different revision');

  stage('B edits the selected Post without changing its Post ID');
  const originalRow = replyRow(responder, reply.id);
  await activate(originalRow.getByRole('button', { name: 'More actions', exact: true }));
  const editMenuItem = responder.getByRole('menuitem', { name: 'Edit', exact: true });
  const editSheetButton = responder
    .getByRole('dialog', { name: 'More actions', exact: true })
    .getByRole('button', { name: 'Edit', exact: true });
  await activate(editMenuItem.or(editSheetButton));
  await typeText(originalRow.locator('.ProseMirror[contenteditable="true"]'), edited);
  await activate(originalRow.getByRole('button', { name: 'Save changes', exact: true }));
  const renderedEdit = originalRow.locator('.post-reading-body').getByText(edited, { exact: true });
  const completeEdit = originalRow.getByRole('button', { name: 'Complete and return', exact: true });
  await renderedEdit.or(completeEdit).first().waitFor();
  if (!(await renderedEdit.isVisible())) await activate(completeEdit);
  await renderedEdit.waitFor();
  const current = await readReply(edited);
  if (current.id !== reply.id || current.revisionId === reply.revisionId)
    throw new Error('The edit did not produce a new revision on the selected Post');

  stage('A enters the ordinary Inbox and opens the exact reply notice');
  await activate(asker.locator('a[href="/en/inbox"]:visible').first());
  await asker.waitForURL((url) => url.pathname === '/en/inbox');
  await hydrated(asker);
  const inboxFilter = asker.getByRole('button', { name: 'Unread notifications', exact: true });
  await activate(inboxFilter);
  await expect(inboxFilter).toHaveAttribute('aria-pressed', 'true');
  const inboxWindow = asker.url();
  let noticeId: string | undefined;
  const deadline = performance.now() + 30_000;
  while (!noticeId && performance.now() < deadline) {
    const page = await readInbox(stack, aliceId, 'alice', { selection: 'unread' });
    noticeId = page.items.find(
      (item) => item.kind === 'reply' && item.threadId === threadId && item.postId === reply.id,
    )?.id;
    if (!noticeId) await Bun.sleep(250);
  }
  if (!noticeId) throw new Error('The native Inbox did not deliver the exact reply notice to the asker');
  const notice = asker.locator(`[data-notice-id="${noticeId}"]`);
  // Arrival may race the worker. Reread the same ordinary Inbox window after the native notice is observed.
  if (!(await notice.count())) {
    await asker.reload({ waitUntil: 'domcontentloaded' });
    await hydrated(asker);
    if ((await inboxFilter.getAttribute('aria-pressed')) !== 'true') await activate(inboxFilter);
  }
  await notice.waitFor({ state: 'attached' });
  await expect(inboxFilter).toHaveAttribute('aria-pressed', 'true');
  const summary = notice.locator('xpath=ancestor::details[@data-inbox-conversation and not(@open)]/summary');
  if (await summary.count()) await activate(summary);
  const noticeLink = notice.locator('[data-content-item-slot="title"] a');
  const noticeTarget = new URL((await noticeLink.getAttribute('href')) ?? '/', asker.url());
  if (
    noticeTarget.origin !== new URL(threadUrl).origin ||
    !noticeTarget.pathname.split('/').includes(threadId) ||
    noticeTarget.searchParams.get('post') !== reply.id ||
    noticeTarget.hash !== `#post-${reply.id}`
  )
    throw new Error('The mounted notice did not target the exact current Post');
  await activate(noticeLink);
  await asker.waitForURL(
    (url) => url.pathname.split('/').includes(threadId) && url.searchParams.get('post') === reply.id,
  );
  await expect(replyRow(asker, reply.id).getByText(edited, { exact: true })).toBeVisible();
  const openedFromNotice = asker.url();
  await asker.goBack({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => canonical(asker.url())).toBe(canonical(inboxWindow));
  await expect(inboxFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(notice).toHaveCount(1);

  stage('A opens the Answered filter on the original Board');
  await asker.goto(boardUrl, { waitUntil: 'domcontentloaded' });
  await hydrated(asker);
  const answered = asker.getByRole('link', { name: 'Answered', exact: true });
  await activate(answered);
  await expect(answered).toHaveAttribute('aria-current', 'page');
  const boardWindow = asker.url();
  stage('Find the exact answered Thread and verify its Board return');
  const result = asker.getByRole('link', { name: title, exact: true });
  await expect(result).toBeVisible();
  const resultTarget = new URL((await result.getAttribute('href')) ?? '/', boardWindow);
  const boardReturn = resultTarget.searchParams.get('boardReturn');
  if (!boardReturn || canonical(new URL(boardReturn, boardWindow).href.split('#')[0]!) !== canonical(boardWindow))
    throw new Error('The Answered result did not retain the caller’s Board window');
  stage('Open the exact Thread and verify its selected revision link');
  await activate(result);
  await expect(asker.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const answer = acceptedCard(asker).getByRole('link', { name: 'Open accepted reply', exact: true });
  await expect(answer).toBeVisible();
  const exact = new URL((await answer.getAttribute('href')) ?? '/', asker.url());
  if (exact.pathname !== exactRevisionPath || exact.searchParams.get('boardReturn') !== boardReturn)
    throw new Error('The accepted card did not retain the selected historical revision and original Board window');
  stage('Read the original answer at its immutable revision');
  await activate(answer);
  await asker.waitForURL((url) => url.pathname === exactRevisionPath);
  const revisionPage = asker.getByRole('main');
  await revisionPage.getByRole('heading', { name: 'Recorded revision', level: 1, exact: true }).waitFor();
  const revisionBody = revisionPage.locator('[data-slot="post-reading-body"]');
  await revisionBody.getByText(original, { exact: true }).waitFor();
  await expect(revisionBody.getByText(edited, { exact: true })).toHaveCount(0);
  stage('Return from the recorded revision to the same reply');
  await activate(asker.getByRole('link', { name: 'Back to thread', exact: true }));
  await asker.waitForURL((url) => url.searchParams.get('post') === reply.id);
  stage('Return to the exact Answered Board window and question');
  await activate(asker.getByRole('link', { name: 'Back to this board', exact: true }));
  await expect.poll(() => canonical(asker.url())).toBe(canonical(new URL(boardReturn, boardWindow).href));
  await expect(answered).toHaveAttribute('aria-current', 'page');
  await expect(result).toBeVisible();
  return {
    threadId,
    openingPostId,
    reply,
    neighborPostId: other.id,
    currentRevisionId: current.revisionId,
    noticeId,
    openedFromNotice,
    inboxWindow,
    exactRevision: exact.href,
    boardWindow,
  };
}
