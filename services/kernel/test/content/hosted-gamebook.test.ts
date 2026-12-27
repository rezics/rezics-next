import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { choiceBlock, variantBlock } from '@rezics/narrata';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';

function crossing(text: string, label: string, destinationId: string, tide = 1) {
  const body = fromPlainText(text, 'blocks');
  const highWater = variantBlock(
    'tide',
    {
      variantId: 'variant:' + '7'.repeat(32),
      alternatives: [
        {
          id: 'alternative:' + '8'.repeat(32),
          when: [{ key: 'tide', op: 'ge', value: tide }],
          text,
        },
      ],
    },
    text,
  );
  const choice = choiceBlock(
    'ferry',
    {
      choicePointId: 'choice-point:' + '1'.repeat(32),
      options: [{ id: 'option:' + '2'.repeat(32), label, outcome: { kind: 'goto', occurrenceId: destinationId } }],
    },
    label,
  );
  return { ...manuscript(text), body: { ...body, doc: { ...body.doc, content: [highWater, choice] } } };
}

test('A Gamebook retains its entry across chapter corrections and rejects a missing destination or changed translated jump', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const { path } = book;
    const gamebookEntryId = f.id();
    const destinationId = f.id();
    const entry = await book.chapter(crossing('The ferry is here.', 'Cross the bay', destinationId));
    const arrival = manuscript('Evening on the island.');
    const destination = await book.chapter(arrival);
    const start = await book.append(book.structure.revisionId, gamebookEntryId, entry);
    const both = await book.append(start.revisionId, destinationId, destination);
    await book.visibility(book.opening, 'published');
    const stage = await book.prepare(both.revisionId, gamebookEntryId);
    const first = await book.activate(stage);
    expect(await f.get(path, guest)).toMatchObject({ revisionId: first, gamebookEntryId });

    // Point replacement keeps the entry even when it touches only its destination.
    const corrected = await f.request<HostedDocumentTarget>(
      'PUT',
      book.documentPath(destination.documentId),
      manuscript('Moonrise on the island.'),
      { ifMatch: await book.head(destination, arrival) },
    );
    const draft = await book.pin(both.revisionId, destinationId, corrected.value);
    const replacement = await f.post(path + ':replacePublishedChapter', {
      expectedPublicationId: first,
      expectedRevisionId: draft.revisionId,
      occurrenceId: destinationId,
      target: corrected.value,
    });
    const expectedPublicationId = replacement.revisionId;
    expect(await f.get(path, guest)).toMatchObject({ revisionId: expectedPublicationId, gamebookEntryId });
    const selection = {
      expectedPublicationId,
      expectedRevisionId: draft.revisionId,
      gamebookEntryId,
      occurrenceIds: [gamebookEntryId],
    };
    const review = path + ':reviewGamebook';
    const missing = await f.post<Record<string, unknown>>(review, selection, { status: 400, key: null });
    expect(missing).toMatchObject({
      gamebook: {
        reason: 'missing_destination',
        occurrenceId: gamebookEntryId,
        destinationId,
        choicePointId: 'choice-point:' + '1'.repeat(32),
        optionId: 'option:' + '2'.repeat(32),
      },
    });

    expect(await f.post(path + ':publish', selection, { status: 400 })).toMatchObject({ gamebook: missing.gamebook });
    expect(await f.post(review, selection, { as: f.system.actors.other, status: 404, key: null })).not.toHaveProperty(
      'gamebook',
    );
    expect(
      await f.post(review, { ...selection, expectedPublicationId: first }, { status: 412, key: null }),
    ).not.toHaveProperty('gamebook');
    const bind = book.occurrence(gamebookEntryId) + ':bindLanguage';
    const translation = async (expectedRevisionId: string, target: HostedDocumentTarget) =>
      f.post(bind, { expectedRevisionId, language: 'fr', title: 'La traversée', target });
    const translated = (id: string) => book.chapter(crossing('Le ferry arrive.', 'Traverser la baie', id));
    const divergent = await translation(draft.revisionId, await translated(gamebookEntryId));
    const all = {
      ...selection,
      expectedRevisionId: divergent.revisionId,
      occurrenceIds: [gamebookEntryId, destinationId],
    };
    const divergentReview = await f.post<Record<string, unknown>>(review, all, { status: 400, key: null });
    expect(divergentReview).toMatchObject({
      gamebook: {
        reason: 'translation_mismatch',
        occurrenceId: gamebookEntryId,
        language: 'fr',
        optionId: 'option:' + '2'.repeat(32),
      },
    });
    expect(await f.post(path + ':publish', all, { status: 400 })).toMatchObject({ gamebook: divergentReview.gamebook });
    expect(await f.get(path, guest)).toMatchObject({ revisionId: expectedPublicationId, gamebookEntryId });
    const changed = await translation(
      divergent.revisionId,
      await book.chapter(crossing('Le ferry arrive.', 'Traverser la baie', destinationId, 2)),
    );
    expect(
      await f.post(path + ':publish', { ...all, expectedRevisionId: changed.revisionId }, { status: 400 }),
    ).toMatchObject({
      gamebook: {
        reason: 'translation_mismatch',
        occurrenceId: gamebookEntryId,
        language: 'fr',
        variantId: 'variant:' + '7'.repeat(32),
        alternativeId: 'alternative:' + '8'.repeat(32),
        ruleGroup: 'when',
        ruleRow: 0,
        rulePart: 'value',
      },
    });
    const fixed = await translation(changed.revisionId, await translated(destinationId));
    expect(await f.post(review, all, { status: 412, key: null })).not.toHaveProperty('gamebook');
    const candidate = { ...all, expectedRevisionId: fixed.revisionId };
    const checked = await f.request('POST', review, candidate, { key: null });
    expect(checked.value).toEqual({ catalogueId: book.catalogueId, revisionId: fixed.revisionId });
    expect(checked.headers.get('cache-control')).toBe('private, no-store');
    expect(await f.get(path, guest)).toMatchObject({ revisionId: expectedPublicationId, gamebookEntryId });
    const published = await f.post(path + ':publish', candidate);
    expect(await f.get(path, guest)).toMatchObject({ revisionId: published.revisionId, gamebookEntryId });

    // A reading-only subset may omit the destination. Neither exact historical entry is rewritten.
    const ordinary = await f.post(path + ':publish', {
      expectedPublicationId: published.revisionId,
      expectedRevisionId: fixed.revisionId,
      occurrenceIds: [gamebookEntryId],
    });
    expect(await f.get(path, guest)).not.toHaveProperty('gamebookEntryId');
    for (const revisionId of [first, published.revisionId])
      expect(await f.get(path + '?kind=publication&revisionId=' + revisionId, guest)).toMatchObject({
        revisionId,
        gamebookEntryId,
      });

    // One option is visible and enabled, but the very first decision needs two.
    const blockedId = f.id();
    const choicePointId = 'choice-point:' + '4'.repeat(32);
    const cargo = choiceBlock(
      'cargo',
      {
        choicePointId,
        min: 2,
        max: 2,
        options: [
          { id: 'option:' + '5'.repeat(32), label: 'Bread', outcome: { kind: 'continue' } },
          {
            id: 'option:' + '6'.repeat(32),
            label: 'Lantern',
            outcome: { kind: 'continue' },
            enabledIf: [{ key: 'permit', op: 'gt', value: 0 }],
          },
        ],
      },
      'Pick two provisions',
    );
    const blocked = fromPlainText('Pack your bag.', 'blocks');
    const chapter = await book.chapter({
      ...manuscript('Pack your bag.'),
      body: { ...blocked, doc: { ...blocked.doc, content: [...blocked.doc.content!, cargo] } },
    });
    const extended = await book.append(fixed.revisionId, blockedId, chapter);
    expect(
      await f.post(
        path + ':publish',
        {
          expectedPublicationId: ordinary.revisionId,
          expectedRevisionId: extended.revisionId,
          gamebookEntryId: blockedId,
          occurrenceIds: [blockedId],
        },
        { status: 400 },
      ),
    ).toMatchObject({ gamebook: { reason: 'empty_entry', occurrenceId: blockedId, choicePointId } });
    expect(await f.get(path, guest)).toMatchObject({ revisionId: ordinary.revisionId });
  });
}, 180_000);
