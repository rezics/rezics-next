import { afterAll, setDefaultTimeout } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { normalizeDocument } from '@rezics/document';
import { expect } from 'playwright/test';
import type { Page } from 'playwright';
import {
  knowledgeJourneyLicence,
  startKnowledgeJourneyFixture,
  type KnowledgeJourneyFixture,
} from './knowledge-journey-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';

setDefaultTimeout(600_000);

const lifecycle = new NativeTestLifecycle('native Knowledge portability');
const globalContext = '00000000-0000-8000-8000-000000000000';
const indexHref = '/en/knowledge';
const notebookTitle = 'Portable notebook for a new author';
const documentTitle = 'Draft on the original character';
const nestedTitle = 'Nested observation';
const documentText = 'Private draft content restored to the ordinary editor.';
let fixture: KnowledgeJourneyFixture;

nativeBeforeAll(lifecycle, 360_000, async () => {
  fixture = await startKnowledgeJourneyFixture();
});
afterAll(async () => {
  await fixture?.close();
}, 240_000);
nativeAfterAll(lifecycle, 240_000);

async function command<T>(path: string, body: unknown, persona: string): Promise<T> {
  const response = await fixture.stack.kernel(
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify(body),
    },
    persona,
  );
  expect(response.status, 'POST ' + path).toBe(201);
  return (await response.json()) as T;
}

async function grant(accountId: string, action = 'gate:knowledge_portability') {
  await command(
    '/v1/grants',
    {
      resource: { route: 0, id: globalContext },
      subject: { kind: 'account', id: accountId },
      actions: [action],
      valid: '(,)',
    },
    'governor',
  );
}

function createDocument(
  notebookId: string,
  structureRevisionId: string,
  parentPlacementId: string | null,
  title: string,
  text: string,
) {
  return command<{ documentId: string; placementId: string; revisionId: string; structureRevisionId: string }>(
    '/v1/knowledge/notebooks/' + notebookId + '/documents',
    {
      title,
      language: 'en',
      licence: knowledgeJourneyLicence,
      subjectIds: [fixture.subject.id],
      expectedStructureRevisionId: structureRevisionId,
      parentPlacementId,
      body: normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'blocks',
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', attrs: { id: 'original-block' }, content: [{ type: 'text', text }] }],
        },
      }),
    },
    'alice',
  );
}

async function pickFile(page: Page, button: string, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button, exact: true }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer });
}

nativeTest(
  'an author restores an export and a newly registered account restores the downloaded private backup',
  600_000,
  async () => {
    const { id: subjectId } = await fixture.createCharacterSubject();
    const notebook = await command<{ notebookId: string; structureRevisionId: string }>(
      '/v1/knowledge/notebooks',
      { title: notebookTitle, subjectId },
      'alice',
    );
    const source = await createDocument(
      notebook.notebookId,
      notebook.structureRevisionId,
      null,
      documentTitle,
      documentText,
    );
    await createDocument(
      notebook.notebookId,
      source.structureRevisionId,
      source.placementId,
      nestedTitle,
      'Nested draft.',
    );
    const notebookHref = indexHref + '/notebooks/' + notebook.notebookId;
    const ownNotebookPath = '/v1/accounts/' + fixture.alice.accountId + '/knowledge/notebooks/' + notebook.notebookId;
    const exported = await fixture.stack.kernel(
      ownNotebookPath + '/documents/' + source.documentId + '/export?revisionId=' + source.revisionId,
      {},
      'alice',
    );
    expect(exported.status).toBe(200);
    const documentFile = Buffer.from(await exported.arrayBuffer());
    await grant(fixture.alice.accountId, 'gate:any');
    const wildcard = await fixture.stack.kernel(ownNotebookPath + '/backup', {}, 'alice');
    expect(wildcard.status).toBe(403);
    expect(await wildcard.json()).toMatchObject({ code: 'platform_closed' });
    await grant(fixture.alice.accountId);

    const author = await fixture.auth.signIn('alice', { returnTo: notebookHref });
    const authorPage = author.continueOnPage();
    await fixture.hydrate(authorPage);
    await authorPage.getByText('Manage notebook', { exact: true }).click();
    const downloadEvent = authorPage.waitForEvent('download', { timeout: 60_000 });
    await authorPage.getByRole('button', { name: 'Download notebook backup', exact: true }).click();
    const downloadedPath = await (await downloadEvent).path();
    if (!downloadedPath) throw new Error('Notebook backup did not create a browser download');
    const backupFile = await readFile(downloadedPath);

    await authorPage.getByText('Restore a document', { exact: true }).click();
    await pickFile(authorPage, 'Choose a document export', 'authoring.json', documentFile);
    await expect(authorPage.getByText('Document preview', { exact: true })).toBeVisible();
    await expect(authorPage.getByText(documentText, { exact: true })).toBeVisible();
    const documentRestore = '/v1/knowledge/notebooks/' + notebook.notebookId + '/documents:restoreFromExport';
    await fixture.stack.injectKernelFailureOnce({
      method: 'POST',
      path: documentRestore,
      status: 503,
      body: JSON.stringify({ code: 'overloaded', title: 'Overloaded', status: 503 }),
    });
    await authorPage.getByRole('button', { name: 'Restore private document', exact: true }).click();
    await authorPage.getByRole('button', { name: 'Retry the same restore', exact: true }).click();
    const edit = authorPage.getByRole('link', { name: 'Open restored document in editor', exact: true });
    await expect(edit).toBeVisible();
    const editorHref = await edit.getAttribute('href');
    expect(editorHref).not.toContain(source.documentId);
    await edit.click();
    await expect(authorPage.locator('.ProseMirror')).toContainText(documentText);
    await fixture.stack.syncKernelRequests();
    const attempted = fixture.stack
      .kernelRequests()
      .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === documentRestore);
    expect(attempted.map((request) => request.responseStatus)).toEqual([503, 201]);
    expect(attempted[0]?.idempotencyKey).toBeTruthy();
    expect(attempted[1]?.idempotencyKey).toBe(attempted[0]?.idempotencyKey);

    const newcomer = await fixture.auth.signUp('newcomer', { returnTo: indexHref });
    const newcomerPage = newcomer.continueOnPage();
    await fixture.hydrate(newcomerPage);
    await expect(newcomerPage.getByText('Restore a notebook backup', { exact: true })).toHaveCount(0);
    await grant(newcomer.registration.accountId);
    await fixture.open(newcomerPage, indexHref);
    await newcomerPage.getByText('Restore a notebook backup', { exact: true }).click();
    await pickFile(newcomerPage, 'Choose a notebook backup', 'notebook.json', backupFile);
    await expect(newcomerPage.getByText('Notebook backup preview', { exact: true })).toBeVisible();
    await expect(newcomerPage.getByText(notebookTitle, { exact: true })).toBeVisible();
    await newcomerPage.getByRole('button', { name: 'Restore private notebook', exact: true }).click();
    const restored = newcomerPage.getByRole('link', { name: 'Open restored notebook', exact: true });
    await expect(restored).toBeVisible();
    const restoredHref = await restored.getAttribute('href');
    expect(restoredHref).not.toContain(notebook.notebookId);
    await restored.click();
    await expect(newcomerPage.getByText(documentTitle, { exact: true })).toBeVisible();
  },
);
