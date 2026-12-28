import { afterAll, setDefaultTimeout } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { expect } from 'playwright/test';
import { m } from '../../src/paraglide/messages.js';
import {
  isKnowledgeJourneyId,
  knowledgeJourneyClick,
  knowledgeJourneyCopy,
  knowledgeJourneyLicence,
  startKnowledgeJourneyFixture,
  type KnowledgeJourneyFixture,
} from './knowledge-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';

setDefaultTimeout(600_000);

const lifecycle = new NativeTestLifecycle('native Knowledge notebook collaboration');
const copy = knowledgeJourneyCopy();
const notebookTitle = 'Shared field notebook';
const documentTitle = 'Notes on the same scene';
const publishedBody = 'The selected scene analysis is public.';
const baseBody = 'These unpublished scene notes are the shared starting point.';
const ownerBody = 'The owner saved the first private change.';
const peerBody = 'The collaborator kept this unsaved draft through the conflict.';
const revokedBody = 'This edit was attempted after access was removed.';
let fixture: KnowledgeJourneyFixture;

nativeBeforeAll(lifecycle, 360_000, async () => {
  fixture = await startKnowledgeJourneyFixture({ collaboration: true });
});
afterAll(async () => {
  await fixture?.close();
}, 240_000);
nativeAfterAll(lifecycle, 240_000);

async function create<T>(path: string, body: object): Promise<T> {
  const response = await fixture.stack.kernel(
    path,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify(body),
    },
    'alice',
  );
  expect(response.status, `POST ${path}`).toBe(201);
  return (await response.json()) as T;
}

nativeTest(
  'an owner shares a private draft with a second account, resolves a native CAS conflict and removes access',
  600_000,
  async () => {
    if (!fixture.collaboration) throw new Error('Knowledge collaboration fixture was not installed');
    const { bobHandle } = fixture.collaboration;
    const { notebookId, structureRevisionId } = await create<{ notebookId: string; structureRevisionId: string }>(
      '/v1/knowledge/notebooks',
      { title: notebookTitle, subjectId: fixture.subject.id },
    );
    const { documentId, revisionId: publishedRevisionId } = await create<{ documentId: string; revisionId: string }>(
      `/v1/knowledge/notebooks/${notebookId}/documents`,
      {
        title: documentTitle,
        language: 'en',
        licence: knowledgeJourneyLicence,
        subjectIds: [fixture.subject.id],
        parentPlacementId: null,
        expectedStructureRevisionId: structureRevisionId,
        body: fromPlainText(publishedBody, 'blocks'),
      },
    );
    expect(isKnowledgeJourneyId(publishedRevisionId)).toBe(true);

    const privateHref = fixture.privateHref(notebookId, documentId);
    const notebookHref = `/en/knowledge/notebooks/${notebookId}`;
    const collaborationPath = `/v1/knowledge/notebooks/${notebookId}/collaboration`;
    const collaboratorDocumentPath = `${collaborationPath}/documents/${documentId}`;
    const ownerHead = () =>
      fixture.requirePrivateDocument('private-save', 'alice', fixture.alice.accountId, notebookId, documentId);

    const owner = await fixture.auth.signIn('alice', { returnTo: privateHref });
    const ownerEditor = owner.continueOnPage();
    ownerEditor.setDefaultTimeout(60_000);
    await fixture.hydrate(ownerEditor);
    await expect(ownerEditor.locator('.ProseMirror')).toHaveText(publishedBody);
    await ownerEditor.getByText(m.knowledge_workspace_tools(), { exact: true }).click();
    await knowledgeJourneyClick(ownerEditor, copy.reviewPublication);
    await knowledgeJourneyClick(ownerEditor, copy.publishExact);
    await fixture.waitStatus(ownerEditor, copy.publicationObserved);
    const published = await fixture.requirePublicDocument('public-read', documentId);
    expect(published).toMatchObject({ revisionId: publishedRevisionId, body: publishedBody });
    await fixture.fillBody(ownerEditor, baseBody);
    await knowledgeJourneyClick(ownerEditor, copy.save);
    await fixture.waitStatus(ownerEditor, copy.readbackConfirmed);
    const base = await ownerHead();
    const baseRevisionId = base.revisionId;
    expect(base.body).toBe(baseBody);
    expect(baseRevisionId).not.toBe(publishedRevisionId);

    const ownerNotebook = await owner.context.newPage();
    ownerNotebook.setDefaultTimeout(60_000);
    await fixture.open(ownerNotebook, notebookHref);
    await knowledgeJourneyClick(ownerNotebook, m.knowledge_collaboration_manage());
    const sharing = ownerNotebook.getByRole('region', { name: m.knowledge_collaboration_manage(), exact: true });
    const review = sharing.getByRole('region', { name: m.knowledge_collaboration_review(), exact: true });
    const selected = sharing.getByRole('heading').filter({ hasText: `@${bobHandle}` });
    await expect(sharing.getByText(m.knowledge_collaboration_empty(), { exact: true })).toBeVisible();
    await sharing.getByLabel(m.knowledge_collaboration_account_handle(), { exact: true }).fill(bobHandle);
    await sharing.getByRole('button', { name: m.realm_bans_target_lookup(), exact: true }).click();
    await expect(selected).toBeVisible();
    await expect(sharing.getByText(m.knowledge_handover_absent(), { exact: true })).toBeVisible();
    await expect(sharing.getByRole('combobox', { name: m.knowledge_collaboration_role(), exact: true })).toHaveText(
      m.knowledge_collaboration_reader(),
    );
    await sharing.getByRole('button', { name: m.knowledge_collaboration_review_invite(), exact: true }).click();
    await review.getByRole('button', { name: m.knowledge_collaboration_confirm_role(), exact: true }).click();
    const member = sharing
      .getByRole('list', { name: m.knowledge_collaboration_role(), exact: true })
      .getByRole('listitem');
    await expect(member).toContainText(m.knowledge_collaboration_reader());

    await owner.context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: new URL(fixture.stack.web).origin,
    });
    await ownerNotebook.bringToFront();
    await sharing.getByRole('button', { name: m.knowledge_collaboration_copy_link(), exact: true }).click();
    await expect(sharing.getByText(m.knowledge_collaboration_link_copied(), { exact: true })).toBeVisible();
    const invitation = await ownerNotebook.evaluate(() => navigator.clipboard.readText());
    expect(invitation).toBe(new URL(notebookHref, fixture.stack.web).href);

    const collaborator = await fixture.auth.signIn('bob', { returnTo: new URL(invitation).pathname });
    const peerEditor = collaborator.continueOnPage();
    peerEditor.setDefaultTimeout(60_000);
    await peerEditor.setViewportSize({ width: 390, height: 844 });
    await fixture.hydrate(peerEditor);
    await expect(peerEditor.getByRole('heading', { name: notebookTitle, exact: true })).toBeVisible();
    await expect(peerEditor.getByText(m.knowledge_collaboration_read_only(), { exact: true })).toBeVisible();
    await peerEditor
      .getByRole('link', { name: `${m.knowledge_navigation_open_document()}: ${documentTitle}`, exact: true })
      .click();
    await expect(peerEditor.getByRole('main').getByText(baseBody, { exact: true })).toBeVisible();
    await expect(peerEditor.getByText(m.knowledge_collaboration_read_only(), { exact: true })).toBeVisible();
    await expect(peerEditor.getByRole('button', { name: copy.save, exact: true })).toHaveCount(0);
    await expect(peerEditor.locator('.ProseMirror')).toHaveCount(0);

    await member.getByRole('button', { name: m.knowledge_collaboration_change_role(), exact: true }).click();
    await review.getByRole('button', { name: m.knowledge_collaboration_confirm_role(), exact: true }).click();
    await expect(member).toContainText(m.knowledge_collaboration_editor());
    await expect(selected).toBeVisible();
    await fixture.open(peerEditor, privateHref);
    await expect(peerEditor.locator('.ProseMirror')).toHaveText(baseBody);
    await expect(ownerEditor.locator('.ProseMirror')).toHaveText(baseBody);
    await fixture.fillBody(peerEditor, peerBody);
    await fixture.fillBody(ownerEditor, ownerBody);
    await knowledgeJourneyClick(ownerEditor, copy.save);
    await expect.poll(async () => (await ownerHead()).body, { timeout: 30_000 }).toBe(ownerBody);
    await fixture.waitStatus(ownerEditor, copy.readbackConfirmed);
    const ownerSaved = await ownerHead();
    expect(ownerSaved.body).toBe(ownerBody);
    expect(ownerSaved.revisionId).not.toBe(baseRevisionId);

    await peerEditor.bringToFront();
    await expect(peerEditor.locator('.ProseMirror')).toHaveText(peerBody);
    await knowledgeJourneyClick(peerEditor, copy.save);
    await expect(peerEditor.getByText(m.knowledge_private_conflict(), { exact: true })).toBeVisible();
    await expect(peerEditor.locator('.ProseMirror')).toHaveText(peerBody);
    expect((await ownerHead()).revisionId).toBe(ownerSaved.revisionId);
    await knowledgeJourneyClick(peerEditor, m.knowledge_private_reread());
    const currentReview = peerEditor.getByRole('region', {
      name: m.knowledge_private_review_current_head(),
      exact: true,
    });
    await expect(currentReview.getByText(ownerBody, { exact: true })).toBeVisible();
    await expect(currentReview.getByText(peerBody, { exact: true })).toBeVisible();
    await peerEditor.getByRole('button', { name: m.knowledge_history_compare_heads(), exact: true }).press('Enter');
    const history = peerEditor.getByRole('dialog', { name: m.knowledge_history_comparison(), exact: true });
    const comparisonHeading = history.getByRole('heading', {
      name: m.knowledge_history_comparison(),
      level: 2,
      exact: true,
    });
    await expect(comparisonHeading).toBeFocused();
    await expect(history.getByText(baseBody, { exact: true })).toBeVisible();
    await expect(history.getByText(ownerBody, { exact: true })).toBeVisible();
    const retained = history.getByRole('region', { name: m.knowledge_private_your_draft(), exact: true });
    await expect(retained.getByText(peerBody, { exact: true })).toBeVisible();
    await history.getByRole('button', { name: m.knowledge_history_return(), exact: true }).click();
    await currentReview.getByRole('button', { name: m.knowledge_private_use_reviewed_head(), exact: true }).click();
    await expect(currentReview).toHaveCount(0);
    await expect(peerEditor.locator('.ProseMirror')).toHaveText(peerBody);
    await knowledgeJourneyClick(peerEditor, copy.save);
    await fixture.waitStatus(peerEditor, copy.readbackConfirmed);
    const peerSaved = await ownerHead();
    expect(peerSaved.body).toBe(peerBody);
    expect(peerSaved.revisionId).not.toBe(ownerSaved.revisionId);

    const kernelRequests = () => fixture.stack.sampleKernelRequests();
    const peerWrites = (await kernelRequests()).filter(
      (request) => !request.fixtureRequest && request.method === 'PATCH' && request.url === collaboratorDocumentPath,
    );
    expect(peerWrites.map(({ responseStatus }) => responseStatus)).toEqual([412, 200]);
    expect(
      peerWrites.map(
        ({ body }) =>
          (JSON.parse(body ?? 'null') as { expectedHeadRevisionId?: string } | null)?.expectedHeadRevisionId,
      ),
    ).toEqual([baseRevisionId, ownerSaved.revisionId]);
    const writeKeys = peerWrites.map(({ idempotencyKey }) => idempotencyKey);
    expect(writeKeys.every(Boolean) && new Set(writeKeys).size === 2).toBe(true);
    const comparisons = (await kernelRequests()).flatMap((request) => {
      const url = new URL(request.url, fixture.stack.kernelOrigin);
      return !request.fixtureRequest &&
        request.method === 'GET' &&
        url.pathname === `${collaboratorDocumentPath}/compare`
        ? [
            {
              status: request.responseStatus,
              left: url.searchParams.get('leftRevisionId'),
              right: url.searchParams.get('rightRevisionId'),
            },
          ]
        : [];
    });
    expect(comparisons).toEqual([{ status: 200, left: baseRevisionId, right: ownerSaved.revisionId }]);

    await member.getByRole('button', { name: m.knowledge_collaboration_revoke(), exact: true }).click();
    await review.getByRole('button', { name: m.knowledge_collaboration_confirm_revoke(), exact: true }).click();
    await expect(sharing.getByText(m.knowledge_handover_absent(), { exact: true })).toBeVisible();
    await expect(selected).toBeVisible();
    await sharing.getByRole('button', { name: m.knowledge_handover_all(), exact: true }).click();
    await expect(sharing.getByText(m.knowledge_collaboration_empty(), { exact: true })).toBeVisible();
    await fixture.fillBody(peerEditor, revokedBody);
    await knowledgeJourneyClick(peerEditor, copy.save);
    await expect(peerEditor.getByText(copy.privateDenied, { exact: true })).toBeVisible();
    await fixture.open(peerEditor, privateHref);
    const reopenedMain = peerEditor.getByRole('main');
    const privateDenial = reopenedMain
      .getByRole('region', { name: m.knowledge_lifecycle_heading(), exact: true })
      .getByRole('alert');
    await expect(privateDenial).toBeVisible();
    await expect(privateDenial).toHaveText(m.knowledge_lifecycle_missing());
    await expect(reopenedMain.locator('.ProseMirror')).toHaveCount(0);
    for (const privateText of [baseBody, ownerBody, peerBody, revokedBody, documentTitle])
      await expect(reopenedMain).not.toContainText(privateText);
    const denied = (await kernelRequests()).filter(
      (request) =>
        !request.fixtureRequest &&
        request.responseStatus === 404 &&
        ((request.url === collaboratorDocumentPath && request.method === 'PATCH') ||
          (request.url === collaborationPath && request.method === 'GET')),
    );
    expect(denied.map(({ method }) => method)).toEqual(expect.arrayContaining(['PATCH', 'GET']));
    expect(denied.every(({ authorization }) => !!authorization)).toBe(true);
    expect(await ownerHead()).toEqual(peerSaved);
    expect(await fixture.requirePublicDocument('public-read', documentId)).toEqual(published);
  },
  lifecycle,
);
