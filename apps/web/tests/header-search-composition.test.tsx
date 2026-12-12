import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResultRow } from '../src/search/results';
import { RecentPanel } from '../src/search/recent-panel';
import { HeaderSearchView } from '../src/search/header-search/header-search';
import { initialHeaderSearchState } from '../src/search/header-search/state';
import { chromium, type Browser, type Page } from 'playwright';
import { cleanupAll, ownBunProcess, type ProcessCustody } from './support/server-custody.ts';
import { installPageStory } from './support/page-story';
import { m } from '../src/paraglide/messages.js';
import generalSearch from '../src/kernel/recorded/search.json';
import typedSearch from '../src/kernel/recorded/search-typed.json';
import emptySearch from '../src/kernel/recorded/search-empty.json';

let child: ReturnType<typeof Bun.spawn> | undefined;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
let origin: string;
afterAll(async () => {
  await cleanupAll([
    { label: 'Header search browser', run: () => browser?.close(), timeoutMs: 5000 },
    { label: 'Header search Storybook group', run: () => storybookCustody?.close(), timeoutMs: 7000 },
  ]);
});

beforeAll(async () => {
  const port = await new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
  origin = `http://127.0.0.1:${port}`;
  child = Bun.spawn(['bun', 'run', 'storybook', '--ci', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: join(import.meta.dir, '..'),
    detached: true,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const custody = (storybookCustody = ownBunProcess(child, { label: 'Header search Storybook' }));
  const deadline = Date.now() + 150_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Storybook exited with ${child.exitCode}:\n${custody.diagnostics()}`);
    try {
      if ((await fetch(`${origin}/index.json`, { signal: AbortSignal.timeout(5000) })).ok) break;
    } catch {}
    if (Date.now() > deadline) throw new Error(`Storybook did not become ready:\n${custody.diagnostics()}`);
    await Bun.sleep(500);
  }

  browser = await chromium.launch();
}, 180_000);

test('Recent and the native GET field keep phone-sized targets before hydration with either pointer', async () => {
  const markup = renderToStaticMarkup(
    <>
      <HeaderSearchView id="native" locale="en" state={initialHeaderSearchState()} nativeEntry region={null} />
      <RecentPanel
        global={false}
        history={{
          entries: [
            { id: '1', query: 'Kokoro', visitedAt: 1 },
            {
              id: '2',
              query: 'Scoped',
              scope: { id: 'library', kind: 'Library', name: 'Library', searchAction: '/library' },
              visitedAt: 2,
            },
          ],
          persistence: 'local',
          sync: 'local-only',
          remember() {},
          remove() {},
        }}
      />
    </>,
  );
  for (const hasTouch of [false, true]) {
    const page = await browser!.newPage({ viewport: { width: 390, height: 844 }, hasTouch });
    try {
      await page.goto(`${origin}/iframe.html?id=patterns-search-recent--offline&viewMode=story`);
      await page.getByRole('button', { name: 'Kokoro', exact: true }).waitFor();
      // Use the installed stylesheet with static markup, without attaching a client search controller.
      await page.evaluate((html) => {
        const container = document.createElement('div');
        container.id = 'static-search';
        container.innerHTML = html;
        document.body.append(container);
      }, markup);
      const panel = page.locator('#static-search');
      await panel.getByRole('combobox').fill('Kokoro');
      const trigger = panel.locator('button[aria-controls][aria-expanded]');
      expect(await trigger.count()).toBe(1);
      expect(await trigger.isVisible()).toBe(false);
      const plain = panel.getByRole('button', { name: 'Kokoro', exact: true });
      const height = await plain.evaluate((node) => node.getBoundingClientRect().height);
      expect(height).toBeGreaterThanOrEqual(44);
      expect((await panel.getByRole('combobox').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const scoped = panel.getByRole('link', { name: 'Scoped Library' });
      expect(await scoped.evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(56);
      const removals = panel.locator('li button[aria-label]');
      expect(await removals.count()).toBe(2);
      for (const action of await removals.all()) {
        const bounds = await action.boundingBox();
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
        expect(bounds!.width).toBeGreaterThanOrEqual(44);
      }
    } finally {
      await page.close();
    }
  }
}, 120_000);

async function openStory(page: Page, story: string, locale = 'en', theme = 'light') {
  const open = await installPageStory(page);
  await open(
    `${origin}/iframe.html?id=pages-discovery-${story}&viewMode=story&globals=locale:${locale};theme:${theme}`,
  );
}

test('Header search stays centered and forms one coherent surface across desktop and phone', async () => {
  for (const locale of ['en', 'zh-Hans'])
    for (const theme of ['light', 'dark']) {
      const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await openStory(page, 'home--signed-out', locale, theme);
      const owner = page.locator('[data-header-search]');
      const input = owner.locator('input[role="combobox"]');
      await input.waitFor();
      const originalInput = await input.elementHandle();
      expect(await owner.count()).toBe(1);
      expect(await owner.locator('input:not([type="hidden"])').count()).toBe(1);

      // At the compact breakpoint the real AppShell trigger's name must match all of its visible text.
      await page.setViewportSize({ width: 980, height: 560 });
      const compactTrigger = owner.locator('button[aria-keyshortcuts][aria-controls]');
      const compactName = (await compactTrigger.innerText()).replace(/\s+/gu, ' ').trim();
      expect(await compactTrigger.isVisible()).toBe(true);
      expect(await compactTrigger.getAttribute('aria-label')).toBe(compactName);
      expect(await page.getByRole('button', { name: compactName, exact: true }).count()).toBe(1);
      expect(await compactTrigger.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
      const helpId = await compactTrigger.getAttribute('aria-describedby');
      const help = owner.locator('[id$="-keyboard-help"]');
      expect(helpId).toBeTruthy();
      expect(await help.getAttribute('id')).toBe(helpId);
      expect((await help.innerText()).trim().length).toBeGreaterThan(0);

      // Unequal translated control groups must not move the field or intrude into it.
      for (const width of [1280, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const bounds = await owner.evaluate((element) => {
          const field = element.getBoundingClientRect();
          const header = element.closest('[data-shell-header]')!;
          const left = header.querySelector('[data-shell-header-leading]')!.getBoundingClientRect();
          const right = header.querySelector('[data-shell-header-actions]')!.getBoundingClientRect();
          return {
            center: (field.left + field.right) / 2,
            left: field.left,
            right: field.right,
            leftEnd: left.right,
            rightStart: right.left,
          };
        });
        expect(Math.abs(bounds.center - width / 2)).toBeLessThanOrEqual(1);
        expect(bounds.left).toBeGreaterThan(bounds.leftEnd);
        expect(bounds.right).toBeLessThan(bounds.rightStart);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      const header = page.locator('[data-shell-header]');
      const closedHeader = await header.boundingBox();
      const closedField = await input.boundingBox();
      expect((await owner.locator('[data-search-composer]').boundingBox())!.height).toBe(36);
      await input.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(await header.boundingBox()).toEqual(closedHeader);
      expect(await input.boundingBox()).toEqual(closedField);
      const paint = await input.evaluate((element) => {
        const composer = element.closest('[data-search-composer]')!;
        const panel = element.closest('form')!;
        const field = element.parentElement!;
        const background = (node: Element): string => {
          const color = getComputedStyle(node).backgroundColor;
          return color === 'rgba(0, 0, 0, 0)' || color === 'transparent' ? background(node.parentElement!) : color;
        };
        const fieldStyle = getComputedStyle(field);
        return {
          composer: background(composer),
          details: background(composer.querySelector('[data-search-details]')!),
          shadow: getComputedStyle(panel).boxShadow,
          border: getComputedStyle(composer).borderTopWidth,
          formBorder: getComputedStyle(panel).borderTopWidth,
          inputOutline: getComputedStyle(element).outlineStyle,
          fieldOutline: fieldStyle.outlineStyle,
          fieldShadow: fieldStyle.boxShadow,
        };
      });
      expect(paint.composer).toBe(paint.details);
      expect(paint.border).toBe('1px');
      expect(paint.formBorder).toBe('0px');
      expect(paint.shadow).toBe('none');
      expect(paint.inputOutline).toBe('none');
      expect(paint.fieldOutline).toBe('none');
      expect(paint.fieldShadow).toBe('none');

      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 390, height: 844 });
      const trigger = owner.locator('button[aria-keyshortcuts][aria-controls]');
      await trigger.click();
      await owner.getByRole('search').waitFor();
      expect(await owner.getAttribute('role')).toBe('dialog');
      expect(await owner.getAttribute('aria-modal')).toBe('true');
      expect(
        await originalInput!.evaluate(
          (element) => element === document.querySelector('[data-header-search] input[role="combobox"]'),
        ),
      ).toBe(true);
      await input.fill('A retained draft');
      await page.keyboard.press('Shift+Tab');
      const back = owner.locator('[data-search-composer] button').first();
      expect(await back.evaluate((element) => element === document.activeElement)).toBe(true);
      await page.keyboard.press('Tab');
      expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);

      // A reduced visual viewport keeps the composer visible and the remaining panel internally scrollable.
      await page.setViewportSize({ width: 390, height: 360 });
      await page.waitForFunction(() => {
        const panel = document.querySelector('[data-header-search] form')!;
        return (
          panel.getBoundingClientRect().bottom <= window.visualViewport!.height + window.visualViewport!.offsetTop + 1
        );
      });
      expect(
        await input.evaluate((element) => element.getBoundingClientRect().bottom <= window.visualViewport!.height),
      ).toBe(true);
      await back.click();
      await owner.locator('button[aria-keyshortcuts][aria-controls]:focus').waitFor();
      expect(await input.inputValue()).toBe('A retained draft');
      await trigger.click();
      await page.keyboard.press('Escape');
      expect(await owner.getAttribute('aria-modal')).toBeNull();
      expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
      expect(await input.inputValue()).toBe('A retained draft');
      await context.close();
    }
}, 300_000);

test('A reader can enter and leave the existing header search using a discoverable keyboard shortcut', async () => {
  for (const locale of ['en', 'zh-Hans'])
    for (const theme of ['light', 'dark']) {
      const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        await openStory(page, 'home--signed-out', locale, theme);
        await page.locator('[data-header-search]').getByRole('combobox').waitFor();
        await keyboardJourney(page, locale);
      } finally {
        await context.close();
      }
    }
}, 120_000);

test('the signed-in Subject shell trigger has its exact visible accessible name before and after a retained query', async () => {
  const context = await browser!.newContext({ viewport: { width: 980, height: 560 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(
      `${origin}/iframe.html?id=pages-subjects-subject--signed-in&viewMode=story&globals=locale:en;theme:light`,
    );
    await page.locator('html[data-hydrated]').waitFor();
    await page.getByRole('main').getByRole('heading', { level: 1, name: 'The Little Prince' }).waitFor();

    const owner = page.locator('[data-header-search]');
    const trigger = owner.locator('button[aria-keyshortcuts][aria-controls]');
    const input = owner.locator('input[role="combobox"]');
    const help = owner.locator('[id$="-keyboard-help"]');
    await trigger.waitFor({ state: 'visible' });

    const visibleName = (await trigger.innerText()).replace(/\s+/gu, ' ').trim();
    expect(await trigger.getAttribute('aria-label')).toBe(visibleName);
    expect(await page.getByRole('button', { name: visibleName, exact: true }).count()).toBe(1);
    expect(await trigger.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
    const helpId = await help.getAttribute('id');
    expect(helpId).toBeTruthy();
    expect(await trigger.getAttribute('aria-describedby')).toBe(helpId);
    expect((await help.innerText()).trim().length).toBeGreaterThan(0);
    expect(await input.getAttribute('aria-label')).toBe('Search subjects');

    await trigger.click();
    const expandedInput = owner.getByRole('combobox', { name: 'Search subjects' });
    await expandedInput.waitFor({ state: 'visible' });
    expect(await expandedInput.getAttribute('aria-label')).toBe('Search subjects');
    expect(await expandedInput.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
    expect((await expandedInput.getAttribute('aria-describedby'))?.split(/\s+/u)).toContain(helpId);

    await expandedInput.fill('Visible draft');
    await page.keyboard.press('Escape');
    await owner.locator('button[aria-keyshortcuts][aria-controls]:focus').waitFor();
    const queryName = (await trigger.innerText()).replace(/\s+/gu, ' ').trim();
    expect(queryName).toBe('Visible draft Ctrl/⌘ K');
    expect(await trigger.getAttribute('aria-label')).toBe(queryName);
    expect(await page.getByRole('button', { name: queryName, exact: true }).count()).toBe(1);
    expect(await trigger.getAttribute('aria-describedby')).toBe(helpId);
  } finally {
    await context.close();
  }
}, 120_000);

async function keyboardJourney(page: Page, locale: string) {
  const owner = page.locator('[data-header-search]');
  const input = owner.locator('input[role="combobox"]');
  const origin = page.getByRole('main');
  await page.setViewportSize({ width: 1280, height: 900 });
  await origin.focus();

  const ignored = await origin.evaluate((element) => {
    const variants: KeyboardEventInit[] = [
      {},
      { ctrlKey: true, repeat: true },
      { ctrlKey: true, isComposing: true },
      { ctrlKey: true, keyCode: 229 },
      { ctrlKey: true, altKey: true },
      { ctrlKey: true, shiftKey: true },
      { ctrlKey: true, metaKey: true },
    ];
    const results = variants.map((options) => {
      const event = new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true, ...options });
      element.dispatchEvent(event);
      return !event.defaultPrevented && document.activeElement === element;
    });
    const prevented = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
    element.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    element.dispatchEvent(prevented);
    results.push(document.activeElement === element);

    // Unrelated native/custom editors and a focus trap keep their own shortcut and focus.
    for (const kind of ['input', 'textarea', 'select', 'contenteditable', 'textbox', 'menu', 'trap', 'dialog']) {
      const container = document.createElement(kind === 'dialog' ? 'dialog' : 'div');
      const control = document.createElement(['input', 'textarea', 'select'].includes(kind) ? kind : 'button');
      if (kind === 'contenteditable') container.contentEditable = 'true';
      if (kind === 'textbox') container.setAttribute('role', 'textbox');
      if (kind === 'menu') container.setAttribute('role', 'menu');
      if (kind === 'trap') container.setAttribute('data-focus-trap', 'true');
      container.append(control);
      document.body.append(container);
      if (container instanceof HTMLDialogElement) container.showModal();
      control.focus();
      const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
      control.dispatchEvent(event);
      results.push(!event.defaultPrevented && document.activeElement === control);
      if (container instanceof HTMLDialogElement) container.close();
      container.remove();
    }
    element.focus();
    return results;
  });
  expect(ignored.every(Boolean)).toBe(true);
  expect(await owner.getAttribute('data-expanded')).toBe('false');

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await origin.focus();
    await page.keyboard.press(width === 1280 ? 'Control+k' : 'Meta+k');
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'combobox');
    expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);
    expect(await owner.count()).toBe(1);
    expect(await owner.locator('input:not([type="hidden"])').count()).toBe(1);
    expect(await input.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
    expect(await input.getAttribute('aria-describedby')).toContain('keyboard-help');
    expect(await input.getAttribute('title')).toBeTruthy();
    if (width === 390) expect(await owner.getAttribute('aria-modal')).toBe('true');
    await input.fill('Keyboard draft');
    await page.keyboard.press('Control+k'); // Already in this field: keep the initiating focus target.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.id === 'main-content');
    expect(await origin.evaluate((element) => element === document.activeElement)).toBe(true);
    expect(await owner.getAttribute('data-expanded')).toBe('false');
    expect(await input.inputValue()).toBe('Keyboard draft');
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    if (width === 390) {
      const trigger = owner.getByRole('button', { name: 'Keyboard draft Ctrl/⌘ K', exact: true });
      expect(await trigger.isVisible()).toBe(true);
      expect(await trigger.getAttribute('aria-label')).toBe('Keyboard draft Ctrl/⌘ K');
      expect((await trigger.innerText()).replace(/\s+/gu, ' ').trim()).toBe('Keyboard draft Ctrl/⌘ K');
      expect(await trigger.locator('kbd').isVisible()).toBe(true);
      expect(await trigger.locator('kbd').innerText()).toBe('Ctrl/⌘ K');
      expect(await trigger.getAttribute('aria-keyshortcuts')).toBe('Control+k Meta+k');
      expect(await trigger.getAttribute('aria-describedby')).toBe(await input.getAttribute('aria-describedby'));

      const quotedDraft = `Keyboard "draft" & reader's note`;
      await trigger.click();
      await input.fill(quotedDraft);
      await page.keyboard.press('Escape');
      await owner.locator('button[aria-keyshortcuts][aria-controls]:focus').waitFor();
      const quotedName = `${quotedDraft} Ctrl/⌘ K`;
      const quotedTrigger = owner.getByRole('button', { name: quotedName, exact: true });
      expect(await quotedTrigger.getAttribute('aria-label')).toBe(quotedName);
      expect((await quotedTrigger.innerText()).replace(/\s+/gu, ' ').trim()).toBe(quotedName);
    }
  }

  // A removed initiator falls back to the compact trigger, rather than focusing a detached node.
  await page.evaluate(() => {
    const initiator = document.createElement('button');
    document.body.append(initiator);
    initiator.focus();
    initiator.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    initiator.remove();
  });
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'combobox');
  await page.keyboard.press('Escape');
  await owner.locator('button[aria-keyshortcuts][aria-controls]:focus').waitFor();

  // The localized GET fallback and the hydrated overlay submit the same unscoped query.
  await page.keyboard.press('Control+k');
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'combobox');
  const form = owner.getByRole('search');
  expect(await form.getAttribute('action')).toBe(`/${locale}/search`);
  await input.fill(emptySearch.query);
  const submitted = form.evaluate(
    (element) =>
      new Promise<[string, string][]>((resolve) => {
        element.addEventListener(
          'submit',
          () => resolve(Array.from(new FormData(element as HTMLFormElement).entries()) as [string, string][]),
          { once: true },
        );
      }),
  );
  await page.keyboard.press('Enter');
  expect(Object.fromEntries(await submitted)).toEqual({ syntax: 'advanced', q: emptySearch.query });
  await owner
    .locator('[data-search-overlay-results]')
    .getByRole('heading', { name: m.search_no_results({}, { locale: locale as never }) })
    .waitFor();
  expect(await owner.getAttribute('aria-modal')).toBe('true');
  expect(await input.inputValue()).toBe(emptySearch.query);
}

test('the public query exposes each localized title once inside Search for both visitors', async () => {
  for (const story of ['signed-in', 'signed-out']) {
    for (const locale of ['en', 'zh-Hans'] as const) {
      const page = await browser!.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      try {
        await openStory(page, `search--${story}`, locale);
        const results = page.locator('[data-search-overlay-results] [data-search-results]');
        for (const book of generalSearch.subjects) {
          const title = results.getByRole('link', { name: book.labels[locale], exact: true });
          expect(await title.getAttribute('href')).toStartWith(`/${locale}/subjects/${book.id}/`);
        }
        expect(await results.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(390);
      } finally {
        await page.close();
      }
    }
  }
}, 180_000);

test('selected filters return with the Book and stay reachable inside the phone Search dialog', async () => {
  const page = await browser!.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  try {
    // This story opens the Subject, returns with Back, then opens its selected genre.
    await openStory(page, 'search--active-facet');
    const dialog = page.getByRole('dialog', { name: 'Search subjects' });
    const query = dialog.getByRole('combobox', { name: 'Search subjects' });
    const filters = dialog.getByRole('button', { name: 'Filters (2)', exact: true });
    const region = dialog.getByRole('region', { name: 'Filters', exact: true });
    const close = region.getByRole('button', { name: 'Close filters' });
    const book = typedSearch.subjects[0]!;
    const selected = region.getByRole('checkbox', { name: book.facts['schema:genre'][0]!.labels.en });
    expect(await selected.isChecked()).toBe(true);
    expect(await filters.getAttribute('aria-controls')).toBe(await region.getAttribute('id'));
    expect(await filters.getAttribute('aria-expanded')).toBe('true');
    for (const control of [filters, close]) {
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
    }
    await close.tap();
    await region.waitFor({ state: 'hidden' });
    await filters.and(page.locator(':focus')).waitFor();
    expect(await filters.getAttribute('aria-expanded')).toBe('false');
    expect(await query.inputValue()).toBe(typedSearch.query);
    const result = dialog.getByRole('link', { name: book.labels.en, exact: true });
    const button = (await filters.boundingBox())!;
    expect((await query.boundingBox())!.y).toBeLessThan(button.y);
    expect(button.y + button.height).toBeLessThanOrEqual((await result.boundingBox())!.y);
    await filters.press('Enter');
    await region.and(page.locator(':focus')).waitFor();
    expect(await selected.isChecked()).toBe(true);
    await page.keyboard.press('Escape');
    await filters.and(page.locator(':focus')).waitFor();
    expect(await region.count()).toBe(0);
    expect(await result.isVisible()).toBe(true);
  } finally {
    await page.close();
  }
}, 120_000);

test('the passive Book preview activates the title and the genre keeps its own pointer and keyboard target', async () => {
  const book = typedSearch.subjects[0]!;
  const genre = book.facts['schema:genre'][0]!;
  for (const width of [390, 1280]) {
    const page = await browser!.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390 });
    try {
      await openStory(page, width === 390 ? 'search--typed' : 'search--member-book-return');
      const results = page.locator('[data-search-overlay-results] [data-search-results]');
      const title = results.getByRole('link', { name: book.labels.en, exact: true });
      const preview = results.getByText(book.descriptions.en, { exact: true });
      const fact = results.getByRole('link', { name: genre.labels.en, exact: true });
      const primaryHref = await title.getAttribute('href');
      const factHref = await fact.getAttribute('href');
      expect(primaryHref).toStartWith(`/en/subjects/${book.id}/`);
      expect(factHref).toStartWith(`/en/subjects/${genre.id}/`);

      // Observe the actual anchor hit by the browser without navigating away between activations.
      const activations = await results.evaluateHandle((element) => {
        const links: (string | null)[] = [];
        element.addEventListener(
          'click',
          (event) => {
            const link = event.target instanceof Element && event.target.closest('a[href]');
            if (!link) return;
            event.preventDefault();
            links.push(link.getAttribute('href'));
          },
          true,
        );
        return links;
      });
      await preview.scrollIntoViewIfNeeded();
      const box = (await preview.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await title.press('Enter');
      await page.keyboard.press('Tab');
      expect(await fact.evaluate((node) => node === document.activeElement)).toBe(true);
      await page.keyboard.press('Enter');
      if (width === 390) {
        const target = (await fact.boundingBox())!;
        expect(target.height).toBeGreaterThanOrEqual(44);
        expect(target.width).toBeGreaterThanOrEqual(44);
        await fact.tap();
      } else await fact.click();
      expect(await activations.jsonValue()).toEqual([primaryHref, primaryHref, factHref, factHref]);
      expect(await results.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(width);
    } finally {
      await page.close();
    }
  }
}, 180_000);

test('withheld Search covers keep their frame and the reveal control receives hits above the title link', async () => {
  const page = await browser!.newPage({ reducedMotion: 'reduce' });
  try {
    await openStory(page, 'home--signed-out');
    const id = '00000000-0000-4000-8000-000000000813';
    for (const [imageAspect, ratio] of [
      ['portrait', 5 / 7],
      ['landscape', 16 / 9],
      ['square', 1],
    ] as const) {
      const markup = renderToStaticMarkup(
        <ResultRow
          as="div"
          hit={{
            id,
            type: 'schema:Book',
            labels: { en: 'Mira’s Atlas' },
            listPresentation: { imageAspect, keyFacts: [] },
            summary: {
              id,
              type: 'schema:Book',
              cover: {
                media: '00000000-0000-4000-8000-000000000999',
                width: 900,
                height: 1260,
                placeholder: { color: '#465c72', thumbhash: '' },
                variants: [{ format: 'webp', width: 640 }],
                focalPoint: null,
                credit: null,
                withheld: 'suitability',
              },
            },
          }}
          locale="en"
          hitTypes={{}}
          yearProperties={[]}
        />,
      );
      await page.evaluate((html) => {
        const row =
          document.querySelector('#static-result') ?? document.body.appendChild(document.createElement('div'));
        row.id = 'static-result';
        row.innerHTML = html;
      }, markup);
      const row = page.locator('#static-result');
      expect(await row.locator('img, source, a button').count()).toBe(0);
      const reveal = row.getByRole('button', { name: 'Show cover' });
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const frame = (await row.locator('[data-state="withheld"]').boundingBox())!;
        const expected = imageAspect === 'landscape' ? [128, 192] : [72, 96];
        expect(frame.width).toBe(expected[width === 390 ? 0 : 1]!);
        expect(Math.abs(frame.width / frame.height - ratio)).toBeLessThan(0.01);
        await reveal.click({ trial: true });
      }
    }
  } finally {
    await page.close();
  }
}, 120_000);
