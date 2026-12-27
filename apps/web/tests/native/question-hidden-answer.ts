import { fromPlainText } from '@rezics/document';
import type { Page, Response } from 'playwright';
import { expect } from 'playwright/test';
import { requireId, type Json } from '../../scripts/semantic-first-public-native.ts';
import { waitForSignedInAccountMenu } from '../support/account-menu.ts';
import type { NativeAuthStack } from './auth-stack.ts';
import { settledWithin } from './lifecycle.ts';
import { nativeRouteOf, waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { canonicalQuestionUrl, expectQuestionReturnFocus, findQuestionThread } from './question-answered-board.ts';
import { subjectQuestionsPath, type RealmQuestionFixture } from './question-realm-browser.ts';
import type { NativeWebStack } from './stack.ts';

type Reply = { id: string; revisionId: string; text: string };
const moderator = 'question-answer-moderator';
const clearLabel = 'Clear accepted answer';
const threadReturnLabel = 'Back to thread';
const clearTimeout = 25_000;

type HiddenClearObservation = {
  nativeCapability?: { selected: boolean; answerHidden: boolean; canClear: boolean };
  documentStatus?: number;
  webReads?: { request: 'page' | 'selection'; viewer: 'signed-in' | 'anonymous'; status: number | null }[];
  browserPostStatuses: number[];
  nativePutStatuses?: (number | null)[];
  persisted?: { selectionAdvanced: boolean; answerEmpty: boolean; capabilityConsumed: boolean };
};

const acceptedCard = (page: Page) => page.locator('[data-slot="thread-accepted-answer"]');
const acceptedLink = (page: Page) => acceptedCard(page).getByRole('link', { name: 'Open accepted reply', exact: true });
const confirmation = (page: Page) => page.locator('[data-slot="thread-answer-confirmation"][role="status"]');
const row = (page: Page, reply: Reply) => page.locator(`#post-${reply.id}`);
const revisionPath = (reply: Reply) => `/en/posts/${reply.id}/revisions/${reply.revisionId}`;

async function openPage(page: Page, href: string, acceptedStatuses = [200]) {
  page.setDefaultTimeout(25_000);
  const response = await page.goto(href, { waitUntil: 'domcontentloaded' });
  const status = response?.status() ?? 0;
  if (!acceptedStatuses.includes(status)) throw new Error(`Native Web navigation returned HTTP ${status}`);
  await hydrated(page);
}

function hydrated(page: Page) {
  return page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function checkedAnswerLink(page: Page, reply: Reply) {
  const link = acceptedLink(page);
  await expect(link).toBeVisible();
  const target = new URL((await link.getAttribute('href')) ?? '/', page.url());
  if (target.origin !== new URL(page.url()).origin || target.pathname !== revisionPath(reply))
    throw new Error('The accepted card pointed to a different origin or revision');
  return target;
}

async function expectUnavailableRevision(page: Page, former: Reply, replacement: Reply) {
  await expect(page.getByRole('heading', { name: 'Recorded revision', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^This revision is unavailable\.$/ })).toBeVisible();
  await expect(page.getByText(former.text, { exact: true })).toHaveCount(0);
  await expect(page.getByText(replacement.text, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: threadReturnLabel, exact: true })).toHaveCount(0);
}

export async function runHiddenAnswerJourney({
  stack,
  auth,
  fixture,
}: {
  stack: NativeWebStack;
  auth: NativeAuthStack;
  fixture: RealmQuestionFixture;
}) {
  const { realmId, subjectId } = fixture;
  let stage = 'resolve ordinary fixture actors';
  const operations: { operation: string; status: number }[] = [];
  let hiddenClear: HiddenClearObservation | undefined;
  const mark = (operation: string) => {
    stage = operation;
    console.info(`[CI-QA-02] ${stage}`);
  };

  async function native(
    operation: string,
    expectedStatus: number,
    method: string,
    path: string,
    persona: string,
    body?: unknown,
  ): Promise<Json> {
    mark(operation);
    const response = await stack.kernel(
      path,
      {
        method,
        signal: AbortSignal.timeout(30_000),
        headers: {
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      persona,
    );
    operations.push({ operation, status: response.status });
    if (response.status !== expectedStatus) {
      await response.body?.cancel();
      throw new Error(`Native operation returned HTTP ${response.status}`);
    }
    return (await response.json()) as Json;
  }

  try {
    const [author, responder, moderatorIdentity, governor] = await Promise.all([
      stack.authPersona('alice'),
      stack.authPersona('bob'),
      stack.authPersona(moderator),
      stack.authPersona('governor'),
    ]);
    if (new Set([author.accountId, responder.accountId, moderatorIdentity.accountId, governor.accountId]).size !== 4)
      throw new Error('The native fixture actors must be distinct');

    for (const persona of ['alice', 'bob']) {
      const current = await native(
        `read-${persona}-membership`,
        200,
        'GET',
        `/v1/realms/${realmId}/members/me`,
        persona,
      );
      if (current.state !== 'member')
        await native(`join-${persona}`, 202, 'POST', `/v1/realms/${realmId}/membership`, persona);
      mark(`wait-${persona}-membership`);
      await waitForRealmMembership(stack, realmId, persona, 'member');
    }

    const marker = crypto.randomUUID().slice(0, 8);
    const title = `Which edition has the appendix? ${marker}`;
    const questionsUrl = new URL(subjectQuestionsPath(fixture), stack.web);
    const created = await native('publish-ordinary-question', 201, 'POST', '/v1/threads', 'alice', {
      placeId: realmId,
      subjectId,
      question: true,
      title,
      body: fromPlainText('I am looking for the edition that includes the appendix.'),
      licence: 'CC-BY-SA-4.0',
      visibility: 'published',
    });
    const thread = created.thread as Json | undefined;
    if (thread?.authorId !== author.accountId || thread.placeId !== realmId)
      throw new Error('Native publication returned a different question author or Realm');
    const threadId = requireId(thread.id, 'question Thread');
    const parentId = requireId((thread.firstPost as Json | undefined)?.id, 'question opening Post');

    async function publishReply(operation: string, text: string): Promise<Reply> {
      const result = await native(operation, 201, 'POST', `/v1/threads/${threadId}/posts`, 'bob', {
        parentId,
        body: fromPlainText(text),
        licence: 'CC-BY-SA-4.0',
      });
      const post = result.post as Json | undefined;
      if (post?.threadId !== threadId || post.parentId !== parentId || post.authorId !== responder.accountId)
        throw new Error('Native publication returned a different reply parent, Thread or author');
      return { id: requireId(post.id, 'reply Post'), revisionId: requireId(post.revisionId, 'reply revision'), text };
    }
    const former = await publishReply('publish-former-reply', `The 1992 edition includes it. ${marker}`);
    const replacement = await publishReply(
      'publish-replacement-reply',
      `The 2004 paperback includes the complete appendix. ${marker}`,
    );
    if (former.id === replacement.id) throw new Error('The two reply Posts were not distinct');

    await native('grant-moderator-exact-post-takedown', 201, 'POST', '/v1/grants', 'governor', {
      resource: { route: nativeRouteOf(former.id), id: former.id },
      subject: { kind: 'account', id: moderatorIdentity.accountId },
      actions: ['moderation:takedown'],
      valid: '(,)',
    });

    mark('open-ordinary-author-session');
    const authorContext = await auth.newContext('alice');
    try {
      const asker = (
        await auth.signIn('alice', { context: authorContext, onStage: (operation) => mark(`author-auth-${operation}`) })
      ).continueOnPage();
      mark('author-open-question-from-subject');
      await openPage(asker, questionsUrl.href);
      const { result: authorQuestion } = await findQuestionThread(
        asker,
        { id: threadId, title },
        (link) => link.click(),
        mark,
      );
      await authorQuestion.click();
      await expect(asker.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();

      mark('author-accept-exact-former-reply');
      await expect(row(asker, former).getByText(former.text, { exact: true })).toBeVisible();
      await row(asker, former).getByRole('button', { name: 'Accept as answer', exact: true }).click();
      await expect(confirmation(asker)).toHaveText('Answer accepted.');
      await checkedAnswerLink(asker, former);

      mark('independent-reader-open-subject-questions');
      const readerContext = await auth.newContext('anonymous');
      try {
        const reader = await readerContext.newPage();
        await openPage(reader, questionsUrl.href);
        const {
          row: questionRow,
          result,
          questionsWindow,
        } = await findQuestionThread(reader, { id: threadId, title }, (link) => link.click(), mark);
        mark('reader-capture-subject-questions-and-exact-link');
        const subjectAnswer = questionRow.locator('a[data-slot="subject-accepted-answer"]');
        await expect(subjectAnswer).toBeVisible();
        await expect(questionRow).toContainText(former.text);
        const threadUrl = new URL((await result.getAttribute('href')) ?? '/', questionsWindow);
        const subjectReturn = threadUrl.searchParams.get('subjectReturn');
        const expectedReturn = new URL(questionsWindow);
        expectedReturn.hash = `subject-question-${threadId}`;
        if (
          !subjectReturn ||
          threadUrl.origin !== questionsUrl.origin ||
          !threadUrl.pathname.split('/').includes(threadId) ||
          canonicalQuestionUrl(new URL(subjectReturn, questionsWindow).href) !==
            canonicalQuestionUrl(expectedReturn.href)
        )
          throw new Error('The result did not retain its exact Thread and Subject Questions window');
        await result.click();
        await expect(reader.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();
        await expect(row(reader, former).getByText(former.text, { exact: true })).toBeVisible();
        const oldRevision = await checkedAnswerLink(reader, former);

        mark('reader-confirm-old-exact-link-before-moderation');
        const before = await readerContext.newPage();
        await openPage(before, oldRevision.href);
        await expect(
          before.locator('[data-slot="post-reading-body"]').getByText(former.text, { exact: true }),
        ).toBeVisible();
        await before.close();

        await native(
          'moderator-withhold-exact-former-reply',
          200,
          'POST',
          `/v1/posts/${former.id}:takeDown`,
          moderator,
          {
            expectedRevisionId: former.revisionId,
            reason: 'Withhold the original reply',
          },
        );

        mark('reader-open-withheld-revision-from-live-thread');
        await acceptedLink(reader).click();
        await reader.waitForURL((url) => url.pathname === oldRevision.pathname);
        await expectUnavailableRevision(reader, former, replacement);
        mark('reader-return-to-original-subject-questions');
        await expect(reader.locator('[data-content-item-link="thread-subject-return"]')).toHaveCount(0);
        await reader.goBack({ waitUntil: 'domcontentloaded' });
        await hydrated(reader);
        const back = reader.locator('[data-content-item-link="thread-subject-return"]');
        await expect(back).toHaveAttribute('href', subjectReturn);
        await back.click();
        await reader.waitForURL((url) => canonicalQuestionUrl(url.href) === canonicalQuestionUrl(expectedReturn.href));
        await expect(reader.getByRole('region', { name: 'Questions', exact: true })).toBeVisible();
        await hydrated(reader);
        await expect(result).toBeVisible();
        await expectQuestionReturnFocus(result);
        mark('reader-confirm-withdrawn-preview-is-gone');
        await expect(subjectAnswer).toHaveCount(0);
        await expect(questionRow).not.toContainText(former.text);
        const listing = `/v1/publication-places/${realmId}/threads?kind=discussion&query=${marker}&questionsOnly=yes`;
        const answered = await native(
          'withheld-answer-is-absent-from-answered-projection',
          200,
          'GET',
          `${listing}&replyStatus=answered`,
          'anonymous',
        );
        const answeredThreads = [...(answered.threads as Json[]), ...(answered.pinnedThreads as Json[])];
        expect(answeredThreads.some(({ id }) => id === threadId)).toBe(false);
        const unaccepted = await native(
          'remaining-reply-is-readable-without-the-withheld-selection',
          200,
          'GET',
          `${listing}&replyStatus=unaccepted`,
          'anonymous',
        );
        const visible = [...(unaccepted.threads as Json[]), ...(unaccepted.pinnedThreads as Json[])];
        expect(visible.find(({ id }) => id === threadId)).toMatchObject({
          activity: { replyStatus: 'unaccepted', latestReply: { postId: replacement.id } },
        });
        expect(unaccepted.questions).toContainEqual({ threadId, status: 'unaccepted' });

        const coldReader = await readerContext.newPage();
        mark('fresh-reader-sees-withheld-thread-row');
        await openPage(coldReader, threadUrl.href);
        await expect(coldReader.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();
        await expect(row(coldReader, former)).toContainText('Withheld in response to a moderation notice.');
        await expect(coldReader.getByText(former.text, { exact: true })).toHaveCount(0);
        await expect(row(coldReader, replacement).getByText(replacement.text, { exact: true })).toBeVisible();
        await expect(acceptedCard(coldReader)).toHaveCount(0);
        await expect(coldReader.getByRole('button', { name: clearLabel, exact: true })).toHaveCount(0);

        mark('cold-exact-link-is-neutral-without-thread-navigation');
        await openPage(coldReader, oldRevision.href, [200, 404]);
        await expectUnavailableRevision(coldReader, former, replacement);
        await expect(coldReader.locator('[data-content-item-link="thread-subject-return"]')).toHaveCount(0);

        const observation: HiddenClearObservation = { browserPostStatuses: [] };
        hiddenClear = observation;
        const selectionPath = `/v1/threads/${threadId}/accepted-answer`;
        const readingPath = `/v1/threads/${threadId}/reading-page`;
        const hiddenSelection = await native('author-native-hidden-selection', 200, 'GET', selectionPath, 'alice');
        observation.nativeCapability = {
          selected: typeof hiddenSelection.selectionId === 'string' && hiddenSelection.selectionId.length > 0,
          answerHidden: hiddenSelection.answer === null,
          canClear: hiddenSelection.canClear === true,
        };
        if (Object.values(observation.nativeCapability).some((value) => !value))
          throw new Error('Native did not authorize the author to clear the hidden selection');

        const sample = () =>
          settledWithin(
            stack.sampleKernelRequests().catch(() => undefined),
            2_000,
          );
        mark('author-clear-reload-baseline');
        const readOffset = (await sample())?.length;
        if (readOffset === undefined) throw new Error('Native request observation was unavailable before reload');
        let writeOffset: number | undefined;
        const putStatuses = async (offset: number) =>
          (await sample())
            ?.slice(offset)
            .filter((request) => !request.fixtureRequest && request.method === 'PUT' && request.url === selectionPath)
            .map(({ responseStatus }) => responseStatus ?? null);

        const authorUrl = asker.url();
        const observeBrowserPost = (response: Response) => {
          const url = new URL(response.url());
          if (
            url.origin === questionsUrl.origin &&
            url.pathname.startsWith('/_serverFn/') &&
            response.request().method() === 'POST' &&
            observation.browserPostStatuses.length < 4
          )
            observation.browserPostStatuses.push(response.status());
        };
        try {
          mark('author-clear-reload-document');
          const document = await asker.reload({ waitUntil: 'domcontentloaded' });
          observation.documentStatus = document?.status() ?? 0;
          if (
            observation.documentStatus !== 200 ||
            canonicalQuestionUrl(asker.url()) !== canonicalQuestionUrl(authorUrl)
          )
            throw new Error('The signed-in reload did not return to the same Thread');
          mark('author-clear-reload-hydration');
          await hydrated(asker);
          mark('author-clear-reload-withheld-row');
          await asker.getByRole('heading', { name: title, level: 1, exact: true }).waitFor({ state: 'visible' });
          await expect(row(asker, former)).toContainText('Withheld in response to a moderation notice.', {
            timeout: clearTimeout,
          });
          await expect(acceptedCard(asker)).toHaveCount(0);
          mark('author-clear-reload-signed-in-shell');
          await waitForSignedInAccountMenu(asker);

          const clear = asker.getByRole('button', { name: clearLabel, exact: true });
          mark('author-clear-control-visible');
          await clear.waitFor({ state: 'visible' });
          mark('author-clear-control-enabled');
          await expect(clear).toBeEnabled({ timeout: clearTimeout });
          mark('author-clear-write-baseline');
          const firstClearWrite = (await sample())?.length;
          if (firstClearWrite === undefined) throw new Error('Native request observation was unavailable before Clear');
          writeOffset = firstClearWrite;
          asker.on('response', observeBrowserPost);
          mark('author-clear-click');
          await clear.click();
          mark('author-clear-native-put');
          await expect
            .poll(
              async () => {
                observation.nativePutStatuses = await putStatuses(firstClearWrite);
                return observation.nativePutStatuses?.some((status) => status !== null);
              },
              { timeout: clearTimeout },
            )
            .toBe(true);
          if (observation.nativePutStatuses?.length !== 1 || observation.nativePutStatuses[0] !== 204)
            throw new Error('The mounted clear did not return one native HTTP 204');

          const cleared = await native('author-native-cleared-selection', 200, 'GET', selectionPath, 'alice');
          observation.persisted = {
            selectionAdvanced:
              typeof cleared.selectionId === 'string' &&
              cleared.selectionId.length > 0 &&
              cleared.selectionId !== hiddenSelection.selectionId,
            answerEmpty: cleared.answer === null,
            capabilityConsumed: !('canClear' in cleared),
          };
          if (Object.values(observation.persisted).some((value) => !value))
            throw new Error('Native did not retain the cleared selection');

          mark('author-clear-announcement');
          await expect(confirmation(asker)).toHaveText('Accepted answer cleared.', { timeout: clearTimeout });
          mark('author-clear-mounted-state');
          await expect(clear).toHaveCount(0);
          await expect(acceptedCard(asker)).toHaveCount(0);
          await expect(asker.getByText(former.text, { exact: true })).toHaveCount(0);
        } finally {
          asker.off('response', observeBrowserPost);
          const requests = await sample();
          if (requests)
            observation.webReads = requests
              .slice(readOffset)
              .flatMap((request) => {
                if (request.fixtureRequest || request.method !== 'GET') return [];
                const pathname = request.url.split('?')[0];
                if (pathname !== readingPath && pathname !== selectionPath) return [];
                return [
                  {
                    request: pathname === readingPath ? ('page' as const) : ('selection' as const),
                    viewer: request.authorization ? ('signed-in' as const) : ('anonymous' as const),
                    status: request.responseStatus ?? null,
                  },
                ];
              })
              .slice(0, 8);
          if (writeOffset !== undefined) {
            const writes = await putStatuses(writeOffset);
            if (writes) observation.nativePutStatuses = writes.slice(0, 4);
          }
        }

        mark('author-accept-and-confirm-exact-replacement');
        await row(asker, replacement).getByRole('button', { name: 'Accept as answer', exact: true }).click();
        await expect(confirmation(asker)).toHaveText('Answer accepted.');
        await checkedAnswerLink(asker, replacement);
        mark('fresh-reader-confirms-persisted-replacement');
        await openPage(coldReader, threadUrl.href);
        await checkedAnswerLink(coldReader, replacement);
        await expect(coldReader.locator('[data-content-item-link="thread-subject-return"]')).toHaveAttribute(
          'href',
          subjectReturn,
        );
        await expect(coldReader.getByText(former.text, { exact: true })).toHaveCount(0);

        return {
          realmId,
          subjectId,
          threadId,
          former: { postId: former.id, revisionId: former.revisionId },
          replacement: { postId: replacement.id, revisionId: replacement.revisionId },
          subjectReturn,
          hiddenClear,
          operations,
        };
      } finally {
        await readerContext.close();
      }
    } finally {
      await authorContext.close();
    }
  } catch {
    throw Object.assign(new Error('The mounted hidden-answer journey did not complete'), {
      stage,
      observed: { realmId, subjectId, operations, ...(hiddenClear ? { hiddenClear } : {}) },
    });
  }
}
