import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { choiceBlock, type SavePage } from '@rezics/narrata';
import { expect } from 'bun:test';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import type { ManuscriptReceipt } from '../../src/studio/manuscript-contract.ts';
import type { BookShelfBoundaryFixture } from './book-catalogue-journey-fixture.ts';
import { authorCommand } from './gamebook-pilot.ts';
import { createJourneyPost, nativeKernelClient } from './hosted-book-journey-fixture.ts';

export async function reopenAfterWithdrawal({ stack, auth }: BookShelfBoundaryFixture, catalogueId: string) {
  const client = nativeKernelClient(stack, 'alice');
  const secret = 'The safe passage crosses the western flats at dawn.';
  const { threadId, postId, revisionId, sha256 } = await createJourneyPost(
    client,
    PAGE_GLOBAL_CONTEXT,
    null,
    'Unsent note',
    secret,
  );
  const target = { threadId, postId, revisionId, sha256 };
  const path = '/v1/hostedCatalogues/' + catalogueId;
  const chapter = await hostedOccurrenceId(catalogueId, crypto.randomUUID());
  const letter = await hostedOccurrenceId(catalogueId, crypto.randomUUID());
  const book = await stack.kernel(path + '?kind=structure', {}, 'alice');
  expect(book.status).toBe(200);
  const draft = (await book.json()) as { revisionId: string };
  const post = authorCommand(stack);
  const note = fromPlainText('The envelope is sealed.', 'blocks');
  const option = choiceBlock(
    'envelope',
    {
      choicePointId: 'choice-point:' + 'd'.repeat(32),
      options: [
        { id: 'option:' + 'e'.repeat(32), label: 'Break the seal', outcome: { kind: 'goto', occurrenceId: letter } },
      ],
    },
    'Open the envelope',
  );
  const opening = await post<ManuscriptReceipt>(
    '/v1/manuscripts/' + catalogueId + '/documents',
    {
      title: 'Postbag',
      body: { ...note, doc: { ...note.doc, content: [...note.doc.content!, option] } },
      licence: 'CC0-1.0',
      subjectIds: [],
    },
    201,
  );
  const ready = await post<{ revisionId: string }>(path + ':revise', {
    expectedRevisionId: draft.revisionId,
    placements: [
      { occurrenceId: chapter, parentId: null, position: 0, kind: 'chapter', title: 'Postbag', target: opening },
      { occurrenceId: letter, parentId: null, position: 1, kind: 'chapter', title: 'Tidal instructions', target },
    ],
  });
  const release = await post<{ revisionId: string }>(path + ':publish', {
    expectedPublicationId: null,
    expectedRevisionId: ready.revisionId,
    occurrenceIds: [chapter, letter],
    gamebookEntryId: chapter,
  });
  const url = '/en/books/' + catalogueId + '/play?release=' + release.revisionId;
  const endpoint = '/api/narrata/' + catalogueId + '/' + release.revisionId + '/progress';
  const context = await auth.newContext('bob');
  try {
    const signed = await auth.signIn('bob', { context, returnTo: url, sessionOnly: true });
    const page = signed.continueOnPage();
    const choose = page.getByRole('button', { name: 'Break the seal', exact: true });
    await choose.waitFor();
    let writes = 0;
    page.on('request', (r) => {
      if (r.method() === 'PUT' && new URL(r.url()).pathname === endpoint) writes++;
    });
    // A transient read and a disclosure refusal have different recovery messages. Neither can move the save.
    await page.route(
      (address) => address.pathname.endsWith('/chapter') && address.searchParams.get('occurrence') === letter,
      (route) => route.fulfill({ status: 503, body: '' }),
      { times: 1 },
    );
    await choose.click();
    await page.getByText('Unable to open this step.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Retry last choice', exact: true }).click();
    await page.getByText('That chapter is unavailable. Your place hasn’t changed.', { exact: true }).waitFor();
    expect(writes).toBe(0);
    expect(await page.getByText(secret).count()).toBe(0);

    const scope = { catalogueId, target };
    const key = () => ({ headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } });
    const source = client.posts({ id: postId });
    const permission = await source.$issueRevisionDisclosure.post(scope, key());
    expect(permission.status).toBe(200);
    let committed: SavePage | undefined;
    await page.route(
      (address) => address.pathname === endpoint,
      async (route) => {
        if (route.request().method() !== 'PUT') return route.continue();
        const result = await route.fetch();
        if (result.ok()) committed = (await result.json()) as SavePage;
        await route.abort('failed');
      },
    );
    await choose.click();
    await page.getByRole('button', { name: 'Retry and verify save' }).waitFor();
    expect(committed).toMatchObject({ count: 1, revision: 1, cursor: 1 });
    expect(writes).toBe(1);
    await page.close();

    const back = await context.newPage();
    const read = () =>
      back.waitForResponse(
        (response) => response.request().method() === 'GET' && new URL(response.url()).pathname === endpoint,
      );
    const first = read();
    await back.goto(new URL(url, stack.web).href, { waitUntil: 'domcontentloaded' });
    expect(await (await first).json()).toMatchObject({ count: 1, revision: 1, cursor: 1 });
    await back.getByText(secret, { exact: true }).waitFor();
    const withdrawn = await source.$revokeRevisionDisclosure.post(
      { ...scope, disclosureId: permission.data!.disclosureId },
      key(),
    );
    expect(withdrawn.status).toBe(200);
    const again = read();
    await back.reload({ waitUntil: 'domcontentloaded' });
    expect(await (await again).json()).toMatchObject({ count: 1, revision: 1, cursor: 1 });
    await back.getByRole('heading', { name: 'Chapter unavailable' }).waitFor();
    expect(await back.getByText(secret).count()).toBe(0);
    expect(await back.getByText('Tidal instructions', { exact: true }).count()).toBe(0);
    const rewind = back.waitForResponse(
      (response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === endpoint,
    );
    await back.getByRole('button', { name: 'Start again', exact: true }).click();
    expect(await (await rewind).json()).toMatchObject({ count: 1, revision: 2, cursor: 0 });
    await back.getByRole('heading', { name: 'Postbag' }).waitFor();
    console.info('Gamebook journey Withheld, admitted, reopened an interrupted save and withdrew a Post');
  } finally {
    await context.close();
  }
}
