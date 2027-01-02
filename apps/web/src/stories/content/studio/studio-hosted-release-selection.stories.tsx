import { m } from '../../../paraglide/messages.js';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { getLocale, type Locale } from '../../../paraglide/runtime.js';
import type { HostedOwnedBook } from '../../../studio/hosted-contract';
import type { HistoricalReaderSource } from '../../../threads/historical-reader-provenance';
import { HostedReleasePreparationVisit } from '../../../studio/hosted-release-preparation';
import type { ReleaseProgress } from '../../../studio/hosted-release-preparation-contract';
import { releaseCopy } from '../../../studio/hosted-release-preparation-copy';
import { releaseSelectionCopy } from '../../../studio/hosted-release-selection-copy';
import { HostedReleasePreparationView } from '../../../studio/hosted-release-preparation-view';

const id = (n: number) => `00000000-0000-8000-8000-${String(n).padStart(12, '0')}`;
type Scenario = 'two-pages' | 'lost-batch' | 'resume' | 'changed';
const owner: HostedOwnedBook = {
  viewer: { accountId: id(10), authnEpoch: 1 },
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId: id(1),
    threadId: id(2),
    postRevisionId: id(3),
    headRevisionId: id(4),
    publicationId: id(5),
    title: 'Field notes from the northern coast',
    postVisibility: 'published',
    createdAt: '2026-11-13T09:00:00Z',
  },
};

/** Native collecting/batch/freeze shapes; selection stays Book-owned and never changes the release pointer. */
async function prepare(scenario: Scenario, locale: Locale) {
  const source: HistoricalReaderSource = {
    id: 'selection-author',
    revision: () => 1,
    subscribe: () => () => {},
    read: () => ({
      sourceId: 'selection-author',
      generation: 1,
      dataUpdateCount: 1,
      dataUpdatedAt: 1,
      state: 'signed-in',
      subject: owner.viewer.accountId,
      credentialMode: 'session',
      healthy: true,
      csrfReady: true,
    }),
  };
  const chosen = new Set<string>(scenario === 'resume' ? [id(60)] : []);
  let sealed = false;
  let mode: 'whole' | 'selection' = 'selection';
  let inputCount = scenario === 'resume' ? 1 : 0;
  let inputVersion = scenario === 'resume' ? 1 : 0;
  let stageState: ReleaseProgress['stage']['state'] = 'collecting';
  let lost = false;
  let gamebookEntryId: string | undefined;
  const receipts = new Map<string, ReleaseProgress>();
  const progress = (stageId: string): ReleaseProgress => ({
    catalogueId: id(1),
    stageId,
    stage: {
      locator: { catalogueId: id(1), stageId },
      mode,
      ...(gamebookEntryId ? { gamebookEntryId } : {}),
      state: stageState,
      sourceRevisionId: id(4),
      expectedHeadRevisionId: id(4),
      expectedPublicationId: id(5),
      inputVersion: String(inputVersion),
      inputCount: String(inputCount),
      settledInputCount: stageState === 'sealed' ? String(inputCount) : '0',
      candidateCount: stageState === 'sealed' ? String(chosen.size) : '0',
      sourceFrontier: '-1',
      sourceExhausted: stageState === 'sealed',
      closureFrontier: '-1',
      closureCheckedCount: '0',
      closureMissingCount: '0',
      failure: null,
    },
    candidate:
      stageState === 'sealed'
        ? {
            candidateId: id(30),
            generationId: id(31),
            afterSourceOrder: String(chosen.size - 1),
            placementCount: String(chosen.size),
            rootCount: '1',
            chapterCount: String(chosen.size - 1),
            coverageComplete: true,
            sealed,
          }
        : null,
    candidateReady: sealed,
  });
  const visit = new HostedReleasePreparationVisit({
    owner,
    source,
    locale,
    csrfToken: 'story-csrf',
    selectionNative: {
      readOutlineWindow: async ({ revision, cursor }) => ({
        ok: true,
        value: {
          ...revision,
          items:
            cursor === null
              ? [
                  {
                    occurrenceId: id(60),
                    parentId: null,
                    position: 0,
                    kind: 'part',
                    availability: 'available',
                    title: 'Northern coast',
                    target: null,
                  },
                ]
              : [
                  {
                    occurrenceId: id(61),
                    parentId: id(60),
                    position: 0,
                    kind: 'chapter',
                    availability: 'available',
                    title: 'Tide pools',
                    target: { threadId: id(70), postId: id(71), revisionId: id(72), sha256: 'a'.repeat(64) },
                    selectedLanguage: 'fr',
                  },
                ],
          nextCursor: cursor === null ? 'exact-second-page' : null,
        },
      }),
    },
    native: {
      readOwn: async () => ({ ok: true, value: owner }),
      command: async (input) => {
        if (scenario === 'changed' && input.kind === 'append' && !inputCount) {
          // A second visit has just saved the visible parent.
          inputCount = inputVersion = 1;
          chosen.add(id(60));
        }
        const retained = receipts.get(input.idempotencyKey);
        if (retained) return { ok: true, value: retained };
        if (input.kind === 'start') {
          gamebookEntryId = input.body.gamebookEntryId;
          inputCount = 0;
          inputVersion = 0;
          mode = input.body.mode;
          stageState = mode === 'whole' ? 'building' : 'collecting';
          sealed = false;
          chosen.clear();
          if (mode === 'whole') {
            chosen.add(id(60));
            chosen.add(id(61));
          }
        }
        if (input.kind === 'progress' && input.body.checkOccurrenceIds)
          return {
            ok: true,
            value: {
              ...progress(input.stageId),
              savedOccurrenceIds: input.body.checkOccurrenceIds.filter((id) => chosen.has(id)),
            },
          };
        if (
          (input.kind === 'append' || input.kind === 'freeze') &&
          input.body.expectedInputCount !== String(inputCount)
        )
          return { ok: false, error: { kind: 'stale', message: 'Changed selection.' } };
        if (input.kind === 'freeze') stageState = 'building';
        if (input.kind === 'advance') stageState = 'sealed';
        if (input.kind === 'seal') sealed = true;
        if (input.kind === 'cancel') stageState = 'cancelled';
        let value: ReleaseProgress;
        if (input.kind === 'append') {
          const firstInputPosition = String(inputCount);
          for (const id of input.body.occurrenceIds) chosen.add(id);
          inputCount += input.body.occurrenceIds.length;
          inputVersion += 1;
          value = {
            ...progress(input.stageId),
            batch: {
              replayed: false,
              inputVersion: String(inputVersion),
              firstInputPosition,
              itemCount: input.body.occurrenceIds.length,
            },
          };
        } else value = progress(input.stageId);
        receipts.set(input.idempotencyKey, value);
        if (input.kind === 'append' && scenario === 'lost-batch' && !lost) {
          lost = true;
          return { ok: false, error: { kind: 'uncertain', message: 'Lost committed page response.' } };
        }
        return { ok: true, value };
      },
    },
    stageId: scenario === 'resume' ? id(40) : null,
  });
  if (scenario === 'lost-batch') {
    await visit.start('selection');
    visit.choosePlacement(id(60));
    await visit.appendSelection('next');
  }
  if (scenario === 'resume') await visit.readProgress();
  return visit;
}

function StoryFrame({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const [mounted, setMounted] = useState<{
    visit: HostedReleasePreparationVisit;
    locale: Locale;
    scenario: Scenario;
  } | null>(null);
  useEffect(() => {
    let active = true;
    let visit: HostedReleasePreparationVisit | null = null;
    void prepare(scenario, locale).then((prepared) => {
      visit = prepared;
      if (active) setMounted({ visit, locale, scenario });
      else visit.dispose();
    });
    return () => {
      active = false;
      visit?.dispose();
    };
  }, [locale, scenario]);
  return mounted?.locale === locale && mounted.scenario === scenario ? (
    <HostedReleasePreparationView visit={mounted.visit} locale={locale} />
  ) : null;
}

const meta = {
  title: 'Studio/Books/Book release/Select chapters',
  id: 'content-studio-private-selected-book-release',
  tags: ['interaction'],
  component: StoryFrame,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose a chapter and review the required parent from the previous draft page. After reload, saved choices stay checked. An interrupted batch keeps its exact retry. The published release stays current.',
      },
    },
  },
} satisfies Meta<typeof StoryFrame>;
export default meta;
type Story = StoryObj<typeof meta>;
export const GamebookAcrossPages: Story = {
  name: 'Gamebook across two pages',
  args: { scenario: 'two-pages' },
  tags: ['!interaction'],
};
export const ConcurrentSelection: Story = {
  name: 'Selection changed in another window',
  args: { scenario: 'changed' },
  tags: ['!interaction'],
};
export const TwoPagesThenFreeze: Story = {
  name: 'Confirm chapters across pages',
  args: { scenario: 'two-pages' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selection = releaseSelectionCopy[getLocale()];
    await userEvent.click(await canvas.findByRole('button', { name: selection.start }));
    await expect(canvas.queryByRole('button', { name: selection.finish })).toBeNull();
    await userEvent.click(
      await canvas.findByRole('button', {
        name: (name) => name.includes(m.library_window_number({ page: 2 })) && name.includes(selection.page),
      }),
    );
    await expect(await canvas.findByText('fr', { exact: true })).toBeVisible();
    await userEvent.click(await canvas.findByRole('checkbox', { name: /Tide pools/ }));
    await expect(canvas.getByText(selection.required)).toBeVisible();
    await expect(
      within(canvas.getByRole('status', { name: selection.required })).getByText('Northern coast', { exact: true }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: selection.finish }));
    await expect(await canvas.findByRole('button', { name: releaseCopy[getLocale()].seal })).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(id(5)), { exact: true })).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
  },
};
export const LostBatchThenFreeze: Story = {
  name: 'Retry an interrupted selection',
  args: { scenario: 'lost-batch' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = releaseCopy[getLocale()];
    const selection = releaseSelectionCopy[getLocale()];
    await expect(await canvas.findByText(selection.pending)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: selection.freeze })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: copy.retry }));
    await expect(await canvas.findByText('fr', { exact: true })).toBeVisible();
    await userEvent.click(await canvas.findByRole('checkbox', { name: /Tide pools/ }));
    await userEvent.click(canvas.getByRole('button', { name: selection.finish }));
    await expect(await canvas.findByRole('button', { name: releaseCopy[getLocale()].seal })).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(id(5)), { exact: true })).toBeVisible();
  },
};

export const ResumeSameDraftAfterReload: Story = {
  name: 'Resume selection after reload',
  args: { scenario: 'resume' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selection = releaseSelectionCopy[getLocale()];
    const section = await canvas.findByRole('region', { name: selection.heading });
    await expect(within(section).getByText('1', { exact: true, selector: 'dd' })).toBeVisible();
    const parent = within(section).getByRole('checkbox', { name: /Northern coast/ });
    await expect(parent).toBeChecked();
    await expect(parent).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(
      await within(section).findByRole('button', {
        name: (name) => name.includes(m.library_window_number({ page: 2 })) && name.includes(selection.page),
      }),
    );
    await userEvent.click(await within(section).findByRole('checkbox', { name: /Tide pools/ }));
    await expect(within(section).queryByText(selection.required)).toBeNull();
    await userEvent.click(within(section).getByRole('button', { name: selection.add }));
    await expect(await within(section).findByText('2', { exact: true, selector: 'dd' })).toBeVisible();
    await userEvent.click(await within(section).findByRole('button', { name: selection.freeze }));
    await expect(await canvas.findByRole('button', { name: releaseCopy[getLocale()].seal })).toBeVisible();
  },
};
