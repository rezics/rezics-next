import type { Locator, Page } from 'playwright';

import { subjectHref } from '../../scripts/semantic-first-public-native.ts';

type RealmFixture = { realmId: string; realmAddress: string; realmTitle: string };
export type RealmQuestionFixture = RealmFixture & { subjectId: string; subjectLabel: string };

export function subjectQuestionsPath(fixture: RealmQuestionFixture): string {
  return `${subjectHref(fixture.subjectId, fixture.subjectLabel, 'en', 'questions')}?realm=${fixture.realmId}`;
}

type RealmQuestionBrowser = {
  page: Page;
  web: string;
  fixture: RealmFixture;
  activate(locator: Locator): Promise<void>;
  waitForMembership(expected: 'member' | 'none'): Promise<unknown>;
  stage(label: string): void;
};

type Opening = { id: string; postId: string; revisionId: string };

async function waitForHydration(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

/** The compact Realm header exposes Leave through Joined, in a menu or a phone sheet. */
export async function openJoinedRealmActions(page: Page, activate: RealmQuestionBrowser['activate']) {
  const joined = page
    .locator('[data-slot="realm-home-presentation"]')
    .getByRole('region', { name: 'Membership', exact: true })
    .and(page.locator('[data-member-state="member"]'));
  await activate(joined.getByRole('button', { name: 'Joined', exact: true }));
  const sheet = page.getByRole('dialog', { name: 'Joined', exact: true });
  const leave = page
    .getByRole('menuitem', { name: 'Leave', exact: true })
    .or(sheet.getByRole('button', { name: 'Leave', exact: true }));
  await leave.waitFor({ state: 'visible' });
  return { leave, sheet };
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
  const homePath = `/en/realms/by-address/${encodeURIComponent(fixture.realmAddress)}`;
  stage('Open the public Realm directory');
  const directory = await page.goto(new URL('/en/realms/directory', origin).href, { waitUntil: 'domcontentloaded' });
  if (directory?.status() !== 200) throw new Error(`Realm directory returned HTTP ${directory?.status() ?? 0}`);
  stage('Hydrate the public Realm directory');
  await waitForHydration(page);
  stage('Read the All Realms directory');
  const listings = page.getByRole('region', { name: 'All Realms', exact: true });
  await listings.waitFor({ state: 'visible' });
  stage('Find the exact Realm by its title and destination');
  const realm = listings
    .getByRole('link', { name: fixture.realmTitle, exact: true })
    .and(page.locator(`a[href="${realmPath}"], a[href="${homePath}"]`));
  await realm.waitFor({ state: 'visible' });
  stage('Activate the exact Realm directory card');
  await activate(realm);

  stage('Open the canonical home for the exact Realm');
  await page.waitForURL((url) => url.origin === origin && url.pathname === homePath && !url.searchParams.has('view'));
  await waitForHydration(page);
  stage('Read the Realm home');
  const home = page.locator('[data-slot="realm-home-presentation"]');
  await home.getByRole('heading', { name: fixture.realmTitle, exact: true }).waitFor({ state: 'visible' });
  const membership = home.getByRole('region', { name: 'Membership', exact: true });
  stage('Use Join with the ordinary Realm nonmember');
  await membership.and(page.locator('[data-member-state="none"]')).waitFor({ state: 'visible' });
  const join = membership
    .getByRole('button', { name: 'Join', exact: true })
    .and(page.locator('button:enabled:not([aria-disabled="true"])'));
  await activate(join);
  stage('Confirm the browser Join through the native membership workflow');
  await waitForMembership('member');
  stage('Reload the same Realm after the native Join');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForHydration(page);
  stage('Read the joined standing on the same Realm');
  await membership.and(page.locator('[data-member-state="member"]')).waitFor({ state: 'visible' });
  stage('Open Joined and confirm the member can leave');
  const { leave, sheet } = await openJoinedRealmActions(page, activate);
  stage('Dismiss the membership actions without leaving the Realm');
  if (await sheet.isVisible()) await activate(sheet.getByRole('button', { name: 'Done', exact: true }));
  else await page.keyboard.press('Escape');
  await leave.waitFor({ state: 'hidden' });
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
  fixture: RealmQuestionFixture;
  typeText(locator: Locator, value: string): Promise<void>;
  observeCreation(placeId: string, title: string): Promise<() => Promise<Opening>>;
}) {
  const realmUrl = await joinQuestionRealm({ page, web, fixture, activate, waitForMembership, stage });
  const realm = new URL(realmUrl);
  const questionsUrl = new URL(subjectQuestionsPath(fixture), realm.origin);
  stage('Open the Subject Questions in the same Realm');
  const questions = await page.goto(questionsUrl.href, { waitUntil: 'domcontentloaded' });
  if (questions?.status() !== 200) throw new Error(`Subject Questions returned HTTP ${questions?.status() ?? 0}`);
  await waitForHydration(page);

  stage('Open the exact Subject question composer and enter the question');
  const start = page.getByRole('link', { name: `Ask a question in ${fixture.realmTitle}`, exact: true }).first();
  const composerHref = await start.getAttribute('href');
  const composer = composerHref && new URL(composerHref, questionsUrl);
  if (
    !composer ||
    composer.origin !== realm.origin ||
    composer.pathname !== `/en/subjects/${fixture.subjectId}/publish/${fixture.realmId}/question`
  )
    throw new Error('The Subject Questions action did not target the exact Realm composer');
  await activate(start);
  await page.waitForURL((url) => url.origin === composer.origin && url.pathname === composer.pathname);
  await waitForHydration(page);
  const marker = crypto.randomUUID();
  const title = `Which translation preserves the repeated line? ${marker}`;
  const openingText = `Please compare the last line of each section. ${marker}`;
  await typeText(page.getByRole('textbox', { name: 'Title', exact: true }), title);
  await typeText(page.getByRole('textbox', { name: 'Thread body', exact: true }), openingText);

  stage('Publish the question and match the browser document to its native creation');
  const readCreation = await observeCreation(fixture.realmId, title);
  const threadDocument = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().resourceType() === 'document' &&
      url.origin === realm.origin &&
      /^\/en\/threads\/[0-9a-f-]{36}(?:\/|$)/i.test(url.pathname)
    );
  });
  void threadDocument.catch(() => {});
  await activate(page.getByRole('button', { name: 'Publish', exact: true }));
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
  return { threadId, openingPostId, openingRevisionId, title, threadUrl: page.url(), questionsUrl: questionsUrl.href };
}
