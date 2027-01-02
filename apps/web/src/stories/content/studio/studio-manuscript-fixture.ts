import { crossingDraft, illustratedDraft, phoneRevision } from './chapter-edits-fixture';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createKernelClient } from '@rezics/client';
import { crossingScene, scenesInProgress } from './studio-scene-fixture';
import { revisedDesk } from './narrata-author-fixture';
import { auditChapters, signalDesk, trialChapters } from './narrata-trial-fixture';
import { manuscriptPreparations } from './studio-manuscript-preparation';
import { fromMarkdown, fromPlainText, serializeDocument } from '@rezics/document';
import { choiceBlock, compileChapter, decision, InvalidStoryBlock, start, storyMismatch } from '@rezics/narrata';
import type { GamebookProblem } from '../../../studio/gamebook-release';
import * as v from 'valibot';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { editionDocumentDigest } from '../../../content-editions/edition-model';
import { ownDraftStoryIds } from '../../../kernel/fake/own-drafts';
import {
  hostedBindLanguage,
  hostedDraftPointUpdate,
  hostedPublish,
  hostedPublicationPointRequest,
  hostedRootAppend,
  hostedRevise,
  sameHostedTarget,
  type HostedChapterWindowPage,
  type HostedOutlineWindowPage,
  type HostedOwnerBook,
  type HostedOwnerBinding,
  type HostedOwnerInventory,
} from '../../../studio/hosted-contract';
import { sealedStageLocator } from '../../../studio/hosted-release-preparation-locator';
import { bylinePage, bylineRequests } from '../../../studio/manuscript-byline-actions';
import { setFakeAgentClaims } from '../../../kernel/fake/verification';
import { manuscriptNative } from '../../../studio/manuscript-actions';
import {
  manuscriptInput,
  type ManuscriptInput,
  type ManuscriptReceipt,
  type ManuscriptView,
} from '../../../studio/manuscript-contract';
import { createManuscriptNative } from '../../../studio/manuscript-native';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
export const author = { accountId: ownDraftStoryIds.accountId, authnEpoch: 7 };
export const manuscriptPreview = {
  visitor: 'Signed In',
  accountId: author.accountId,
  credentialMode: 'session',
  // Source links need access to the exact versions held by this visit's fixture.
  previewNewTabs: true,
} as const;
const binding: HostedOwnerBinding = {
  viewer: author,
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
};
const bookId = (offset: number) => id(71 + offset);
export const catalogueId = bookId(0);
export const bookPath = `/studio?catalogueId=${catalogueId}&ownerAccount=${author.accountId}&ownerEpoch=${author.authnEpoch}`;
export const opening = {
  title: 'The Last Ferry',
  text: 'The ferry stopped running in September. Every evening since, someone has lit the landing lamps.',
};
export const chapter = {
  title: 'A ticket for two',
  text: 'On the first night of frost, I found two new tickets tucked into the latch of the empty booth.',
};

const inventory = `/v1/accounts/${author.accountId}/hostedCatalogues`;
const cataloguePath = (book: string) => `/v1/hostedCatalogues/${book}`;
const manuscripts = '/v1/manuscripts';
const date = '2026-11-02T17:10:00Z';
const missing = () => Response.json({}, { status: 404 });
const stale = () => Response.json({}, { status: 412 });
const target = ({ catalogueId, documentId, revisionId, sha256 }: ManuscriptView): ManuscriptReceipt => ({
  catalogueId,
  documentId,
  revisionId,
  sha256,
});

// The proposed release uses the outline version even with a newer private save.
export const correctionAddress = { bodyDocument: id(73), bodyRevision: id(105), occurrence: id(74) };
export const placedChapterPath = bookPath + '&chapter=' + id(74) + '&outlineRevision=' + id(72);
export const lastChapterPath =
  bookPath + '&manuscript=' + id(3519) + '&chapter=' + id(5519) + '&outlineRevision=' + id(72);
type Scenario =
  | 'scene'
  | 'scene-change'
  | 'scene-order'
  | 'scene-order-choice'
  | 'scene-order-stale'
  | 'scene-return'
  | 'scene-denied'
  | 'scene-stale'
  | 'returning-author'
  | 'pasted-citations'
  | 'parallel'
  | 'parallel-move'
  | 'descriptions'
  | 'conflict'
  | 'first-save-changed'
  | 'interrupted'
  | 'many'
  | 'long-search'
  | 'trial'
  | 'trial-opening'
  | 'trial-review'
  | 'trial-audit'
  | 'trial-problems'
  | 'translation'
  | 'branching'
  | 'empty'
  | 'placed'
  | 'export'
  | 'export-proof'
  | 'export-epub'
  | 'export-long'
  | 'export-changed'
  | 'export-return'
  | 'saved'
  | 'endings'
  | 'serial'
  | 'serial-desk'
  | 'arrange'
  | 'draft-updates'
  | 'release-audit'
  | 'release-partial'
  | 'release-changing'
  | 'release'
  | 'replaced'
  | 'gamebook'
  | 'repeated-entry'
  | 'correction'
  | 'published'
  | 'opening-update'
  | 'first-references'
  | 'share-withdrawn'
  | 'changed-outline';

/** One original book, bounded pages and separate document and outline revisions per visit. */
async function manuscriptResponses(scenario: Scenario, offset = 0, bookTitle = opening.title) {
  const catalogueId = bookId(offset);
  const catalogue = cataloguePath(catalogueId);
  const documents = `${manuscripts}/${catalogueId}/documents`;
  let sequence = 100 + offset;
  const review = scenario === 'trial-review';
  const audit = scenario === 'trial-audit';
  const problems = scenario === 'trial-problems';
  let interruptedQuay = problems;
  const configuredOpening = scenario === 'trial-opening';
  let openingRead: 'editor' | 'trial' | 'retry' = 'editor';
  const bilingual =
    audit || problems || configuredOpening || scenario === 'trial' || scenario === 'translation' || review;
  const renamed = scenario === 'opening-update' || scenario === 'share-withdrawn' || scenario === 'first-references';
  let shared = false;
  const exportBook =
    scenario === 'export' ||
    scenario === 'export-proof' ||
    scenario === 'export-epub' ||
    scenario === 'export-changed' ||
    scenario === 'export-return';
  let changeAfterReview = scenario === 'export-changed';
  let readingExport = false;
  const manyPlaced = scenario === 'placed' || exportBook || scenario === 'export-long';
  const partial = scenario === 'release-partial';
  let interruptRelease = partial;
  const desk = scenario === 'serial-desk';
  let reviseOutline = scenario === 'release-changing';
  const comparing = scenario === 'release-audit' || partial || desk || reviseOutline;
  const serial = scenario === 'serial' || comparing;
  const updating = scenario === 'draft-updates';
  const arranging = scenario === 'arrange' || updating;
  const released = scenario === 'release' || serial || renamed || arranging;
  const gamebook = scenario === 'gamebook' || scenario === 'repeated-entry';
  const correction = scenario === 'correction' || scenario === 'replaced' || gamebook;
  let headRevisionId = id(72 + offset);
  let phoneSaves = 0;
  let concurrentEdit = scenario === 'conflict' || scenario === 'scene-order-stale';
  let advanceFirstSave = scenario === 'first-save-changed';
  let interruptedPreview = scenario === 'conflict';
  let changed = scenario === 'changed-outline';
  const items: HostedOutlineWindowPage['items'] = [];
  const versions = new Map<string, ManuscriptView[]>();
  function publicCredit() {
    const history = versions.get(catalogueId);
    const published = history?.find((row) => row.revisionId === history[0]?.publishedRevisionId);
    return published?.byline
      ? {
          authorId: published.byline.subjectId,
          byline: { subjectId: published.byline.subjectId, label: published.byline.label },
        }
      : { authorId: author.accountId, byline: { label: 'Avery Lane' } };
  }

  async function save(documentId: string, input: ManuscriptInput, decision?: ManuscriptView['visibility']) {
    const revisionId = id(++sequence);
    const history = versions.get(documentId) ?? [];
    const visibility = decision ?? history[0]?.visibility ?? 'draft';
    const { title, body, licence, subjectIds } = input;
    const byline = input.byline === undefined ? (history[0]?.byline ?? null) : input.byline;
    const sha256 = await editionDocumentDigest(body);
    const previous = decision ? undefined : history.find((view) => view.revisionId === history[0]?.publishedRevisionId);
    const view: ManuscriptView = {
      title,
      body,
      licence,
      subjectIds,
      catalogueId,
      documentId,
      revisionId,
      headRevisionId: revisionId,
      authorId: author.accountId,
      ...(documentId === catalogueId ? { byline, accountLabel: 'Avery Lane' } : {}),
      sha256,
      visibility,
      ...(visibility === 'published'
        ? {
            publishedRevisionId: previous?.revisionId ?? revisionId,
            openingChanged:
              !!previous &&
              (previous.byline?.claimId !== byline?.claimId ||
                previous.title !== title ||
                previous.sha256 !== sha256 ||
                previous.licence !== licence ||
                previous.subjectIds.join() !== subjectIds.join()),
          }
        : {}),
    };
    if (history.length >= 20) return missing();
    versions.set(documentId, [view, ...history]);
    return Response.json(target(view), { status: history.length ? 200 : 201 });
  }

  // The same plain paragraphs keep their IDs when a writer reopens an export fixture.
  function exportText(text: string) {
    let paragraph = 0;
    return fromPlainText(text, 'blocks', () => id(7000 + ++paragraph));
  }

  if (scenario !== 'empty') {
    for (const [documentId, { title, text }] of [
      [
        catalogueId,
        scenario === 'conflict'
          ? { ...opening, title: 'The Island Line · A winter on the last ferry route across the strait' }
          : { ...opening, title: bookTitle },
      ],
      [id(73 + offset), chapter],
    ] as const) {
      await save(
        documentId,
        {
          title,
          body: exportBook ? exportText(text) : fromPlainText(text, 'blocks'),
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
          ...(documentId === catalogueId && scenario === 'published'
            ? { byline: { claimId: id(1), subjectId: id(1).replace('9d4e', '9d4f'), label: 'Kaoru' } }
            : {}),
        },
        (scenario === 'published' || released || configuredOpening || review || correction || scenario === 'endings') &&
          documentId === catalogueId
          ? 'published'
          : 'draft',
      );
    }
  }

  const ordering = scenario === 'scene-order' || scenario === 'scene-order-choice' || scenario === 'scene-order-stale';
  if (ordering) {
    await save(id(73), {
      title: chapter.title,
      body: scenesInProgress(scenario === 'scene-order-choice'),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [id(32)],
    });
  }

  const returningScene = scenario === 'scene-return' || scenario === 'scene-denied' || scenario === 'scene-stale';
  let earlierReads = 0;
  if (returningScene) {
    await save(id(73), {
      title: 'The northern crossing',
      body: crossingScene(),
      licence: 'CC-BY-4.0',
      subjectIds: [id(31)],
    });
    await save(id(73), {
      title: 'A ticket for two',
      body: fromMarkdown(
        [
          '# The last ferry',
          'Mira tore the ticket in two.',
          'The harbour bell rang twice.',
          'A child pointed at the empty pier.',
          'Mira switched off the engine.',
          'The harbour bell rang twice.',
          '## Homecoming',
          'This time, she let the last boat go without her.',
        ].join('\n\n'),
      ),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [id(32)],
    });
  }
  let changeScene = scenario === 'scene-change';
  if (scenario === 'scene' || changeScene) {
    await save(id(73), {
      title: 'A ticket for two',
      body: crossingScene(),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
  }

  const parallel = scenario === 'parallel' || scenario === 'parallel-move';
  if (parallel || scenario === 'descriptions') {
    await save(id(73), {
      title: chapter.title,
      body: parallel ? crossingDraft(id) : illustratedDraft(id),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
  }
  if (manyPlaced) {
    // Reopening the same saved revision on another device must reproduce its canonical digest.
    let block = 3000;
    await save(id(73), {
      title: chapter.title,
      body: fromPlainText(
        [
          chapter.text,
          'The paper was still warm. Each ticket bore the little blue heron of the ferry company, its long legs running right off the edge.',
          '“You’ll miss her,” said a voice behind me.',
          'Mara was standing on the landing with her bicycle. She had tied a yellow scarf around the handlebars, the way she used to on school mornings so I could pick her out in the crowd.',
          'I held out the tickets. “They took the boat away in September.”',
          'She nodded. Across the water, one by one, the windows of the waiting room came alight.',
        ].join('\n'),
        'blocks',
        scenario === 'placed' ? () => id(++block) : undefined,
      ),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
  }
  if (
    manyPlaced ||
    ordering ||
    returningScene ||
    parallel ||
    scenario === 'descriptions' ||
    released ||
    correction ||
    scenario === 'endings'
  ) {
    items.push({
      kind: 'chapter',
      availability: 'available',
      occurrenceId: id(74),
      parentId: null,
      position: 0,
      title: chapter.title,
      target: target(versions.get(id(73))![0]!),
    });
  }

  if (manyPlaced) {
    const chapters = [
      'The landing lamps',
      'Across the strait',
      'Low tide',
      'The night watch',
      'The sound of oars',
      'A letter for Mara',
      'First light',
      'The other bank',
      'A winter timetable',
      'The island road',
      'Missing passengers',
      'The night watch',
      'Salt on the windows',
      'The old pier',
      'Weather report',
      'The blue heron',
      'Someone at the gate',
      'On the water',
      'A bell in the fog',
      'The return ticket',
    ];
    if (scenario === 'export-long') {
      for (let day = 22; day <= 521; day++) chapters.push('Crossing ' + day);
    }
    const crossings = new Map([
      [3, 'Mara held the handlebars while I passed the bicycle to the deckhand. He took it without looking at us.'],
      [
        4,
        'At low tide the roofs of the drowned village showed above the water. By the time we reached the narrows even the steeple was gone.',
      ],
      [
        5,
        'From the watch room we could see both shores. Just before four the bell rang once and the lights on the far side went out.',
      ],
      [6, 'Something was keeping pace with the engines. Two strokes of an oar, a splash and a long silence.'],
      [7, 'The letter arrived the following day. Mara read it once and folded it carefully along the old crease.'],
      [8, 'At sunrise we counted the lamps again. There were five on the landing and six in the reflection.'],
      [9, 'Across the river a woman in a yellow scarf was reaching for the bell. I held my breath.'],
      [10, 'There was a new timetable on the door. Every crossing had been cancelled except the one we had just made.'],
      [11, 'The island road took a sudden turn to the east and we found ourselves back at the landing.'],
      [
        12,
        'The purser checked his list twice. Two names were missing, both written in the same blue pencil on the backs of our tickets.',
      ],
      [13, '[Finish the confrontation here.]'],
      [
        14,
        'In the morning I traced my name in the salt on the window. On the other side someone had already written it backwards.',
      ],
      [15, 'Under the old pier a bicycle lay on its side. A yellow ribbon fluttered from the handlebars.'],
      [
        16,
        'The shipping forecast came through at last. Clear skies until midnight, then fog over the whole of the strait.',
      ],
      [17, 'A heron stepped onto the deck and stood motionless beside the coils of rope until we left the harbour.'],
      [18, 'The gate swung open as we approached. I could just make out the outline of a man in uniform.'],
      [19, 'We drifted for an hour before the first pale streak of light appeared on the water ahead of us.'],
      [20, 'Somewhere behind us a bell began to ring. The deckhand put down his rope and turned to listen.'],
      [21, 'I gave Mara the return ticket. She tucked it under the brass latch and we walked home together.'],
    ]);
    if (scenario === 'export-epub') {
      crossings.set(
        13,
        'At four the lights returned. I could see Mara in the watch room.\nShe raised a lantern and I raised mine.',
      );
    }
    if (scenario === 'export-proof') {
      crossings.set(
        12,
        [
          crossings.get(12)!,
          '“渡口在哪里？” The question was printed on the back of the list. I held it up to the lamp. Below the line of type, in my mother’s handwriting, someone had added a translation. “Where is the ferry landing?”',
          'Mara shook her head. We were already on board and the landing was a line of white posts a quarter of a mile behind us. I turned the paper over. There were two answers, one for each of the missing passengers.',
          'The first was a careful map. A dotted line ran along the river and into a grove of trees. I counted the trees with my finger, starting at the edge of the paper and working my way inland. There were seven.',
          'The second was just a time. It was written so hard that the point of the pencil had gone clean through the paper. I put the tip of my little finger behind the hole and saw a pink dot appear between the hours and the minutes.',
          'For a while we sat together listening to the slow beat of the engines. The purser had gone back to his cabin and the deck was empty. Across the water the roofs of the village appeared one by one through the mist.',
          'At the stroke of six we reached the grove. There was no landing there, only a narrow path between the trees and a boy in a red coat. He was waving a piece of paper above his head.',
          'It was the other half of the list.',
        ].join('\n'),
      );
    }
    for (const [index, title] of chapters.entries()) {
      const documentId = id((scenario === 'export-long' ? 3000 : 300) + index);
      await save(documentId, {
        title,
        body:
          exportBook && index === 0
            ? fromMarkdown(
                [
                  'The lamps lit one by one, starting at the far end of the pier.[^lamps]',
                  '![A sketch of the five lamps](' + id(711) + ')',
                  '* * *',
                  'By morning the fifth lamp had gone out.',
                  '[^lamps]: My father counted four in his log that winter.',
                ].join('\n\n'),
              )
            : exportText(
                (exportBook && crossings.get(index + 2)) ||
                  `Crossing ${index + 2}. I wrote “${title}” at the top of a fresh page.`,
              ),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
      items.push({
        kind: 'chapter',
        availability: 'available',
        occurrenceId: id((scenario === 'export-long' ? 5000 : 500) + index),
        parentId: null,
        position: items.length,
        title,
        target: target(versions.get(documentId)![0]!),
      });
    }
  }

  if (exportBook) {
    // A private working save made after the first chapter was pinned.
    await save(id(73), {
      title: chapter.title,
      body: fromPlainText('This later ending stays in my private notebook.', 'blocks'),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
    await save(id(80), {
      title: 'Un billet pour deux',
      body: fromPlainText(
        'Le premier soir de gel, j’ai trouvé deux billets sous le loquet du guichet désert.',
        'blocks',
      ),
      licence: 'CC-BY-4.0',
      subjectIds: [],
    });
    if (scenario === 'export-return') {
      const salt = items[13]!;
      if (salt.kind === 'chapter' && salt.availability === 'available') salt.title = 'The name in the glass';
      const last = items[20]!;
      if (last.kind === 'chapter' && last.availability === 'available') {
        await save(id(319), {
          title: last.title,
          body: exportText('We kept the ticket. There would be one more crossing.'),
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
        });
        last.target = target(versions.get(id(319))![0]!);
      }
      headRevisionId = id(++sequence);
    }
    const part = id(710);
    for (const item of items) {
      if (item.availability !== 'available' || item.kind !== 'chapter') continue;
      item.selectedLanguage = 'en';
      item.parentId = part;
    }
    // Only the unfinished second night watch belongs to this part. Leaving it out
    // must also drop the heading when the next chapter returns to Winter service.
    const unfinished = items[12]!;
    const insert = id(712);
    unfinished.parentId = insert;
    unfinished.position = 0;
    items.splice(12, 0, {
      kind: 'part',
      availability: 'available',
      occurrenceId: insert,
      parentId: part,
      position: 12,
      title: 'Interlude at the quay',
      target: null,
    });
    if (scenario === 'export-return') {
      const title = 'The night watch';
      await save(id(730), {
        title,
        body: exportText('Interlude. A third watch began before the first bell.'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
      for (const item of items) if (item.parentId === part && item.position >= 11) item.position++;
      items.splice(11, 0, {
        kind: 'chapter',
        availability: 'available',
        occurrenceId: id(731),
        selectedLanguage: 'en',
        parentId: part,
        position: 11,
        title,
        target: target(versions.get(id(730))![0]!),
      });
    }
    items.unshift({
      kind: 'part',
      availability: 'available',
      occurrenceId: part,
      parentId: null,
      position: 0,
      title: 'Winter service',
      target: null,
    });
  }

  if (bilingual) {
    function releaseRules(input: ManuscriptInput, value: number) {
      compileChapter(input.body).choices[1]!.options[1]!.enabledIf = [
        { key: 'whistles', op: 'ge', value: 0 },
        { key: 'lamp', op: 'eq', value },
      ];
    }
    for (const { document, occurrence, input: original } of audit ? auditChapters(id) : trialChapters(id, problems)) {
      const french = scenario === 'translation' && document === 73;
      const input = french ? signalDesk(id, true) : original;
      if (review && document === 73) releaseRules(input, 1);
      await save(id(document), input);
      items.push({
        kind: 'chapter',
        availability: 'available',
        occurrenceId: id(occurrence),
        parentId: null,
        position: items.length,
        title: input.title,
        target: target(versions.get(id(document))![0]!),
        selectedLanguage: french ? 'fr' : 'en',
      });
    }
    const alternate = scenario === 'translation' ? revisedDesk(id) : signalDesk(id, true);
    if (review) releaseRules(alternate, 2);
    await save(id(80), alternate);
  }

  if (scenario === 'branching') {
    const body = fromPlainText(chapter.text + '\nThe conductor held out a gloved hand. “Which bank?”', 'blocks');
    const block = choiceBlock(
      'crossing',
      {
        choicePointId: 'choice-point:' + '1'.repeat(32),
        options: [
          {
            id: 'option:' + '2'.repeat(32),
            label: 'Ask about the return ticket',
            outcome: { kind: 'call', occurrenceId: id(903) },
            effects: [{ key: 'tickets', op: 'add', value: 1 }],
          },
          {
            id: 'option:' + '3'.repeat(32),
            label: 'Board the ferry alone',
            outcome: { kind: 'goto', occurrenceId: id(904) },
            enabledIf: [{ key: 'tickets', op: 'ge', value: 1 }],
            disabledReason: 'The conductor needs to see your ticket.',
          },
          { id: 'option:' + '4'.repeat(32), label: 'Stay on the pier', outcome: { kind: 'continue' } },
        ],
      },
      'Ask about the return ticket / Board the ferry alone / Stay on the pier',
    );
    const ending = fromPlainText('The river took the shape of a road.', 'blocks');
    await save(id(73), {
      title: chapter.title,
      body: { ...body, doc: { type: 'doc', content: [...body.doc.content!, block, ...ending.doc.content!] } },
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
    items.push({
      kind: 'chapter',
      availability: 'available',
      occurrenceId: id(74),
      parentId: null,
      position: 0,
      title: chapter.title,
      target: target(versions.get(id(73))![0]!),
    });
    for (const [position, title] of ['East bank', 'West bank'].entries()) {
      const part = id(800 + position);
      items.push({
        kind: 'part',
        availability: 'available',
        occurrenceId: part,
        parentId: null,
        position: position + 1,
        title,
        target: null,
      });
      const section = id(810 + position);
      items.push({
        kind: 'part',
        availability: 'available',
        occurrenceId: section,
        parentId: part,
        position: 0,
        title: 'The winter service',
        target: null,
      });
      for (let offset = 0; offset < 10; offset++) {
        const number = position * 10 + offset;
        const documentId = id(500 + offset);
        const title = [
          'First light',
          'The empty booth',
          'An hour on the water',
          'At the landing',
          'Second crossing',
          'A lantern at dusk',
          'An unsigned letter',
          'The winter timetable',
          'Returning',
          'The last bell',
        ][offset]!;
        if (!versions.has(documentId))
          await save(documentId, {
            title,
            body: fromPlainText(title + '. The river had gone quiet.', 'blocks'),
            licence: 'LicenseRef-rezics-terms',
            subjectIds: [],
          });
        items.push({
          kind: 'chapter',
          availability: 'available',
          occurrenceId: id(900 + number),
          parentId: section,
          position: offset,
          title,
          target: target(versions.get(documentId)![0]!),
        });
      }
    }
  }

  if (scenario === 'endings') {
    const saved = versions.get(id(73))![0]!;
    await save(id(73), {
      title: saved.title,
      licence: saved.licence,
      subjectIds: [],
      body: fromPlainText(chapter.text + ' We boarded together.', 'blocks'),
    });
    items.push({
      kind: 'chapter',
      availability: 'available',
      occurrenceId: id(75),
      parentId: null,
      position: 1,
      title: chapter.title,
      target: target(versions.get(id(73))![0]!),
    });
  }

  if (scenario === 'conflict') {
    await save(id(76), {
      title: chapter.title,
      body: fromPlainText('At high tide the ferry runs twice an hour.', 'blocks'),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
  }

  if (scenario === 'pasted-citations') {
    for (const [index, text] of [
      'The pocket edition lists a different first crossing [1, p. 10]. The station map marks platform [1].',
      [
        'The hardback shows an overnight crossing [1, p. 10].',
        'Its route map shows the south bank [1, p. 45]. The footbridge appears twice [1, p. 10].',
        'The pocket edition lists fewer boats [2, p. 10]. The full timetable is reproduced elsewhere [1].',
      ].join('\n'),
    ].entries()) {
      await save(id(330 + index), {
        title: 'Crossing times',
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
        body: fromPlainText(text, 'blocks'),
      });
    }
  }

  const longSearch = scenario === 'long-search';
  if (longSearch) {
    for (let revision = 1; revision <= 7; revision++)
      await save(id(301), {
        title: 'Night 1 · Departure',
        body: fromPlainText(
          revision === 1 ? 'A painted egret on the old harbour wall.' : `Mara took the ferry at ${revision} o’clock.`,
          'blocks',
        ),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
  }
  if (longSearch || scenario === 'many' || scenario === 'returning-author' || (arranging && !updating)) {
    for (let day = 1; day <= (longSearch ? 46 : 22); day++) {
      await save(id(300 + day), {
        title: `Night ${day} · ${day % 2 ? 'Departure' : 'Return'}`,
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
        body:
          day === 1
            ? fromMarkdown(
                [
                  'Night 1. The lights are on at both ends of the crossing.',
                  'Under the pier Mara found the **brass** lantern. Someone had scratched a rhyme into the glass.',
                  'One bell for the pilot, one bell for the crew. One bell for the child in the little canoe.',
                  'One bell for the ferryman, one bell for the fare. One bell for the passenger no longer there.',
                  'One bell on the water, one bell on the shore. One bell for the stranger who knocked at the door.',
                  'One bell for a secret, one bell for a lie. One bell for a boat on a river gone dry.',
                  'Only the thirteenth bell could bring her home.',
                ].join('\n\n'),
              )
            : fromPlainText(`Night ${day}. The lights are on at both ends of the crossing.`, 'blocks'),
      });
    }
  }

  if (scenario === 'returning-author' || (arranging && !updating)) {
    for (const [index, text] of [
      'Mara waited for the last bus up the hill. Behind her, someone was taking down the timetable.',
      [
        'The river had gone quiet. All along the quay, the lamps came on in pairs, two on this bank and two on the other.',
        'I held the tickets up to the glass. One was stamped for the crossing at six. The second was a return, dated tomorrow.',
        '“There isn’t a boat at six,” Mara said. She was still wearing her blue uniform, though the ferry company had closed the office weeks ago.',
        'On the far bank a little crowd had gathered in the rain. I could just make out a bicycle with a yellow basket and a woman trying to close an umbrella.',
        'Then a bell sounded under the boards at our feet.',
      ].join('\n'),
    ].entries()) {
      await save(id(330 + index), {
        title: 'The crossing',
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
        body: fromPlainText(text, 'blocks'),
      });
    }
  }

  let translation = bilingual || exportBook ? versions.get(id(80))?.[0] : undefined;
  const structures = new Map<string, { items: typeof items; translation: ManuscriptView | undefined }>();
  const rememberStructure = () => structures.set(headRevisionId, { items: [...items], translation });
  rememberStructure();
  const releases = new Map<string, HostedOutlineWindowPage>();
  let publicationId: string | null = null;
  const entries = new Map<string, string>();
  const alternate = scenario === 'translation' ? 'en' : 'fr';
  const translationFor = (occurrenceId: string, revisionId = headRevisionId) =>
    occurrenceId === id(74) ? structures.get(revisionId)?.translation : undefined;

  // A writer can start with an empty Book and create new placements in the preview.
  // Read the reviewed versions, including when a newer draft has the same title.
  function inspectRelease(selected: string[], entry: string): Response | undefined {
    const included = new Set(
      items
        .filter((row) => row.kind === 'chapter' && selected.includes(row.occurrenceId))
        .map((row) => row.occurrenceId),
    );
    const reject = (gamebook: GamebookProblem) => Response.json({ gamebook }, { status: 400 });
    if (!included.has(entry)) return reject({ reason: 'missing_entry', occurrenceId: entry });
    for (const item of items) {
      const { occurrenceId } = item;
      if (item.kind !== 'chapter' || !included.has(occurrenceId)) continue;
      if (item.availability !== 'available' || !('documentId' in item.target)) return missing();
      const saved = versions.get(item.target.documentId)?.find((view) => sameHostedTarget(view, item.target));
      if (!saved) return missing();
      try {
        const program = compileChapter(saved.body);
        if (occurrenceId === entry) {
          const opening = decision(program, start(entry));
          if (opening.status !== 'choose')
            return reject({
              reason: 'empty_entry',
              occurrenceId,
              ...(opening.choice && { choicePointId: opening.choice.choicePointId }),
            });
        }
        for (const choice of program.choices)
          for (const option of choice.options) {
            if ('occurrenceId' in option.outcome && !included.has(option.outcome.occurrenceId))
              return reject({
                reason: 'missing_destination',
                occurrenceId,
                destinationId: option.outcome.occurrenceId,
                choicePointId: choice.choicePointId,
                optionId: option.id,
              });
          }
        const translated = translationFor(occurrenceId);
        const mismatch = translated && storyMismatch(program, compileChapter(translated.body));
        if (mismatch) return reject({ reason: 'translation_mismatch', occurrenceId, language: alternate, ...mismatch });
      } catch (error) {
        if (!(error instanceof InvalidStoryBlock)) throw error;
        return reject({ reason: 'invalid_choice', occurrenceId, ...error.location });
      }
    }
  }

  function release(selected: string[], gamebookEntryId?: string) {
    return freeze(
      items.filter((item) => selected.includes(item.occurrenceId)),
      gamebookEntryId,
    );
  }
  function freeze(outline: HostedOutlineWindowPage['items'], gamebookEntryId?: string) {
    publicationId = id(++sequence);
    if (gamebookEntryId) entries.set(publicationId, gamebookEntryId);
    releases.set(publicationId, {
      catalogueId,
      revisionId: publicationId,
      kind: 'publication',
      sourceRevisionId: headRevisionId,
      items: outline,
      nextCursor: null,
    });
    return Response.json({ catalogueId, revisionId: publicationId });
  }
  if (arranging) {
    const chapter = {
      kind: 'chapter',
      availability: 'available',
      position: 0,
      title: 'A ticket for two',
      target: target(versions.get(id(73))![0]!),
      selectedLanguage: 'en',
    } as const;
    const part = {
      kind: 'part',
      availability: 'available',
      title: 'The island',
      parentId: null,
      target: null,
    } as const;
    items.splice(
      0,
      items.length,
      { ...part, position: 0, occurrenceId: id(90) },
      { ...chapter, parentId: id(90), occurrenceId: id(74), ...(updating ? { chapterRole: 'main' as const } : {}) },
      { ...part, position: 1, occurrenceId: id(91) },
      { ...chapter, parentId: id(91), occurrenceId: id(75), ...(updating ? { chapterRole: 'bonus' as const } : {}) },
    );
    if (updating) {
      const title = 'The lighthouse log';
      const log = (hour: string) =>
        save(id(76), {
          title,
          body: exportText('The last ferry docked at ' + hour + '.'),
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
        });
      await log('midnight');
      items.push({
        ...chapter,
        title: 'From the keeper’s notebook',
        parentId: id(91),
        position: 1,
        occurrenceId: id(77),
        target: target(versions.get(id(76))![0]!),
      });
      await log('dawn');
    }
    freeze([...items]);
    await save(id(73), {
      title: chapter.title,
      body: fromPlainText('The ticket now has a second date.', 'blocks'),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    });
    headRevisionId = id(++sequence);
  } else if (serial) {
    const write = async (number: number, title: string, text: string) => {
      const documentId = id(1000 + number);
      await save(documentId, {
        title,
        body: fromPlainText(text, 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
      items[number - 1] = {
        kind: 'chapter',
        availability: 'available',
        occurrenceId: id(2000 + number),
        parentId: null,
        position: number - 1,
        title,
        target: target(versions.get(documentId)![0]!),
        ...(comparing && number === 42 ? { selectedLanguage: 'en' } : {}),
      };
    };
    const end = comparing ? 245 : 200;
    const crossing = comparing ? 'The quay' : 'Crossing 42';
    for (let day = 2; day <= end; day++) {
      await write(
        day,
        comparing && [9, 42].includes(day) ? crossing : 'Crossing ' + day,
        'Day ' + day + '. The lighthouse keeper waved from the east bank.',
      );
    }
    if (comparing) {
      items[59] = { ...items[41]!, position: 59, occurrenceId: id(2060) };
      rememberStructure();
    }
    const releaseRows = [...items];
    if (partial)
      releaseRows[10] = {
        kind: 'chapter',
        position: 10,
        parentId: null,
        occurrenceId: id(2011),
        availability: 'unavailable',
      };
    freeze(releaseRows);
    await write(42, crossing, 'Day 42. The lighthouse keeper waved from the west bank.');
    if (comparing) {
      const previous = items[7]!;
      items[7] = { ...items[8]!, position: 7 };
      items[8] = { ...previous, position: 8 };
      const bell = items[15]!;
      if (bell.availability === 'available') items[15] = { ...bell, title: 'The fog bell' };
      await save(id(1023), {
        title: 'Crossing 23',
        body: fromPlainText('This scene stays private.', 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
      await save(id(80), {
        title: 'Le quai',
        body: fromPlainText('Le gardien a fait signe.', 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
      items.pop();
      if (desk) {
        for (const [number, text] of [
          [3081, 'Mara folded a tide chart into the letter.'],
          [3082, 'The keeper pinned the sailing times to the wall.'],
        ] as const)
          await save(id(number), {
            title: 'Dock notebook',
            body: fromPlainText(text, 'blocks'),
            licence: 'LicenseRef-rezics-terms',
            subjectIds: [],
          });
      }
    }
    await write(
      comparing ? end : 201,
      'The last crossing',
      'On the two hundred and first day, Mara left the key under the bell.',
    );
    if (comparing) items[end - 1] = { ...items[end - 1]!, occurrenceId: id(2501) };
    headRevisionId = id(++sequence);
  } else if (released) release([id(74)]);
  if (renamed) {
    await save(catalogueId, {
      title: 'The Last Ferry Home',
      body: fromPlainText(
        'The ferry stopped running in October. Every evening since, someone has lit the landing lamps.',
        'blocks',
      ),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: scenario === 'first-references' ? [id(31), id(32), id(33)] : [id(32)],
    });
  }
  if (configuredOpening) release([id(74), id(77), id(79)], id(79));
  if (correction) {
    const write = (document: number, title: string, text: string, interactive = false) => {
      const body = fromPlainText(text, 'blocks');
      const choice = choiceBlock(
        'tickets',
        {
          choicePointId: 'choice-point:' + '1'.repeat(32),
          options: [
            {
              id: 'option:' + '2'.repeat(32),
              label: 'Take the midnight boat',
              outcome: { kind: 'goto', occurrenceId: id(77) },
            },
            { id: 'option:' + '3'.repeat(32), label: 'Leave the tickets for someone else', outcome: { kind: 'end' } },
          ],
        },
        'Take the midnight boat or leave the tickets?',
      );
      return save(id(document), {
        title,
        body: interactive ? { ...body, doc: { ...body.doc, content: [...body.doc.content!, choice] } } : body,
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [],
      });
    };
    const title = 'The other bank';
    await write(76, title, 'From the far bank, the lamps looked like a string of tiny moons.');
    items.push({
      kind: 'chapter',
      availability: 'available',
      occurrenceId: id(77),
      parentId: null,
      position: 1,
      title,
      target: target(versions.get(id(76))![0]!),
    });
    release([id(74), id(77)]);
    await write(73, chapter.title, chapter.text + ' Both tickets were for the midnight boat.', gamebook);
    items[0] = {
      kind: 'chapter',
      availability: 'available',
      occurrenceId: id(74),
      parentId: null,
      position: 0,
      title: chapter.title,
      target: target(versions.get(id(73))![0]!),
    };
    headRevisionId = id(++sequence);
    if (scenario === 'repeated-entry') {
      items.push({ ...items[0]!, occurrenceId: id(78), position: 2 });
      release([id(74), id(77), id(78)], id(78));
    }
    await write(73, chapter.title, chapter.text + ' One ticket bore my name. The other was blank.');
  }
  rememberStructure();
  let lostDraft: { key: string; bytes: string; receipt: ManuscriptReceipt } | undefined;
  let lostOpening: { key: string; receipt: ManuscriptReceipt } | undefined;
  let lostReceipt: { key: string; revisionId: string } | undefined;
  const prepare = manuscriptPreparations(items, inspectRelease, () => id(++sequence));
  let firstOwnerRead = true;
  let arrangementReceipt: { key: string; bytes: string; revisionId: string } | undefined;

  function page(views: ManuscriptView[], nextCursor: string | null = null) {
    return Response.json({
      items: views.map((view) => ({ ...target(view), title: view.title, updatedAt: date })),
      nextCursor,
    });
  }

  return async (request: Request) => {
    const { pathname, searchParams } = new URL(request.url);
    const { method, headers } = request;
    const first = versions.get(catalogueId)?.[0];
    const book: HostedOwnerBook | undefined = first && {
      catalogueId,
      threadId: null,
      title: first.title,
      documentRevisionId: first.revisionId,
      visibility: first.visibility,
      ...(first.publishedRevisionId
        ? { publishedRevisionId: first.publishedRevisionId, openingChanged: first.openingChanged! }
        : {}),
      headRevisionId,
      publicationId,
      createdAt: date,
    };
    if (
      (longSearch || scenario === 'many' || scenario === 'returning-author') &&
      method === 'GET' &&
      pathname === documents
    ) {
      const rows = [...versions.values()]
        .map((history) => history[0]!)
        .filter((row) => row.documentId !== catalogueId)
        .sort((a, b) => b.revisionId.localeCompare(a.revisionId));
      const cursor = searchParams.get('cursor');
      if (longSearch && cursor === 'remaining') return page(rows.slice(20, 40), 'first-nights');
      if (longSearch && cursor === 'first-nights') return page(rows.slice(40));
      if (cursor === 'remaining') return page(rows.slice(20));
      return cursor ? missing() : page(rows.slice(0, 20), 'remaining');
    }
    if (method === 'GET' && pathname === catalogue + '/outline/chapters') {
      const revisionId = searchParams.get('revisionId');
      const snapshot = revisionId && structures.get(revisionId);
      if (!snapshot || !revisionId) return missing();
      const paths = new Map<string, string[]>();
      const chapters: HostedChapterWindowPage['items'] = [];
      let chapterCount = 0;
      for (const item of snapshot.items) {
        const parts = (item.parentId && paths.get(item.parentId)) || [];
        if (item.kind === 'part') {
          if (item.availability === 'available') paths.set(item.occurrenceId, [...parts, item.title]);
          continue;
        }
        chapterCount++;
        if (item.availability !== 'available') continue;
        const { occurrenceId, title, target, selectedLanguage } = item;
        chapters.push({
          number: chapterCount,
          occurrenceId,
          title,
          target,
          parts,
          ...(selectedLanguage !== undefined && { selectedLanguage }),
        });
      }
      const around = searchParams.get('around');
      const anchor = chapters.find((row) => row.occurrenceId === around);
      if (around && !anchor) return missing();
      const through = Number(searchParams.get('throughChapter'));
      const search = searchParams.get('search')?.normalize('NFKC').toLowerCase();
      const width = search ? 80 : 20;
      let firstChapter = anchor
        ? Math.max(1, Math.min(anchor.number - 10, chapterCount - 19))
        : through
          ? Math.max(1, through - width + 1)
          : Number(searchParams.get('fromChapter') ?? 1);
      let lastChapter = through || Math.min(chapterCount, firstChapter + width - 1);
      const matches = chapters.filter(
        (row) =>
          row.number >= firstChapter &&
          row.number <= lastChapter &&
          (!search || [...row.parts, row.title].join(' / ').normalize('NFKC').toLowerCase().includes(search)),
      );
      const visible = through ? matches.slice(-20) : matches.slice(0, 20);
      if (visible.length === 20) {
        if (through) firstChapter = visible[0]!.number;
        else lastChapter = visible.at(-1)!.number;
      }
      return Response.json({ catalogueId, revisionId, firstChapter, lastChapter, chapterCount, items: visible });
    }
    if (
      (scenario === 'branching' || audit) &&
      method === 'GET' &&
      pathname === `${catalogue}/outline` &&
      searchParams.get('kind') === 'structure' &&
      searchParams.get('revisionId') === headRevisionId
    ) {
      const cursor = searchParams.get('cursor');
      if (cursor && cursor !== 'west-bank') return missing();
      return Response.json({
        catalogueId,
        revisionId: headRevisionId,
        kind: 'structure',
        sourceRevisionId: null,
        items: cursor ? items.slice(20) : items.slice(0, 20),
        nextCursor: cursor ? null : 'west-bank',
      });
    }
    const resource = pathname.slice(catalogue.length + '/occurrences/'.length).split('/');
    // The public reader may only resolve an occurrence from the current
    // publication. A newer private save of this document is never a fallback.
    if (
      desk &&
      method === 'GET' &&
      pathname.startsWith(catalogue + '/occurrences/') &&
      searchParams.get('kind') === 'publication' &&
      resource.length === 1
    ) {
      const snapshot = releases.get(publicationId ?? '');
      const occurrence = snapshot?.items.find((item) => item.occurrenceId === resource[0]);
      if (
        !snapshot ||
        occurrence?.availability !== 'available' ||
        occurrence.kind !== 'chapter' ||
        !('documentId' in occurrence.target)
      )
        return missing();
      const pin = occurrence.target;
      const saved = versions.get(pin.documentId)?.find((view) => sameHostedTarget(view, pin));
      if (!saved) return missing();
      const bytes = new TextEncoder().encode(serializeDocument(saved.body));
      return Response.json({
        catalogueId,
        kind: snapshot.kind,
        revisionId: snapshot.revisionId,
        sourceRevisionId: snapshot.sourceRevisionId,
        occurrence,
        document: {
          encoding: 'base64',
          canonicalBytes: btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join('')),
          sha256: pin.sha256,
          licence: saved.licence,
          ...publicCredit(),
        },
      });
    }
    if (
      comparing &&
      method === 'GET' &&
      pathname.startsWith(catalogue + '/occurrences/') &&
      searchParams.get('kind') === 'publication' &&
      resource[1] === 'languages'
    ) {
      const frozen = releases.get(publicationId!)!;
      const row = frozen.items.find((item) => item.occurrenceId === resource[0]);
      if (row?.availability !== 'available' || row.kind !== 'chapter') return missing();
      const { catalogueId, revisionId, kind, sourceRevisionId } = frozen;
      return Response.json({
        catalogueId,
        revisionId,
        kind,
        sourceRevisionId,
        occurrenceId: row.occurrenceId,
        items: row.selectedLanguage
          ? [{ language: row.selectedLanguage, title: row.title, target: row.target, isDefault: true }]
          : [],
        nextCursor: null,
      });
    }
    if (
      method === 'GET' &&
      pathname.startsWith(catalogue + '/occurrences/') &&
      searchParams.get('kind') === 'structure'
    ) {
      const [occurrenceId, endpoint] = resource;
      const revisionId = searchParams.get('revisionId') ?? headRevisionId;
      const row = structures.get(revisionId)?.items.find((item) => item.occurrenceId === occurrenceId);
      if (row?.availability !== 'available' || row.kind !== 'chapter' || !('documentId' in row.target))
        return missing();
      const revision = { catalogueId, revisionId, kind: 'structure', sourceRevisionId: null };
      const translations =
        comparing && ((!desk && occurrenceId === id(2042)) || occurrenceId === id(2009))
          ? versions.get(id(80))?.[0]
          : translationFor(row.occurrenceId, revisionId);
      const language = searchParams.get('language');
      const occurrence =
        translations && language === alternate
          ? { ...row, target: target(translations), title: translations.title, selectedLanguage: alternate }
          : row;
      if (interruptedQuay && endpoint === 'body' && occurrenceId === id(77)) {
        interruptedQuay = false;
        return Response.json({}, { status: 503 });
      }
      if (endpoint === 'metadata') {
        if (configuredOpening && openingRead === 'editor') openingRead = 'trial';
        return Response.json({ ...revision, occurrence });
      }
      if (endpoint === 'languages')
        return Response.json({
          ...revision,
          occurrenceId,
          nextCursor: null,
          items: [
            ...(row.selectedLanguage
              ? [{ language: row.selectedLanguage, title: row.title, target: row.target, isDefault: true }]
              : []),
            ...(translations
              ? [{ language: alternate, title: translations.title, target: target(translations), isDefault: false }]
              : []),
          ],
        });
      const pin = occurrence.target;
      if (
        endpoint !== 'body' ||
        !('documentId' in pin) ||
        searchParams.get('targetDocumentId') !== pin.documentId ||
        searchParams.get('targetRevisionId') !== pin.revisionId ||
        searchParams.get('targetSha256') !== pin.sha256 ||
        (language && occurrence.selectedLanguage !== language)
      )
        return missing();
      const saved = versions.get(pin.documentId)?.find((view) => sameHostedTarget(view, pin));
      if (!saved) return missing();
      const bytes = new TextEncoder().encode(serializeDocument(saved.body));
      return Response.json({
        ...revision,
        occurrence,
        selectedLanguage: occurrence.selectedLanguage ?? null,
        document: {
          encoding: 'base64',
          canonicalBytes: btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join('')),
          sha256: pin.sha256,
          ...publicCredit(),
          licence: saved.licence,
        },
      });
    }
    if (
      (serial || manyPlaced || arranging) &&
      method === 'GET' &&
      (pathname === documents || pathname === catalogue + '/outline')
    ) {
      const start = Number(searchParams.get('cursor'));
      if (!Number.isSafeInteger(start) || start < 0 || start % 20) return missing();
      if (scenario === 'release-changing' && start) await new Promise((resolve) => setTimeout(resolve, 25));
      // A second writer renames a placement after this visit has already read it.
      if (reviseOutline && pathname === documents && start === 220) {
        reviseOutline = false;
        const entry = items[1]!;
        if (entry.kind === 'chapter' && entry.availability === 'available')
          items[1] = { ...entry, title: 'A different ferry' };
        headRevisionId = id(++sequence);
        rememberStructure();
      }
      const end = start + 20;
      if (pathname === documents) {
        const rows = [...versions.values()]
          .map(([view]) => view!)
          .filter((row) => row.documentId !== catalogueId)
          .sort((a, b) => b.revisionId.localeCompare(a.revisionId));
        return page(rows.slice(start, end), end < rows.length ? String(end) : null);
      }
      const revisionId = searchParams.get('revisionId');
      const snapshot =
        searchParams.get('kind') === 'structure' && revisionId === headRevisionId
          ? { catalogueId, revisionId, kind: 'structure', sourceRevisionId: null, items }
          : releases.get(revisionId ?? '');
      if (!snapshot || snapshot.kind !== searchParams.get('kind')) return missing();
      if (interruptRelease && snapshot.kind === 'publication' && start === 20) {
        interruptRelease = false;
        return Response.json({}, { status: 503 });
      }
      return Response.json({
        ...snapshot,
        items: snapshot.items.slice(start, end),
        nextCursor: end < snapshot.items.length ? String(end) : null,
      });
    }
    if (longSearch && method === 'GET' && pathname === `${documents}/${id(301)}/revisions`) {
      const history = versions.get(id(301))!;
      const cursor = searchParams.get('cursor');
      if (!cursor) return page(history.slice(0, 7), 'quiet');
      if (cursor === 'quiet') return page([], 'harbour');
      if (cursor === 'harbour') return page(history.slice(7));
    }
    if (searchParams.has('cursor')) return missing();
    if (method === 'GET' && pathname === inventory)
      return Response.json({ ...binding, items: book ? [book] : [], nextCursor: null });
    if (method === 'POST' && pathname === manuscripts && !first)
      return save(catalogueId, v.parse(manuscriptInput, await request.json()));
    if (!book || !first) return missing();
    if (method === 'GET' && pathname === `${inventory}/${catalogueId}`) {
      const owner = { ...binding, item: book };
      if (firstOwnerRead) {
        // A fresh fixture has no stages from a previous visit to this synthetic Book.
        firstOwnerRead = false;
        const locator = sealedStageLocator(owner);
        const previous = locator.read();
        if (previous) locator.forget(previous);
      }
      if (changeAfterReview && readingExport) {
        // Another tab swaps the first two placements just after the closing review read.
        changeAfterReview = false;
        const part = items[0];
        if (part?.kind === 'part' && part.availability === 'available') {
          const firstChapter = items[1]!;
          items[1] = { ...items[2]!, position: 0 };
          items[2] = { ...firstChapter, position: 1 };
          headRevisionId = id(++sequence);
          rememberStructure();
        }
      }
      return Response.json(owner);
    }
    const published = versions.get(catalogueId)?.find((row) => row.revisionId === first.publishedRevisionId);
    if (method === 'GET' && pathname === `${catalogue}/opening`) {
      if (!published) return missing();
      const { title, body, licence, subjectIds } = published;
      const { byline } = publicCredit();
      return Response.json({ ...target(published), title, body, licence, subjectIds, byline });
    }
    if (method === 'GET' && (pathname === catalogue || pathname === `${catalogue}/outline`)) {
      const selected = searchParams.get('revisionId');
      if (searchParams.get('kind') === 'publication') {
        const frozen = releases.get(selected ?? publicationId ?? '');
        if (!frozen) return missing();
        if (openingRead === 'trial' && selected && pathname === catalogue) {
          openingRead = 'retry';
          return Response.json({}, { status: 503 });
        }
        const { catalogueId, revisionId, kind, sourceRevisionId } = frozen;
        if (pathname === catalogue && searchParams.get('includeTitle') === '1') {
          if (!published || (scenario === 'share-withdrawn' && shared)) return missing();
          shared = true;
          return Response.json(
            { catalogueId, revisionId, kind, sourceRevisionId, title: published.title },
            { headers: { 'rezics-manuscript-opening': published.revisionId } },
          );
        }
        return Response.json(
          pathname === catalogue
            ? { catalogueId, revisionId, kind, sourceRevisionId, gamebookEntryId: entries.get(revisionId) }
            : frozen,
        );
      }
      if (searchParams.get('kind') !== 'structure' || (selected && selected !== headRevisionId)) return missing();
      const revision = { catalogueId, revisionId: headRevisionId, kind: 'structure', sourceRevisionId: null };
      return Response.json(pathname === catalogue ? revision : { ...revision, items, nextCursor: null });
    }
    if (
      method === 'POST' &&
      (pathname === `${catalogue}:prepareRelease` || pathname.startsWith(`${catalogue}/publicationPreparations/`))
    )
      return prepare(request, pathname.slice(catalogue.length), book);
    const preflight = pathname === `${catalogue}:reviewGamebook`;
    if (method === 'POST' && (preflight || pathname === `${catalogue}:publish`)) {
      const body = v.parse(hostedPublish, await request.json());
      if (preflight && !body.gamebookEntryId) return Response.json({}, { status: 400 });
      const key = preflight ? null : headers.get('idempotency-key');
      if (lostReceipt && key === lostReceipt.key)
        return Response.json({ catalogueId, revisionId: lostReceipt.revisionId });
      if (
        first.visibility !== 'published' ||
        body.expectedRevisionId !== headRevisionId ||
        body.expectedPublicationId !== publicationId ||
        body.occurrenceIds.some((key) => !items.some((item) => item.occurrenceId === key))
      )
        return stale();
      if (body.gamebookEntryId) {
        const error = inspectRelease(body.occurrenceIds, body.gamebookEntryId);
        if (error) return error;
      }
      if (preflight) return Response.json({ catalogueId, revisionId: headRevisionId });
      const result = release(body.occurrenceIds, body.gamebookEntryId);
      if (correction && scenario !== 'repeated-entry' && key && !lostReceipt && publicationId) {
        lostReceipt = { key, revisionId: publicationId };
        // Another device releases its selection before the first device recovers the receipt.
        if (scenario === 'replaced') release([id(74)]);
        return Response.json({}, { status: 503 });
      }
      return result;
    }
    if (method === 'POST' && bilingual && pathname === `${catalogue}/occurrences/${id(74)}:bindLanguage`) {
      const body = v.parse(hostedBindLanguage, await request.json());
      if (body.expectedRevisionId !== headRevisionId || body.language !== alternate || body.makeDefault) return stale();
      const pinned = body.target;
      if (pinned) {
        if (!('documentId' in pinned)) return missing();
        const saved = versions.get(pinned.documentId)?.find((view) => sameHostedTarget(view, pinned));
        if (!saved) return missing();
        translation = { ...saved, title: body.title };
      } else translation = undefined;
      headRevisionId = id(++sequence);
      rememberStructure();
      return Response.json({ catalogueId, revisionId: headRevisionId });
    }
    if (comparing && method === 'POST' && pathname === catalogue + ':replacePublishedChapter') {
      if (desk) {
        const { body } = v.parse(hostedPublicationPointRequest, {
          kind: 'replace',
          catalogueId,
          expectedViewer: author,
          idempotencyKey: JSON.parse(headers.get('idempotency-key') ?? 'null'),
          body: await request.json(),
        });
        const current = releases.get(publicationId ?? '');
        const draft = items.find((item) => item.occurrenceId === body.occurrenceId);
        const old = current?.items.find((item) => item.occurrenceId === body.occurrenceId);
        if (
          !current ||
          body.expectedPublicationId !== publicationId ||
          body.expectedRevisionId !== headRevisionId ||
          draft?.availability !== 'available' ||
          draft.kind !== 'chapter' ||
          !sameHostedTarget(draft.target, body.target) ||
          old?.availability !== 'available' ||
          old.kind !== 'chapter' ||
          !('documentId' in old.target) ||
          !('documentId' in draft.target) ||
          old.target.documentId !== draft.target.documentId
        )
          return stale();
        return freeze(current.items.map((item) => (item === old ? { ...old, target: draft.target } : item)));
      }
      // A second editor changed the order between review and confirmation.
      const first = items[0]!;
      items[0] = { ...items[1]!, position: 0 };
      items[1] = { ...first, position: 1 };
      headRevisionId = id(++sequence);
      rememberStructure();
      return stale();
    }
    if ((scenario === 'serial' || desk) && method === 'POST' && pathname === `${catalogue}:publishChapter`) {
      const input = v.parse(hostedPublicationPointRequest, {
        kind: 'publish',
        catalogueId,
        expectedViewer: author,
        idempotencyKey: JSON.parse(headers.get('idempotency-key') ?? 'null'),
        body: await request.json(),
      });
      const current = releases.get(publicationId ?? '');
      const next = desk ? items.find((item) => item.occurrenceId === input.body.occurrenceId) : items[200];
      if (
        !current ||
        !next ||
        next.availability !== 'available' ||
        next.kind !== 'chapter' ||
        input.kind !== 'publish' ||
        input.body.expectedPublicationId !== publicationId ||
        input.body.expectedRevisionId !== headRevisionId ||
        input.body.occurrenceId !== next.occurrenceId ||
        !sameHostedTarget(input.body.target, next.target) ||
        input.body.parentId ||
        input.body.beforeOccurrenceId ||
        input.body.selectedAncestors.length ||
        current.items.some((item) => item.occurrenceId === next.occurrenceId)
      )
        return stale();
      return freeze([...current.items, next]);
    }
    if (arranging && method === 'POST' && pathname === catalogue + ':revise') {
      const key = headers.get('idempotency-key');
      const bytes = await request.text();
      if (!key) return missing();
      if (arrangementReceipt?.key === key)
        return arrangementReceipt.bytes === bytes
          ? Response.json({ catalogueId, revisionId: arrangementReceipt.revisionId })
          : stale();
      const { expectedRevisionId, placements } = v.parse(hostedRevise, JSON.parse(bytes));
      if (headRevisionId !== expectedRevisionId) return stale();
      const existing = new Map(items.map((item) => [item.occurrenceId, item]));
      const next: typeof items = [];
      for (const entry of placements) {
        if (entry.kind === 'part') {
          next.push({ ...entry, availability: 'available', target: null });
          continue;
        }
        const old = existing.get(entry.occurrenceId);
        const pin = entry.target;
        if (!('documentId' in pin) || !versions.get(pin.documentId)?.some((view) => sameHostedTarget(view, pin)))
          return stale();
        next.push({
          ...entry,
          availability: 'available',
          ...(old?.availability === 'available' && old.kind === 'chapter' && old.selectedLanguage
            ? { selectedLanguage: old.selectedLanguage }
            : {}),
        });
      }
      items.splice(0, items.length, ...next);
      headRevisionId = id(++sequence);
      rememberStructure();
      arrangementReceipt = { key, bytes, revisionId: headRevisionId };
      return Response.json({ catalogueId, revisionId: headRevisionId });
    }
    if (method === 'POST' && pathname === `${catalogue}:updateDraftPoint`) {
      const { expectedRevisionId, occurrenceId, title, target } = v.parse(hostedDraftPointUpdate, await request.json());
      const index = items.findIndex((item) => item.occurrenceId === occurrenceId);
      const item = items[index];
      if (
        expectedRevisionId !== headRevisionId ||
        !item ||
        item.kind !== 'chapter' ||
        item.availability !== 'available' ||
        !target ||
        !('documentId' in target) ||
        !('documentId' in item.target) ||
        item.target.documentId !== target.documentId ||
        !versions.get(target.documentId)?.some((view) => sameHostedTarget(view, target))
      )
        return stale();
      items[index] = { ...item, target, title };
      headRevisionId = id(++sequence);
      rememberStructure();
      return Response.json({ catalogueId, revisionId: headRevisionId });
    }
    if (method === 'POST' && pathname === `${catalogue}:appendRootChapter`) {
      const body = v.parse(hostedRootAppend, await request.json());
      if (changed) {
        changed = false;
        headRevisionId = id(++sequence);
      }
      const pinned = body.target;
      if (
        body.expectedRevisionId !== headRevisionId ||
        !('documentId' in pinned) ||
        !versions.get(pinned.documentId)?.some((view) => sameHostedTarget(view, pinned))
      )
        return stale();
      if (items.length >= 20 && !manyPlaced && !desk) return missing();
      items.push({
        kind: 'chapter',
        availability: 'available',
        occurrenceId: body.occurrenceId,
        parentId: null,
        position: items.length,
        title: body.title,
        target: pinned,
      });
      headRevisionId = id(++sequence);
      rememberStructure();
      return Response.json({ catalogueId, revisionId: headRevisionId });
    }
    if (pathname === documents) {
      if (method === 'GET')
        return page([...versions.entries()].filter(([key]) => key !== catalogueId).map(([, history]) => history[0]!));
      if (method === 'POST' && (scenario === 'returning-author' || manyPlaced || desk || versions.size <= 20)) {
        const bytes = await request.text();
        const key = headers.get('idempotency-key');
        if (lostDraft && lostDraft.key === key)
          return lostDraft.bytes === bytes ? Response.json(lostDraft.receipt, { status: 201 }) : stale();
        const draft = v.parse(manuscriptInput, JSON.parse(bytes));
        const documentId = id(++sequence);
        const receipt = await save(documentId, draft);
        if (scenario === 'interrupted' && key && !lostDraft) {
          lostDraft = { key, bytes, receipt: target(versions.get(documentId)![0]!) };
          return Response.json({}, { status: 503 });
        }
        if (advanceFirstSave) {
          advanceFirstSave = false;
          await save(documentId, { ...draft, body: fromPlainText('The second ticket was a return.', 'blocks') });
        }
        return receipt;
      }
    }
    if (method === 'PUT' && pathname === `${manuscripts}/${catalogueId}/visibility`) {
      const key = headers.get('idempotency-key');
      if (lostOpening && lostOpening.key === key) return Response.json(lostOpening.receipt);
      if (headers.get('if-match') !== JSON.stringify(first.revisionId)) return stale();
      const { visibility } = v.parse(
        v.strictObject({ visibility: v.picklist(['draft', 'published']) }),
        await request.json(),
      );
      const response = await save(catalogueId, first, visibility);
      if (scenario === 'opening-update' && visibility === 'published' && response.ok && key && !lostOpening) {
        lostOpening = { key, receipt: target(versions.get(catalogueId)![0]!) };
        return Response.json({}, { status: 503 });
      }
      return response;
    }
    if (pathname.startsWith(documents + '/')) {
      const documentId = pathname.slice(documents.length + 1).split('/')[0]!;
      if (
        returningScene &&
        method === 'GET' &&
        documentId === id(73) &&
        searchParams.get('revisionId') === id(103) &&
        ++earlierReads === 2
      ) {
        if (scenario === 'scene-denied') return Response.json({}, { status: 403 });
        if (scenario === 'scene-stale')
          await save(documentId, {
            title: chapter.title,
            body: crossingScene(true),
            licence: 'LicenseRef-rezics-terms',
            subjectIds: [id(32)],
          });
      }
      if (changeScene && method === 'GET' && documentId === id(73) && !searchParams.has('revisionId')) {
        changeScene = false;
        await save(documentId, {
          title: 'A ticket for two',
          body: crossingScene(true),
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [],
        });
      }
      const history = versions.get(documentId);
      const head = history?.[0];
      if (!history || !head) return missing();
      if (method === 'GET' && pathname === `${documents}/${documentId}/revisions`) return page(history);
      if (pathname !== `${documents}/${documentId}`) return missing();
      if (method === 'GET') {
        if (changeAfterReview && documentId === catalogueId && searchParams.has('revisionId')) readingExport = true;
        if (interruptedPreview && documentId === id(76) && searchParams.has('revisionId')) {
          interruptedPreview = false;
          return Response.json({}, { status: 503 });
        }
        const selected = searchParams.get('revisionId') ?? head.revisionId;
        const view = history.find((version) => version.revisionId === selected);
        if (!view) return missing();
        return Response.json(
          {
            ...view,
            headRevisionId: head.revisionId,
            visibility: head.visibility,
            publishedRevisionId: head.publishedRevisionId,
            openingChanged: head.openingChanged,
          },
          { headers: { etag: JSON.stringify(head.revisionId) } },
        );
      }
      if (method === 'PUT') {
        if (parallel && documentId === id(73) && phoneSaves < (scenario === 'parallel' ? 2 : 1)) {
          if (scenario === 'parallel-move') {
            headRevisionId = id(++sequence);
            items.push({ ...items[0]!, occurrenceId: id(910), position: 1, title: 'Back across the water' });
            rememberStructure();
          }
          await save(documentId, phoneRevision(head, ++phoneSaves));
          return stale();
        }
        if (concurrentEdit && documentId !== catalogueId && documentId !== id(76)) {
          concurrentEdit = false;
          await save(documentId, {
            title: head.title,
            body: fromPlainText(chapter.text + ' One ticket was dated tomorrow.', 'blocks'),
            licence: head.licence,
            subjectIds: head.subjectIds,
          });
          return stale();
        }
        if (headers.get('if-match') !== JSON.stringify(head.revisionId)) return stale();
        return save(documentId, v.parse(manuscriptInput, await request.json()));
      }
    }
    return missing();
  };
}

export function prepareManuscript(
  scenario: Scenario,
  { allowNewBook = false, library = false, series = false, penNames = 0, interruptEarlier = false } = {},
) {
  return () => {
    const respond = manuscriptResponses(scenario);
    // A returning writer can start a separate book without replacing the original or its chapters.
    const offset = 10_000;
    const additional = allowNewBook ? manuscriptResponses('empty', offset) : null;
    const newId = bookId(offset);
    const prefixes = [inventory, cataloguePath(catalogueId), manuscripts];
    if (additional) prefixes.push(cataloguePath(newId));
    const shelves = new Map<string, ReturnType<typeof manuscriptResponses>>();
    if (series) {
      // Real manuscript routes for every row. The last three books share a title and creation time.
      for (let index = 100; index > 0; index--) {
        const offset = (index + 1) * 10_000;
        const title =
          index <= 2 ? opening.title : index === 92 ? 'The Last Ferry · Autumn' : 'The coast road · ' + index;
        shelves.set(bookId(offset), manuscriptResponses(index === 2 ? 'published' : 'saved', offset, title));
        prefixes.push(cataloguePath(bookId(offset)));
      }
    } else if (library) {
      for (let index = 0; index < 20; index++) {
        const title =
          index < 2
            ? 'A house on the estuary'
            : index === 2
              ? 'Letters from the Society for the Preservation of Disused Harbour Lights and Other Coastal Landmarks'
              : 'The coast road · ' + (20 - index);
        const offset = (index + 2) * 10_000;
        shelves.set(bookId(offset), manuscriptResponses('saved', offset, title));
        prefixes.push(cataloguePath(bookId(offset)));
      }
    }
    let unavailable = true;
    let earlierInterrupted = false;
    const previous = globalThis.fetch;
    const recorded = new Proxy(previous, {
      async apply(fetch, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
        const url = new URL(input instanceof Request ? input.url : input, window.location.href);
        if (url.origin === storyKernelOrigin && (scenario === 'first-references' || scenario === 'opening-update')) {
          const subjectId = [id(31), id(32), id(33)].find((value) => url.pathname === '/v1/subjects/' + value);
          if (subjectId) {
            if (subjectId === id(33) && unavailable) {
              unavailable = false;
              return Response.json({}, { status: 503 });
            }
            const labels = { en: subjectId === id(33) ? 'The Landing Lamps' : opening.title };
            return Response.json({
              subject: { id: subjectId, type: 'schema:Book', labels, context: PAGE_GLOBAL_CONTEXT },
            });
          }
        }
        if (url.origin === storyKernelOrigin && prefixes.some((prefix) => url.pathname.startsWith(prefix))) {
          const request = new Request(input, init);
          const { pathname } = url;
          if (
            interruptEarlier &&
            !earlierInterrupted &&
            pathname.endsWith('/outline/chapters') &&
            url.searchParams.has('throughChapter')
          ) {
            earlierInterrupted = true;
            return Response.json({}, { status: 503 });
          }
          if (library) {
            if (request.method === 'GET' && pathname === inventory) {
              const cursor = url.searchParams.get('cursor');
              const addresses = series ? [null, 'middle', 'autumn', 'summer', 'spring', 'winter'] : [null, 'middle'];
              const pageIndex = addresses.indexOf(cursor);
              if (pageIndex >= 0) {
                const nextCursor = addresses[pageIndex + 1] ?? 'older';
                if (cursor === 'middle') return Response.json({ ...binding, items: [], nextCursor });
                const start = Math.max(0, pageIndex - 1) * 20;
                url.searchParams.delete('cursor');
                const before = Array.from(shelves.values()).slice(start, start + 20);
                const rows = await Promise.all(
                  before.map(async (handler) => {
                    const page = await (await handler)(new Request(url, request));
                    return ((await page.json()) as HostedOwnerInventory).items[0]!;
                  }),
                );
                return Response.json({ ...binding, items: rows, nextCursor });
              }
              if (series && cursor === 'older' && unavailable) {
                unavailable = false;
                return Response.json({}, { status: 503 });
              }
              if (cursor !== 'older') return missing();
              url.searchParams.delete('cursor');
            }
            for (const [book, handler] of shelves) {
              if (
                pathname === inventory + '/' + book ||
                pathname.startsWith(manuscripts + '/' + book + '/') ||
                pathname.startsWith(cataloguePath(book))
              )
                return (await handler)(request);
            }
          }
          const next = await additional;
          if (
            next &&
            ((request.method === 'POST' && pathname === manuscripts) ||
              pathname === `${inventory}/${newId}` ||
              pathname.startsWith(`${manuscripts}/${newId}/`) ||
              pathname.startsWith(cataloguePath(newId)))
          ) {
            return next(request);
          }
          const current = await respond;
          const read = library && pathname === inventory ? new Request(url, request) : request;
          const response = await current(read);
          if (!next || !response.ok || request.method !== 'GET' || pathname !== inventory) return response;
          const inventoryResponse = await next(read);
          const extra = (await inventoryResponse.json()) as HostedOwnerInventory;
          if (!extra.items.length) return response;
          const page = (await response.json()) as HostedOwnerInventory;
          return Response.json({ ...page, items: [...extra.items, ...page.items] });
        }
        return fetch(input, init);
      },
    });
    // The recorded Website session has no token epoch. Bind only the manuscript port to this
    // constructed author. The installed client still validates the selected viewer, bytes and receipts.
    const client = createKernelClient(storyKernelOrigin, { fetch: recorded });
    const native = createManuscriptNative(client, author);
    const previousBylines = bylineRequests.send;
    setFakeAgentClaims(penNames);
    bylineRequests.send = (data, signal) => bylinePage(client, 'Bearer story', data, signal);
    const original = { ...manuscriptNative };
    const release = prepareStoryServerRequests();
    Object.assign(manuscriptNative, native);
    globalThis.fetch = recorded;
    return () => {
      if (globalThis.fetch === recorded) globalThis.fetch = previous;
      bylineRequests.send = previousBylines;
      setFakeAgentClaims(0);
      if (manuscriptNative.readDocument === native.readDocument) Object.assign(manuscriptNative, original);
      release();
    };
  };
}
