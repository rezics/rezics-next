import { slug } from '@rezics/definitions/slug';
import { expect, setDefaultTimeout } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Response } from 'playwright';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';
import { observeWebDocumentModules } from './web-document-modules.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('hosted Book member resume');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  // Drive the shipped browser bundle, not Vite's cold graph of individual source modules.
  stack = await startNativeWebStack({ localShowcaseBoardCreation: true, bundledClient: true });
  // The isolated native stack starts with product exposure closed. Use its real platform
  // commands, leaving the member's own-account and checkpoint authorization unchanged.
  for (const group of ['personal_library', 'reading_progress']) {
    const opened = await stack.kernel(
      `/v1/platform/exposure/${group}:open`,
      { method: 'POST', headers: { 'idempotency-key': JSON.stringify(randomUUID()) } },
      'governor',
    );
    expect(opened.status, `Enable ${group} in the isolated native fixture`).toBe(200);
  }
  auth = await startAuthStack(stack, { traceModules: true });
});
nativeAfterAll(lifecycle, 180_000);

async function openMemberWork(subjectId: string, title: string) {
  const returnTo = `/en/subjects/${subjectId}`;
  const canonicalWork = new URL(`${returnTo}/${slug(title)}`, stack.web);
  const trace = auth.moduleFailureTrace;
  /* Keep the real Auth → ID-only URL → canonical Work redirect chain. Only the final document's
     script loader should contribute to a startup failure report. */
  let documentStatus: number | undefined;
  const runtimeErrors = new Set<string>();
  let detachEvents: (() => void) | undefined;
  try {
    return await auth.signIn('bob', {
      returnTo,
      observePage: async (page) => {
        const observeResponse = (response: Response) => {
          if (
            response.url() === canonicalWork.href &&
            response.request().isNavigationRequest() &&
            response.frame() === page.mainFrame()
          )
            documentStatus = response.status();
        };
        // Browser error messages may contain URLs or credentials. Report only fixed error classes.
        const observeError = (error: Error) => {
          if (page.url() === canonicalWork.href)
            runtimeErrors.add(
              /^(?:TypeError|ReferenceError|SyntaxError|RangeError)$/u.test(error.name) ? error.name : 'other',
            );
        };
        page.on('response', observeResponse);
        page.on('pageerror', observeError);
        detachEvents = () => {
          page.off('response', observeResponse);
          page.off('pageerror', observeError);
        };
        if (trace)
          trace.document = await observeWebDocumentModules(page, canonicalWork, (url) => {
            if (url.origin !== canonicalWork.origin) return 'outside-web';
            if (url.pathname === '/@vite/client') return 'vite-client';
            if (url.pathname === '/@id/__x00__virtual:tanstack-start-dev-client-entry') return 'start-dev-client-entry';
            if (url.pathname.includes('/deps/')) return 'vite-optimized-dependency';
            if (url.pathname.startsWith('/assets/')) return 'built-asset';
            return 'other-web';
          });
      },
    });
  } catch (cause) {
    const document = trace?.document;
    const modules = document?.snapshot();
    const bootstrap = document && (await settledWithin(document.bootstrap(), 500).catch(() => null));
    throw new Error(
      `Hosted Book Work startup: ${JSON.stringify({ documentStatus, runtimeErrors: [...runtimeErrors], modules, bootstrap })}`,
      { cause },
    );
  } finally {
    detachEvents?.();
    if (trace?.document) {
      const document = trace.document;
      delete trace.document;
      await settledWithin(document.close(), 500).catch(() => {});
    }
  }
}

nativeTest(
  'member saves a mid-chapter block and Library Continue restores that block',
  240_000,
  async () => {
    const chapterTitle = 'Control chapter · Beside the harbor steps';
    const paragraphs = Array.from(
      { length: 28 },
      (_, i) =>
        `Ferry stop ${i + 1}. The lantern keeper watched the evening boats cross the harbor. A light in each window marked the way home.`,
    );
    const targetText = paragraphs[14]!;
    const fixture = await createPrepublishedReaderControl(stack, paragraphs.join('\n'));
    const [contents, directPost, checkpoint] = await Promise.all([
      fixture.member.hostedCatalogues({ id: fixture.catalogueId }).children.get({
        query: { kind: 'publication', revisionId: fixture.publicationRevisionId, limit: '20' },
      }),
      fixture.anonymous.posts({ id: fixture.chapter.postId }).get(),
      fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } }),
    ]);
    expect(checkpoint.status, 'The member can read private checkpoint metadata').toBe(200);
    expect(checkpoint.data).toEqual({ state: 'none', subjectId: fixture.subjectId });
    expect(directPost.status, 'The source remains private outside its Book').toBe(404);
    expect(contents.status).toBe(200);
    expect(contents.data?.items).toContainEqual(
      expect.objectContaining({ occurrenceId: fixture.occurrenceId, kind: 'chapter', availability: 'available' }),
    );
    console.info('hosted-book-resume: member can read the exact hosted occurrence without exposing its source Post');

    const journey = await openMemberWork(fixture.subjectId, fixture.subjectTitle);
    const page = journey.continueOnPage();
    page.setDefaultTimeout(25_000);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole('link', { name: 'Read hosted books', exact: true }).click();
    console.info('hosted-book-resume: signed-in Work page mounted and Read opened');
    const chooser = page.locator('[data-slot="hosted-book-catalogues"]');
    await chooser.locator(`[data-book-catalogue="${fixture.catalogueId}"]`).click();
    const reader = page.locator('[data-slot="hosted-book-reader"]');
    const chapter = reader
      .locator(`[data-occurrence="${fixture.occurrenceId}"] a[href*="view=chapter"]`)
      .filter({ hasText: chapterTitle });
    try {
      await chapter.click();
    } catch (error) {
      const root = await fixture.member.hostedCatalogues({ id: fixture.catalogueId }).children.get({
        query: { kind: 'publication', revisionId: fixture.publicationRevisionId, limit: '20' },
      });
      const state = await page.evaluate(() => ({
        path: location.pathname,
        heading: document.querySelector('main h1')?.textContent?.trim(),
        outline: document.querySelector('main [data-slot="book-outline"]') !== null,
        statuses: [...document.querySelectorAll('main [role="status"]')].map((element) => element.textContent?.trim()),
      }));
      throw new Error(
        `Cannot open the published chapter: ${JSON.stringify({ ...state, rootStatus: root.status, rootItems: root.data?.items.map(({ kind, availability }) => ({ kind, availability })) })}`,
        { cause: error },
      );
    }
    const chapterHeading = page.getByRole('heading', { name: chapterTitle, exact: true });
    await chapterHeading.waitFor();
    console.info('hosted-book-resume: member opened exact chapter through the work');
    await page.evaluate(() => history.back());
    await chapter.waitFor();
    await page.evaluate(() => history.forward());
    await chapterHeading.waitFor();
    expect(new URL(page.url()).searchParams.get('occurrence')).toBe(fixture.occurrenceId);
    console.info('hosted-book-resume: browser Back and Forward restored the exact chapter');

    const article = page.locator('article.book-reading-display');
    const target = article.getByText(targetText, { exact: true });
    await target.waitFor({ state: 'attached' });
    const blockId = await target.evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
    if (!blockId) throw new Error('The mid-chapter paragraph did not expose a stable block ID');
    expect(await article.locator('[data-block-id]').first().getAttribute('data-block-id')).not.toBe(blockId);

    const save = page.getByRole('button', { name: 'Save visible block', exact: true });
    try {
      const checkpoint = page.locator('[data-slot="reading-position"]');
      const retry = checkpoint.getByRole('button', { name: 'Retry', exact: true });
      await save.or(retry).first().waitFor();
      await save.and(page.locator(':enabled')).waitFor({ timeout: 5_000 });
    } catch (cause) {
      const [direct] = await Promise.all([
        fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } }),
        stack.syncKernelRequests(),
      ]);
      const browserReads = stack
        .kernelRequests()
        .filter((request) => !request.fixtureRequest && request.url.startsWith('/v1/libraryHostedReading/metadata?'))
        .slice(-4)
        .map(({ responseStatus, access }) => ({
          responseStatus,
          authenticated: access?.authenticated,
          authorized: access?.authorized,
        }));
      const panel = await page.evaluate(() => {
        const section = document.querySelector('[data-slot="reading-position"]');
        return { present: Boolean(section), status: section?.querySelector('[role="status"]')?.textContent?.trim() };
      });
      throw new Error(
        `Hosted Book checkpoint unavailable: ${JSON.stringify({ directStatus: direct.status, directState: direct.data?.state, browserReads, panel })}`,
        { cause },
      );
    }
    await target.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await target.evaluate((node) => {
      const panel = document.querySelector('[data-slot="reading-position"]');
      if (!panel) throw new Error('The chapter has no reading position panel');
      window.scrollBy({
        top: node.getBoundingClientRect().top - panel.getBoundingClientRect().bottom - 12,
        behavior: 'instant',
      });
    });
    // Playwright's normal click can first scroll an offscreen button back to the start.
    // Require that the control is already hit-testable where the reader is.
    expect(
      await save.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }),
    ).toBe(true);
    await save.click();
    await page.getByText('Reading position saved.', { exact: true }).waitFor();
    const saved = await fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } });
    expect(saved.status).toBe(200);
    expect(saved.data).toMatchObject({
      state: 'saved',
      address: {
        occurrenceId: fixture.occurrenceId,
        publicationRevisionId: fixture.publicationRevisionId,
        targetPostId: fixture.chapter.postId,
        targetRevisionId: fixture.chapter.revisionId,
        targetSha256: fixture.chapter.sha256,
        documentPosition: { blockId, offset: 0 },
      },
    });
    console.info('hosted-book-resume: exact mid-chapter block saved and read back');

    // Use another tab in the same signed-in context, not the reader's in-memory state.
    await page.close();
    const resumed = await journey.context.newPage();
    await resumed.setViewportSize({ width: 390, height: 844 });
    resumed.setDefaultTimeout(25_000);
    await resumed.goto(`${stack.web}/en/library/continue`, { waitUntil: 'domcontentloaded' });
    await resumed.locator(`a[href*="occurrence=${fixture.occurrenceId}"]`).filter({ hasText: chapterTitle }).click();
    await resumed.getByRole('heading', { name: chapterTitle, exact: true }).waitFor();
    const url = new URL(resumed.url());
    expect(url.searchParams.get('bodyRevision')).toBe(fixture.chapter.revisionId);
    expect(url.searchParams.get('occurrence')).toBe(fixture.occurrenceId);
    expect(url.href).not.toContain(blockId);
    await resumed.waitForFunction((id) => {
      const block = [...document.querySelectorAll('article.book-reading-display [data-block-id]')].find(
        (node) => node.getAttribute('data-block-id') === id,
      );
      const panel = document.querySelector('[data-slot="reading-position"]');
      if (!block || !panel) return false;
      const top = block.getBoundingClientRect().top;
      const inset = panel.getBoundingClientRect().bottom;
      return window.scrollY > 0 && inset > 0 && top >= inset && top <= inset + 40;
    }, blockId);
    console.info('hosted-book-resume: fresh tab Library Continue restored the exact block');
  },
  lifecycle,
);
