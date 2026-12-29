import { afterAll, setDefaultTimeout } from 'bun:test';
import { documentText, parseDocument } from '@rezics/document';
import type { Locator } from 'playwright';
import { expect } from 'playwright/test';
import { knowledgeExactHref } from '../../src/knowledge/public-read';
import { referenceCopy } from '../../src/knowledge/reference-copy';
import { projectLabels, syncedLabels } from '../../src/knowledge/research/project-labels';
import { workingLabels } from '../../src/knowledge/research/working-labels';
import { m } from '../../src/paraglide/messages.js';
import {
  knowledgeJourneyClick,
  knowledgeJourneyCopy,
  startKnowledgeJourneyFixture,
  type KnowledgeJourneyFixture,
} from './knowledge-journey-fixture.ts';
import { exact, mathApi, mathDocument, snapshot, uses } from './knowledge-math-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';

setDefaultTimeout(600_000);
const lifecycle = new NativeTestLifecycle('native Knowledge mathematical learning');
const workbench = knowledgeJourneyCopy();
const reader = referenceCopy('en');
let fixture: KnowledgeJourneyFixture;

nativeBeforeAll(lifecycle, 360_000, async () => {
  fixture = await startKnowledgeJourneyFixture();
});
afterAll(async () => {
  await fixture?.close();
}, 240_000);
nativeAfterAll(lifecycle, 240_000);

async function keyboardOpen(reference: Locator, passage: string) {
  const link = reference.getByRole('link', { name: m.catalogue_context_new_tab() });
  await link.focus();
  await expect(link).toBeFocused();
  const [target] = await Promise.all([link.page().context().waitForEvent('page'), link.press('Enter')]);
  await fixture.hydrate(target);
  await expect(target.getByRole('main').getByText(passage)).toBeVisible();
  return target;
}

async function expectUnavailable(reference: Locator) {
  await expect(reference.getByText(m.knowledge_history_reference_unavailable(), { exact: true })).toBeVisible();
  await expect(reference.getByRole('link')).toHaveCount(0);
  await expect(reference.getByRole('button', { name: reader.inspect })).toHaveCount(0);
  await expect(reference.getByRole('button', { name: m.knowledge_retry() })).toBeVisible();
}

nativeTest(
  'two mathematical solutions retain their own exact steps through revision, reuse and withdrawal',
  600_000,
  async () => {
    const api = mathApi(fixture);
    const { alice, bob } = fixture;
    const subjectId = await api.subject('Convergence and boundedness');
    const ownerTitle = 'Private convergence research';
    const noteTitle = 'Private misunderstanding of the tail estimate';
    const originalAssumption = String.raw`Assume \varepsilon>0 and x_n\to L in \mathbb{R}. Eventually |x_n-L|<\varepsilon.`;
    const changedAssumption = String.raw`Assume \varepsilon=1 and x_n\to L in \mathbb{R}. The tail is bounded by |L|+1.`;
    const definitionText = String.raw`Bounded means that there exists M such that |x_n|\le M for all n.`;
    const firstStep = 'Bound the tail using convergence, then take a maximum over the finite prefix.';
    const secondStep = 'Split the prefix and tail and use the definition directly to give a single bound.';

    // Native setup uses ordinary Semantic and Content commands for five separate documents.
    const notebook = await api.notebook('alice', subjectId, ownerTitle);
    const problem = await api.create(
      'alice',
      notebook,
      mathDocument('Problem', 'problem', 'Show that every convergent real sequence is bounded.'),
    );
    const definition = await api.create(
      'alice',
      notebook,
      mathDocument('Bounded sequence', 'definition', definitionText),
    );
    const definitionPublication = await api.select(definition, null);
    const definitionV1 = await api.publicRead('anonymous', definition.documentId, definition.revisionId);
    const definitionCitation = exact(definitionV1, 'definition');
    const theoremUses = uses('theorem-uses-definition', 'assumptions', definitionCitation);
    const theorem = await api.create(
      'alice',
      notebook,
      mathDocument('Convergent sequences', 'assumptions', originalAssumption, theoremUses),
    );
    const theoremPublication = await api.select(theorem, null);
    const theoremV1 = await api.publicRead('anonymous', theorem.documentId, theorem.revisionId);
    const theoremCitation = exact(theoremV1, 'assumptions');
    const firstUses = uses('tail-uses-theorem', 'tail-step', theoremCitation);
    const secondUses = uses('maximum-uses-definition', 'maximum-step', definitionCitation);
    const first = await api.create(
      'alice',
      notebook,
      mathDocument('Solution by convergence', 'tail-step', firstStep, firstUses),
    );
    const second = await api.create(
      'alice',
      notebook,
      mathDocument('Solution by a common bound', 'maximum-step', secondStep, secondUses),
    );
    await api.select(problem, null);
    await api.select(first, null);
    await api.select(second, null);

    const firstV1 = await api.publicRead('anonymous', first.documentId, first.revisionId);
    const secondV1 = await api.publicRead('bob', second.documentId, second.revisionId);
    expect((await api.publicRead('bob', problem.documentId)).references).toEqual([]);
    expect(firstV1.references).toEqual([firstUses]);
    expect(secondV1.references).toEqual([secondUses]);
    expect(theoremV1.references).toEqual([theoremUses]);

    // Each viewer gets only their own attached notebooks alongside the same public source.
    const bobNotebook = await api.notebook('bob', subjectId, 'Private learner notebook');
    const note = await api.create(
      'bob',
      bobNotebook,
      mathDocument(noteTitle, 'learner-step', 'Why can the tail use the same bound?'),
    );
    const ownedNote = await api.privateRead('bob', bob.accountId, bobNotebook, note);
    expect(ownedNote.cache).toContain('no-store');
    expect(ownedNote.value.document.references).toEqual([]);
    expect((await api.attached('bob', bob.accountId, subjectId)).value).toMatchObject({
      notebooks: [{ notebookId: bobNotebook.notebookId }],
      next: null,
    });
    expect((await api.attached('alice', alice.accountId, subjectId)).value).toMatchObject({
      notebooks: [{ notebookId: notebook.notebookId }],
      next: null,
    });
    for (const persona of ['alice', 'moderator', 'anonymous'] as const) {
      const denial = await api.privateRead(
        persona,
        bob.accountId,
        bobNotebook,
        note,
        persona === 'anonymous' ? [401, 403, 404] : 404,
      );
      expect(denial.raw).not.toContain(noteTitle);
    }
    for (const persona of ['alice', 'bob', 'moderator', 'anonymous'] as const) {
      expect((await api.unavailable(persona, note, true)).raw).not.toContain(noteTitle);
      const publicRow = await api.publicRead(persona, first.documentId, first.revisionId);
      expect(publicRow).toEqual(firstV1);
      for (const secret of [noteTitle, bobNotebook.notebookId, note.documentId, ownerTitle, notebook.notebookId]) {
        expect(JSON.stringify(publicRow)).not.toContain(secret);
      }
      const publicExport = await api.export(persona, first);
      expect(publicExport.cache).toContain('no-store');
      expect(publicExport.value.references).toEqual([firstUses]);
      expect(publicExport.raw).not.toContain(noteTitle);
      expect(publicExport.raw).not.toContain(bobNotebook.notebookId);
    }

    const firstHref = knowledgeExactHref('en', first.documentId, first.revisionId, exact(firstV1, 'tail-step'));
    for (const persona of ['anonymous', 'bob'] as const) {
      const response = await fixture.stack.request(firstHref, persona);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(html).toContain(firstStep);
      expect(html).not.toContain(noteTitle);
      expect(html).not.toContain(bobNotebook.notebookId);
    }

    const signedIn = await fixture.auth.signIn('bob');
    const page = await signedIn.context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    page.setDefaultTimeout(60_000);
    const main = page.getByRole('main');

    // A visit reads one public source. The preview is deliberate and does not mount the theorem's outbound controls.
    const firstReference = main.locator('[data-reference-id="tail-uses-theorem"]');
    const theoremReference = main.locator('[data-reference-id="theorem-uses-definition"]');
    const publicReadPaths = () =>
      fixture.stack.kernelRequests().flatMap((record) => {
        const url = new URL(record.url, fixture.stack.kernelOrigin);
        return !record.fixtureRequest && record.method === 'GET' && url.pathname.startsWith('/v1/knowledge/documents/')
          ? [url.pathname + url.search]
          : [];
      });
    await fixture.stack.refreshKernelRequests();
    const openStart = publicReadPaths().length;
    await fixture.open(page, firstHref);
    await expect(main.getByText(firstStep)).toBeInViewport();
    await expect(main).not.toContainText(noteTitle);
    await fixture.stack.refreshKernelRequests();
    const firstReads = publicReadPaths().slice(openStart);
    expect([...new Set(firstReads)]).toEqual([
      `/v1/knowledge/documents/${first.documentId}?revisionId=${first.revisionId}`,
    ]);

    const inspect = firstReference.getByRole('button', { name: reader.inspect, exact: true });
    await inspect.focus();
    await inspect.press('Enter');
    await expect(main.getByText(originalAssumption, { exact: true })).toBeVisible();
    await expect(theoremReference).toHaveCount(0);
    await expect(main).not.toContainText(definitionText);
    await fixture.stack.refreshKernelRequests();
    expect([...new Set(publicReadPaths().slice(openStart + firstReads.length))]).toEqual([
      `/v1/knowledge/documents/${theorem.documentId}?revisionId=${theorem.revisionId}`,
    ]);
    await main.getByRole('button', { name: reader.close, exact: true }).press('Enter');
    const proof = await keyboardOpen(firstReference, originalAssumption);
    const cited = await keyboardOpen(proof.locator('[data-reference-id="theorem-uses-definition"]'), definitionText);
    await cited.close();
    await expect(proof.getByRole('main').getByText(originalAssumption)).toBeVisible();
    await proof.close();
    await expect(page).toHaveURL(new URL(firstHref, fixture.stack.web).href);
    await firstReference.getByRole('button', { name: m.knowledge_reference_return_passage() }).press('Enter');
    await expect(main.getByText(firstStep)).toBeInViewport();
    const secondHref = knowledgeExactHref('en', second.documentId, second.revisionId, exact(secondV1, 'maximum-step'));
    await fixture.open(page, secondHref);
    await expect(main.getByText(secondStep)).toBeVisible();
    await expect(firstReference).toHaveCount(0);
    const other = await keyboardOpen(main.locator('[data-reference-id="maximum-uses-definition"]'), definitionText);
    await other.close();

    // Reuse the same theorem revision from a separate account's Workbench, then read back the saved manifest.
    await fixture.open(page, fixture.privateHref(bobNotebook.notebookId, note.documentId));
    await expect(page.getByLabel(workbench.documentTitle, { exact: true })).toHaveValue(noteTitle);
    await expect(page.locator('.ProseMirror')).toContainText('Why can the tail use the same bound?');
    await main.getByRole('button', { name: reader.add, exact: true }).press('Enter');
    const entry = main.getByRole('group', { name: reader.edit, exact: true });
    async function choose(field: string, option: string) {
      await entry.getByRole('combobox', { name: field, exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    }
    await expect(entry.getByRole('combobox', { name: reader.kind })).toContainText(reader.exact);
    await choose(reader.role, reader.roles.uses);
    await choose(m.knowledge_reference_attachHere(), '1. Why can the tail use the same bound?');
    await entry
      .getByLabel(reader.paste, { exact: true })
      .fill(knowledgeExactHref('en', theorem.documentId, theorem.revisionId, theoremCitation));
    await entry.getByRole('button', { name: reader.pasteFill }).click();
    await expect(entry.getByText(reader.pasteReview)).toBeVisible();
    await entry.getByLabel(reader.label, { exact: true }).fill('Use the original tail assumption');
    await entry.getByRole('button', { name: reader.apply, exact: true }).press('Enter');
    await page.getByRole('button', { name: workbench.save, exact: true }).press('Enter');
    await fixture.waitStatus(page, workbench.readbackConfirmed);
    const savedNote = (await api.privateRead('bob', bob.accountId, bobNotebook, note)).value.document;
    expect(savedNote.revisionId).not.toBe(note.revisionId);
    expect(savedNote.references).toMatchObject([
      { role: 'uses', sourceBlockId: 'learner-step', target: theoremCitation },
    ]);
    const noteUses = savedNote.references[0]!;
    expect((await api.publicRead('anonymous', first.documentId, first.revisionId)).references).toEqual([firstUses]);
    await api.unavailable('anonymous', savedNote, true);

    // A private intermediate head stays concealed. Live selection advances independently of both exact uses.
    const draft = await api.revise(
      theorem,
      mathDocument('Private assumption draft', 'assumptions', 'Consider a counterexample first.'),
    );
    expect((await api.publicRead('bob', theorem.documentId)).revisionId).toBe(theorem.revisionId);
    await api.unavailable('bob', draft, true);
    const theoremLive = await api.revise(
      draft,
      mathDocument(
        'Convergence with a unit tail bound',
        'assumptions',
        changedAssumption,
        uses('current-theorem-uses-definition', 'assumptions', { kind: 'document', documentId: definition.documentId }),
      ),
    );
    const currentPublication = await api.select(theoremLive, theoremPublication);
    expect(currentPublication).not.toBe(theoremPublication);
    expect(await api.publicRead('bob', theorem.documentId)).toMatchObject({
      revisionId: theoremLive.revisionId,
      publicationId: currentPublication,
    });
    expect((await api.publicRead('bob', first.documentId, first.revisionId)).references).toEqual([firstUses]);
    expect((await api.privateRead('bob', bob.accountId, bobNotebook, note)).value.document.references).toEqual([
      noteUses,
    ]);
    const exported = (await api.export('anonymous', theorem)).value;
    expect(exported.selection).toMatchObject({ revisionId: theorem.revisionId, sourceSha256: theoremCitation.sha256 });
    expect(documentText(parseDocument(exported.snapshot))).toContain(originalAssumption);
    expect(documentText(snapshot(theoremV1))).toContain(originalAssumption);

    await fixture.open(page, firstHref);
    const pinned = await keyboardOpen(firstReference, originalAssumption);
    await expect(pinned.getByRole('main')).not.toContainText(changedAssumption);
    await pinned.getByRole('link', { name: m.knowledge_current_open(), exact: true }).press('Enter');
    await expect(pinned.getByRole('main').getByText(changedAssumption)).toBeVisible();

    // Follow an actual two-document live cycle. Each full visit still displays only one selected source.
    const definitionLive = await api.revise(
      definition,
      mathDocument(
        'Bounded sequence with an application',
        'definition',
        definitionText,
        uses('definition-uses-current-theorem', 'definition', { kind: 'document', documentId: theorem.documentId }),
      ),
    );
    await api.select(definitionLive, definitionPublication);
    const live = await keyboardOpen(
      pinned.locator('[data-reference-id="current-theorem-uses-definition"]'),
      definitionText,
    );
    await expect(live.getByRole('main')).not.toContainText(changedAssumption);
    const cycle = await keyboardOpen(
      live.locator('[data-reference-id="definition-uses-current-theorem"]'),
      changedAssumption,
    );
    await cycle.close();
    await live.close();
    await pinned.close();

    // Native source withdrawal takes effect on direct reads, exports and managed targets independently of discovery.
    expect(await api.select(theoremLive, currentPublication, null)).toBeNull();
    const ownerHead = (await api.privateRead('alice', alice.accountId, notebook, theoremLive)).value.document;
    expect(ownerHead.revisionId).toBe(theoremLive.revisionId);
    expect(documentText(snapshot(ownerHead))).toContain(changedAssumption);
    for (const persona of ['bob', 'moderator', 'anonymous'] as const) {
      await api.unavailable(persona, theorem, true);
      await api.unavailable(persona, theoremLive, false);
      await api.unavailable(persona, theorem, true, true);
      const projected = await api.publicRead(persona, first.documentId, first.revisionId);
      expect(projected.references).toEqual([{ ...firstUses, target: null }]);
      expect(documentText(snapshot(projected))).toContain(firstStep);
      const result = await api.export(persona, first);
      expect(result.value.references).toEqual([{ ...firstUses, target: null }]);
      for (const secret of [
        theorem.documentId,
        theorem.revisionId,
        theoremCitation.sha256,
        'assumptions',
        originalAssumption,
      ]) {
        expect(JSON.stringify(projected)).not.toContain(secret);
        expect(result.raw).not.toContain(secret);
      }
    }
    await fixture.open(page, firstHref);
    await expectUnavailable(firstReference);
    await expect(main.getByText(firstStep)).toBeVisible();
    expect((await api.publicRead('bob', second.documentId, second.revisionId)).references).toEqual([secondUses]);
    expect((await api.privateRead('bob', bob.accountId, bobNotebook, note)).value.document.references).toEqual([
      noteUses,
    ]);

    const reopened = await api.select(theoremLive, null);
    expect(reopened).toBeTruthy();
    expect(reopened).not.toBe(currentPublication);
    expect((await api.publicRead('bob', theorem.documentId)).revisionId).toBe(theoremLive.revisionId);
    await api.unavailable('bob', theorem, true);
    expect((await api.publicRead('bob', first.documentId, first.revisionId)).references).toEqual([
      { ...firstUses, target: null },
    ]);
  },
  lifecycle,
);

nativeTest(
  'a reopened Research project cites the original passage in a published note through source withdrawal',
  600_000,
  async () => {
    const api = mathApi(fixture);
    const { bob, subject } = fixture;
    const notebook = await api.notebook('alice', subject.id, 'Working proofs');
    const title = 'A test for convergence';
    const passage = 'Every bounded real sequence converges.';
    const correction = 'Every bounded monotone real sequence converges.';
    // An undisclosed reference makes the public body digest differ from the digest a citation must keep.
    const hidden = await api.create('alice', notebook, mathDocument('Scratch work', 'example', 'Try a constant.'));
    const original = await api.create(
      'alice',
      notebook,
      mathDocument(
        title,
        'step',
        passage,
        uses('example', 'step', { kind: 'document', documentId: hidden.documentId }),
      ),
    );
    const publication = await api.select(original, null);
    const reading = await api.publicRead('anonymous', original.documentId, original.revisionId);
    expect(reading.sha256).not.toBe(reading.sourceSha256);
    const pin = exact(reading, 'step');
    const href = knowledgeExactHref('en', original.documentId, original.revisionId, {
      ...pin,
      publicationId: reading.publicationId,
    });

    const { context } = await fixture.auth.signIn('bob');
    const first = await context.newPage();
    await fixture.open(first, href);
    await first.getByRole('link', { name: m.research_compare(), exact: true }).click();
    const claim = 'Does boundedness guarantee convergence?';
    const comment = 'The sequence (-1)^n has two limit points.';
    const conclusion = 'We need another hypothesis.';
    await first.getByRole('textbox', { name: m.research_claim() }).fill(claim);
    await knowledgeJourneyClick(first, m.research_unclear());
    await first.getByLabel(m.research_comment(), { exact: true }).fill(comment);
    await first.getByLabel(m.research_conclusion(), { exact: true }).fill(conclusion);
    const project = 'Private counterexample search';
    const shelf = syncedLabels.en.projects;
    const labels = projectLabels.en;
    await knowledgeJourneyClick(first, shelf);
    const dialog = first.getByRole('dialog', { name: shelf });
    const keep = dialog.getByRole('button', { name: labels.keep, exact: true });
    await keep.click();
    await dialog.getByLabel(labels.name, { exact: true }).fill(project);
    await keep.click();
    await expect(first.getByText(labels.saved, { exact: true })).toBeVisible();
    await first.close();

    async function reopen() {
      const page = await context.newPage();
      await fixture.open(page, '/en/knowledge/research');
      await knowledgeJourneyClick(page, shelf);
      const projects = page.getByRole('dialog', { name: shelf });
      await projects.getByRole('button').filter({ hasText: project }).filter({ hasText: labels.open }).click();
      const source = page.locator('[data-source="1"]');
      await expect(source.getByRole('textbox', { name: m.research_comment(), exact: true })).toHaveValue(comment);
      return { page, source };
    }

    const updated = await api.revise(original, mathDocument(title, 'step', correction));
    const current = await api.select(updated, publication);
    const { page, source } = await reopen();
    await expect(source.getByRole('heading').getByRole('link')).toHaveAttribute('href', href);
    await expect(source).toContainText(passage);
    await expect(source).toContainText(`${workingLabels.en.previous} · ${m.research_unclear()}`);
    await expect(source.getByRole('button', { name: m.research_unclear() })).toHaveAttribute('aria-pressed', 'false');
    await knowledgeJourneyClick(page, m.research_challenges());
    await expect(page.getByText(labels.saved, { exact: true })).toBeVisible();
    await knowledgeJourneyClick(page, m.research_review());
    await expect(page.getByText(m.research_list_empty(), { exact: true })).toBeVisible();
    await knowledgeJourneyClick(page, m.research_continue());
    await expect(page.getByLabel(workbench.documentTitle, { exact: true })).toHaveValue(claim);
    await expect(page.locator('.ProseMirror')).toContainText(comment);
    const destination = 'My counterexamples';
    await fixture.fillTitle(page, workbench.notebookTitle, destination);
    await knowledgeJourneyClick(page, workbench.createNotebook);
    await knowledgeJourneyClick(page, m.knowledge_memo_insert_location());
    await knowledgeJourneyClick(page, m.knowledge_memo_save());
    await fixture.waitStatus(page, m.knowledge_memo_insert_saved());

    const owned = await fixture.readOwnedNotebooks('private-save', 'bob', bob.accountId);
    const book = owned.find((row) => row.title === destination);
    if (!book) throw new Error('The chosen notebook was missing after saving the note');
    const { placements } = await fixture.readOutline('private-save', 'bob', bob.accountId, book.notebookId);
    expect(placements.map((row) => row.title)).toEqual([claim]);
    const { documentId } = placements[0]!;
    const note = await fixture.requirePrivateDocument(
      'private-save',
      'bob',
      bob.accountId,
      book.notebookId,
      documentId,
    );
    expect(note.publicationId).toBeNull();
    for (const text of [project, title, passage, correction]) expect(note.body).not.toContain(text);
    await api.unavailable('anonymous', note, true);
    await fixture.open(page, fixture.privateHref(book.notebookId, documentId));
    await expect(page.getByText(workbench.currentHead)).toBeVisible();
    await page.getByText(m.knowledge_workspace_tools(), { exact: true }).click();
    await knowledgeJourneyClick(page, workbench.reviewPublication);
    const review = page.getByRole('region', { name: workbench.reviewPublication, exact: true });
    await expect(review).toContainText(comment);
    await knowledgeJourneyClick(page, workbench.publishExact);
    await fixture.waitStatus(page, workbench.publicationObserved);
    await page.close();
    const published = await api.publicRead('anonymous', documentId, note.revisionId);
    expect(published).toMatchObject({ title: claim, sourceSha256: note.sha256, subjectId: subject.id });
    const body = snapshot(published);
    const sourceBlockId = body.doc.content?.[0]?.attrs?.id;
    if (typeof sourceBlockId !== 'string') throw new Error('Missing assessment paragraph');
    expect(published.references).toEqual([{ id: expect.any(String), role: 'cites', sourceBlockId, target: pin }]);
    expect(documentText(body)).toContain(`${m.research_challenges()} — ${comment}`);
    expect(documentText(body)).toContain(conclusion);

    const visitor = await fixture.auth.newContext('anonymous');
    const publicPage = await visitor.newPage();
    const noteHref = knowledgeExactHref('en', documentId, note.revisionId, {
      sha256: published.sourceSha256,
      blockId: sourceBlockId,
      publicationId: published.publicationId,
    });
    await fixture.open(publicPage, noteHref);
    const marker = publicPage.getByRole('button', { name: `${reader.title} 1`, exact: true });
    await marker.press('Enter');
    const reference = publicPage.locator('[data-reference-id]');
    await expect(reference).toBeFocused();
    const cited = await keyboardOpen(reference, passage);
    await expect(cited).toHaveURL(
      new URL(knowledgeExactHref('en', pin.documentId, pin.revisionId, pin), fixture.stack.web).href,
    );
    await cited.close();
    await reference.getByRole('button', { name: m.knowledge_reference_return_passage() }).press('Enter');
    await expect(marker).toBeFocused();
    await expect(publicPage.getByText(comment)).toBeInViewport();

    // Inspect from the still-open note so the reader must discard a previously available target.
    expect(await api.select(updated, current, null)).toBeNull();
    await reference.getByRole('button', { name: reader.inspect, exact: true }).click();
    await expectUnavailable(reference);
    await expect(publicPage.getByRole('main')).toContainText(comment);
    const redacted = await api.publicRead('anonymous', documentId, note.revisionId);
    expect(redacted.references).toEqual([{ ...published.references![0], target: null }]);
    expect(redacted.sourceSha256).toBe(note.sha256);
    expect(JSON.stringify(redacted)).not.toContain(pin.documentId);
    expect((await api.privateRead('bob', bob.accountId, book, note)).value.document.references).toEqual(
      published.references,
    );
    const missing = await reopen();
    await expect(missing.source).toContainText(m.research_missing());
    await expect(missing.source.getByRole('link')).toHaveCount(0);
    await expect(missing.source).not.toContainText(title);
    await expect(missing.source).not.toContainText(passage);
  },
  lifecycle,
);
