import { expect } from 'bun:test';
import type { BrowserContext, Page, Response } from 'playwright';
import { interruptSave } from './gamebook-interruption.ts';
import type { BookShelfBoundaryFixture } from './book-catalogue-journey-fixture.ts';
import type { writePilot } from './gamebook-pilot.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const press = (page: Page, name: string) => button(page, name).click();
const saveResponse = (page: Page, path: string, method: 'GET' | 'PUT' = 'PUT') =>
  page.waitForResponse(
    (response) => response.request().method() === method && new URL(response.url()).pathname === path,
  );
const proof = (result: string, detail?: unknown) =>
  console.info('Gamebook journey', result, JSON.stringify(detail ?? {}));

/** Keep the callback, tab lifetime and private reader request distinguishable on a failed transfer. */
function observeTransfer(context: BrowserContext, path: string) {
  const reads: string[] = [];
  const observe = (response: Response) => {
    const pathname = new URL(response.url()).pathname;
    const operation = pathname === path ? 'progress' : pathname.startsWith('/api/narrata/') ? 'chapter' : null;
    if (operation) reads.push(operation + ' ' + response.status());
  };
  context.on('response', observe);
  return {
    async accept(page: Page, trialKey: string) {
      try {
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 30_000 });
        await button(page, 'Save trial and continue').click({ timeout: 25_000 });
      } catch (cause) {
        const view = await page
          .evaluate(
            (key) => ({
              hydrated: document.documentElement.hasAttribute('data-hydrated'),
              trial: Boolean(sessionStorage.getItem(key)),
              guest: !!document.querySelector('[data-session-sign-in]'),
              article: !!document.querySelector('article'),
              alerts: document.querySelectorAll('[role="alert"]').length,
              offer: !!document.querySelector('aside[aria-label="Trial"]'),
            }),
            trialKey,
          )
          .catch(() => null);
        throw new Error('Gamebook transfer ' + JSON.stringify({ view, reads }), { cause });
      } finally {
        context.off('response', observe);
      }
    },
  };
}

/** A choice can commit and lose its response. Replay is safe only with the same action and precondition. */
async function loseOneResponse(page: Page, path: string, decision: string) {
  // Only arm Fetch after the prior choice has committed and exposed the next decision.
  // A click can finish while the page is still waiting for the previous PUT.
  const choice = button(page, decision);
  await choice.waitFor();
  const before = Date.now();
  const { committed, body } = await interruptSave(page, path, () => choice.click());
  expect(committed.cursor).toBe(3);
  const replay = saveResponse(page, path);
  await press(page, 'Retry and verify save');
  const result = await replay;
  expect(result.status()).toBe(200);
  expect(result.request().postData() === body).toBe(true);
  expect(await result.json()).toMatchObject({ revision: committed.revision, cursor: 3, count: 3 });
  proof('One committed detour after a lost response', { ms: Date.now() - before });
}

async function browseUnchosenEnding(phone: Page, path: string, stack: BookShelfBoundaryFixture['stack']) {
  const chapter = 'Fare paid in shells';
  const bookmark = 'A corrected list';
  const tools = phone.locator('[data-slot="chapter-tools"] > summary');
  const bookmarks = phone.locator('details[data-bookmarks]').filter({
    has: phone.getByText('Account bookmarks', { exact: true }),
  });
  const name = bookmarks.getByRole('textbox', { name: 'Bookmark name', exact: true });
  const account = async () => {
    await tools.click();
    await bookmarks.locator('summary').first().click();
    await name.waitFor();
  };
  const returnToStory = async () => {
    await phone.getByRole('link', { name: 'Interactive reading', exact: true }).click();
    await heading(phone, 'A pair of boots').waitFor();
    await phone.getByText('Visit 11', { exact: true }).waitFor();
  };
  let moves = 0;
  const calls: Response[] = [];
  const observe = (response: Response) => {
    if (new URL(response.url()).pathname.startsWith('/_serverFn/')) {
      calls.push(response);
      if (calls.length > 4) calls.shift();
    }
  };
  const watch = (request: import('playwright').Request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === path) moves++;
  };
  phone.on('request', watch);
  phone.on('response', observe);
  try {
    await phone.getByRole('link', { name: 'Contents', exact: true }).click();
    await phone.getByRole('tab', { name: 'My visits', exact: true }).click();
    const visits = phone.locator('[data-slot="story-visits"]');
    await visits.locator('[aria-current="step"]').getByText('Home by water', { exact: true }).waitFor();
    expect(await visits.getByText(chapter, { exact: true }).count()).toBe(0);
    await phone.getByRole('tab', { name: 'Chapters', exact: true }).click();
    await phone.getByRole('link', { name: 'Read chapter · ' + chapter, exact: true }).click();
    await heading(phone, chapter).waitFor();
    const passage = phone.locator('article [data-block-id="petition-proof"]');
    // Tools captures the first visible paragraph before its panel covers the story.
    const visible = await passage.evaluate((element) => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const edge = document.querySelector('[data-slot="reading-position"]')!.getBoundingClientRect().bottom + 16;
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > edge && top < innerHeight;
    });
    expect(visible).toBe(true);
    await account();
    await bookmarks
      .locator('[data-slot="bookmark-passage"]')
      .filter({ hasText: /^At dawn a hundred copies/ })
      .waitFor();
    await name.fill(bookmark);
    await bookmarks.getByRole('button', { name: 'Save this passage', exact: true }).click();
    await bookmarks.getByText('Bookmark saved · ' + bookmark, { exact: true }).waitFor();
    await tools.click();
    await returnToStory();
    await phone.getByRole('link', { name: 'Read full chapter', exact: true }).click();
    await heading(phone, 'A pair of boots').waitFor();
    await account();
    await bookmarks.getByRole('button', { name: bookmark, exact: true }).click();
    await heading(phone, chapter).waitFor();
    await phone.locator('article [data-block-id="petition-proof"]:focus').waitFor();
    await returnToStory();
    expect(moves).toBe(0);
    proof('A native account bookmark reopened an unreached ending without changing the story');
  } catch (cause) {
    // Distinguish a missed block from an account read failure without logging text, names or URLs.
    const web = await Promise.all(
      calls.map(async (response) => {
        const body = await response.text().catch(() => '');
        const category =
          /ValiError|Invalid type|Invalid format|validation|forbidden|rate_limited|Server function not found|ReferenceError|TypeError|unavailable|ready/i.exec(
            body,
          );
        return [response.request().method(), response.status(), category?.[0] ?? 'other'];
      }),
    );
    const mounted = (await stack.sampleKernelRequests())
      .filter(({ fixtureRequest, url }) => !fixtureRequest && url.startsWith('/v1/libraryPassageBookmarks'))
      .slice(-5)
      .map(({ responseStatus, access }) => ({
        status: responseStatus,
        authenticated: access?.authenticated,
        authorized: access?.authorized,
      }));
    const panel = await bookmarks.evaluateAll((rows) =>
      rows.map((element) => ({
        online: navigator.onLine,
        open: element.hasAttribute('open'),
        busy: element.querySelector('[aria-busy]')?.getAttribute('aria-busy'),
        form: !!element.querySelector('form'),
        feedback: !!element.querySelector('[role="status"]'),
        preview: !!element.querySelector('[data-slot="bookmark-passage"]'),
        first: !!element.querySelector('[data-slot="bookmark-passage"]')?.textContent?.startsWith('At dawn'),
      })),
    );
    throw new Error('Gamebook passage ' + JSON.stringify({ web, mounted, panel, moves }), { cause });
  } finally {
    phone.off('response', observe);
    phone.off('request', watch);
  }
}

export async function readAcrossDevices(
  { auth, stack }: BookShelfBoundaryFixture,
  catalogueId: string,
  pilot: Awaited<ReturnType<typeof writePilot>>,
  first: string,
) {
  const play = (release: string, language = 'en') =>
    '/en/books/' + catalogueId + '/play?release=' + release + '&language=' + language;
  const url = (release: string, language = 'en') => new URL(play(release, language), stack.web).href;
  const edition = '/api/narrata/' + catalogueId + '/' + first;
  const path = edition + '/progress';
  const contexts: BrowserContext[] = [];
  const here = async (who: 'alice' | 'bob', phone = false) => {
    const context = await auth.newContext(
      who,
      phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {},
    );
    contexts.push(context);
    return context;
  };
  try {
    // An ordinary anonymous read cannot touch a private save. Continue through the real sign-in callback in this tab.
    let privateRequests = 0;
    const trialContext = await here('bob', true);
    const transfer = observeTransfer(trialContext, path);
    const visitor = await auth.signIn('bob', {
      context: trialContext,
      sessionOnly: true,
      openSignIn: async (page) => {
        const watch = (request: import('playwright').Request) => {
          if (new URL(request.url()).pathname === path) privateRequests++;
        };
        page.on('request', watch);
        const start = performance.now();
        await page.goto(url(first), { waitUntil: 'domcontentloaded' });
        await press(page, 'Lend him the lamp');
        await page.getByRole('checkbox', { name: 'Copper wire' }).waitFor();
        expect(privateRequests).toBe(0);
        page.off('request', watch);
        proof('Unsigned play without a private request', { ms: Math.round(performance.now() - start) });
        await page.getByRole('link', { name: 'Sign in to save', exact: true }).click();
      },
    });
    const phone = visitor.continueOnPage();
    await phone.waitForURL(
      (address) => address.pathname.endsWith('/play') && address.searchParams.get('release') === first,
    );
    await transfer.accept(phone, ['rezics.trial', catalogueId, first].join('/'));
    await phone.getByText('Visit 02', { exact: true }).waitFor();
    proof('The same tab offered and saved the anonymous route after sign-in');
    await phone.getByRole('checkbox', { name: 'Copper wire' }).check();
    await phone.getByRole('checkbox', { name: 'The school whistle' }).check();
    const [kit] = await Promise.all([saveResponse(phone, path), press(phone, 'Confirm choices')]);
    expect(kit.status()).toBe(200);
    expect(await kit.json()).toMatchObject({ cursor: 2, count: 2 });
    proof('Saved both tools in one decision after signing in');
    await loseOneResponse(phone, path, 'Read the passenger register');
    await press(phone, 'Sign beside the faint name');
    await press(phone, 'Climb to the signal desk');
    await heading(phone, 'The signal desk at high tide').waitFor();
    await phone.getByText(/A light answers from the water/).waitFor();
    expect(await button(phone, 'Inspect the flooded rails').isDisabled()).toBe(true);
    await phone.getByText('The returning light', { exact: true }).first().waitFor();
    expect(await phone.getByText('Sunken rail switch', { exact: true }).count()).toBe(0);
    proof('The signal desk chart follows the selected lamp choice');
    for (const choose of [
      'Answer the red light',
      'Blow the school whistle',
      'Work the crane',
      'Turn the wheel together, just once',
      'Take Lin straight to the stove',
    ])
      await press(phone, choose);
    await heading(phone, 'A pair of boots').waitFor();
    await press(phone, 'Name this ending');
    await phone.getByLabel('Name (optional)', { exact: true }).fill('Home by water');
    await phone.getByLabel('Name (optional)', { exact: true }).press('Enter');
    await phone.getByText('Home by water', { exact: true }).waitFor();
    proof('First ending named on the phone');

    await browseUnchosenEnding(phone, path, stack);
    const next = await pilot.correct(first);
    proof('Corrected and translated edition released after rejecting divergent rules');

    // Open the saved edition on a fresh desktop, independently of the new release and the free chapter.
    const account = await auth.signIn('bob', { context: await here('bob'), returnTo: '/en/library/continue' });
    const desktop = account.continueOnPage();
    const saves = desktop.locator('#interactive-reading');
    const latest = new URL(
      await saves.getByRole('link', { name: /Open latest edition/ }).evaluate((a: HTMLAnchorElement) => a.href),
    );
    expect(latest.origin).toBe(new URL(stack.web).origin);
    expect(latest.pathname).toBe(new URL(url(next)).pathname);
    expect(latest.searchParams.get('release')).toBe(next);
    await saves.locator('a[href*="' + first + '"]').click();
    await heading(desktop, 'A pair of boots').waitFor();
    await desktop.getByText(/which way is home,” she says\.$/).waitFor();
    let languageWrites = 0;
    const languageWrite = (request: import('playwright').Request) => {
      if (request.method() === 'PUT' && new URL(request.url()).pathname === path) languageWrites++;
    };
    desktop.on('request', languageWrite);
    await desktop.locator('summary[title="Chapter language"]').click();
    await desktop.getByRole('button', { name: /Chinese/ }).click();
    await heading(desktop, '一双靴子').waitFor();
    expect(new URL(desktop.url()).searchParams.get('language')).toBe('zh-Hans');
    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await heading(desktop, '一双靴子').waitFor();
    await desktop.getByText('Visit 11', { exact: true }).waitFor();
    desktop.off('request', languageWrite);
    expect(languageWrites).toBe(0);
    await desktop.goto(latest.href, { waitUntil: 'domcontentloaded' });
    await heading(desktop, 'The seventeenth coat').waitFor();
    await desktop.getByText('Visit 01', { exact: true }).waitFor();
    await press(desktop, 'Keep it to inspect the rail line');
    await desktop.getByRole('checkbox', { name: 'Copper wire' }).waitFor();
    await desktop.goto(url(first), { waitUntil: 'domcontentloaded' });
    await heading(desktop, 'A pair of boots').waitFor();
    proof('Shelf, language and new edition leave the first visit intact');

    // One device advances. A stale second device must see both positions before choosing a branch.
    await press(phone, 'Start again');
    await heading(phone, 'The seventeenth coat').waitFor();
    await press(desktop, 'Start again');
    await desktop.getByText('This device · Visit 11', { exact: true }).waitFor();
    await desktop.getByText('Account · Visit 1', { exact: true }).waitFor();
    const returned = saveResponse(desktop, path);
    await press(desktop, 'Return to my step');
    expect(await (await returned).json()).toMatchObject({ cursor: 10, count: 10 });
    await desktop.reload({ waitUntil: 'domcontentloaded' });
    await desktop.getByText('Home by water', { exact: true }).waitFor();
    await press(desktop, 'Endings');
    const dialog = desktop.getByRole('dialog');
    await dialog.getByText('Home by water', { exact: true }).waitFor();
    expect(await dialog.getByText('Fare paid in shells', { exact: true }).count()).toBe(0);
    await desktop.keyboard.press('Escape');
    proof('Revisited the exact ending without promoting an ordinary chapter');

    await press(desktop, 'Start again');
    await press(desktop, 'Keep it to inspect the rail line');
    await desktop.getByRole('checkbox', { name: 'Copper wire' }).check();
    await desktop.getByRole('checkbox', { name: 'The school whistle' }).check();
    for (const label of [
      'Confirm choices',
      'Read the passenger register',
      'Sign beside the faint name',
      'Climb to the signal desk',
    ])
      await press(desktop, label);
    await desktop.getByText(/The quay is dark/).waitFor();
    await desktop.getByText('Sunken rail switch', { exact: true }).first().waitFor();
    expect(await desktop.getByText('The returning light', { exact: true }).count()).toBe(0);
    expect(await button(desktop, 'Answer the red light').count()).toBe(0);
    await press(desktop, 'Inspect the flooded rails');
    const wait = 'Wait for the next wave to pass';
    await press(desktop, wait);
    await desktop.getByText(/One wave\. A knock/).waitFor();
    await press(desktop, wait);
    await desktop.getByText(/Two waves\. The water/).waitFor();
    expect(await button(desktop, wait).count()).toBe(0);
    for (const label of [
      'Climb down to the switch',
      'Bind the lever with copper wire',
      'Fetch the crowd from the station',
      'Run the rescue line from the station',
    ])
      await press(desktop, label);
    await heading(desktop, 'A station on an island').waitFor();
    await press(desktop, 'Endings');
    await dialog.getByText('Home by water', { exact: true }).click();
    await heading(desktop, 'A pair of boots').waitFor();
    await desktop.getByText('Visit 11', { exact: true }).waitFor();
    proof('Replayed the railway loop, observed the other chart and recovered the named rescue');

    // An ordinary third release leaves the earlier interactive editions independently playable.
    const ordinary = await pilot.readingOnly(next);
    const visitorPage = await (await here('alice')).newPage();
    await visitorPage.goto(
      new URL('/en/books/' + catalogueId + '/read?view=contents&release=' + ordinary, stack.web).href,
      { waitUntil: 'domcontentloaded' },
    );
    const firstChapter = visitorPage.getByRole('link', { name: 'Read chapter · The seventeenth coat', exact: true });
    await firstChapter.waitFor();
    expect(await visitorPage.getByRole('tab', { name: 'Story route' }).count()).toBe(0);
    await firstChapter.click();
    await visitorPage.locator('article [data-block-id="quay-loan"]').waitFor();
    expect(await visitorPage.getByRole('link', { name: 'Interactive reading' }).count()).toBe(0);
    await desktop.goto(new URL('/en/library/continue', stack.web).href, { waitUntil: 'domcontentloaded' });
    await saves.locator('a[href*="' + first + '"]').waitFor();
    await saves.locator('a[href*="' + next + '"]').waitFor();
    expect(await saves.getByText('Earlier edition', { exact: true }).count()).toBe(2);
    expect(await saves.getByRole('link', { name: /Open latest edition/ }).count()).toBe(0);
    await press(desktop, 'Manage story saves');
    const old = saves.getByRole('listitem').filter({ has: desktop.locator('a[href*="' + first + '"]') });
    await old.getByRole('button', { name: /Delete progress/ }).click();
    const [erasure] = await Promise.all([
      saveResponse(desktop, edition + '/erase'),
      desktop.getByRole('dialog').getByRole('button', { name: 'Delete progress', exact: true }).click(),
    ]);
    expect(erasure.status()).toBe(200);
    const { generation } = await erasure.json();
    await saves.getByText('Progress deleted.', { exact: true }).waitFor();
    await saves.locator('a[href*="' + next + '"]').waitFor();
    expect(await saves.locator('a[href*="' + first + '"]').count()).toBe(0);
    // The stale phone already displays Visit 01. A failed chapter read could also offer Reload.
    const [late] = await Promise.all([saveResponse(phone, path), press(phone, 'Keep it to inspect the rail line')]);
    expect(late.status()).toBe(409);
    expect(generation).toBeGreaterThan(late.request().postDataJSON().input.generation);
    const refresh = button(phone, 'Reload saved progress');
    await refresh.waitFor();
    const [empty] = await Promise.all([saveResponse(phone, path, 'GET'), refresh.click()]);
    expect(empty.status()).toBe(200);
    expect(await empty.json()).toMatchObject({ generation, revision: 0, cursor: 0, count: 0 });
    await phone.getByText('Visit 01', { exact: true }).waitFor();
    proof('Erasing one edition rejects a late device and preserves the second edition', { refused: late.status() });
    // Leave a second tab at Bob's private position. A fresh Library alone cannot catch stale in-memory visits.
    const reading = await desktop.context().newPage();
    await reading.goto(url(next), { waitUntil: 'domcontentloaded' });
    await reading.getByText('Visit 02', { exact: true }).waitFor();
    const privateChoice = reading.getByRole('checkbox', { name: 'Copper wire' });
    await privateChoice.waitFor();
    await desktop.bringToFront();
    await desktop.locator('#account-menu-button').click();
    const logout = desktop.waitForResponse(
      (r) => new URL(r.url()).pathname === '/auth/sign-out' && r.request().method() === 'POST',
    );
    await press(desktop, 'Sign out');
    expect((await logout).status()).toBe(303);
    const confirm = button(desktop, 'Confirm logout');
    const anonymous = desktop.locator('[data-shell-sign-in]').first();
    await confirm.or(anonymous).first().waitFor({ state: 'attached' });
    if (await confirm.count()) await confirm.click();
    await anonymous.waitFor({ state: 'attached' });
    await reading.bringToFront();
    const guest = reading.getByRole('link', { name: 'Sign in to save', exact: true });
    await guest.waitFor();
    expect(await privateChoice.count()).toBe(0);
    const [resumed] = await Promise.all([
      reading.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/narrata/' + catalogueId + '/' + next + '/progress' &&
          response.request().method() === 'GET' &&
          response.status() === 200,
        { timeout: 60_000 },
      ),
      (async () => {
        const replacement = await auth.signIn('alice', {
          context: desktop.context(),
          returnTo: '/en/library/continue',
        });
        const fresh = replacement.continueOnPage();
        await fresh.locator('#interactive-reading').getByText('No story saves here.', { exact: true }).waitFor();
        expect(await fresh.locator('#interactive-reading a[href*="' + next + '"]').count()).toBe(0);
        await reading.bringToFront();
      })(),
    ]);
    const replacementReader = (await stack.authPersona('alice')).accountId;
    expect((await resumed.request().headerValue('x-rezics-reader')) === replacementReader).toBe(true);
    expect(await resumed.json()).toMatchObject({ cursor: 0, count: 0 });
    await guest.waitFor({ state: 'detached' });
    await heading(reading, 'The seventeenth coat').waitFor();
    await reading.getByText('Visit 01', { exact: true }).waitFor();
    expect(await privateChoice.count()).toBe(0);
    proof('Both the original tab and a new Library showed only the replacement reader’s progress');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
