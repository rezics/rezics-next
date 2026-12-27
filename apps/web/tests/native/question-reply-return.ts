import { expect } from 'playwright/test';
import type { Locator, Page, Response } from 'playwright';
import { communityKernel } from '../../scripts/first-public-scope-walk.ts';
import type { Json } from '../../scripts/semantic-first-public-native.ts';
import { settledWithin } from './lifecycle.ts';
import { readInbox } from './native-notifications-fixture.ts';
import {
  canonicalQuestionUrl,
  expectQuestionReturnFocus,
  findQuestionThread,
  openAnsweredThread,
  type AnsweredThreadEntry,
  type AnsweredWindowGap,
} from './question-answered-board.ts';
import type { ThreadRowActivate } from './question-thread-tap-observation.ts';
import type { NativeWebStack } from './stack.ts';

export type QuestionJourneyInput = {
  activate: ThreadRowActivate;
  touch: boolean;
  typeText: (locator: Locator, text: string, phase?: (phase: string) => void) => Promise<void>;
};
type Question = {
  threadId: string;
  openingPostId: string;
  title: string;
  threadUrl: string;
  questionsUrl: string;
};
type Reply = { id: string; revisionId: string };

const hydrated = (page: Page) => page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
const replyRow = (page: Page, id: string) => page.locator(`[id="post-${id}"]`);
const acceptedCard = (page: Page) => page.locator('[data-slot="thread-accepted-answer"]');

async function waitForSubmission(
  stack: NativeWebStack,
  path: string,
  offset: number,
  stage: (operation: string) => void,
  method: 'POST' | 'PUT' = 'POST',
  expectedStatus = method === 'POST' ? 201 : 204,
) {
  const operation = method.toLowerCase();
  const deadline = performance.now() + 30_000;
  let sampled = false;
  let observedWrite = false;
  do {
    const requests = await settledWithin(stack.sampleKernelRequests(), 2_000);
    if (requests) {
      sampled = true;
      const writes = requests
        .slice(offset)
        .filter(({ fixtureRequest, method: verb, url }) => !fixtureRequest && verb === method && url === path);
      if (writes.length > 1) {
        stage(`native-${operation}-duplicated`);
        throw new Error(`The command dispatched more than one native ${method}`);
      }
      const [write] = writes;
      observedWrite ||= write !== undefined;
      if (write?.responseStatus !== undefined) {
        stage(`native-${operation}-http-${write.responseStatus}`);
        if (write.responseStatus !== expectedStatus) throw new Error('Kernel did not accept the command');
        return;
      }
    }
    await Bun.sleep(250);
  } while (performance.now() < deadline);
  stage(
    observedWrite
      ? `native-${operation}-pending`
      : sampled
        ? `native-${operation}-unobserved`
        : 'native-observation-unavailable',
  );
  throw new Error('The command did not return a native receipt before the deadline');
}

async function readAnsweredBoardEvidence(
  stack: NativeWebStack,
  window: URL,
  subjectId: string,
  threadId: string,
  reply: Reply,
) {
  async function read(path: string, persona?: 'alice') {
    try {
      const response = await stack.kernel(path, { signal: AbortSignal.timeout(8_000) }, persona);
      if (!response.ok) {
        await response.body?.cancel();
        return { status: response.status };
      }
      return { status: response.status, value: (await response.json()) as Json };
    } catch {
      return { status: null };
    }
  }

  const cursor = window.searchParams.get('communityCursor');
  const query = new URLSearchParams({ kind: 'question', limit: '20', ...(cursor ? { cursor } : {}) });
  const [questions, selection] = await Promise.all([
    read(`/v1/subjects/${subjectId}/community?${query}`, 'alice'),
    read(`/v1/threads/${threadId}/accepted-answer`),
  ]);
  const describeWindow = ({ status, value }: Awaited<ReturnType<typeof read>>) => {
    const rows = Array.isArray(value?.entries) ? (value.entries as Json[]) : undefined;
    return {
      status,
      exactRow: rows?.some((row) => row.kind === 'question' && (row.thread as Json)?.id === threadId) ?? null,
      hasNext: typeof value?.next === 'string' ? true : value?.next === null ? false : null,
    };
  };
  const answer = selection.value?.answer as Json | null | undefined;
  return {
    questions: describeWindow(questions),
    publicSelection: {
      status: selection.status,
      exactHistoricalAnswer: answer?.postId === reply.id && answer.revisionId === reply.revisionId,
    },
  };
}

export type AnsweredBoardEntry = {
  gaps: AnsweredWindowGap[];
  documentStatuses: number[];
  native?: Awaited<ReturnType<typeof readAnsweredBoardEvidence>>;
};

export async function answerQuestionAndReturn({
  stack,
  origins,
  asker,
  responder,
  aliceId,
  bobId,
  placeId,
  subjectId,
  question,
  input,
  stage,
  recordAnsweredThreadEntry,
  recordAnsweredBoardEntry,
}: {
  stack: NativeWebStack;
  origins: Parameters<typeof communityKernel>[0];
  asker: Page;
  responder: Page;
  aliceId: string;
  bobId: string;
  placeId: string;
  subjectId: string;
  question: Question;
  input: QuestionJourneyInput;
  stage: (name: string) => void;
  recordAnsweredThreadEntry: (entry: AnsweredThreadEntry) => void;
  recordAnsweredBoardEntry: (entry: AnsweredBoardEntry) => void;
}) {
  const { threadId, openingPostId, title, threadUrl, questionsUrl } = question;
  const { activate, typeText } = input;
  const marker = crypto.randomUUID().slice(0, 8);
  const original = `Original answer ${marker}`;
  const neighbor = `Another answer ${marker}`;
  const edited = `Edited answer ${marker}`;
  const postsPath = `/v1/threads/${threadId}/posts`;
  const readReply = async (text: string, observeStatus?: (status: number) => void) => {
    const { status, value } = await communityKernel(origins, 'GET', postsPath);
    observeStatus?.(status);
    const matches = Array.isArray(value.posts)
      ? (value.posts as Json[]).filter(
          (post) =>
            post.threadId === threadId &&
            post.parentId === null &&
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
  const publishReply = async (reply: 'first' | 'second', text: string) => {
    const mark = (operation: string) => stage(`reply-${reply}-${operation}`);
    mark('open-question-reply');
    const composer = responder.getByRole('region', { name: 'Reply', exact: true });
    if (reply === 'first') await activate(responder.getByRole('button', { name: 'Write a reply', exact: true }));
    await expect(composer).toBeVisible();
    await expect(composer.locator('[data-slot="reply-context"]')).toHaveCount(0);
    mark('type-in-mounted-editor');
    const editor = composer.locator(
      '.thread-post-editor:not(.thread-editor-pending) .ProseMirror[contenteditable="true"]',
    );
    await expect(composer).toHaveAttribute('aria-busy', 'false');
    await typeText(editor, text, mark);
    mark('verify-exact-editor-text');
    await expect(editor).toHaveText(text);
    mark('capture-native-baseline');
    const offset = (await stack.sampleKernelRequests()).length;
    mark('activate-send');
    await activate(composer.getByRole('button', { name: 'Send', exact: true }));
    mark('await-native-post');
    await waitForSubmission(stack, postsPath, offset, mark);
    mark('read-current-native-post');
    const current = await readReply(text, (status) => mark(`read-current-native-post-http-${status}`));
    mark('show-exact-post');
    const row = replyRow(responder, current.id);
    try {
      await row.locator('.post-reading-body').getByText(text, { exact: true }).waitFor({ state: 'visible' });
    } catch (error) {
      if (await composer.getByRole('button', { name: 'Complete and return', exact: true }).isVisible())
        mark('show-exact-post-composer-awaiting-completion');
      else if (await composer.getByRole('alert').first().isVisible()) mark('show-exact-post-composer-alert');
      else if ((await row.count()) === 0) mark('show-exact-post-row-missing');
      else if (!(await row.isVisible())) mark('show-exact-post-row-hidden');
      else mark('show-exact-post-row-body-not-visible');
      throw error;
    }
    return current;
  };

  stage('B opens the exact question before replying');
  await responder.goto(threadUrl, { waitUntil: 'domcontentloaded' });
  await hydrated(responder);
  await expect(responder.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const reply = await publishReply('first', original);
  const other = await publishReply('second', neighbor);
  if (reply.id === other.id) throw new Error('The two published replies had the same Post ID');

  stage('A accepts the first exact reply revision');
  await asker.reload({ waitUntil: 'domcontentloaded' });
  await hydrated(asker);
  await expect(replyRow(asker, other.id)).toContainText(neighbor);
  const confirmation = asker.getByRole('status').and(asker.locator('[data-slot="thread-answer-confirmation"]'));
  await expect(confirmation).toBeEmpty();
  const liveRegion = await confirmation.elementHandle();
  const beforeSelection = (await stack.sampleKernelRequests()).length;
  await activate(replyRow(asker, reply.id).getByRole('button', { name: 'Accept as answer', exact: true }));
  stage('answer-await-native-selection');
  await waitForSubmission(stack, `/v1/threads/${threadId}/accepted-answer`, beforeSelection, stage, 'PUT');
  stage('announce-confirmed-answer');
  try {
    await expect(confirmation).toHaveText('Answer accepted.', { timeout: 30_000 });
  } catch (error) {
    const samples = await settledWithin(stack.sampleKernelRequests(), 2_000);
    const read = samples
      ?.slice(beforeSelection)
      .findLast(
        ({ method, url, fixtureRequest }) =>
          !fixtureRequest && method === 'GET' && url === `/v1/threads/${threadId}/accepted-answer`,
      );
    const card = await acceptedCard(asker).isVisible();
    stage(`answer-confirmation-read-${read?.responseStatus ?? 'absent'}-card-${card ? 'shown' : 'absent'}`);
    throw error;
  }
  stage('answer-same-live-region');
  if (!(await confirmation.evaluate((node, original) => node === original, liveRegion)))
    throw new Error('Acceptance replaced the live region instead of announcing in the mounted status');
  await liveRegion.dispose();
  stage('answer-link-exact-revision');
  const exactRevisionPath = `/en/posts/${reply.id}/revisions/${reply.revisionId}`;
  const chosenLink = acceptedCard(asker).getByRole('link', { name: 'Open accepted reply', exact: true });
  const chosen = new URL((await chosenLink.getAttribute('href')) ?? '/', asker.url());
  if (chosen.pathname !== exactRevisionPath) throw new Error('The accepted card pointed to a different revision');

  stage('B edits the selected Post without changing its Post ID');
  const originalRow = replyRow(responder, reply.id);
  const editStage = (phase: string) => stage(`edit-selected-${phase}`);
  await activate(originalRow.getByRole('button', { name: /^More actions: Post / }), (phase) =>
    editStage(`open-actions-${phase}`),
  );
  const editMenuItem = responder.getByRole('menuitem', { name: 'Edit', exact: true });
  const editSheetButton = responder
    .getByRole('dialog', { name: 'More actions', exact: true })
    .getByRole('button', { name: 'Edit', exact: true });
  const editAction = editMenuItem.or(editSheetButton);
  await activate(editAction, (phase) => editStage(`choose-edit-${phase}`));
  editStage('dismiss-actions');
  await expect(editAction).toBeHidden();
  const editBody = originalRow.locator('.thread-post-editor .ProseMirror[contenteditable="true"]');
  await typeText(editBody, edited, editStage);
  editStage('check-text');
  await expect(editBody).toHaveText(edited);
  const beforeEdit = (await stack.sampleKernelRequests()).length;
  await activate(originalRow.getByRole('button', { name: 'Save changes', exact: true }), (phase) =>
    editStage(`save-${phase}`),
  );
  editStage('await-revision');
  await waitForSubmission(stack, `/v1/posts/${reply.id}/revisions`, beforeEdit, editStage, 'POST', 200);
  editStage('render-revision');
  const renderedEdit = originalRow.locator('.post-reading-body').getByText(edited, { exact: true });
  const completeEdit = originalRow.getByRole('button', { name: 'Complete and return', exact: true });
  await renderedEdit.or(completeEdit).first().waitFor();
  if (!(await renderedEdit.isVisible())) {
    await activate(completeEdit, (phase) => editStage(`return-${phase}`));
  }
  editStage('check-edited-post');
  await renderedEdit.waitFor();
  editStage('read-edited-post');
  const current = await readReply(edited, (status) => editStage(`read-http-${status}`));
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
  await expect.poll(() => canonicalQuestionUrl(asker.url())).toBe(canonicalQuestionUrl(inboxWindow));
  await expect(inboxFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(notice).toHaveCount(1);

  stage('subject-questions-admission');
  const originalQuestions = new URL(questionsUrl);
  const questionsDocument = await asker.goto(questionsUrl, { waitUntil: 'domcontentloaded' });
  if (!questionsDocument || questionsDocument.status() !== 200)
    throw new Error('The original Subject Questions document was not admitted');
  const landedQuestions = new URL(questionsDocument.url());
  if (landedQuestions.origin !== originalQuestions.origin || landedQuestions.pathname !== originalQuestions.pathname)
    throw new Error('The document did not open the original Subject Questions');
  await hydrated(asker);
  const gaps: AnsweredWindowGap[] = [];
  const documentStatuses: number[] = [];
  const readQuestionsDocument = (response: Response) => {
    const url = new URL(response.url());
    const request = response.request();
    if (
      url.origin === originalQuestions.origin &&
      url.pathname === originalQuestions.pathname &&
      request.isNavigationRequest() &&
      request.method() === 'GET' &&
      documentStatuses.length < 8
    )
      documentStatuses.push(response.status());
  };
  asker.on('response', readQuestionsDocument);
  const {
    row: questionRow,
    result,
    questionsWindow,
    pagesVisited,
  } = await findQuestionThread(asker, { id: threadId, title }, activate, stage, {
    member: true,
    recordGap: (gap) => gaps.push(gap),
  })
    .catch(async (error: unknown) => {
      const window = new URL(asker.url());
      const matchedBoard =
        window.origin === originalQuestions.origin &&
        window.pathname === originalQuestions.pathname &&
        window.searchParams.get('realm') === placeId;
      recordAnsweredBoardEntry({
        gaps,
        documentStatuses,
        ...(matchedBoard ? { native: await readAnsweredBoardEvidence(stack, window, subjectId, threadId, reply) } : {}),
      });
      throw error;
    })
    .finally(() => asker.off('response', readQuestionsDocument));
  stage('question-subject-selected-revision');
  const preview = questionRow.locator('a[data-slot="subject-accepted-answer"]');
  await expect(preview).toBeVisible();
  const previewTarget = new URL((await preview.getAttribute('href')) ?? '/', questionsWindow);
  if (previewTarget.origin !== originalQuestions.origin || previewTarget.pathname !== exactRevisionPath)
    throw new Error('The Subject answer preview lost the selected revision after a reply edit');
  await expect(questionRow).toContainText(original);
  stage('question-subject-return-link');
  const resultTarget = new URL((await result.getAttribute('href')) ?? '/', questionsWindow);
  const subjectReturn = resultTarget.searchParams.get('subjectReturn');
  const expected = new URL(questionsWindow);
  expected.hash = `subject-question-${threadId}`;
  if (
    resultTarget.origin !== originalQuestions.origin ||
    !resultTarget.pathname.split('/').includes(threadId) ||
    !subjectReturn ||
    canonicalQuestionUrl(new URL(subjectReturn, questionsWindow).href) !== canonicalQuestionUrl(expected.href)
  )
    throw new Error('The question result did not retain its exact Subject Questions window');
  const answeredThreadEntry = await openAnsweredThread({
    result,
    target: resultTarget,
    threadId,
    title,
    activate,
    touch: input.touch,
    stage,
    record: recordAnsweredThreadEntry,
  });
  stage('answered-selected-revision-link');
  await expect(acceptedCard(asker)).toHaveAccessibleName('Accepted answer');
  await expect(acceptedCard(asker)).toContainText(original);
  await expect(acceptedCard(asker)).not.toContainText(edited);
  const answer = acceptedCard(asker).getByRole('link', { name: 'Open accepted reply', exact: true });
  await expect(answer).toBeVisible();
  const exact = new URL((await answer.getAttribute('href')) ?? '/', asker.url());
  if (exact.origin !== originalQuestions.origin || exact.pathname !== exactRevisionPath)
    throw new Error('The accepted card did not retain the selected historical revision ');
  stage('answered-revision-admission');
  await activate(answer);
  await asker.waitForURL((url) => url.pathname === exactRevisionPath);
  stage('answered-immutable-body');
  const revisionPage = asker.getByRole('main');
  await revisionPage.getByRole('heading', { name: 'Recorded revision', level: 1, exact: true }).waitFor();
  const revisionBody = revisionPage.locator('[data-slot="post-reading-body"]');
  await revisionBody.getByText(original, { exact: true }).waitFor();
  await expect(revisionBody.getByText(edited, { exact: true })).toHaveCount(0);
  await expect(revisionBody.getByText(neighbor, { exact: true })).toHaveCount(0);
  stage('answered-exact-thread-return');
  await asker.goBack({ waitUntil: 'domcontentloaded' });
  await hydrated(asker);
  await expect(replyRow(asker, reply.id).getByText(edited, { exact: true })).toBeVisible();
  stage('subject-questions-window-return');
  const back = asker.locator('[data-content-item-link="thread-subject-return"]');
  await expect(back).toHaveAccessibleName('View questions');
  await expect(back).toHaveAttribute('href', subjectReturn);
  await activate(back);
  await expect.poll(() => canonicalQuestionUrl(asker.url())).toBe(canonicalQuestionUrl(expected.href));
  await hydrated(asker);
  await expect(result).toBeVisible();
  await expectQuestionReturnFocus(result, (phase) => stage('subject-questions-initial-' + phase));
  if (!input.touch) {
    stage('subject-questions-shift-tab-out');
    await asker.keyboard.press('Shift+Tab');
    await expect(result).not.toBeFocused();
    stage('subject-questions-tab-back');
    await asker.keyboard.press('Tab');
    await expectQuestionReturnFocus(result, (phase) => stage('subject-questions-reentry-' + phase));
  }
  return {
    subjectReturn,
    focusedQuestion: threadId,
    threadId,
    openingPostId,
    reply,
    neighborPostId: other.id,
    currentRevisionId: current.revisionId,
    noticeId,
    openedFromNotice,
    inboxWindow,
    exactRevision: exact.href,
    questionsWindow,
    answeredPagesVisited: pagesVisited,
    ...(gaps.length ? { answeredWindowGaps: gaps } : {}),
    answeredThreadEntry,
  };
}
