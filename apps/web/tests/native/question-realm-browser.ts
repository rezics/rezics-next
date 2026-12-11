import type { Locator, Page } from 'playwright';

type RealmQuestionFixture = {
  realmId: string;
  spaceId: string;
  spaceAddress: string | null;
  realmTitle: string;
  spaceTitle: string;
  boardId: string;
  boardTitle: string;
};

type RealmQuestionBrowser = {
  page: Page;
  web: string;
  fixture: RealmQuestionFixture;
  activate(locator: Locator): Promise<void>;
  waitForMembership(expected: 'member' | 'none'): Promise<unknown>;
  stage(label: string): void;
};

type Opening = { id: string; postId: string; revisionId: string };

async function waitForHydration(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

/** Open the fixture Realm through its public directory card, then wait for joined standing. */
export async function joinQuestionRealm({
  page,
  web,
  fixture,
  activate,
  waitForMembership,
  stage,
}: RealmQuestionBrowser) {
  const origin = new URL(web).origin;
  const realmPath = `/en/realms/${fixture.realmId}`;
  const homePath = fixture.spaceAddress
    ? `/en/realms/by-address/${encodeURIComponent(fixture.spaceAddress)}`
    : realmPath;
  stage('Open the public Realm directory and its exact community card');
  const directory = await page.goto(new URL('/en/realms/directory', origin).href, { waitUntil: 'domcontentloaded' });
  if (directory?.status() !== 200) throw new Error(`Realm directory returned HTTP ${directory?.status() ?? 0}`);
  await waitForHydration(page);
  const realm = page
    .locator('[data-slot="realm-discovery"]')
    .getByRole('link', { name: fixture.realmTitle, exact: true })
    .and(page.locator(`a[href="${realmPath}"]`));
  await realm.waitFor({ state: 'visible' });
  await activate(realm);

  stage('Open the canonical home for the exact Realm');
  await page.waitForURL((url) => url.origin === origin && url.pathname === homePath && !url.searchParams.has('view'));
  await waitForHydration(page);
  stage('Read the Realm and its carrying Space');
  const home = page.locator('[data-slot="realm-home-presentation"]');
  await home.getByRole('heading', { name: fixture.realmTitle, exact: true }).waitFor({ state: 'visible' });
  if (fixture.spaceAddress)
    await home.getByRole('heading', { name: fixture.spaceTitle, level: 1, exact: true }).waitFor({ state: 'visible' });
  const membership = home.getByRole('region', { name: 'Membership', exact: true });
  stage('Use Join with the ordinary Realm nonmember');
  await membership.and(page.locator('[data-member-state="none"]')).waitFor({ state: 'visible' });
  const join = membership
    .getByRole('button', { name: 'Join', exact: true })
    .and(page.locator('button:enabled:not([aria-disabled="true"])'));
  await activate(join);
  stage('Confirm the browser Join through the native membership workflow');
  await waitForMembership('member');
  stage('Read the joined standing on the same Realm');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForHydration(page);
  await membership.and(page.locator('[data-member-state="member"]')).waitFor({ state: 'visible' });
  await membership.getByRole('button', { name: 'Leave', exact: true }).waitFor({ state: 'visible' });
  const url = new URL(page.url());
  if (url.origin !== origin || url.pathname !== homePath) throw new Error('Joining left the canonical Realm home');
  return url.href;
}

export async function openQuestionFromRealm({
  page,
  web,
  fixture,
  activate,
  waitForMembership,
  typeText,
  observeCreation,
  stage,
}: RealmQuestionBrowser & {
  typeText(locator: Locator, value: string): Promise<void>;
  observeCreation(boardId: string, title: string): Promise<() => Promise<Opening>>;
}) {
  const realmUrl = await joinQuestionRealm({ page, web, fixture, activate, waitForMembership, stage });
  const realm = new URL(realmUrl);
  const boardPath = `/en/audiences/${fixture.boardId}`;
  stage('Open the same Realm’s Categories and exact question Board');
  const categories = page.getByRole('navigation', { name: 'Realm pages', exact: true });
  await activate(categories.getByRole('link', { name: 'Categories', exact: true }));
  await page.waitForURL(
    (url) =>
      url.origin === realm.origin && url.pathname === realm.pathname && url.searchParams.get('view') === 'categories',
  );
  const board = page
    .locator(`[id="realm-board-${fixture.boardId}"]`)
    .getByRole('link', { name: fixture.boardTitle, exact: true });
  const href = await board.getAttribute('href');
  const boardDestination = href && new URL(href, page.url());
  if (!boardDestination || boardDestination.pathname !== boardPath || boardDestination.origin !== realm.origin)
    throw new Error('The Realm Board card did not address the exact Board');
  await activate(board);
  await page.waitForURL((url) => url.origin === realm.origin && url.pathname === boardPath);
  await waitForHydration(page);
  await page.getByRole('heading', { name: fixture.boardTitle, level: 1, exact: true }).waitFor({ state: 'visible' });
  const boardUrl = page.url();

  stage('Open the exact Board composer and enter the question');
  const start = page.getByRole('link', { name: 'Start a new thread', exact: true });
  const composerHref = await start.getAttribute('href');
  const composer = composerHref && new URL(composerHref, boardUrl);
  if (!composer || composer.origin !== realm.origin || composer.pathname !== `${boardPath}/new`)
    throw new Error('The Board start link did not target the exact composer');
  await activate(start);
  await page.waitForURL((url) => url.origin === composer.origin && url.pathname === composer.pathname);
  await waitForHydration(page);
  const marker = crypto.randomUUID();
  const title = `Which translation preserves the repeated line? ${marker}`;
  const openingText = `Please compare the last line of each section. ${marker}`;
  await typeText(page.getByRole('textbox', { name: 'Title', exact: true }), title);
  await typeText(page.getByRole('textbox', { name: 'Thread body', exact: true }), openingText);

  stage('Publish the question and match the browser document to its native creation');
  const readCreation = await observeCreation(fixture.boardId, title);
  const threadDocument = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().resourceType() === 'document' &&
      url.origin === realm.origin &&
      /^\/en\/threads\/[0-9a-f-]{36}(?:\/|$)/i.test(url.pathname)
    );
  });
  void threadDocument.catch(() => {});
  await activate(page.getByRole('button', { name: 'Send', exact: true }));
  const { id: threadId, postId: openingPostId, revisionId: openingRevisionId } = await readCreation();
  const document = await threadDocument;
  const matchesThread = (url: URL) =>
    url.origin === realm.origin && url.pathname.split('/').slice(1, 4).join('/') === `en/threads/${threadId}`;
  if (document.status() !== 200 || !matchesThread(new URL(document.url())))
    throw new Error(`The published question did not open its exact document (HTTP ${document.status()})`);
  await page.waitForURL(matchesThread);
  await waitForHydration(page);
  await page.getByRole('heading', { name: title, level: 1, exact: true }).waitFor({ state: 'visible' });
  await page
    .locator(`[id="post-${openingPostId}"]`)
    .getByText(openingText, { exact: true })
    .waitFor({ state: 'visible' });
  return { threadId, openingPostId, openingRevisionId, title, threadUrl: page.url(), boardUrl };
}
