import type { Meta, StoryObj } from '@storybook/react-vite';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Suspense } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { HostedTransport } from '../../../ai/hosted-access';
import { useHostedFixture, type Scenario } from '../../../ai/hosted-fixture';
import { CollectionPage } from '../../../library/collections/reader/collection-page';
import { collectionPageQuery, readCollectionPage } from '../../../library/collections/collection-queries';
import { CollectionFilters } from '../../../library/collections/reader/collection-filters';
import {
  completePendingCollectionSave,
  interruptNextSeminarMove,
  collectionStoryDestinationId,
  collectionStoryAnchorId,
  setCollectionStoryMode,
  type CollectionStoryMode,
} from '../../../kernel/fake/collection-page-stories';
import { m } from '../../../paraglide/messages.js';
import { PageStory, PatternStory, pagePaths, pageReady } from '../../page';

import {
  addOccurrenceFixture,
  addedOccurrenceId,
  longOccurrenceNote,
  longSubjectTitle,
  originalOccurrence,
  supplyAddOccurrence,
} from './add-occurrence-fixtures';

const meta = {
  title: 'Library/Collections/Collection Editor',
  id: 'patterns-collection-editor',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      // Each route owns its own session and draft. Open one at a time.
      page: () => (
        <>
          <h1>Collection Editor</h1>
          <p>
            <a href="/?path=/story/pages-library-collection--signed-out" target="_parent">
              Read “Books I come back to”
            </a>{' '}
            as a visitor, then compare the{' '}
            <a href="/?path=/story/pages-library-collection--signed-in" target="_parent">
              owner’s view
            </a>
            .
          </p>
          <ul>
            <li>
              <a href="/?path=/story/patterns-collection-editor--details" target="_parent">
                Change the title or summary
              </a>
            </li>
            <li>
              <a href="/?path=/story/patterns-collection-editor--introduction" target="_parent">
                Write a description or choose an About post
              </a>
            </li>
            <li>
              <a href="/?path=/story/patterns-collection-editor--members" target="_parent">
                Reorder books and write notes
              </a>
            </li>
            <li>
              <a href="/?path=/story/patterns-collection-editor--hosted-seminar" target="_parent">
                Review a simulated Wallet quote and order selected readings on the second page
              </a>
            </li>
            <li>
              <a href="/?path=/story/patterns-collection-editor--selected-removal" target="_parent">
                Review which copy to remove
              </a>
            </li>
            <li>
              <a href="/?path=/story/patterns-collection-editor--stale-note" target="_parent">
                Recover a conflicting edit
              </a>
            </li>
          </ul>
        </>
      ),
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const id = pagePaths['library-collection'].split('/').at(-1)!;

function NarrowEditorRegion() {
  const query = collectionPageQuery(id, undefined, 'session');
  const { data } = useSuspenseQuery(query);
  if ('preparing' in data) throw new Error('Expected a curated Collection');
  return (
    <CollectionPage
      page={data}
      cursor={undefined}
      queryKey={query.queryKey}
      readEditorPage={async () => {
        const editable = await readCollectionPage({
          data: { id, credentialMode: 'session', editor: true },
        });
        if ('preparing' in editable) throw new Error('Expected a curated Collection');
        return editable;
      }}
      refreshPage={async () => {
        const refreshed = await readCollectionPage({
          data: { id, credentialMode: 'session' },
        });
        if ('preparing' in refreshed) throw new Error('Expected a curated Collection');
        return refreshed;
      }}
    />
  );
}
function renderEditor(mode: CollectionStoryMode = 'private', cursor?: string) {
  const path = pagePaths['library-collection'];
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path}
      prepareFixture={() => {
        setCollectionStoryMode(mode, true);
        return () => setCollectionStoryMode('many');
      }}
    />
  );
}

async function openEditor(canvasElement: HTMLElement, details = true) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 1, name: 'Books I come back to' });
  const edit = await canvas.findByRole('button', { name: m.library_collection_edit() });
  await userEvent.click(edit);
  await canvas.findByRole('button', { name: m.library_collection_save() });
  const metadata = canvasElement.querySelector<HTMLDetailsElement>('[data-collection-details]')!;
  if (details && !metadata.open) await userEvent.click(metadata.querySelector('summary')!);
  if (details) await canvas.findByRole('textbox', { name: m.library_collection_title() });
  return canvas;
}
function minimumActionTarget() {
  return window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches ? 44 : 36;
}

async function menuForTrigger(trigger: HTMLElement, title: string) {
  const view = trigger.ownerDocument.defaultView!;
  const sheet = view.matchMedia('(max-width: 767px)').matches || view.matchMedia('(pointer: coarse)').matches;
  const panel = await waitFor(() => {
    if (sheet) {
      const dialog = within(trigger.ownerDocument.body).getByRole('dialog', { name: title });
      expect(dialog).toBeVisible();
      return dialog;
    }
    const controlledId = trigger.getAttribute('aria-controls');
    expect(controlledId).toBeTruthy();
    const menu = trigger.ownerDocument.getElementById(controlledId!);
    expect(menu).toHaveAttribute('role', 'menu');
    expect(menu).toHaveAttribute('aria-labelledby', trigger.id);
    expect(menu).toBeVisible();
    return menu!;
  });
  return within(panel);
}
function firstRow(canvasElement: HTMLElement) {
  const row = canvasElement.querySelector<HTMLElement>('[data-collection-members] [data-slot="list-row"]');
  if (!row) throw new Error('Missing member row');
  return row;
}
function rowAction(row: HTMLElement, action: string) {
  const title = within(row).getByRole('link').textContent!;
  const position = Array.from(row.parentElement!.children).indexOf(row) + 1;
  const context = m.library_member_occurrence({ title, position });
  return within(row).getByRole('button', { name: `${action}: ${context}` });
}

async function openNote(row: HTMLElement) {
  const details = row.querySelector<HTMLDetailsElement>('[data-collection-note-editor]')!;
  if (!details.open) await userEvent.click(details.querySelector('summary')!);
}

async function openPresentation(canvasElement: HTMLElement) {
  const settings = canvasElement.querySelector<HTMLDetailsElement>('[data-collection-presentation-settings]')!;
  if (!settings.open) await userEvent.click(settings.querySelector('summary')!);
}

async function reviewDuplicateTransfer(canvasElement: HTMLElement) {
  const canvas = await openEditor(canvasElement, false);
  const rows = Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-collection-members] [data-member]'));
  const occurrences = rows.slice(0, 2).map((row) => row.dataset.member!);
  await userEvent.click(within(rows[0]!).getByRole('checkbox'));
  await userEvent.click(within(rows[1]!).getByRole('checkbox'));
  const tools = canvasElement.querySelector<HTMLDetailsElement>('[data-collection-transfer-tools]')!;
  await userEvent.click(tools.querySelector('summary')!);
  await userEvent.click(await canvas.findByRole('button', { name: 'Weekend reading' }));
  const anchor = await waitFor(() => {
    const control = canvasElement.querySelector<HTMLButtonElement>(`[data-move-anchor="${collectionStoryAnchorId}"]`);
    expect(control).toBeEnabled();
    return control!;
  });
  await userEvent.click(anchor);
  const review = canvas.getByRole('button', { name: m.library_collection_move_review_button() });
  await expect(review).toBeEnabled();
  await userEvent.click(review);
  const panel = canvasElement.querySelector<HTMLElement>('[data-collection-transfer-review]')!;
  await expect(panel).toBeVisible();
  const reviewed = within(panel);
  await expect(reviewed.getAllByText('Snow Country', { exact: true })).toHaveLength(2);
  await expect(
    Array.from(panel.querySelectorAll('[data-transfer-occurrence]')).map((row) =>
      row.getAttribute('data-transfer-occurrence'),
    ),
  ).toEqual(occurrences);
  await expect(reviewed.getByText(collectionStoryAnchorId)).toBeVisible();
  await expect(reviewed.getByText(m.library_collection_move_review_revision({ revision: 3 }))).toBeVisible();
  await expect(reviewed.getByText(m.library_collection_move_atomic())).toBeVisible();
  await expect(canvas.getByRole('button', { name: m.library_collection_save() })).toBeDisabled();
  return { canvas, reviewed };
}

export const Details: Story = {
  name: 'Edit title and summary',
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    await openEditor(canvasElement);
  },
};
export const Introduction: Story = {
  name: 'Write a description or choose an About post',
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    await openEditor(canvasElement, false);
    const fields = canvasElement.querySelector<HTMLDetailsElement>('[data-collection-introduction-editor]')!;
    await userEvent.click(fields.querySelector('summary')!);
    await waitFor(() => expect(fields.querySelector('[contenteditable=true]')).toBeVisible());
  },
};
export const Members: Story = {
  name: 'Organize books and notes',
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    await expect(canvas.getAllByRole('checkbox')).toHaveLength(4);
    const members = canvasElement.querySelector('[data-collection-member-canvas]')!;
    const metadata = canvasElement.querySelector('[data-collection-authoring-details]')!;
    await expect(metadata.compareDocumentPosition(members) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvasElement.querySelector('[data-collection-details]')).not.toHaveAttribute('open');
    const details = metadata.querySelector<HTMLElement>('[data-collection-details] > summary')!;
    const advanced = metadata.querySelector<HTMLElement>('[data-collection-advanced-settings] > summary')!;
    const preview = canvas.getByRole('button', { name: m.collection_lists_preview() });
    const layout = () =>
      [details, preview].map((control) => [
        control.offsetLeft,
        control.offsetTop,
        control.offsetWidth,
        control.offsetHeight,
      ]);
    const collapsed = layout();
    await userEvent.click(advanced);
    await expect(advanced.closest('details')).toHaveAttribute('open');
    await expect(layout()).toEqual(collapsed);
    await userEvent.click(advanced);
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_select_page() }));
    for (const checkbox of canvas.getAllByRole('checkbox')) await expect(checkbox).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_clear_selection() }));
    for (const checkbox of canvas.getAllByRole('checkbox')) await expect(checkbox).not.toBeChecked();
    for (const row of canvasElement.querySelectorAll<HTMLElement>('[data-collection-members] [data-member]')) {
      await openNote(row);
      const note = within(row).getByRole('textbox');
      await expect(note).toHaveAccessibleName(
        row.querySelector('[data-collection-note-editor] summary')!.getAttribute('aria-label')!,
      );
      await userEvent.click(row.querySelector('[data-collection-note-editor] summary')!);
    }
  },
};
export const AddItems: Story = {
  name: 'Add first member',
  render: () => renderEditor('empty'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_collection_add_items() }));
    await expect(canvas.getByRole('combobox', { name: m.library_collection_find_subject() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_collection_add_selected() })).toBeDisabled();
  },
};

export const ReadingReplies: Story = {
  name: 'Read a reply before and after the books',
  render: () => renderEditor('reading-replies'),
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'A second look' });
  },
};

export const ShiftDates: Story = {
  render: () => renderEditor('shift-dates', 'winter'),
};

export const ShiftFullPage: Story = {
  render: () => renderEditor('shift-dates'),
};

export const ShiftConflict: Story = {
  render: () => renderEditor('shift-conflict', 'winter'),
};

export const CurateRepeats: Story = {
  name: 'Revisit a work later in the same reading list',
  render: () => renderEditor('notes-duplicates'),
};

export const CountEmptyList: Story = {
  name: 'Count a saved list without selecting entries',
  render: () => renderEditor('empty'),
};

export const EmptyListRequest: Story = {
  ...CountEmptyList,
  tags: ['!dev', 'interaction'],
  name: 'Request a count before the list has any entries',
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const name = m.ai_handoff_list_count_action();
    const opener = await canvas.findByRole('button', { name });
    await userEvent.click(opener);
    const review = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    const request = (await review.findByRole('textbox', { name: m.ai_handoff_list_source() })) as HTMLTextAreaElement;
    await expect(JSON.parse(request.value)).toMatchObject({ scope: 'all-occurrences', returnEntries: [] });
    await expect(review.queryByRole('textbox', { name: m.ai_handoff_list_return() })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
  },
};

function Seminar({ unlisted = false, interrupt = false }: { unlisted?: boolean; interrupt?: boolean }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={
        pagePaths['library-collection'] +
        '?f.schema%3Akeywords=00000000-0000-4000-8000-000000000123&l.schema%3Akeywords=Winter'
      }
      prepareFixture={() => {
        setCollectionStoryMode(unlisted ? 'unlisted-seminar' : 'order-seminar', true);
        if (interrupt) interruptNextSeminarMove();
        return () => setCollectionStoryMode('many');
      }}
    />
  );
}

export const OrderSeminar: Story = {
  name: 'Order 17 readings beyond the first 100 entries',
  render: () => <Seminar />,
};

export const RefusedOrderRetry: Story = {
  name: 'Recover a saved order after a lost reply and refused retry',
  render: () => <Seminar interrupt />,
};

export const UnlistedSeminar: Story = {
  name: 'Count unlisted matches or ask about selected titles',
  render: () => <Seminar unlisted />,
};

function GrantedSeminar({ scenario }: { scenario: Scenario }) {
  const request = useHostedFixture(scenario);
  return (
    <HostedTransport value={request}>
      <Seminar />
    </HostedTransport>
  );
}

export const HostedSeminar: Story = {
  name: 'Review a paid order for selected readings',
  render: () => <GrantedSeminar scenario="answer" />,
};

export const HostedSeminarLost: Story = {
  name: 'Recover a lost payment response for selected readings',
  render: () => <GrantedSeminar scenario="lost" />,
};

export const HostedSeminarWaiting: Story = {
  name: 'Stop waiting for an order and keep the Wallet reference',
  render: () => <GrantedSeminar scenario="waiting" />,
};

async function selectSeminarEntries(canvasElement: HTMLElement) {
  await pageReady({ canvasElement });
  const main = await within(canvasElement).findByRole('main');
  const canvas = within(main);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_collection_edit() }));
  await userEvent.click(await canvas.findByRole('button', { name: m.ai_handoff_list_title() }));
  const review = within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.ai_handoff_list_title(),
    }),
  );
  await userEvent.click(await review.findByRole('button', { name: m.library_next_page() }));
  const entries = await review.findAllByRole('checkbox');
  await userEvent.click(entries[0]!);
  await userEvent.click(entries[2]!);
  await userEvent.click(review.getByRole('button', { name: m.ai_handoff_list_continue() }));
  return { main, review };
}

export const UnlistedSeminarSelection: Story = {
  ...UnlistedSeminar,
  tags: ['!dev', 'interaction'],
  name: 'Keep unlisted title suggestions separate from the filtered count',
  play: async ({ canvasElement }) => {
    const { review } = await selectSeminarEntries(canvasElement);
    await expect(review.getByRole('textbox', { name: m.ai_handoff_request() })).toBeVisible();
    await expect(review.queryByRole('button', { name: m.ai_handoff_list_all_filtered() })).toBeNull();
    await userEvent.click(review.getByRole('button', { name: m.ai_handoff_list_choose() }));
    const entries = await review.findAllByRole('checkbox');
    await expect(entries[0]).toBeChecked();
    await expect(entries[2]).toBeChecked();
  },
};

async function quoteSeminar(canvasElement: HTMLElement) {
  const { review } = await selectSeminarEntries(canvasElement);
  await userEvent.click(review.getByRole('textbox', { name: m.ai_handoff_request() }));
  await userEvent.paste('Separate repeated readings.');
  await userEvent.click(await review.findByRole('button', { name: m.ai_handoff_list_hosted() }));
  await userEvent.click(await review.findByRole('button', { name: m.ai_hosted_quote() }));
  const send = await review.findByRole('button', { name: m.ai_hosted_send() });
  return { review, send };
}

export const StaleSeminarQuote: Story = {
  ...HostedSeminar,
  tags: ['!dev', 'interaction'],
  name: 'Withdraw a paid offer when its source changes',
  play: async ({ canvasElement }) => {
    const { review, send } = await quoteSeminar(canvasElement);
    setCollectionStoryMode('notes-duplicates', true);
    await userEvent.click(send);
    await review.findByText(m.ai_handoff_list_changed());
    await expect(review.queryByRole('button', { name: m.ai_hosted_send() })).toBeNull();
    await expect(review.queryByRole('button', { name: m.feeds_ai_apply() })).toBeNull();
  },
};

export const InterruptedSeminarOrder: Story = {
  ...HostedSeminarWaiting,
  tags: ['!dev', 'interaction'],
  name: 'Keep a stopped payment reachable until the reader records the quote',
  play: async ({ canvasElement }) => {
    const { review, send } = await quoteSeminar(canvasElement);
    await userEvent.click(send);
    await userEvent.click(await review.findByRole('button', { name: m.ai_hosted_stop() }));
    await userEvent.keyboard('{Escape}');
    const note = await review.findByRole('button', { name: m.ai_hosted_noted() });
    await expect(note).toBeVisible();
    await expect(review.queryByRole('button', { name: m.ai_handoff_list_hosted_back() })).toBeNull();
    await userEvent.click(note);
    await userEvent.click(await review.findByRole('button', { name: m.ai_handoff_list_hosted_back() }));
    await expect(review.getByRole('textbox', { name: m.ai_handoff_request() })).toHaveValue(
      'Separate repeated readings.',
    );
    await expect(review.queryByRole('button', { name: m.ai_hosted_send() })).toBeNull();
  },
};

// The browser must reread the source after preview. Neither the proposal validator nor the
// ordinary editor save can detect a stale order that was already put into the local draft.
export const StaleSeminarOrder: Story = {
  ...OrderSeminar,
  tags: ['!dev', 'interaction'],
  name: 'Retire an order if the list changes during review',
  play: async ({ canvasElement }) => {
    const { review, main } = await selectSeminarEntries(canvasElement);
    await userEvent.click(review.getByRole('button', { name: m.ai_handoff_list_all_filtered() }));
    const request = review.getByRole('textbox', { name: m.ai_handoff_list_source() }) as HTMLTextAreaElement;
    const { ticket } = JSON.parse(request.value);
    await userEvent.click(review.getByRole('textbox', { name: m.ai_handoff_list_return() }));
    await userEvent.paste(
      JSON.stringify({
        version: 1,
        ticket,
        kind: 'list',
        order: [4, 2].map((number) => ({ number, reason: 'Compare the two visits.', uncertain: true })),
      }),
    );
    await userEvent.click(review.getByRole('button', { name: m.feeds_ai_apply() }));
    const apply = await review.findByRole('button', { name: m.ai_handoff_list_apply() });
    setCollectionStoryMode('notes-duplicates', true);
    await userEvent.click(apply);
    await review.findByText(m.ai_handoff_list_changed());
    await expect(main.querySelector('[data-member]')).toBeNull();
    await expect(review.queryByRole('button', { name: m.ai_handoff_list_apply() })).toBeNull();
  },
};

export const RepeatedItemReturn: Story = {
  ...CurateRepeats,
  tags: ['!dev', 'interaction'],
  name: 'Return to the second copy after saving and checking public order',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = await within(canvasElement).findByRole('main');
    const canvas = within(main);
    await canvas.findByRole('button', { name: m.library_collection_edit() });
    const rows = () => main.querySelectorAll<HTMLElement>('[data-collection-member-id]');
    const first = rows()[0]!.dataset.collectionMemberId;
    const second = rows()[1]!.dataset.collectionMemberId;
    await userEvent.click(rows()[1]!.querySelector('[data-collection-detail-opener]')!);
    await userEvent.click(await canvas.findByRole('button', { name: m.collection_reading_edit_item() }));
    await canvas.findByRole('button', { name: m.library_collection_save() });
    const row = main.querySelector<HTMLElement>(`[data-member="${second}"]`)!;
    await expect(row).toHaveFocus();
    const note = within(row).getByRole('textbox');
    const text = 'After Kokoro, return to the train window.';
    await userEvent.clear(note);
    await userEvent.type(note, text);
    await userEvent.click(rowAction(row, m.rw_collections_move()));
    const position = await within(canvasElement.ownerDocument.body).findByRole('spinbutton');
    await userEvent.clear(position);
    await userEvent.type(position, '5{Enter}');
    const moves = main.querySelectorAll('[data-operation-kind="move"]');
    await expect(moves).toHaveLength(1);
    await expect(moves[0]).toHaveAttribute('data-member-id', second);
    const preview = canvas.getByRole('button', { name: m.collection_lists_preview() });
    await userEvent.click(preview);
    const draft = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.collection_lists_preview(),
    });
    const draftRows = draft.querySelectorAll('[data-member]');
    await expect(draftRows[0]).toHaveAttribute('data-member', first);
    await expect(draftRows[0]).not.toHaveTextContent(text);
    await expect(draftRows[4]).toHaveAttribute('data-member', second);
    await expect(draftRows[4]).toHaveTextContent(text);
    await expect(within(draft).queryByRole('link')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(preview).toHaveFocus());
    await expect(note).toHaveValue(text);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await waitFor(() => expect(rows()[4]).toHaveFocus());
    await expect(rows()[4]).toHaveAttribute('data-collection-member-id', second);
    await userEvent.click(within(rows()[4]!).getByRole('button', { name: m.collection_reading_public_order() }));
    await expect(rows()[0]).toHaveAttribute('data-collection-member-id', first);
    await expect(rows()[0]).not.toHaveTextContent(text);
    await expect(rows()[4]).toHaveTextContent(text);
    await expect(canvas.queryByRole('button', { name: m.library_collection_edit() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.collection_lists_copy() })).toBeVisible();
    const visitor = await readCollectionPage({ data: { id, credentialMode: 'anonymous' } });
    if ('preparing' in visitor) throw new Error('Expected a curated reading list');
    await expect(visitor.members[0]).toMatchObject({ id: first, note: null });
    await expect(visitor.members[4]).toMatchObject({ id: second, note: text });
    await userEvent.click(canvas.getByRole('button', { name: m.rw_collections_back() }));
    await waitFor(() => expect(rows()[4]).toHaveFocus());
  },
};

async function discardDraft(canvasElement: HTMLElement) {
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
    name: m.library_collection_draft_navigation_title(),
  });
  await userEvent.click(within(dialog).getByRole('button', { name: m.library_collection_draft_navigation_leave() }));
}

export const OwnerEdit: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Owner edit from browse route',
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const phone = canvasElement.ownerDocument.defaultView!.matchMedia('(max-width: 767px)').matches;
    await canvas.findByRole('button', { name: phone ? m.shell_you() : m.account_menu() });
    const main = within(await canvas.findByRole('main'));
    await main.findByRole('heading', { level: 1, name: 'Books I come back to' });
    const trigger = await main.findByRole('button', { name: m.library_collection_edit() });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await main.findByRole('button', { name: m.library_collection_save() });
    await expect(canvasElement.querySelector('[data-slot="collection-hero"]')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="collection-toolbar"]')).toBeNull();
    await expect(main.queryByRole('button', { name: m.library_collection_add_items() })).toBeNull();
    await expect(main.getByRole('heading', { level: 1 })).toHaveFocus();
    await userEvent.click(main.getByText(m.library_collection_details(), { selector: 'summary' }));
    const title = await main.findByRole('textbox', { name: m.library_collection_title() });
    await expect(main.getAllByRole('checkbox')).toHaveLength(4);
    await userEvent.type(title, ' — 冬の読書会');
    const first = firstRow(canvasElement);
    const departure = within(first).getByRole('link');
    departure.focus();
    await userEvent.keyboard('{Enter}');
    const body = within(canvasElement.ownerDocument.body);
    const prompt = await body.findByRole('alertdialog', { name: m.library_collection_draft_navigation_title() });
    const stay = within(prompt).getByRole('button', { name: m.library_collection_draft_navigation_stay() });
    await waitFor(() => expect(stay).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(departure).toHaveFocus());
    await expect(title).toHaveValue('Books I come back to — 冬の読書会');
    const move = rowAction(first, m.rw_collections_move());
    await userEvent.click(move);
    const position = await within(canvasElement.ownerDocument.body).findByRole('spinbutton');
    await expect(position).toHaveFocus();
    await userEvent.clear(position);
    await userEvent.type(position, '4{Enter}');
    await waitFor(() => expect(first.parentElement?.lastElementChild).toBe(first));
    await expect(canvasElement.ownerDocument.querySelector('[role="alertdialog"]')).toBeNull();
    await expect(move).toHaveFocus();
    await expect(firstRow(canvasElement)).toHaveTextContent('The Tale of Genji');
    await expect(first).toHaveTextContent(m.collection_workbench_page_position({ position: 4 }));
    await expect(title).toHaveValue('Books I come back to — 冬の読書会');
    // Metadata would commit before the member changes. Sharing must wait for a separate save.
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[data-collection-advanced-settings] > summary')!);
    await userEvent.click(main.getByRole('radio', { name: new RegExp(m.library_visibility_public()) }));
    const save = main.getByRole('button', { name: m.library_collection_save() });
    await expect(save).toBeDisabled();
    await expect(main.getByText(m.collection_share_separately())).toBeVisible();
    main.getByRole('button', { name: m.settings_privacy_use_current() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(save).toHaveFocus();
    await expect(save).toBeEnabled();
    await expect(firstRow(canvasElement)).toHaveTextContent('The Tale of Genji');
    const review = within(canvasElement.querySelector<HTMLElement>('[data-collection-save-actions-slot]')!).getByRole(
      'button',
      { name: m.rw_collections_review() },
    );
    const tabs = canvasElement.querySelector('[data-phone-navigation]');
    if (tabs?.getBoundingClientRect().height) {
      await waitFor(() =>
        expect(review.getBoundingClientRect().bottom).toBeLessThanOrEqual(tabs.getBoundingClientRect().top + 1),
      );
    }
    await userEvent.click(review);
    await waitFor(() => expect(canvasElement.querySelector('[data-collection-edit-review] summary')).toHaveFocus());
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    const cancel = main.getByRole('button', { name: m.library_collection_cancel() });
    cancel.focus();
    await userEvent.keyboard('{Enter}');
    await discardDraft(canvasElement);
    await waitFor(() => expect(main.queryByRole('button', { name: m.library_collection_save() })).toBeNull());
    await expect(main.getByRole('heading', { level: 1, name: 'Books I come back to' })).toHaveFocus();
    await expect(canvasElement.querySelector('[data-slot="collection-toolbar"]')).toBeVisible();
    await expect(firstRow(canvasElement)).toHaveTextContent('Snow Country');
  },
};
export const RowActionContext: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('notes-duplicates'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    const rows = Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-collection-members] [data-member]'));
    await expect(rows).toHaveLength(5);
    const actions = [
      m.library_collection_actions(),
      m.library_member_move_up(),
      m.library_member_move_down(),
      m.library_member_remove(),
    ];
    for (const action of actions) {
      const names = new Set<string>();
      for (const row of rows) {
        const control = rowAction(row, action);
        const name = control.getAttribute('aria-label')!;
        names.add(name);
        await expect(control).toHaveAttribute('title', name);
        const minimumTarget = minimumActionTarget();
        await expect(control.getBoundingClientRect().width).toBeGreaterThanOrEqual(minimumTarget);
        await expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(minimumTarget);
      }
      await expect(names.size).toBe(rows.length);
    }
    await expect(rowAction(rows[0]!, m.library_member_move_up())).toBeDisabled();
    await expect(rowAction(rows.at(-1)!, m.library_member_move_down())).toBeDisabled();
    const duplicate = rows[1]!;
    await openNote(duplicate);
    const originalNote = within(duplicate).getByRole('textbox') as HTMLTextAreaElement;
    const noteId = originalNote.id;
    const noteValue = originalNote.value;
    await userEvent.click(within(duplicate).getByRole('checkbox'));
    const trigger = rowAction(duplicate, m.library_collection_actions());
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await menuForTrigger(trigger, trigger.getAttribute('aria-label')!);
    const copy = menu.getByText(m.library_collection_copy(), { exact: true });
    await expect(copy).toBeVisible();
    await expect(menu.queryByText(m.library_collection_edit(), { exact: true })).toBeNull();
    await expect(menu.queryByText(m.report_action(), { exact: true })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(copy).not.toBeVisible());
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(within(duplicate).getByRole('textbox')).toHaveValue(noteValue);
    rowAction(duplicate, m.library_member_move_up()).focus();
    await userEvent.keyboard('{Enter}');
    await expect(firstRow(canvasElement)).toHaveAttribute('data-member', duplicate.dataset.member);
    await expect(within(firstRow(canvasElement)).getByRole('checkbox')).toBeChecked();
    await expect(within(firstRow(canvasElement)).getByRole('textbox')).toHaveAttribute('id', noteId);
    await expect(within(firstRow(canvasElement)).getByRole('textbox')).toHaveValue(noteValue);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_cancel() }));
    await discardDraft(canvasElement);
    await openEditor(canvasElement);
    await expect(firstRow(canvasElement)).toHaveAttribute('data-member', rows[0]!.dataset.member);
    await openNote(firstRow(canvasElement));
    await expect(within(firstRow(canvasElement)).getByRole('textbox')).toHaveValue('');
  },
};
export const Selection: Story = {
  name: 'Select repeated titles beside an unavailable work',
  render: () => renderEditor('long-notes-sparse'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    await userEvent.click(canvas.getAllByRole('checkbox')[0]!);
    await userEvent.click(canvas.getAllByRole('checkbox')[1]!);
    const selected = m.library_collection_selection_count({ count: 2 });
    await userEvent.click(canvas.getByRole('button', { name: selected }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: selected })).toHaveFocus());
    await expect(canvas.getAllByRole('checkbox', { checked: true })).toHaveLength(2);
  },
};
export const Reordering: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const row = firstRow(canvasElement);
    const controls = [m.library_member_move_up(), m.library_member_move_down(), m.library_member_remove()].map((name) =>
      rowAction(row, name),
    );
    const minimumTarget = minimumActionTarget();
    for (const control of controls) {
      const target = control.getBoundingClientRect();
      await expect(target.width).toBeGreaterThanOrEqual(minimumTarget);
      await expect(target.height).toBeGreaterThanOrEqual(minimumTarget);
    }
    for (let index = 1; index < controls.length; index++) {
      const previous = controls[index - 1]!.getBoundingClientRect();
      const current = controls[index]!.getBoundingClientRect();
      const gap = Math.max(current.left - previous.right, previous.left - current.right, current.top - previous.bottom);
      await expect(gap).toBeGreaterThanOrEqual(index === 2 && current.top < previous.bottom ? 16 : 8);
    }
    const down = rowAction(firstRow(canvasElement), m.library_member_move_down());
    down.focus();
    await expect(down).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(firstRow(canvasElement)).toHaveTextContent('The Tale of Genji');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await waitFor(() => expect(canvas.queryByRole('textbox', { name: m.library_collection_title() })).toBeNull());
    await expect(firstRow(canvasElement)).toHaveTextContent('The Tale of Genji');
    await openEditor(canvasElement, false);
    await expect(firstRow(canvasElement)).toHaveTextContent('The Tale of Genji');
    await expect(canvas.getByRole('button', { name: m.library_collection_save() })).toBeVisible();
  },
};
export const Note: Story = {
  name: 'Edit a saved note',
  render: () => renderEditor(),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await openNote(firstRow(canvasElement));
    await userEvent.type(within(firstRow(canvasElement)).getByRole('textbox'), 'A draft note');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_cancel() }));
    await discardDraft(canvasElement);
    await expect(canvas.queryByDisplayValue('A draft note')).toBeNull();
    await openEditor(canvasElement);
    await openNote(firstRow(canvasElement));
    await expect(within(firstRow(canvasElement)).getByRole('textbox')).toHaveValue('');
    await userEvent.type(within(firstRow(canvasElement)).getByRole('textbox'), 'A saved note');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await waitFor(() => expect(canvas.queryByRole('textbox', { name: m.library_collection_title() })).toBeNull());
    await expect(await canvas.findByText('A saved note', { exact: true })).toBeVisible();
    await openEditor(canvasElement);
    await openNote(firstRow(canvasElement));
    await expect(within(firstRow(canvasElement)).getByRole('textbox')).toHaveValue('A saved note');
  },
};
export const SelectedRemoval: Story = {
  name: 'Review selected removals before saving',
  render: () => renderEditor('notes-duplicates'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const boxes = canvas.getAllByRole('checkbox');
    await userEvent.click(boxes[1]!);
    await userEvent.click(boxes[3]!);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_remove_selected() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await expect(dialog).toHaveTextContent(m.library_member_original_position({ title: 'Snow Country', position: 2 }));
    await expect(dialog).toHaveTextContent('The Little Prince');
  },
};

export const SavePending: Story = {
  name: 'Waiting for a save',
  render: () => renderEditor('pending-save'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: m.library_collection_title() }), ' — revised');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await expect(await canvas.findByRole('button', { name: m.library_collection_save_pending() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.library_collection_cancel() })).toBeDisabled();
  },
  beforeEach: () => () => completePendingCollectionSave(),
};
export const SaveError: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('failed-save'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: m.library_collection_title() }), ' — revised');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await expect(await canvas.findByRole('alert')).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.library_collection_title() })).toHaveValue(
      'Books I come back to — revised',
    );
  },
};
export const DynamicRule: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PatternStory>
      <section className="space-y-4 p-4">
        <h1>{m.library_dynamic_liked()}</h1>
        <p>{m.library_collection_builtin_rule()}</p>
        <CollectionFilters
          id="dynamic-liked"
          type="schema:Book"
          properties={[{ id: 'schema:wordCount', label: 'Word count', datatype: 'quantity' }]}
          params={{ selected: {}, selectedLabels: {}, ranges: {}, ignored: [] }}
        />
      </section>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: m.collection_filters() }));
    await expect(await within(document.body).findByRole('button', { name: m.collection_filter_apply() })).toBeVisible();
  },
};

export const Presentation: Story = {
  render: () => renderEditor('presentation'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await openPresentation(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.collection_choice_reset_type() }));
    await userEvent.click(canvas.getByRole('button', { name: m.collection_choice_reset_cover() }));
    await userEvent.click(canvas.getByRole('button', { name: m.collection_choice_review() }));
    await expect(canvasElement.querySelector('[data-cover-reading="saved"] [data-cover-credit]')).toBeVisible();
    await expect(canvasElement.querySelector('[data-cover-reading="draft"] [data-cover-credit]')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.collection_choice_return_save() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await waitFor(() => expect(canvas.queryByRole('textbox', { name: m.library_collection_title() })).toBeNull());
    await openEditor(canvasElement);
    await openPresentation(canvasElement);
    await expect(canvas.getByRole('combobox', { name: m.library_collection_kind() })).toHaveTextContent(
      m.library_collection_mixed_label(),
    );
    await expect(canvas.getByRole('combobox', { name: m.subject_cover() })).toHaveTextContent(
      m.library_collection_auto(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.collection_choice_review() }));
    await expect(canvas.getByText(m.library_collection_kind_pending())).toBeVisible();
  },
};

async function confirmRemoval(canvasElement: HTMLElement) {
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: m.library_collection_save() }));
}

export const RemovalAndUndo: Story = {
  name: 'Restore one of two identical titles',
  render: () => renderEditor('notes-duplicates'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const duplicate = canvasElement.querySelectorAll<HTMLElement>('[data-collection-members] [data-member]')[1]!;
    const id = duplicate.dataset.member!;
    await userEvent.click(rowAction(firstRow(canvasElement), m.library_member_remove()));
    await userEvent.click(rowAction(firstRow(canvasElement), m.library_member_remove()));
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await confirmRemoval(canvasElement);
    const label = m.library_member_original_position({ title: 'Snow Country', position: 2 });
    const undo = await canvas.findByRole('button', { name: `${m.editor_undo()} ${label}` });
    await waitFor(() => expect(undo).toBeEnabled());
    await userEvent.click(undo);
    await waitFor(() => expect(canvasElement.querySelector(`[data-collection-member-id="${id}"]`)).toHaveFocus());
  },
};

export const ExpiredUndo: Story = {
  render: () => renderEditor('expired-undo'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await userEvent.click(rowAction(firstRow(canvasElement), m.library_member_remove()));
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await confirmRemoval(canvasElement);
    const undo = await canvas.findByRole('button', {
      name: `${m.editor_undo()} ${m.library_member_original_position({ title: 'Snow Country', position: 1 })}`,
    });
    await waitFor(() => expect(undo).toBeEnabled());
    await userEvent.click(undo);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_restore_expired());
    await expect(canvas.queryByText('Snow Country', { exact: true })).toBeNull();
  },
};

export const SelectionUnavailable: Story = {
  name: 'Selection after a failed removal',
  render: () => renderEditor('failed-save'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement);
    await userEvent.click(canvas.getAllByRole('checkbox')[0]!);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_remove_selected() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await expect(await canvas.findByRole('alert')).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_collection_remove_selected() })).toBeDisabled();
    await expect(canvas.getByText(m.library_collection_batch_unavailable())).toBeVisible();
    const tools = canvasElement.querySelector<HTMLDetailsElement>('[data-collection-transfer-tools]')!;
    await userEvent.click(tools.querySelector('summary')!);
    await expect(canvas.getByRole('button', { name: m.library_collection_move_review_button() })).toBeDisabled();
  },
};

export const StaleNote: Story = {
  name: 'Recover a note after a revision conflict',
  render: () => renderEditor('conflict-save'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const row = firstRow(canvasElement);
    await openNote(row);
    await userEvent.type(within(row).getByRole('textbox'), 'Compare the two translations of the opening sentence.');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await canvas.findByRole('button', { name: m.collection_save_review_current() });
  },
};

export const SelectedMove: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Duplicate-preserving transfer review',
  render: () => renderEditor('transfer-review'),
  play: async ({ canvasElement }) => {
    const { reviewed } = await reviewDuplicateTransfer(canvasElement);
    await expect(reviewed.getByRole('button', { name: m.library_collection_move_confirm() })).toBeEnabled();
    await expect(reviewed.getByRole('link', { name: 'Weekend reading' })).toHaveAttribute(
      'href',
      expect.stringContaining(collectionStoryDestinationId),
    );
  },
};

export const DestinationRecovery: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Confirmed transfer with destination recovery',
  render: () => renderEditor('transfer-destination-unavailable'),
  play: async ({ canvasElement }) => {
    const { canvas, reviewed } = await reviewDuplicateTransfer(canvasElement);
    await userEvent.click(reviewed.getByRole('button', { name: m.library_collection_move_confirm() }));
    await expect(await canvas.findByText(m.library_collection_move_receipt_source_ready())).toBeVisible();
    await expect(canvas.getByText(m.library_collection_move_receipt_destination_header())).toBeVisible();
    await expect(canvas.getByText(m.library_collection_move_receipt_members_unavailable())).toBeVisible();
    const members = within(canvasElement.querySelector<HTMLElement>('[data-collection-members]')!);
    await expect(members.queryByRole('link', { name: 'Snow Country' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_move_read_current() }));
    await expect(await canvas.findByText(m.library_collection_move_reconciled())).toBeVisible();
    await expect(canvas.getByText(m.library_collection_move_receipt_destination_ready())).toBeVisible();
    await expect(canvas.queryByText(m.library_collection_move_receipt_members_unavailable())).toBeNull();
    await expect(
      canvas.getByRole('link', { name: m.library_collection_move_destination_link({ title: 'Weekend reading' }) }),
    ).toHaveAttribute('href', expect.stringContaining(collectionStoryDestinationId));
  },
};

async function boundaryMenu(canvasElement: HTMLElement) {
  const rows = canvasElement.querySelectorAll<HTMLElement>('[data-collection-members] [data-member]');
  const occurrence = rows[1]!;
  const trigger = rowAction(occurrence, m.library_collection_actions());
  await userEvent.click(trigger);
  return menuForTrigger(trigger, trigger.getAttribute('aria-label')!);
}

export const LaterPageBoundaries: Story = {
  name: 'Move a book with unsaved changes',
  render: () => renderEditor('boundary-later', 'page-two'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    await expect(rowAction(firstRow(canvasElement), m.library_member_move_down())).toBeDisabled();
    await expect(rowAction(firstRow(canvasElement), m.rw_collections_move())).toBeDisabled();
    const menu = await boundaryMenu(canvasElement);
    await expect(menu.getByText(m.library_collection_boundary_start(), { exact: true })).toBeVisible();
    await expect(menu.getByText(m.library_collection_boundary_end(), { exact: true })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const duplicate = canvasElement.querySelectorAll<HTMLElement>('[data-member]')[1]!;
    await openNote(duplicate);
    await userEvent.type(within(duplicate).getByRole('textbox'), ' An unsaved note');
    await expect(canvas.getByText(m.library_collection_move_save_first())).toBeVisible();
    const blocked = await boundaryMenu(canvasElement);
    for (const label of [m.library_collection_boundary_start(), m.library_collection_boundary_end()]) {
      const action = blocked.getByText(label, { exact: true });
      await expect(
        action.closest('[role="menuitem"],button')?.matches('[disabled],[aria-disabled="true"],[data-disabled]'),
      ).toBe(true);
    }
  },
};

export const BoundaryPending: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('boundary-pending', 'page-two'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const menu = await boundaryMenu(canvasElement);
    await userEvent.click(menu.getByText(m.library_collection_boundary_end(), { exact: true }));
    await waitFor(() => expect(canvasElement.querySelector('[data-collection-boundary]')).toBeVisible());
    await expect(canvas.getByRole('button', { name: m.library_collection_cancel() })).toBeDisabled();
    await expect(canvas.getAllByRole('checkbox')[0]).toBeDisabled();
  },
  beforeEach: () => () => completePendingCollectionSave(),
};

async function unknownBoundary(canvasElement: HTMLElement) {
  const canvas = await openEditor(canvasElement, false);
  const menu = await boundaryMenu(canvasElement);
  await userEvent.click(menu.getByText(m.library_collection_boundary_end(), { exact: true }));
  await canvas.findByRole('button', { name: m.library_collection_boundary_retry() });
  await expect(canvas.getByRole('button', { name: m.library_collection_cancel() })).toBeDisabled();
  return canvas;
}

export const BoundaryUnknown: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('boundary-unknown', 'page-two'),
  play: async ({ canvasElement }) => {
    await unknownBoundary(canvasElement);
  },
};

export const BoundaryResolved: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('boundary-unknown', 'page-two'),
  play: async ({ canvasElement }) => {
    const canvas = await unknownBoundary(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_boundary_retry() }));
    await canvas.findByText(m.library_loans_unknown_refusal());
    await expect(canvas.queryByRole('button', { name: m.library_collection_boundary_refresh() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_boundary_retry() }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: m.library_collection_save() })).toBeNull());
    await expect(canvasElement.querySelector('[data-collection-boundary]')).toHaveTextContent(
      m.library_collection_boundary_moved_end({
        title: m.library_member_occurrence({ title: 'Snow Country', position: 2 }),
      }),
    );
  },
};

export const BoundaryReadRecovery: Story = {
  tags: ['!dev', 'interaction'],
  render: () => renderEditor('boundary-refresh-failed', 'page-two'),
  play: async ({ canvasElement }) => {
    const canvas = await openEditor(canvasElement, false);
    const menu = await boundaryMenu(canvasElement);
    await userEvent.click(menu.getByText(m.library_collection_boundary_start(), { exact: true }));
    await expect(await canvas.findByText(m.library_collection_boundary_refresh_failed())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_collection_boundary_retry() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_boundary_refresh() }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: m.library_collection_save() })).toBeNull());
  },
};

function renderAddOccurrence(narrow = false) {
  if (!narrow) return <PageStory visitor="Signed In" path={pagePaths['library-collection']} credentialMode="session" />;
  return (
    <PatternStory visitor="Signed In" path={pagePaths['library-collection']}>
      <Suspense fallback={null}>
        <div className="w-full min-w-0 max-w-[320px] p-4">
          <NarrowEditorRegion />
        </div>
      </Suspense>
    </PatternStory>
  );
}

async function openForm(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const add = await canvas.findByRole('button', { name: m.library_collection_add_items() });
  await waitFor(() => expect(add).toBeEnabled());
  await userEvent.click(add);
  const form = await canvas.findByRole('form', { name: m.library_collection_add_items() });
  return { canvas, form: form as HTMLFormElement, fields: within(form) };
}
async function selectAndNote(canvasElement: HTMLElement) {
  const ui = await openForm(canvasElement);
  const input = ui.fields.getByRole('combobox', { name: m.library_collection_find_subject() });
  await userEvent.type(input, 'Original');
  const body = within(canvasElement.ownerDocument.body);
  const option = await body.findByRole('option', { name: new RegExp('Selected subject 0') });
  await userEvent.click(option);
  await expect(input).toHaveValue(longSubjectTitle);
  await expect(ui.fields.getByText(longSubjectTitle, { selector: 'p' })).toBeVisible();
  // Native keyboard order: search, disclosure, note, submit, cancel.
  input.focus();
  await userEvent.tab();
  const summary = ui.fields.getByText(m.library_member_note(), { selector: 'summary' });
  await expect(summary).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(summary.parentElement).toHaveAttribute('open');
  await userEvent.tab();
  const textarea = ui.fields.getByRole('textbox', { name: m.library_member_note() });
  await expect(textarea).toHaveFocus();
  await userEvent.paste(longOccurrenceNote);
  await expect(textarea).toHaveValue(longOccurrenceNote);
  await expect(textarea).not.toHaveAttribute('maxlength');
  await userEvent.tab();
  const submit = ui.fields.getByRole('button', { name: m.library_collection_add_selected() });
  await expect(submit).toHaveFocus();
  await focused(submit);
  await userEvent.tab();
  const cancel = ui.fields.getByRole('button', { name: m.library_collection_cancel() });
  await expect(cancel).toHaveFocus();
  await focused(cancel);
  await userEvent.tab({ shift: true });
  await expect(submit).toHaveFocus();
  await layout(canvasElement, ui.form);
  await expect(addOccurrenceFixture.posts).toHaveLength(0);
  return { ...ui, input, textarea, summary, submit, cancel };
}
async function focused(control: HTMLElement) {
  await expect(control).toHaveFocus();
  const style = getComputedStyle(control);
  await expect(
    style.boxShadow !== 'none' || (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0),
  ).toBe(true);
}
async function layout(canvasElement: HTMLElement, form: HTMLFormElement) {
  const before = [...addOccurrenceFixture.calls];
  await expect(form.querySelector('button button, button a, summary button, summary a')).toBeNull();
  const controls = [...form.querySelectorAll<HTMLElement>('input, summary, textarea, button')];
  for (const control of controls) {
    const box = control.getBoundingClientRect();
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.left).toBeGreaterThanOrEqual(form.getBoundingClientRect().left);
    await expect(box.right).toBeLessThanOrEqual(form.getBoundingClientRect().right);
  }
  for (let a = 0; a < controls.length; a++)
    for (let b = a + 1; b < controls.length; b++) {
      const one = controls[a]!.getBoundingClientRect();
      const two = controls[b]!.getBoundingClientRect();
      await expect(
        one.right <= two.left || two.right <= one.left || one.bottom <= two.top || two.bottom <= one.top,
      ).toBe(true);
    }
  for (const element of [
    form,
    ...form.querySelectorAll<HTMLElement>('h2, p, label'),
    canvasElement,
    canvasElement.ownerDocument.documentElement,
  ]) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
  }
  await expect(addOccurrenceFixture.calls).toEqual(before);
}
async function submitted(ui: Awaited<ReturnType<typeof selectAndNote>>) {
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(addOccurrenceFixture.posts).toHaveLength(1));
  await expect(addOccurrenceFixture.posts[0]!.body).toEqual({
    target: { family: 'subject', id: originalOccurrence.subjectId },
    note: longOccurrenceNote,
  });
  await expect(addOccurrenceFixture.posts[0]!.authorization).toBe('Bearer recorded-story-token');
  await expect(addOccurrenceFixture.posts[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
}
async function findAddedOccurrence(canvasElement: HTMLElement) {
  const link = canvasElement.querySelector<HTMLAnchorElement>('[data-collection-added] a');
  await expect(link?.hash).toBe(`#find-member-${addedOccurrenceId}`);
  await userEvent.click(link!);
  await expect(canvasElement.querySelector(`#collection-member-${addedOccurrenceId}`)).toHaveFocus();
}
async function closed(canvasElement: HTMLElement) {
  await waitFor(() =>
    expect(within(canvasElement).queryByRole('form', { name: m.library_collection_add_items() })).toBeNull(),
  );
  await expect(addOccurrenceFixture.posts).toHaveLength(1);
  await expect(addOccurrenceFixture.reloads).toBe(1);
}

export const OwnerAddsOccurrence: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('accepted'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => {
    const ui = await selectAndNote(canvasElement);
    await submitted(ui);
    await closed(canvasElement);
    await findAddedOccurrence(canvasElement);
    // Existing and added occurrences share a subject while retaining their own supplied identity/note.
    await expect(await within(canvasElement).findByRole('link', { name: longSubjectTitle })).toBeVisible();
  },
};
export const LongSubjectAndNote: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Add member with a long title and note',
  beforeEach: () => supplyAddOccurrence('accepted'),
  render: () => renderAddOccurrence(true),
  play: async ({ canvasElement }) => {
    await selectAndNote(canvasElement);
  },
};
export const OwnerCancelsOccurrence: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('accepted'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => {
    const ui = await selectAndNote(canvasElement);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(ui.canvas.queryByRole('form', { name: m.library_collection_add_items() })).toBeNull());
    await expect(addOccurrenceFixture.posts).toHaveLength(0);
    await expect(addOccurrenceFixture.reloads).toBe(0);
  },
};
export const PendingOccurrence: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('pending'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => {
    const ui = await selectAndNote(canvasElement);
    await submitted(ui);
    await expect(ui.submit).toHaveAttribute('aria-busy', 'true');
    for (const control of [ui.submit, ui.cancel, ui.input, ui.textarea]) await expect(control).toBeDisabled();
    await layout(canvasElement, ui.form);
    await expect(addOccurrenceFixture.reloads).toBe(0);
  },
};
export const CorrectableRefusal: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('refused'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => {
    const ui = await selectAndNote(canvasElement);
    await submitted(ui);
    await expect(await ui.fields.findByRole('alert')).toHaveTextContent(m.library_collection_full());
    await expect(ui.submit).toHaveAccessibleDescription(m.library_collection_full());
    await expect(ui.textarea).toBeEnabled();
    await layout(canvasElement, ui.form);
    await userEvent.clear(ui.textarea);
    await userEvent.type(ui.textarea, 'Corrected note 0');
    await userEvent.click(ui.submit);
    await waitFor(() => expect(addOccurrenceFixture.posts).toHaveLength(2));
    await expect(addOccurrenceFixture.posts[1]!.body).toEqual({
      target: { family: 'subject', id: originalOccurrence.subjectId },
      note: 'Corrected note 0',
    });
    await expect(addOccurrenceFixture.posts[1]!.key).not.toBe(addOccurrenceFixture.posts[0]!.key);
    await waitFor(() => expect(ui.canvas.queryByRole('form', { name: m.library_collection_add_items() })).toBeNull());
    await expect(addOccurrenceFixture.reloads).toBe(1);
  },
};
async function recoverUncertain(canvasElement: HTMLElement) {
  const ui = await selectAndNote(canvasElement);
  await submitted(ui);
  await expect(await ui.fields.findByRole('alert')).toHaveTextContent(m.error_message());
  for (const control of [ui.input, ui.textarea]) await expect(control).toBeDisabled();
  await expect(ui.submit).toBeEnabled();
  await expect(ui.cancel).toBeEnabled();
  await expect(ui.textarea).toHaveValue(longOccurrenceNote);
  await layout(canvasElement, ui.form);
  await expect(addOccurrenceFixture.reloads).toBe(0);
  await userEvent.click(ui.submit);
  await waitFor(() => expect(addOccurrenceFixture.posts).toHaveLength(2));
  await expect(addOccurrenceFixture.posts[1]).toEqual(addOccurrenceFixture.posts[0]);
  await waitFor(() => expect(ui.canvas.queryByRole('form', { name: m.library_collection_add_items() })).toBeNull());
  await expect(addOccurrenceFixture.reloads).toBe(1);
}
export const UncertainOccurrenceRecovery: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('uncertain'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => recoverUncertain(canvasElement),
};
export const LostResponseRecovery: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('lost'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => recoverUncertain(canvasElement),
};
export const AcceptedReloadRecovery: Story = {
  tags: ['!dev', 'interaction'],
  beforeEach: () => supplyAddOccurrence('reload'),
  render: () => renderAddOccurrence(),
  play: async ({ canvasElement }) => {
    const ui = await selectAndNote(canvasElement);
    await submitted(ui);
    await expect(await ui.fields.findByRole('alert')).toHaveTextContent(m.error_message());
    const reload = ui.fields.getByRole('button', { name: m.library_collection_reload() });
    await expect(ui.input).toBeDisabled();
    await expect(ui.textarea).toBeDisabled();
    await expect(ui.textarea).toHaveValue(longOccurrenceNote);
    await layout(canvasElement, ui.form);
    reload.focus();
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    await focused(reload);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(ui.canvas.queryByRole('form', { name: m.library_collection_add_items() })).toBeNull());
    await expect(addOccurrenceFixture.posts).toHaveLength(1);
    await expect(addOccurrenceFixture.reloads).toBe(2);
    await findAddedOccurrence(canvasElement);
  },
};
