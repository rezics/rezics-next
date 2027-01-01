import { VndbLabels } from '../../../library/personal-list-import/labels';
import { ImportPageContent } from '../../../library/personal-list-import/catalogue-target';
import { VndbRemoved } from '../../../library/personal-list-import/states';
import { vndbReceiptRows } from '../../../library/personal-list-import/result-export';
import { VndbResultList } from '../../../library/personal-list-import/result-list';
import type { VndbEffect } from '../../../library/personal-list-import/controller';
import { VNDB_PAGE, type VndbOutcome } from '../../../library/personal-list-import/contract';
import { useEffect, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PersonalVndbImportPage } from '../../../library/personal-list-import/page';
import { VndbImportPortContext } from '../../../library/personal-list-import/port';
import {
  VNDB_LIFECYCLE_REVIEW,
  VNDB_LIFECYCLE_SCORE_REVIEW,
  VNDB_LIFECYCLE_TARGET,
  VNDB_LIFECYCLE_UPLOAD,
  VNDB_LIFECYCLE_XML,
  vndbLifecycleChangedRow,
  vndbLifecyclePage,
  vndbLifecycleLibraryPage,
  vndbLifecyclePort,
  vndbLifecyclePreviewRow,
  vndbLifecycleReviewedRow,
  vndbLifecycleUnmatchedRow,
  vndbLifecycleZeroClearRow,
} from '../../../library/personal-list-import/lifecycle';
import type { VndbVisit } from '../../../library/personal-list-import/visit';
import { ImportLibraryReaderContext } from '../../../library/showcase-import-return/current';
import type { ImportLibraryPage, ImportLibraryRead } from '../../../library/showcase-import-return/read';
import { m } from '../../../paraglide/messages.js';
import { cataloguePreviews } from './catalogue';
import { reviewId, reviewMedia } from '../../../kernel/fixtures/collection-showcase';
import { vndbReviewHref } from '../../../library/personal-list-import/address';
import { PageStory, PatternStory } from '../../page';
import { prepareRetainedVndb, retainedVndbBatches, retainedVndbId } from '../../../kernel/fake/vndb-import';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { vndbStateLabel } from '../../../library/personal-list-import/review-status';
import { prepareVndbReview, reviewUpload, vndbReviewRequests } from '../../../kernel/fake/vndb-review';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { Button } from '@rezics/ui/shadcn/button';

const viewerId = '00000000-0000-4000-8000-000000000011';

function illustrativeLibraryPage(): ImportLibraryPage {
  const page = vndbLifecycleLibraryPage();
  const first = page.libraryEntries[0]!;
  const libraryEntries = [
    first,
    {
      ...first,
      updatedAt: '2026-11-05T12:34:00Z',
      activeProgressSession: {
        mode: 'scalar_amount' as const,
        unit: 'page',
        amount: '0',
        total: '12',
        completedUnitCount: 0,
        locator: null,
      },
    },
    {
      ...page.libraryEntries[2]!,
      subject: null,
      activeProgressSession: {
        mode: 'cursor_position' as const,
        unit: 'page',
        amount: null,
        total: null,
        completedUnitCount: 0,
        locator: 'Native position without a total',
      },
    },
  ];
  if (page.viewerFacts?.state !== 'current') throw new Error('The Library fixture needs current vote facts.');
  const facts = page.viewerFacts;
  return {
    ...page,
    libraryEntries,
    viewerFacts: {
      ...facts,
      rows: libraryEntries.map((entry, index) => ({
        ...facts.rows[index]!,
        rowKey: String(index),
        subjectId: entry.subjectId,
        entry: {
          state: 'present',
          incarnationId: null,
          audience: 'private' as const,
          entryState: entry.state,
          revision: entry.revision,
        },
        vote: facts.rows[index === 0 ? 1 : index === 1 ? 0 : 2]!.vote,
      })),
    },
  };
}

type Scenario =
  | 'labels'
  | 'catalogue'
  | 'large-library'
  | 'upload'
  | 'review'
  | 'jump'
  | 'score'
  | 'changed'
  | 'results'
  | 'library'
  | 'signed-out'
  | 'cleanup-unknown'
  | 'refused-review'
  | 'cleanup-missing'
  | 'cleanup-unavailable';
function VndbImportStory({ scenario = 'upload' }: { scenario?: Scenario }) {
  const [readerVersion, setReaderVersion] = useState(0);
  const libraryReader = useMemo(() => {
    const page = illustrativeLibraryPage();
    // Reuse even the observation object: successful revision replacement must still retire detail.
    const observation: ImportLibraryRead = { state: 'current', page };
    let reads = 0;
    return async (): Promise<ImportLibraryRead> => (++reads === 2 ? { state: 'unavailable' } : observation);
  }, [readerVersion]);
  const port = useMemo(() => {
    const matched =
      scenario === 'changed'
        ? vndbLifecycleChangedRow()
        : scenario === 'catalogue' ||
            scenario === 'refused-review' ||
            scenario === 'score' ||
            scenario === 'results' ||
            scenario === 'jump'
          ? vndbLifecycleReviewedRow()
          : vndbLifecyclePreviewRow();
    const zero = vndbLifecycleZeroClearRow();
    if (scenario === 'catalogue') {
      matched.title = 'Tidebound';
      const second = reviewMedia[1]!;
      zero.title = second.labels.en!;
      zero.target = { ...zero.target!, targetId: second.id };
      zero.match = { status: 'matched', candidates: [second.id] };
    }
    if (scenario === 'jump') {
      matched.decision = null;
      zero.decision = {
        reviewId: VNDB_LIFECYCLE_REVIEW,
        status: 'skipped',
        targetId: null,
        state: null,
        baseline: null,
        replace: false,
        action: 'skip',
        progress: null,
      };
    }
    const rows = [matched, zero, { ...vndbLifecycleUnmatchedRow(), ordinal: 2 }];
    if (scenario === 'large-library') {
      const titles = [
        'The Waterline',
        '星月夜',
        'The Last Ferry',
        'West Pier',
        'Winter in June',
        'The Wild Pear',
        'After the Storm',
      ];
      for (let ordinal = rows.length; ordinal < 157; ordinal++) {
        const title = titles[ordinal % titles.length]!;
        rows.push({
          ...vndbLifecycleUnmatchedRow(),
          ordinal,
          title: title + ' · ' + (1 + Math.floor(ordinal / titles.length)),
          identifier: { provider: 'vndb', kind: 'vn', value: 'v' + (5000 + ordinal) },
          ...(title === 'The Last Ferry'
            ? {
                fields: { score: matched.fields.score! },
                nativeScore: { ...matched.nativeScore, currentVote: { state: 'unavailable' as const } },
              }
            : {}),
        });
      }
    }
    const page = vndbLifecyclePage(rows);
    let firstReview = true;
    let firstApply = true;
    let firstCleanup = true;
    const base = vndbLifecyclePort(page);
    return {
      ...base,
      async page(command) {
        const result = await base.page(command);
        if (result.kind !== 'page' || scenario !== 'large-library') return result;
        const end = command.offset + VNDB_PAGE;
        return {
          ...result,
          value: {
            ...result.value,
            rows: result.value.rows.slice(command.offset, end),
            next: end < result.value.total ? end : null,
          },
        };
      },
      async review(command) {
        if (scenario === 'refused-review' && firstReview) {
          firstReview = false;
          return { kind: 'unavailable', status: 503 };
        }
        return base.review(command);
      },
      async apply(command) {
        if (firstApply) {
          firstApply = false;
          return { kind: 'unknown', command };
        }
        return base.apply(command);
      },
      async cancel() {
        return { kind: 'cancelled' };
      },
      async delete(command) {
        if (firstCleanup && scenario.startsWith('cleanup-')) {
          firstCleanup = false;
          if (scenario === 'cleanup-missing') return { kind: 'not-found', status: 404 };
          return scenario === 'cleanup-unknown' ? { kind: 'unknown', command } : { kind: 'unavailable', status: 503 };
        }
        return { kind: 'deleted' };
      },
    } satisfies typeof base;
  }, [scenario]);
  const visit = useMemo<VndbVisit>(() => {
    const controller = new AbortController();
    return {
      subject: viewerId,
      csrfToken: 'story-csrf',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    };
  }, []);
  useEffect(() => {
    if (scenario === 'labels')
      return cataloguePreviews({
        [VNDB_LIFECYCLE_TARGET]: {
          id: VNDB_LIFECYCLE_TARGET,
          type: 'schema:VideoGame',
          labels: { en: 'The Last Ferry' },
          description: 'A night crossing with one passenger left to find.',
          color: '#234a59',
        },
      });
  }, [scenario]);
  if (scenario === 'labels') {
    const row = { ...vndbLifecycleReviewedRow(), labels: ['Playing', 'Detective', 'Winter'] };
    const labelId = reviewId(812);
    return (
      <PatternStory path="/library/import-vndb" visitor="Signed In" accountId={viewerId}>
        <ImportPageContent upload={VNDB_LIFECYCLE_UPLOAD} className="mx-auto min-w-0 max-w-5xl p-4">
          <VndbLabels
            uploadId={VNDB_LIFECYCLE_UPLOAD}
            rows={[row]}
            visible={[row]}
            visit={visit}
            disabled={false}
            onHold={() => {}}
            send={async (command) =>
              command.kind === 'page'
                ? {
                    kind: 'page',
                    names: { [labelId]: 'Mystery' },
                    page: {
                      uploadId: VNDB_LIFECYCLE_UPLOAD,
                      previewId: reviewId(814),
                      expiresAt: '2027-01-02T00:00:00Z',
                      state: 'reviewed',
                      total: 2,
                      next: null,
                      limits: {
                        rows: 8,
                        mappings: 8,
                        items: 64,
                        page: 8,
                        selectionBytes: 16384,
                        sourceNameBytes: 1024,
                        applyMs: 5000,
                      },
                      mappings: [
                        {
                          source: 'Detective',
                          target: { labelId, revision: 2 },
                          admission: 'ready',
                          label: { id: labelId, revision: 2 },
                          reason: null,
                        },
                        {
                          source: 'Winter',
                          target: { name: 'Snow season' },
                          admission: 'ready',
                          label: null,
                          reason: null,
                        },
                      ],
                      items: [0, 1].map((item) => ({
                        item,
                        ordinal: 0,
                        reviewId: VNDB_LIFECYCLE_REVIEW,
                        sourceDigest: 'source',
                        subjectId: VNDB_LIFECYCLE_TARGET,
                        source: 'explicit',
                        mapping: item,
                        assignment: null,
                        status: 'ready' as const,
                        result: null,
                      })),
                    },
                  }
                : { kind: 'refused' }
            }
          />
        </ImportPageContent>
      </PatternStory>
    );
  }
  if (scenario === 'catalogue' || scenario === 'large-library')
    return (
      <VndbImportPortContext.Provider value={port}>
        <PageStory
          visitor="Signed In"
          accountId={viewerId}
          prepareSessionOnEntry
          prepareFixture={prepareCatalogue}
          path={vndbReviewHref({ uploadId: VNDB_LIFECYCLE_UPLOAD, offset: 0 })}
        />
      </VndbImportPortContext.Provider>
    );
  const retained = scenario !== 'upload' && scenario !== 'signed-out' && scenario !== 'library';
  return (
    <PatternStory
      path="/library/import-vndb"
      visitor={scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}
      accountId={viewerId}
    >
      <aside className="mx-auto max-w-5xl space-y-2 border-b p-4 text-sm">
        {scenario === 'refused-review' ? (
          <p>
            Change the first row’s vote or Library status. The first replacement fails. Refresh the page to inspect what
            remains selected, then save a new choice.
          </p>
        ) : null}
        {scenario.startsWith('cleanup-') ? (
          <p>
            Choose Replace XML export and submit the sample. The first removal is not acknowledged. Retry that removal,
            choose a newer replacement, or withdraw replacement while removal remains pending. Cleanup never reopens the
            old review or reverses acknowledged Library and score effects.
          </p>
        ) : null}
        <p>
          Illustrative contract-shaped fixtures using the production route. Matched, unmatched and source-zero items
          retain their provider identity. Review Library state, Progress and score independently. A native score
          requires confirmation; uploading alone has no vote effect. The first apply loses its acknowledgement; exact
          retry reports state acceptance and score unavailability separately. Use the existing result actions and
          Library return. Opening stays still; locale and viewport changes are manual.
        </p>
        {scenario === 'library' ? (
          <Button type="button" variant="link" size="sm" onClick={() => setReaderVersion((value) => value + 1)}>
            Replace illustrative Library source
          </Button>
        ) : null}
        <a
          className="underline"
          download="vndb-illustrative.xml"
          href={`data:application/xml,${encodeURIComponent(VNDB_LIFECYCLE_XML)}`}
        >
          Download illustrative export
        </a>
      </aside>
      <VndbImportPortContext.Provider value={port}>
        <ImportLibraryReaderContext.Provider value={libraryReader}>
          <PersonalVndbImportPage
            visit={scenario === 'signed-out' ? null : visit}
            libraryReturn={scenario === 'library'}
            {...(retained ? { address: { uploadId: VNDB_LIFECYCLE_UPLOAD, offset: 0 } } : {})}
          />
        </ImportLibraryReaderContext.Provider>
      </VndbImportPortContext.Provider>
    </PatternStory>
  );
}
const meta = {
  title: 'Library/Imports/VNDB Import',
  id: 'pages-library-vndb-import',
  component: VndbImportStory,
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'library_portability', 'library_vndb.preview', 'reading_progress', 'collections'],
  },
} satisfies Meta<typeof VndbImportStory>;
export default meta;
type Story = StoryObj<typeof meta>;
function prepareCatalogue() {
  const ferry = {
    id: reviewId(178),
    type: 'schema:VideoGame' as const,
    labels: { en: 'The Last Ferry' },
    description: 'A night crossing with one passenger left to find.',
    color: '#234a59',
  };
  return cataloguePreviews({
    [VNDB_LIFECYCLE_TARGET]: reviewMedia[0]!,
    [reviewMedia[1]!.id]: reviewMedia[1]!,
    [ferry.id]: ferry,
  });
}
const retainedAddress = vndbReviewHref({ uploadId: retainedVndbId, offset: 0 });
function prepareRetainedReview(pause = false) {
  const tidebound = vndbLifecycleReviewedRow();
  tidebound.ordinal = 1;
  tidebound.title = 'Tidebound';
  const game = reviewMedia[1]!;
  const orchard = vndbLifecycleZeroClearRow();
  orchard.ordinal = 0;
  orchard.title = game.labels.en!;
  orchard.target = { ...orchard.target!, targetId: game.id };
  orchard.match = { status: 'matched', candidates: [game.id] };
  orchard.decision = { ...tidebound.decision!, targetId: game.id, reviewId: reviewId(249) };
  const releaseUpload = prepareRetainedVndb(
    viewerId,
    {
      ...vndbLifecyclePage([orchard, tidebound]),
      uploadId: retainedVndbId,
    },
    pause,
  );
  const releaseCatalogue = prepareCatalogue();
  return () => {
    releaseCatalogue();
    releaseUpload();
  };
}

function retainedReview(accountId: string, pause = false) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      prepareSessionOnEntry
      prepareFixture={() => prepareRetainedReview(pause)}
      path={retainedAddress}
    />
  );
}

async function applyRetainedReview(canvasElement: HTMLElement, pause = false) {
  const view = within(canvasElement);
  await userEvent.click(await view.findByRole('button', { name: m.library_vndb_confirm_selection({ count: 3 }) }));
  await userEvent.click(await view.findByRole('button', { name: m.library_vndb_apply_selection({ count: 3 }) }));
  const results = () =>
    [...canvasElement.querySelectorAll('[data-vndb-result]')].map((row) => [
      row.getAttribute('data-vndb-row'),
      row.getAttribute('data-vndb-result'),
    ]);
  if (pause) {
    const resume = await view.findByRole('button', { name: m.library_vndb_resume({ count: 2 }) });
    await expect(results()).toEqual([
      ['0', 'applied'],
      ['1', 'unattempted'],
      ['1', 'unattempted'],
    ]);
    await userEvent.click(resume);
  }
  await view.findByText(m.library_vndb_effect_progress({ applied: 3, total: 3 }));
  await expect(results()).toEqual([
    ['0', 'applied'],
    ['1', 'applied'],
    ['1', 'applied'],
  ]);
  const second = { ordinal: 1, reviewId: VNDB_LIFECYCLE_REVIEW };
  await expect(retainedVndbBatches()).toEqual([
    [{ ordinal: 0, reviewId: reviewId(249) }, second],
    [second],
    ...(pause ? [[second]] : []),
    [{ ordinal: 1, scoreReviewId: VNDB_LIFECYCLE_SCORE_REVIEW }],
  ]);
}

export const ImportDeadline: Story = {
  name: 'Owner confirms once and the remaining changes finish after a partial receipt',
  render: () => retainedReview(viewerId),
  play: ({ canvasElement }) => applyRetainedReview(canvasElement),
};

export const ResumeRemaining: Story = {
  name: 'A deadline without progress pauses for Resume',
  render: () => retainedReview(viewerId, true),
  tags: ['!dev'],
  play: ({ canvasElement }) => applyRetainedReview(canvasElement, true),
};

export const DifferentMember: Story = {
  name: 'Another member opens the same private upload link',
  render: () => retainedReview('00000000-0000-4000-8000-000000000012'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.library_import_missing_upload());
    await expect(view.getByRole('button', { name: m.library_vndb_upload() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.library_bangumi_discard() })).toBeNull();
    await expect(canvasElement.querySelector('[data-vndb-row], [data-vndb-confirm], [data-vndb-result]')).toBeNull();
    await expect(retainedVndbBatches()).toEqual([]);
  },
};

export const CatalogueReview: Story = {
  args: { scenario: 'catalogue' },
};
export const PrivateLabelReview: Story = { args: { scenario: 'labels' } };
export const Upload: Story = { args: { scenario: 'upload' } };
export const Review: Story = { args: { scenario: 'review' } };
export const LargeLibrary: Story = { args: { scenario: 'large-library' } };
export const JumpToUnrecordedChoice: Story = {
  args: { scenario: 'jump' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole('searchbox', { name: m.rwimportjump_find() });
    const title = canvas.getByRole('heading', { level: 3, name: 'Unmatched private title' });
    const row = within(title.closest('li')!);
    await expect(row.getByRole('combobox', { name: m.library_vndb_target_search() })).toBeVisible();
    await expect(row.queryAllByRole('button', { pressed: true })).toHaveLength(0);
    await expect(row.queryByRole('combobox', { name: m.library_vndb_state_label() })).toBeNull();
    const skip = row.getByRole('button', { name: m.library_vndb_action_skip() });
    await userEvent.click(skip);
    await expect(skip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.type(search, 'Unmatched');
    await expect(canvas.getByText(m.rwimportjump_find())).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Unmatched private title/ })).toBeVisible();
    await userEvent.clear(search);
    const next = canvas.getByRole('button', { name: m.rwimportjump_next() });
    next.focus();
    await userEvent.keyboard('{Enter}');
    // A recorded score and a recorded skip count. The unsaved skip on this row does not.
    await expect(title).toHaveFocus();
    await expect(skip).toHaveAttribute('aria-pressed', 'true');
    await expect(canvasElement.querySelectorAll('[data-vndb-row]')).toHaveLength(3);
  },
};
export const ScoreReview: Story = { args: { scenario: 'score' } };
const gameStates = definitions.release.libraryProfiles['game.playing'].entryStateSet.states.map(({ id, labels }) => ({
  id,
  labels,
}));
const tideboundGames = [
  reviewMedia[0]!,
  {
    ...reviewMedia[0]!,
    id: reviewId(2742),
    labels: { en: 'Tidebound: The Cartographer’s Return' },
    color: '#345548',
    art: 112,
  },
];

function prepareSavedChoices(start: 'preview' | 'reviewed' = 'preview') {
  const rows = tideboundGames.map((game, ordinal) => {
    const row = vndbLifecyclePreviewRow({
      ordinal,
      title: game.labels.en!,
      identifier: { provider: 'vndb', kind: 'vn', value: ordinal ? 'v124' : 'v123' },
      match: { status: 'matched', candidates: [game.id] },
      target: { targetId: game.id, states: gameStates, baseline: null },
    });
    if (ordinal)
      row.nativeScore = {
        ...row.nativeScore,
        currentVote: { state: 'set', units: 0, revision: 4, at: '2026-11-04T00:01:00Z' },
      };
    if (ordinal && start === 'reviewed') {
      const previous = vndbLifecycleReviewedRow();
      const baseline = { state: 'planned', revision: 3, incarnationId: reviewId(313) };
      const score = previous.scoreDecision;
      if (!row.target || !previous.decision || !score || !('action' in score))
        throw new Error('Expected a reviewed work');
      row.target.baseline = baseline;
      row.decision = { ...previous.decision, targetId: game.id, state: 'completed', baseline, replace: true };
      row.scoreDecision = { ...score, targetId: game.id, units: 16, currentVote: row.nativeScore.currentVote };
    }
    return row;
  });
  const release = prepareVndbReview(viewerId, { ...vndbLifecyclePage(rows), uploadId: reviewUpload });
  const releaseGames = cataloguePreviews(Object.fromEntries(tideboundGames.map((game) => [game.id, game])));
  return () => {
    releaseGames();
    release();
  };
}

const prepareEdit = () => prepareSavedChoices('reviewed');

function savedChoicesPage(prepareFixture: typeof prepareEdit) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={viewerId}
      prepareSessionOnEntry
      prepareFixture={prepareFixture}
      path={vndbReviewHref({ uploadId: reviewUpload, offset: 0 })}
    />
  );
}

export const EditSavedMatch: Story = {
  name: 'Editing the same match preserves status, vote and approval',
  tags: ['!dev'],
  render: () => savedChoicesPage(prepareEdit),
  play: async ({ canvasElement }) => {
    const edit = await within(canvasElement).findByRole('button', { name: m.library_vndb_edit_state() });
    const row = within(edit.closest('article')!);
    const button = (name: string) => row.getByRole('button', { name });
    const field = (name: string) => row.getByRole('combobox', { name });
    const check = (name: string) => row.getByRole('checkbox', { name });
    const approvals = [
      m.library_bangumi_replace(),
      m.library_vndb_score_replace_vote(),
      m.library_vndb_score_consent_apply_vote(),
    ];

    await userEvent.click(edit);
    await chooseSelectValue(field(m.library_vndb_state_label()), 'paused');
    await userEvent.click(button(m.library_vndb_score_use_candidate()));
    await chooseSelectValue(field(m.library_vndb_score_units()), '12');
    for (const label of approvals) await userEvent.click(check(label));

    const selected = button(m.library_vndb_match_selected());
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await expect(selected).toHaveAttribute('aria-disabled', 'true');
    selected.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(button(m.library_import_state()));
    await userEvent.click(button(m.library_vndb_score_use_candidate()));
    await expectSelectValue(field(m.library_vndb_state_label()), 'paused');
    await expectSelectValue(field(m.library_vndb_score_units()), '12');
    for (const label of approvals) await expect(check(label)).toBeChecked();

    await userEvent.type(field(m.library_vndb_target_search()), 'Journey');
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Journey/ }));
    await expect(await row.findByText(m.library_vndb_match_unsaved())).toBeVisible();
    await userEvent.click(button(m.library_vndb_use_match()));
    await expect(field(m.library_vndb_target_search())).toHaveValue('');
    await expectSelectValue(field(m.library_vndb_state_label()), '');
    await expect(check(m.library_bangumi_replace())).not.toBeChecked();
    await expect(button(m.library_vndb_score_use_candidate())).toHaveAttribute('aria-pressed', 'false');
    await expect(row.getByText(m.library_vndb_score_selected_vote({ units: 16 }))).toBeVisible();
    await expect(vndbReviewRequests()).toEqual(['read:0']);
  },
};

export const UnchangedReopen: Story = {
  name: 'Return to saved Library choices and votes before applying',
  render: () => savedChoicesPage(prepareSavedChoices),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const item = (ordinal: number) =>
      within(canvasElement.querySelector<HTMLElement>(`article[data-vndb-row="${ordinal}"]`)!);
    const stateField = (ordinal: number) => item(ordinal).getByRole('combobox', { name: m.library_vndb_state_label() });
    const savedState = (state: string) =>
      `${m.library_import_state()} · ${vndbStateLabel(gameStates.find((option) => option.id === state)!)}`;
    const status = async (ordinal: number, state: string) => {
      const row = item(ordinal);
      await userEvent.click(row.getByRole('button', { name: m.library_vndb_use_match() }));
      await chooseSelectValue(stateField(ordinal), state);
      await userEvent.click(row.getByRole('button', { name: m.library_bangumi_save_review() }));
      await row.findByText(savedState(state));
    };
    const vote = async (ordinal: number, units: number) => {
      const row = item(ordinal);
      await userEvent.click(row.getByRole('button', { name: m.library_vndb_score_use_candidate() }));
      await chooseSelectValue(row.getByRole('combobox', { name: m.library_vndb_score_units() }), String(units));
      if (ordinal === 1)
        await userEvent.click(row.getByRole('checkbox', { name: m.library_vndb_score_replace_vote() }));
      await userEvent.click(row.getByRole('checkbox', { name: m.library_vndb_score_consent_apply_vote() }));
      await userEvent.click(row.getByRole('button', { name: m.library_vndb_score_save_review() }));
      await row.findByText(m.library_vndb_score_selected_vote({ units }));
    };

    await view.findByRole('heading', { name: tideboundGames[0]!.labels.en! });
    await status(0, 'in_progress');
    await vote(0, 13);
    await vote(1, 16);
    await status(1, 'completed');
    await chooseSelectValue(stateField(0), 'paused');
    await expectSelectValue(stateField(0), 'paused');
    await userEvent.click(view.getByRole('link', { name: m.library_anilist_return_library() }));
    const dialog = within(await page.findByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: m.library_bangumi_leave() }));
    await view.findByText(m.library_vndb_browse_lost_visit());
    canvasElement.ownerDocument.defaultView!.history.back();
    await view.findByRole('button', { name: m.library_vndb_confirm_selection({ count: 4 }) });
    await expect(item(0).getByText(savedState('in_progress'))).toBeVisible();
    await expect(item(0).getByText(m.library_vndb_score_selected_vote({ units: 13 }))).toBeVisible();
    await expect(item(1).getByText(savedState('completed'))).toBeVisible();
    await expect(item(1).getByText(m.library_vndb_score_selected_vote({ units: 16 }))).toBeVisible();
    await expect(vndbReviewRequests()).toEqual(['read:0', 'state:0', 'score:0', 'score:1', 'state:1', 'read:0']);
  },
};
export const ChangedReimport: Story = { args: { scenario: 'changed' } };
export const Results: Story = {
  name: 'Partial result journey',
  args: { scenario: 'results' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_vndb_rows_reviewed({ count: 1 }))).toBeVisible();
    await expect(canvas.getByText(m.library_vndb_count_help())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_vndb_confirm_selection({ count: 2 }) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_vndb_apply_selection({ count: 2 }) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_bangumi_retry_command() }));
    await inspectCurrentLibrary(canvasElement);
  },
};
// The source has gone. Only receipts retaining the same review, action and position can open a work.
const previous = '3a208749-421e-41b9-9fe1-950b43afe995';
const replacement = '3a208749-421e-41b9-9fe2-950b43afe995';
const vote = 'ee7fc472-fac0-4584-8254-8cb8585ac421';
const other = '83e139c0-4d38-4532-a24f-93e4dc1dcc30';
const receipts: VndbOutcome[] = [
  { ordinal: 0, reviewId: VNDB_LIFECYCLE_REVIEW, status: 'applied' },
  { ordinal: 0, scoreReviewId: vote, status: 'applied' },
  { ordinal: 1, reviewId: other, status: 'applied' },
  { ordinal: 2, reviewId: previous, status: 'stale' },
  { ordinal: 2, reviewId: replacement, status: 'stale' },
  { ordinal: 4, reviewId: 'cd556edb-773a-4406-9a43-c0b901f9d259', status: 'failed' },
];
const effects: VndbEffect[] = [
  {
    ordinal: 0,
    kind: 'entry-state',
    reviewId: VNDB_LIFECYCLE_REVIEW,
    targetId: VNDB_LIFECYCLE_TARGET,
    status: 'applied',
  },
  { ordinal: 0, kind: 'score', reviewId: vote, targetId: VNDB_LIFECYCLE_TARGET, status: 'applied' },
  { ordinal: 1, kind: 'entry-state', reviewId: other, targetId: reviewMedia[1]!.id, status: 'applied' },
  { ordinal: 2, kind: 'entry-state', reviewId: previous, targetId: VNDB_LIFECYCLE_TARGET, status: 'stale' },
  { ordinal: 2, kind: 'entry-state', reviewId: replacement, targetId: reviewMedia[1]!.id, status: 'stale' },
  {
    ordinal: 4,
    kind: 'entry-state',
    reviewId: 'e06639db-a5e9-412f-9930-616bc3d40e0e',
    targetId: VNDB_LIFECYCLE_TARGET,
    status: 'failed',
  },
];

export const RemovedReceipts: Story = {
  render: () => (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <VndbRemoved outcomes={receipts} effects={effects} />
    </div>
  ),
};
export const WithdrawnReceipts: Story = {
  render: () => (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <p role="status">{m.library_vndb_review_withdrawn()}</p>
      <VndbResultList rows={vndbReceiptRows(receipts, effects)} context={{ stage: 'withdrawn' }} />
    </div>
  ),
};

export const LibraryReturn: Story = {
  args: { scenario: 'library' },
  play: async ({ canvasElement }) => {
    await inspectCurrentLibrary(canvasElement);
    const canvas = within(canvasElement);
    const root = canvasElement.querySelector<HTMLElement>('[data-vndb-library-return]')!;
    await userEvent.click(within(root).getAllByRole('button', { expanded: false }).at(-1)!);
    await userEvent.click(canvas.getByRole('button', { name: 'Replace illustrative Library source' }));
    await waitFor(() => expect(root.querySelector('[data-vndb-inspected-entry]')).toBeNull());
    await userEvent.click(within(root).getByRole('button', { name: m.library_vndb_library_refresh() }));
    await waitFor(() => expect(root.querySelectorAll('[data-vndb-current-entry]')).toHaveLength(3));
    expect(root.querySelector('[data-vndb-inspected-entry]')).toBeNull();
  },
};

async function inspectCurrentLibrary(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_vndb_library_refresh() }));
  const root = canvasElement.querySelector<HTMLElement>('[data-vndb-library-return]')!;
  const view = within(root);
  await waitFor(() => expect(root.querySelectorAll('[data-vndb-current-entry]')).toHaveLength(3));
  for (const name of [m.library_layout_list(), m.library_layout_grid(), m.library_layout_table()]) {
    await userEvent.click(view.getByRole('button', { name }));
    expect(root.querySelector('[data-vndb-inspected-entry]')).toBeNull();
    const openers = view.getAllByRole('button', { expanded: false });
    const opener = openers[1]!;
    opener.scrollIntoView({ block: 'center' });
    opener.focus({ preventScroll: true });
    const viewport = root.ownerDocument.defaultView!;
    const scroll = [viewport.scrollX, viewport.scrollY];
    await userEvent.keyboard('{Enter}');
    const detail = view.getByRole('region', { name: m.library_vndb_browse_inspection_title() });
    expect(opener).toHaveFocus();
    expect([viewport.scrollX, viewport.scrollY]).toEqual(scroll);
    expect(root.querySelectorAll('[data-vndb-inspected-entry]')).toHaveLength(1);
    const occurrence = opener.closest('[data-slot="list-row"], [data-slot="collection-member-card"], tr')!;
    if (occurrence.tagName === 'TR') {
      expect(occurrence.nextElementSibling).toContainElement(detail);
      expect(detail.closest('td')).toHaveAttribute('colspan', '6');
    } else expect(occurrence).toContainElement(detail);
    expect(detail.closest('a')).toBeNull();
    expect(within(detail).getByText('0 / 12')).toBeVisible();
    expect(detail.querySelector('[data-vndb-native-vote-zero]')).not.toBeNull();
    expect(within(detail).getByRole('link', { name: m.library_vndb_browse_inspection_work() })).toHaveAttribute(
      'href',
      expect.stringContaining('via='),
    );
    await userEvent.tab();
    expect(within(detail).getByRole('button', { name: m.library_vndb_browse_inspection_close() })).toHaveFocus();
    const work = within(detail).getByRole('link', { name: m.library_vndb_browse_inspection_work() });
    let remaining = detail.querySelectorAll('a,button').length;
    while (root.ownerDocument.activeElement !== work && remaining-- > 0) await userEvent.tab();
    expect(work).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(opener).toHaveFocus();
    expect(root.querySelector('[data-vndb-inspected-entry]')).toBeNull();
    await userEvent.click(openers[2]!);
    const withheld = view.getByRole('region', { name: m.library_vndb_browse_inspection_title() });
    expect(within(withheld).queryByRole('link', { name: m.library_vndb_browse_inspection_work() })).toBeNull();
    expect(within(withheld).queryByRole('progressbar')).toBeNull();
    expect(within(withheld).getByText('Native position without a total')).toBeVisible();
    await userEvent.click(within(withheld).getByRole('button', { name: m.library_vndb_browse_inspection_close() }));
    expect(openers[2]).toHaveFocus();
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(opener).toHaveFocus();
    await userEvent.click(opener);
  }
  await userEvent.click(view.getByRole('button', { name: m.library_vndb_browse_refresh() }));
  await view.findByRole('button', { name: m.library_vndb_browse_retry() });
  expect(root.querySelector('[data-vndb-inspected-entry]')).not.toBeNull();
  await userEvent.click(view.getByRole('button', { name: m.library_vndb_browse_retry() }));
  await waitFor(() => expect(root.querySelector('[data-vndb-inspected-entry]')).toBeNull());
  expect(view.queryByRole('dialog')).toBeNull();
}
export const OtherViewer: Story = { args: { scenario: 'signed-out' } };

export const ReplacementCleanupMissing: Story = { args: { scenario: 'cleanup-missing' } };
export const ReplacementCleanupUnknown: Story = { args: { scenario: 'cleanup-unknown' } };
export const ReplacementCleanupUnavailable: Story = { args: { scenario: 'cleanup-unavailable' } };

export const RefusedReplacementReview: Story = { args: { scenario: 'refused-review' } };
