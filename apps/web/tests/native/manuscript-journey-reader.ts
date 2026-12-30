import { expect } from 'bun:test';
import type { Page } from 'playwright';
import type { ManuscriptReceipt } from '../../src/studio/manuscript-contract.ts';
import type { BookShelfBoundaryFixture } from './book-catalogue-journey-fixture.ts';
import { hydrate } from './catalogue-relations-fixture.ts';

type Release = {
  pin: ManuscriptReceipt;
  title: string;
  occurrenceId: string;
  release: string;
  paragraph: string;
  privateText: string[];
};

function checkAddress(url: URL, { pin, occurrenceId, release }: Release) {
  expect(url.pathname).toBe(`/en/books/${pin.catalogueId}/read`);
  expect(url.searchParams.has('bodyPost')).toBe(false);
  for (const [name, value] of Object.entries({
    view: 'chapter',
    release,
    occurrence: occurrenceId,
    bodyDocument: pin.documentId,
    bodyRevision: pin.revisionId,
    bodySha256: pin.sha256,
  })) {
    expect(url.searchParams.getAll(name), name).toEqual([value]);
  }
}

async function checkChapter(page: Page, chapter: Release) {
  await hydrate(page);
  await page.getByRole('heading', { name: chapter.title, exact: true }).waitFor();
  const paragraph = page.locator('article.book-reading-display').getByText(chapter.paragraph, { exact: true });
  await paragraph.waitFor();
  checkAddress(new URL(page.url()), chapter);
  const content = await page.getByRole('main').textContent();
  for (const text of chapter.privateText) expect(content).not.toContain(text);
  return paragraph;
}

export async function checkPublicLink(
  { auth, stack }: BookShelfBoundaryFixture,
  href: string,
  chapter: Release,
  newer: ManuscriptReceipt,
) {
  const context = await auth.newContext('anonymous');
  try {
    const page = await context.newPage();
    const url = new URL(href, stack.web);
    checkAddress(url, chapter);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await checkChapter(page, chapter);

    // A genuine newer digest and revision still have no membership in this release.
    url.searchParams.set('bodyRevision', newer.revisionId);
    url.searchParams.set('bodySha256', newer.sha256);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await hydrate(page);
    await page.locator('[data-slot="hosted-book-visit"]').getByRole('status').waitFor();
    expect(await page.locator('article.book-reading-display').count()).toBe(0);
    const content = await page.getByRole('main').textContent();
    for (const text of [chapter.paragraph, ...chapter.privateText]) expect(content).not.toContain(text);
  } finally {
    await context.close();
  }
}

export async function resumeChapter({ auth, stack, book }: BookShelfBoundaryFixture, chapter: Release) {
  const { pin, release, occurrenceId } = chapter;
  // Subject discovery runs independently of the author's release receipt.
  const deadline = AbortSignal.timeout(60_000);
  for (;;) {
    deadline.throwIfAborted();
    const result = await stack.kernel(`/v1/subjects/${book.id}/hostedCatalogues?limit=20`, { signal: deadline });
    if (result.status === 200) {
      const { items } = (await result.json()) as { items: { catalogueId: string; revisionId: string }[] };
      if (items.some((item) => item.catalogueId === pin.catalogueId && item.revisionId === release)) break;
    } else {
      expect(result.status).toBe(503);
      expect(await result.json()).toMatchObject({ retryable: true });
    }
    await Bun.sleep(500);
  }

  const context = await auth.newContext('bob', { viewport: { width: 390, height: 844 } });
  try {
    const reader = await auth.signIn('bob', { context, returnTo: `/en/books/${book.id}/read?view=catalogues` });
    const page = reader.continueOnPage();
    await page.waitForURL(
      (url) => url.pathname === `/en/books/${pin.catalogueId}/read` && url.searchParams.get('release') === release,
    );
    await page
      .locator(`[data-occurrence="${occurrenceId}"]`)
      .getByRole('link', {
        name: `Read chapter · ${chapter.title}`,
        exact: true,
      })
      .click();
    const paragraph = await checkChapter(page, chapter);
    expect(new URL(page.url()).searchParams.get('subject')).toBe(book.id);
    await page.locator('[data-slot="checkpoint-panel"] > summary').press('Enter');
    const save = page.getByRole('button', { name: 'Save position', exact: true });
    await save.and(page.locator(':enabled')).waitFor();
    // Align a middle paragraph just under the pinned controls before the ordinary pointer click.
    const blockId = await paragraph.evaluate((node) => {
      const panel = document.querySelector('[data-slot="reading-position"]');
      if (!panel) throw new Error('Reading position controls missing');
      node.scrollIntoView({ block: 'center', behavior: 'instant' });
      window.scrollBy({
        top: node.getBoundingClientRect().top - panel.getBoundingClientRect().bottom - 12,
        behavior: 'instant',
      });
      return node.closest('[data-block-id]')?.getAttribute('data-block-id');
    });
    if (!blockId) throw new Error('The selected paragraph has no block identity');
    await save.click();
    await page.getByText('Reading position saved.', { exact: true }).waitFor();
    const saved = await stack.kernel(`/v1/libraryHostedReading/metadata?subjectId=${book.id}`, {}, 'bob');
    expect(saved.status).toBe(200);
    const checkpoint = await saved.json();
    expect(checkpoint).toMatchObject({
      state: 'saved',
      address: {
        catalogueId: pin.catalogueId,
        publicationRevisionId: release,
        occurrenceId,
        targetDocumentId: pin.documentId,
        targetRevisionId: pin.revisionId,
        targetSha256: pin.sha256,
        documentPosition: { blockId, offset: 0 },
      },
    });
    expect(checkpoint).not.toHaveProperty('address.targetPostId');

    await page.close();
    const resumed = await context.newPage();
    await resumed.goto(`${stack.web}/en/library/continue`, { waitUntil: 'domcontentloaded' });
    await resumed.locator(`a[href*="occurrence=${occurrenceId}"]`).filter({ hasText: chapter.title }).click();
    const restored = await checkChapter(resumed, chapter);
    expect(new URL(resumed.url()).searchParams.get('subject')).toBe(book.id);
    expect(resumed.url()).not.toContain(blockId);
    expect(await restored.evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'))).toBe(
      blockId,
    );
    await resumed.waitForFunction((id) => {
      const block = [...document.querySelectorAll('article.book-reading-display [data-block-id]')].find(
        (element) => element.getAttribute('data-block-id') === id,
      );
      const panel = document.querySelector('[data-slot="reading-position"]');
      if (!block || !panel) return false;
      const top = block.getBoundingClientRect().top;
      const inset = panel.getBoundingClientRect().bottom;
      return window.scrollY > 0 && inset > 0 && top >= inset && top <= inset + 40;
    }, blockId);
  } finally {
    await context.close();
  }
}
