import { fromPlainText } from '@rezics/document';
import { advance, choiceBlock, compileChapter, start, type SavePage, type Visit } from '@rezics/narrata';
import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import type { ManuscriptReceipt } from '../../src/studio/manuscript-contract.ts';
import type { BookShelfBoundaryFixture } from './book-catalogue-journey-fixture.ts';
import { authorCommand } from './gamebook-pilot.ts';
import type { NativeWebStack } from './stack.ts';

const turn = 'option:' + 'a'.repeat(32);
const absent = 'option:' + 'e'.repeat(32);
const outward = 'Take the night boat';
const inward = 'Catch the first train';
const network = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8 };
function crossing(destination: string, label: string) {
  const prose = fromPlainText('The water clock in the ticket hall turns over. The watch has changed.', 'blocks');
  const marker = choiceBlock(
    'crossing',
    {
      choicePointId: 'choice-point:' + 'b'.repeat(32),
      options: [
        { id: turn, label, outcome: { kind: 'goto', occurrenceId: destination } },
        { id: 'option:' + 'c'.repeat(32), label: 'Stay at the station', outcome: { kind: 'end' } },
      ],
    },
    'The last connection',
  );
  return { ...prose, doc: { ...prose.doc, content: [...prose.doc.content!, marker] } };
}

type Head = { revisionId: string };
type Preparation = { candidate?: { coverageComplete: boolean } };
type Activation = { state: string; publicationId: string | null };

/** The same two stops, passage bytes and route bracket a growing freely browsable timetable.
 * Native commands own every placement. Keep draft preparation outside the reader measurements. */
async function timetable(stack: NativeWebStack, catalogueId: string) {
  const path = '/v1/hostedCatalogues/' + catalogueId;
  const post = authorCommand(stack);
  const opening = await stack.kernel(path + '?kind=structure', {}, 'alice');
  expect(opening.status).toBe(200);
  let draft = (await opening.json()) as Head;
  const id = () => hostedOccurrenceId(catalogueId, crypto.randomUUID());
  const ids = await Promise.all(Array.from({ length: 1000 }, id));
  const first = ids[0]!;
  const last = ids[999]!;
  const begin = crossing(last, outward);
  const end = crossing(first, inward);
  const save = (title: string, body: ReturnType<typeof fromPlainText>) =>
    post<ManuscriptReceipt>(
      '/v1/manuscripts/' + catalogueId + '/documents',
      { title, body, licence: 'CC0-1.0', subjectIds: [] },
      201,
    );
  const home = await save('North pier', begin);
  const island = await save('South pier', end);
  const other = await save('Timetable', fromPlainText('Consult the tide table before boarding.', 'blocks'));
  const chapter = (occurrenceId: string, position: number) => ({
    occurrenceId,
    parentId: null,
    position,
    kind: 'chapter',
    title: occurrenceId === first ? 'North pier' : occurrenceId === last ? 'South pier' : 'Departure ' + position,
    target: occurrenceId === first ? home : occurrenceId === last ? island : other,
  });
  let current: string | null = null;
  async function publish(size: 16 | 1000) {
    // Root inserts require a fresh occurrence. Keep South pier in both outlines and grow before it.
    const batch = [...ids.slice(0, Math.min(size, 512) - 1), last];
    draft = await post<Head>(path + ':revise', {
      expectedRevisionId: draft.revisionId,
      placements: batch.map(chapter),
    });
    for (let index = batch.length - 1; index < size - 1; index++) {
      const { occurrenceId, title, target } = chapter(ids[index]!, index);
      draft = await post<Head>(path + ':insertDraftPoint', {
        expectedRevisionId: draft.revisionId,
        occurrenceId,
        parentId: null,
        beforeOccurrenceId: last,
        title,
        placement: { kind: 'chapter', target },
      });
    }
    const stageId = await id();
    const stage = path + '/publicationPreparations/' + stageId;
    let progress = await post<Preparation>(
      path + ':prepareRelease',
      {
        stageId,
        expectedPublicationId: current,
        expectedRevisionId: draft.revisionId,
        mode: 'whole',
        gamebookEntryId: first,
      },
      202,
    );
    for (let i = 0; !progress.candidate?.coverageComplete; i++) {
      if (i >= 300) throw new Error('Timetable preparation failed to converge');
      progress = await post<Preparation>(stage + ':advance', { stepId: await id() });
    }
    expect(await post(stage + ':seal', {})).toMatchObject({ candidate: { chapterCount: String(size), sealed: true } });
    let activation = await post<Activation>(stage + ':startActivation', {});
    for (let i = 0; activation.state !== 'ready'; i++) {
      if (i >= 4) throw new Error('Timetable source approval failed to converge');
      activation = await post<Activation>(stage + ':advanceActivation', {});
    }
    const release = await post<Activation>(stage + ':activate', {});
    if (!release.publicationId || release.state !== 'activated') throw new Error('Timetable release unavailable');
    current = release.publicationId;
    return current;
  }
  const programs = [compileChapter(begin), compileChapter(end)];
  const visits: Visit[] = [];
  let stop = start(first);
  for (let i = 0; i < 128; i++) {
    stop = advance(programs[i % 2]!, stop, i, [turn]);
    visits.push(stop);
  }
  return { first, publish, visits };
}

async function charges(page: Page) {
  return page.evaluate(() => {
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const requests = resources.filter((row) => new URL(row.name).pathname.startsWith('/api/narrata/'));
    return {
      documentBytes: navigation.decodedBodySize,
      allTransferred: resources.reduce((n, x) => n + x.transferSize, navigation.transferSize),
      count: requests.length,
      bytes: requests.reduce((n, x) => n + x.decodedBodySize, 0),
      transferred: requests.reduce((n, x) => n + x.transferSize, 0),
      chapters: requests.filter((x) => new URL(x.name).pathname.endsWith('/chapter')).length,
      pages: requests.filter((x) => new URL(x.name).pathname.endsWith('/progress')).length,
    };
  });
}

/** Check the server-side reader too. A small browser payload alone cannot bound a Worker that
 * eagerly fetches the whole outline. Retain counts only, never the observed requests. */
async function kernelReads(stack: NativeWebStack, from: number) {
  const requests = (await stack.sampleKernelRequests())
    .slice(from)
    .filter((r) => !r.fixtureRequest && r.method === 'GET')
    .map((r) => new URL(r.url, 'https://reader.invalid').pathname);
  const book = requests.filter((path) => path.includes('/hostedCatalogues/'));
  return {
    catalogue: book.length,
    outlines: book.filter((path) => path.endsWith('/outline')).length,
    children: book.filter((path) => path.endsWith('/children')).length,
    bodies: book.filter((path) => path.endsWith('/body')).length,
    saves: requests.filter((path) => path.includes('/gamebooks/') && path.includes('/saves/')).length,
  };
}

async function measure(stack: NativeWebStack, page: Page, url: string, size: number, first: string, visits: Visit[]) {
  const ready = (label: string) => page.getByRole('button', { name: label, exact: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', network);
  await page.addInitScript(() => performance.setResourceTimingBufferSize(4096));
  const startRequests = (await stack.sampleKernelRequests()).length;
  const startAt = performance.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await ready(outward).waitFor();
  const firstChoice = Math.round(performance.now() - startAt);
  const opening = await charges(page);
  const opened = await kernelReads(stack, startRequests);
  expect(opened.outlines).toBe(0);
  expect(opened.bodies).toBe(1);
  expect(opened.children).toBeLessThanOrEqual(2);
  expect(opening.chapters).toBe(1);
  expect(opening.bytes).toBeGreaterThan(0);
  const firstSave = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/progress'),
  );
  await ready(outward).click();
  const response = await firstSave;
  expect(response.status()).toBe(200);
  const receipt = (await response.json()) as SavePage;
  expect(receipt).toMatchObject({ cursor: 1, count: 1, revision: 1 });
  const issued = response.request();
  await ready(inward).waitFor();
  const headers = await issued.allHeaders();
  // The browser replays full playable guest routes through its own same-origin transfer endpoint.
  // Keep the browser's session inside this fixture and retain only counts in the receipt.
  const head = await page.evaluate(
    async ({ path, visits, reader, csrf, generation, initialRevision }) => {
      let revision = initialRevision;
      let saved: { cursor: number; count: number; revision: number; generation: number } | undefined;
      for (let n = 0; n < 8; n++) {
        const response = await fetch(path, {
          method: 'PUT',
          headers: { 'content-type': 'application/json', 'x-rezics-reader': reader, 'x-csrf-token': csrf },
          body: JSON.stringify({
            key: crypto.randomUUID(),
            input: {
              generation,
              expectedRevision: revision,
              change: { kind: 'import', trial: { cursor: visits.length, visits } },
            },
          }),
        });
        if (!response.ok) throw new Error('Timed route import failed with ' + response.status);
        const page = (await response.json()) as SavePage;
        revision = page.revision;
        saved = { cursor: page.cursor, count: page.count, revision, generation: page.generation };
      }
      return saved!;
    },
    {
      path: issued.url(),
      visits,
      reader: headers['x-rezics-reader']!,
      csrf: headers['x-csrf-token']!,
      generation: receipt.generation,
      initialRevision: receipt.revision,
    },
  );
  expect(head).toMatchObject({ cursor: 1025, count: 1025, revision: 9 });
  const beforeResumeRequests = (await stack.sampleKernelRequests()).length;
  const beforeResume = performance.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(outward).waitFor();
  const resumeMs = Math.round(performance.now() - beforeResume);
  await page.getByText('Visit 1026', { exact: true }).waitFor();
  const resume = await charges(page);
  const resumed = await kernelReads(stack, beforeResumeRequests);
  expect(resumed.outlines).toBe(0);
  expect(resumed.bodies).toBeLessThanOrEqual(2);
  expect(resumed.saves).toBeLessThanOrEqual(2);
  expect(resume.pages).toBeGreaterThan(0);
  expect(resume.pages).toBeLessThanOrEqual(2);
  expect(resume.chapters).toBeLessThanOrEqual(2);
  const hint = new URL(issued.url());
  hint.pathname = hint.pathname.replace(/progress$/, 'hints');
  hint.searchParams.set('generation', String(head.generation));
  hint.searchParams.set('revision', String(head.revision));
  hint.searchParams.set('keys', 'picked:' + first + '/' + absent);
  const beforeHint = (await stack.sampleKernelRequests()).length;
  const missing = await page.evaluate(
    async ({ url, reader }) => {
      const before = performance.now();
      const response = await fetch(url, { headers: { 'x-rezics-reader': reader } });
      if (!response.ok) throw new Error('Missing clue request failed with ' + response.status);
      const raw = await response.text();
      return {
        chosen: (JSON.parse(raw) as { chosen: string[] }).chosen,
        ms: Math.round(performance.now() - before),
        bytes: new TextEncoder().encode(raw).length,
      };
    },
    { url: hint.href, reader: headers['x-rezics-reader']! },
  );
  expect(missing.chosen).toEqual([]);
  const hintReads = await kernelReads(stack, beforeHint);
  expect(hintReads.saves).toBe(1);
  expect(hintReads.bodies).toBe(0);
  const elapsed: number[] = [];
  for (let i = 0; i < 20; i++) {
    const from = ready(i % 2 ? inward : outward);
    const to = ready(i % 2 ? outward : inward);
    const before = performance.now();
    await from.click();
    await to.waitFor();
    elapsed.push(Math.round(performance.now() - before));
  }
  elapsed.sort((a, b) => a - b);
  await page.getByText('Visit 1046', { exact: true }).waitFor();
  const through = await charges(page);
  const contents = new URL(url);
  contents.pathname = contents.pathname.replace(/play$/, 'read');
  contents.searchParams.set('view', 'contents');
  const beforeRoute = (await stack.sampleKernelRequests()).length;
  await page.goto(contents.href, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-slot="story-route"] [aria-current="step"][aria-label^="Visit 1046 ·"]').waitFor();
  const route = await charges(page);
  const routeReads = await kernelReads(stack, beforeRoute);
  expect(routeReads.outlines).toBe(0);
  expect(routeReads.saves).toBeLessThanOrEqual(2);
  expect(route.pages).toBeGreaterThan(0);
  expect(route.pages).toBeLessThanOrEqual(2);
  expect(route.chapters).toBe(0);
  expect(route.count).toBeLessThanOrEqual(8);
  console.info(
    'Gamebook costs',
    JSON.stringify({
      size,
      network,
      kernel: { opened, resumed, hintReads, routeReads },
      firstChoice,
      opening,
      resumeMs,
      resume,
      missing,
      steps: elapsed.length,
      stepP50: elapsed[9],
      stepP95: elapsed[18],
      stepMax: elapsed[19],
      through,
      route,
    }),
  );
}

export async function compareEditions({ auth, stack }: BookShelfBoundaryFixture, catalogueId: string) {
  const book = await timetable(stack, catalogueId);
  const context = await auth.newContext('bob', {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const signed = await auth.signIn('bob', { context, sessionOnly: true });
    await signed.continueOnPage().close();
    for (const size of [16, 1000] as const) {
      const release = await book.publish(size);
      const page = await context.newPage();
      try {
        const url = new URL('/en/books/' + catalogueId + '/play?release=' + release, stack.web);
        await measure(stack, page, url.href, size, book.first, book.visits);
      } finally {
        await page.close();
      }
    }
  } finally {
    await context.close();
  }
}
