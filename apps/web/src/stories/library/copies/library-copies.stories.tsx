import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { currentList } from '../current-list';
import { chooseSelectValue } from '../../support/select-option';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  exactCopyStoryFixture as exactCopy,
  exactCopyStoryRead,
  holdingPlatforms,
  platformCopies,
  regionalCopies,
  regionalReleases,
  setCopiesStoryMode,
  type CopiesStoryMode,
} from '../../../kernel/fake/copies-page-stories';
import { storyViewerId } from '../../../kernel/fake/identities';
import { useCallback, useState } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { resetLoansStoryMode, setLoansStoryMode } from '../../../kernel/fake/loans';
import { CopyForm, CopiesPage } from '../../../library/copies-page';
import type { CopyItem } from '../../../library/copies-read';
import { setCopyKindsStory } from '../../../kernel/fake/copies-kinds';
import recording from '../../../kernel/recorded/library-copies.json';
import { unprofiledSubjectId } from '../../../kernel/fake/library-unprofiled-subject';
import { subjectOf } from '../../../library/subject-summary';
import { displayLibraryTitle } from '../../../library/title';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory, PatternStory, libraryHeadingReady, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Library/Copies/Copies',
  id: 'pages-library-copies',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareInventory(mode: CopiesStoryMode, inventory?: Parameters<typeof setCopiesStoryMode>[1]) {
  const release = prepareStoryServerRequests();
  const books = mode.startsWith('scan')
    ? prepareBookShowcase(mode === 'scan-compare' ? 'isbn-comparison' : 'rich')
    : undefined;
  setCopiesStoryMode(mode, inventory);
  setLoansStoryMode(
    mode === 'many' || mode.startsWith('scan') || (mode.startsWith('walk') && mode !== 'walk-morning')
      ? 'inventory'
      : 'copy',
  );
  return () => {
    books?.();
    resetLoansStoryMode();
    setCopiesStoryMode('many');
    release();
  };
}

function CopiesStory({ mode }: { mode: CopiesStoryMode }) {
  const prepareFixture = useCallback(() => prepareInventory(mode), [mode]);
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies']}
      prepareFixture={prepareFixture}
    />
  );
}

const ready = async (context: { canvasElement: HTMLElement }) => {
  await libraryHeadingReady(context, m.library_copy_heading);
};

async function closeHistory(scope: HTMLElement) {
  await userEvent.keyboard('{Escape}');
  const page = within(scope.ownerDocument.body);
  const name = m.library_copy_more_actions();
  // Opening the phone sheet replaces the dropdown trigger. Check the current button on this holding.
  await waitFor(() => {
    expect(page.queryByRole('dialog', { name })).not.toBeInTheDocument();
    expect(within(scope).getByRole('button', { name })).toHaveFocus();
  });
}

// Scan 9784991000027, then 9784991000010. In Compare the second binding shares the first ISBN.
export const CheckIsbn: Story = { render: () => <CopiesStory mode="scan" /> };
export const SharedIsbn: Story = { render: () => <CopiesStory mode="scan-compare" /> };
// The publication editor's ISBN handoff starts with this same number. Try 9784991000034 for an incomplete read.
export const UnlistedIsbn: Story = {
  render: () => <CopiesStory mode="scan-compare" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_scan_check() }));
    const input = await canvas.findByRole('textbox', { name: m.library_scan_input() });
    await userEvent.type(input, '0-15-601219-7{Enter}');
    await canvas.findByText(m.cite_intake_none());
  },
};
export const InterruptedIsbn: Story = { render: () => <CopiesStory mode="scan-retry" /> };
export const PagedIsbn: Story = { render: () => <CopiesStory mode="scan-pages" /> };

export const ShelfWalk: Story = { render: () => <CopiesStory mode="walk" /> };
// North bookcase fails the first loan batch, then the review. Retry moves the pencilled copy south.
export const InterruptedShelfWalk: Story = { render: () => <CopiesStory mode="walk-retry" /> };
// North bookcase has a digital-only middle window. Revisit page one after the interruption.
export const MoveShelf: Story = { render: () => <CopiesStory mode="walk-move" /> };
export const InterruptedMove: Story = { render: () => <CopiesStory mode="walk-partial" /> };
export const LargeShelfWalk: Story = { render: () => <CopiesStory mode="walk-large" /> };
export const ExpiredShelfWalk: Story = { render: () => <CopiesStory mode="walk-restart" /> };
// Save a file on the third page in the morning. After lunch recheck loans, the revised guide and the loose map.
export const MorningShelf: Story = { render: () => <CopiesStory mode="walk-morning" /> };
export const AfternoonShelf: Story = { render: () => <CopiesStory mode="walk-afternoon" /> };
export const PagedShelfWalk: Story = { render: () => <CopiesStory mode="walk-pages" /> };

export const ManyCopies: Story = {
  name: 'Owner',
  render: () => <CopiesStory mode="many" />,
  async play(args) {
    await ready(args);
    const canvas = within(args.canvasElement);
    const recordedCopy = recording.copies[1];
    const coverMedia = recordedCopy?.subject.cover?.media;
    if (!recordedCopy || typeof coverMedia !== 'string' || !recordedCopy.note) {
      throw new globalThis.Error('The recorded Kokoro copy has no cover media or identifying note.');
    }
    const kokoro = (await canvas.findByText(recordedCopy.note, { exact: true })).closest('li');
    if (!kokoro) throw new globalThis.Error('The recorded Kokoro copy did not render in the list.');
    expect(kokoro.textContent).toContain('Kokoro');
    expect(canvas.getAllByText(m.library_copy_history_notice(), { exact: true })).toHaveLength(1);
    expect(kokoro.textContent).not.toContain('digital');
    const paperback = (await canvas.findByText(recording.copies[0]!.note)).closest('li');
    if (!paperback) throw new globalThis.Error('Missing the paperback with an overdue loan.');
    await expect(await within(paperback).findByText(m.library_loans_lent())).toBeVisible();
    await expect(within(kokoro).getByText(m.library_copy_no_loan())).toBeVisible();
    const details = await openResourceDetails(kokoro, m.library_copy_history_details());
    await expect(details.getByText('digital')).toBeVisible();
    await expect(details.getByText(recordedCopy.status)).toBeVisible();
    await expect(details.getByText(m.library_history_unavailable())).toBeVisible();
    await closeHistory(kokoro);
    const image = kokoro.querySelector('[data-slot="cover"] img');
    if (!image?.getAttribute('src')?.includes(`/media/${coverMedia}/`)) {
      throw new globalThis.Error('The recorded Kokoro copy cover did not render from its /media/ fixture.');
    }
    const compare = within(kokoro).getByRole('button', { pressed: false });
    await userEvent.click(compare);
    await userEvent.click(canvas.getByRole('button', { name: m.library_copy_compare_open() }));
    const review = canvas.getByRole('region', { name: m.library_copy_compare_heading() });
    const edition = within(review).getByRole('heading', { level: 3 });
    await expect(within(edition).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining(recordedCopy.subject.id),
    );
    await expect(within(review).getByText(recordedCopy.note)).toBeVisible();
    await userEvent.click(within(review).getByRole('button', { name: m.library_copy_compare_close() }));
    await expect(compare).toHaveFocus();
    await userEvent.click(compare);
  },
};
export const None: Story = {
  name: 'Owner, empty',
  render: () => <CopiesStory mode="none" />,
  play: ready,
};
export const OneCopy: Story = {
  name: 'Owner, one copy',
  render: () => <CopiesStory mode="one" />,
  play: ready,
};

const otherCopy = recording.copies[1]!;
const otherViewer = '0192f3a0-6c1e-7b2a-9d4e-000000000002';

const otherArcade = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000828', name: holdingPlatforms[0].name };

function preparePlatformInventory(regional = false) {
  const release = prepareInventory('platforms', regional ? regionalCopies() : undefined);
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), globalThis.location.href);
    if (url.pathname !== '/api/search/suggestions') return original(input, init);
    const platform = url.searchParams.get('filter') === JSON.stringify({ type: { in: ['rezics:Platform'] } });
    if (!platform && url.searchParams.get('picker') !== 'subject') return original(input, init);
    const query = url.searchParams.get('q')?.toLowerCase() ?? '';
    const options = platform
      ? [...holdingPlatforms, otherArcade].map(({ id, name }) => ({ id, type: 'rezics:Platform', label: name }))
      : regional
        ? regionalReleases
        : platformCopies.map(({ subject }) => subject).slice(0, 2);
    const matches = options.filter(({ label }) => label.toLowerCase().includes(query));
    const paged = regional && !platform && url.searchParams.has('page');
    if (paged && !url.searchParams.has('cursor'))
      return Response.json({ subjects: [], types: {}, next: 'first-regional-match' });
    const offset = url.searchParams.get('cursor') === 'second-release' ? 1 : 0;
    return Response.json({
      subjects: (paged ? matches.slice(offset, offset + 1) : matches).map(({ id, type, label }) => ({
        id,
        type,
        labels: { en: label },
        summary: null,
      })),
      types: {
        'rezics:Platform': { en: 'Platform' },
        'wd:Q20631656': { en: 'Video game release' },
        'schema:VideoGame': { en: 'Video game' },
        'schema:Book': { en: 'Book' },
      },
      next: paged && !offset && matches.length > 1 ? 'second-release' : null,
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    release();
  };
}

function prepareRegionalInventory() {
  return preparePlatformInventory(true);
}

// Search for Signals, then all matches. An empty first page precedes the Japanese release.
// The European copy is on the next platform page, behind the two Japanese copies.
export const RegionalEditions: Story = {
  name: 'Two releases on the same shelf',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={
        pagePaths['library-copies'] +
        '?platformId=' +
        holdingPlatforms[0].id +
        '&kind=physical&status=owned&location=Window%20shelf'
      }
      prepareFixture={prepareRegionalInventory}
    />
  ),
};

export const RegionalMatch: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Find a regional edition after a gap',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={
        pagePaths['library-copies'] +
        '?platformId=' +
        holdingPlatforms[0].id +
        '&subjectId=' +
        regionalReleases[1].id +
        '&kind=physical&status=owned&location=Window%20shelf'
      }
      prepareFixture={prepareRegionalInventory}
    />
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const copy = regionalCopies().at(-1)!;
    await waitFor(() => expect(canvasElement.querySelector('[data-copy-row="' + copy.id + '"]')).toBeVisible());
    expect(canvas.queryByText(m.library_copy_page_empty())).toBeNull();
  },
};

export const UnavailableEdition: Story = {
  name: 'Shelf link to an unavailable edition',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies'] + '?subjectId=0192f3a0-6c1e-7b2a-9d4e-000000000839&location=Window%20shelf'}
      prepareFixture={prepareRegionalInventory}
    />
  ),
};

function PlatformInventoryStory({ accountId }: { accountId: string }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      path={pagePaths['library-copies'] + '?platformId=' + holdingPlatforms[0].id + '&status=owned'}
      prepareFixture={preparePlatformInventory}
    />
  );
}

export const PlatformInventory: Story = {
  name: 'Owner, books and games across platforms',
  render: () => <PlatformInventoryStory accountId={storyViewerId} />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    const [game, book, secondGame, order] = platformCopies;
    const item = (copy: typeof game) =>
      context.canvasElement.querySelector<HTMLElement>(`[data-copy-row="${copy.id}"]`);
    const form = () => within(canvas.getByRole('form', { name: m.library_copy_filters_active() }));
    await waitFor(() => expect(item(game)).toBeVisible());
    const first = item(game)!;
    expect(first).toHaveTextContent(game.subject.label);
    expect(first).toHaveTextContent(game.platformLabel);
    expect(first).not.toHaveTextContent(game.externalItemId);
    expect(item(book)).toHaveTextContent(book.subject.label);
    expect(item(secondGame)).toBeNull();
    expect(canvas.queryByText(game.platformAccount)).toBeNull();

    await userEvent.click(within(first).getByRole('button', { pressed: false }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_copy_compare_open() }));
    const review = within(canvas.getByRole('region', { name: m.library_copy_compare_heading() }));
    expect(review.getByText(game.platformAccount)).toBeVisible();
    expect(review.getByText(game.externalItemId)).toBeVisible();
    expect(review.getByRole('link', { name: game.subject.label }).getAttribute('href')).not.toContain(game.platformId);
    await userEvent.click(review.getByRole('button', { name: m.library_copy_compare_close() }));

    await userEvent.click(canvas.getByText(m.library_shelf_filters()));
    await userEvent.click(form().getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await userEvent.click(form().getByRole('button', { name: m.library_copy_filter_apply() }));
    await waitFor(() => expect(item(secondGame)).toBeVisible());
    expect(item(game)).toBeVisible();
    expect(item(order)).toBeNull();
    expect(canvas.queryByText(game.platformAccount)).toBeNull();

    await userEvent.click(canvas.getByText(m.library_shelf_filters()));
    const picker = () => form().getByRole('combobox', { name: m.library_copy_platform() });
    await userEvent.type(picker(), 'Juniper');
    const matches = await within(context.canvasElement.ownerDocument.body).findAllByRole('option', {
      name: /Juniper Arcade/,
    });
    await expect(matches).toHaveLength(2);
    await userEvent.click(matches[1]!);
    await expect(form().getByText(shortenIdentifier(otherArcade.id))).toBeVisible();
    await expect(context.canvasElement.querySelector('input[name="platformId"]')).toHaveValue(otherArcade.id);
    await userEvent.click(form().getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await expect(form().queryByText(shortenIdentifier(otherArcade.id))).toBeNull();
    await userEvent.type(picker(), 'Lantern');
    const option = await within(context.canvasElement.ownerDocument.body).findByRole('option', {
      name: /Lantern Quay/,
    });
    await userEvent.click(option);
    await userEvent.click(form().getByRole('button', { name: m.library_copy_filter_apply() }));
    await waitFor(() => expect(item(game)).toBeNull());
    await waitFor(() => expect(item(secondGame)).toBeVisible());
    expect(item(order)).toBeNull();
    expect(item(book)).toBeNull();

    await userEvent.click(canvas.getByRole('link', { name: m.library_copy_filter_reset() }));
    await waitFor(() => expect(item(order)).toBeVisible());
    for (const copy of platformCopies) expect(item(copy)).toBeVisible();
  },
};

export const OtherViewerPlatformInventory: Story = {
  name: 'Another account, same platform link',
  render: () => <PlatformInventoryStory accountId={otherViewer} />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    expect(await canvas.findByText(m.library_copy_matching_empty())).toBeVisible();
    for (const copy of platformCopies) {
      expect(context.canvasElement).not.toHaveTextContent(copy.externalItemId);
      expect(context.canvasElement).not.toHaveTextContent(copy.platformAccount);
      expect(context.canvasElement).not.toHaveTextContent(copy.subject.label);
    }
  },
};

function prepareExactCopyFixture() {
  return prepareInventory('exact-copy');
}

function ExactCopyStory({ accountId }: { accountId: string }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      path={`/library/copies/${exactCopy.id}`}
      prepareFixture={prepareExactCopyFixture}
    />
  );
}

export const ExactCopyOwner: Story = {
  name: 'Exact copy, owner',
  render: () => <ExactCopyStory accountId={storyViewerId} />,
  async play(context) {
    await libraryHeadingReady(context, m.library_copy_exact_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    const label = await main.findByText(m.library_copy_compare_identifiers(), { selector: 'summary' });
    await userEvent.click(label);
    expect(main.getByText(exactCopy.id, { exact: true })).toBeVisible();
    await userEvent.click(label);
    const location = within(main.getByRole('group', { name: m.library_copy_location() }));
    expect(location.getByText(exactCopy.location, { exact: true })).toBeVisible();
    expect(main.getByText(exactCopy.note, { exact: true })).toBeVisible();
    expect(main.queryByText(otherCopy.id, { exact: true })).not.toBeInTheDocument();
    expect(exactCopyStoryRead()).toEqual({ accountId: storyViewerId, id: exactCopy.id, status: 200 });

    const edit = main.getByRole('button', { name: m.library_copy_edit() });
    await userEvent.click(edit);
    const page = within(document.body);
    const dialog = within(await page.findByRole('dialog', { name: m.library_copy_edit() }));
    const form = within(await dialog.findByRole('form', { name: m.library_copy_edit() }));
    expect(form.getByRole('button', { name: m.library_copy_save() })).toBeEnabled();
    await userEvent.click(dialog.getByRole('button', { name: m.library_copy_cancel() }));
    await waitFor(() => expect(page.queryByRole('dialog', { name: m.library_copy_edit() })).not.toBeInTheDocument());
    await waitFor(() => expect(edit).toHaveFocus());
    expect(main.getByText(exactCopy.note, { exact: true })).toBeVisible();
  },
};

export const ExactCopyConcealed: Story = {
  name: 'Exact copy, concealed from another account',
  render: () => <ExactCopyStory accountId={otherViewer} />,
  async play(context) {
    await libraryHeadingReady(context, m.library_copy_exact_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    await waitFor(() =>
      expect(exactCopyStoryRead()).toEqual({ accountId: otherViewer, id: exactCopy.id, status: 404 }),
    );
    expect(await main.findByText(m.library_copy_detail_forbidden())).toBeVisible();
    expect(main.queryByText(exactCopy.id, { exact: true })).not.toBeInTheDocument();
    expect(main.queryByText(exactCopy.note, { exact: true })).not.toBeInTheDocument();
    expect(main.queryByRole('group', { name: m.library_copy_location() })).not.toBeInTheDocument();
    expect(main.queryByRole('button', { name: m.library_copy_edit() })).not.toBeInTheDocument();
    expect(main.queryByRole('button', { name: m.library_loans_inspect() })).not.toBeInTheDocument();
    expect(main.queryByRole('button', { name: m.library_copy_save() })).not.toBeInTheDocument();
    expect(main.queryByRole('button', { name: m.library_copy_delete() })).not.toBeInTheDocument();
    expect(main.getByRole('link', { name: m.library_copy_heading() })).toBeVisible();
  },
};

export const LongContent: Story = {
  name: 'Long content',
  render: () => <CopiesStory mode="long" />,
  async play({ canvasElement }) {
    await ready({ canvasElement });
    await within(canvasElement).findByText('Library copy story 12');
  },
};

const inventory = currentList('copies-current');
const prepareOneCopy = () => prepareInventory('one');
export const InventoryRefused: Story = {
  name: 'Member cannot read any copies',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-copies']}
      prepareFixture={prepareOneCopy}
      onReady={inventory.onReady}
    />
  ),
  play: async ({ canvas }) => {
    const note = await canvas.findByText(recording.copies[0]!.note);
    setCopiesStoryMode('denied-list');
    await inventory.reread();
    await expect(await canvas.findByText(m.library_copy_inventory_forbidden())).toBeVisible();
    await expect(note).not.toBeInTheDocument();
    await expect(canvas.queryByText(m.library_copy_empty())).toBeNull();
    await expect(canvas.queryByText(recording.copies[0]!.note)).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_copy_more_actions() })).toBeNull();
  },
};

export const Unavailable: Story = {
  name: 'Unavailable',
  render: () => <CopiesStory mode="unavailable" />,
  async play(context) {
    await pageReady(context);
    await within(context.canvasElement).findByRole('heading', { level: 1, name: m.error_heading() });
  },
};

export const Error: Story = {
  name: 'Error',
  render: () => <CopiesStory mode="error" />,
  async play(context) {
    await pageReady(context);
    await within(context.canvasElement).findByRole('heading', { level: 1, name: m.error_heading() });
  },
};

export const UnsupportedProfile: Story = {
  name: 'No add option for an unprofiled subject',
  render: () => (
    <PageStory visitor="Signed In" path={`/library/copies?subjectId=${encodeURIComponent(unprofiledSubjectId)}`} />
  ),
  async play(context) {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_copy_unsupported())).toHaveAttribute('role', 'status');
    expect(canvas.queryByRole('button', { name: m.library_copy_add() })).not.toBeInTheDocument();
  },
};

// Bounded inputs illustrate historical presentation; these fixtures do not establish native acceptance.
type HistoricMode = 'known' | 'retired' | 'unknown' | 'unavailable';
function HistoricView({ mode, list = false }: { mode: HistoricMode; list?: boolean }) {
  const [copy, setCopy] = useState<CopyItem>(() => {
    setCopiesStoryMode('one');
    setCopyKindsStory();
    const original = recording.copies[0]!;
    return {
      ...original,
      subject: null,
      kind: mode === 'unknown' ? 'retired-format' : 'print',
      status: 'shelf',
      idempotencyKey: '10203040-5060-4070-8090-102030405060',
      meaning: mode === 'unknown' ? 'unknown' : mode === 'unavailable' ? 'unavailable' : 'known',
      ...(mode === 'known' || mode === 'retired'
        ? {
            kindLabel: 'Print at acceptance',
            kindLabelLanguage: 'en',
            statusLabel: 'On shelf at acceptance',
            statusLabelLanguage: 'en',
          }
        : {}),
      statusEditing:
        mode === 'known'
          ? { state: 'supported', statuses: [{ id: 'loan', label: 'On loan now', labelLanguage: 'en' }] }
          : { state: mode === 'retired' ? 'unsupported' : 'unavailable' },
    };
  });
  return (
    <PatternStory visitor="Signed In" path={pagePaths['library-copies']}>
      <div className="w-full max-w-4xl p-4">
        {list ? (
          <CopiesPage
            page={{
              signedIn: true,
              copies: [copy],
              subjectId: null,
              next: null,
              addKey: copy.idempotencyKey,
            }}
          />
        ) : (
          <CopyForm
            key={`${copy.id}:${copy.revision}`}
            copy={copy}
            inline
            subjectId={null}
            // Today's renamed labels are deliberately irrelevant to accepted holding meaning.
            profile={{ kinds: [{ id: 'print', label: 'Renamed at current head', statuses: [] }] }}
            addKey={copy.idempotencyKey}
            onClose={() => {}}
            onCreated={() => {}}
            onSaved={setCopy}
            onRemoved={() => {}}
            onKey={() => {}}
          />
        )}
      </div>
    </PatternStory>
  );
}

export const KnownHistoricalLabels: Story = {
  name: 'Accepted labels and separate current choices (bounded view)',
  render: () => <HistoricView mode="known" />,
  async play() {
    const view = within(document.body);
    await view.findByText('Print at acceptance');
    expect(view.getAllByText('On shelf at acceptance').length).toBeGreaterThan(0);
    expect(view.queryByText('Renamed at current head')).not.toBeInTheDocument();
    await view.findByRole('combobox', { name: m.library_copy_new_status() });
  },
};
export const UnknownFormat: Story = {
  name: 'Unknown historical meaning (bounded view)',
  render: () => <HistoricView mode="unknown" list />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: m.library_copy_heading() });
    expect(canvas.getByText(m.library_copy_history_notice())).toBeVisible();
    const details = await openResourceDetails(canvasElement, m.library_copy_history_details());
    await expect(details.getByText('retired-format')).toBeVisible();
    await expect(details.getByText(m.library_copy_meaning_unknown())).toBeVisible();
    await closeHistory(canvasElement);
    expect(canvas.queryByText('Renamed at current head')).not.toBeInTheDocument();
    expect(canvas.queryByRole('combobox')).not.toBeInTheDocument();
  },
};
export const RequiredReleaseUnavailable: Story = {
  name: 'Accepted release unavailable (bounded view)',
  render: () => <HistoricView mode="unavailable" list />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: m.library_copy_heading() });
    expect(canvas.getByText(m.library_copy_history_notice())).toBeVisible();
    const details = await openResourceDetails(canvasElement, m.library_copy_history_details());
    await expect(details.getByText(m.library_history_unavailable())).toBeVisible();
    await closeHistory(canvasElement);
    expect(canvas.queryByText('Renamed at current head')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: m.library_copy_more_actions() }));
    const view = within(document.body);
    const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
    const actions = await view.findByRole(sheet ? 'dialog' : 'menu', { name: m.library_copy_more_actions() });
    await userEvent.click(within(actions).getByRole(sheet ? 'button' : 'menuitem', { name: m.library_copy_edit() }));
    await view.findByText(m.library_copy_status_unavailable());
    const form = within(view.getByRole('form', { name: m.library_copy_edit() }));
    await waitFor(() => expect(form.getByRole('button', { name: m.library_copy_delete() })).toBeVisible());
    await userEvent.click(view.getByRole('button', { name: m.library_copy_cancel() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_copy_more_actions() })).toHaveFocus());
    const reopened = await openResourceDetails(canvasElement, m.library_copy_history_details());
    await expect(reopened.getByText(m.library_history_unavailable())).toBeVisible();
    await closeHistory(canvasElement);
  },
};
export const DeniedDetail: Story = {
  name: 'Owner list readable, point detail denied',
  render: () => <CopiesStory mode="denied-detail" />,
  async play(args) {
    await ready(args);
    const canvas = within(args.canvasElement);
    const recordedCopy = recording.copies[0]!;
    const row = (await canvas.findByText(recordedCopy.note!, { exact: true })).closest('li');
    if (!row) throw new globalThis.Error('The recorded owner copy did not render in the list.');
    const rawRow = row.textContent;
    const trigger = within(row).getByRole('button', { name: m.library_copy_more_actions() });
    await userEvent.click(trigger);
    const view = within(document.body);
    // Menu uses a titled sheet with buttons on phones and coarse pointers, and a portalled menu on desktop.
    const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
    const actions = await view.findByRole(sheet ? 'dialog' : 'menu', {
      name: m.library_copy_more_actions(),
    });
    if (!sheet) expect(actions.id).toBe(trigger.getAttribute('aria-controls'));
    const edit = await within(actions).findByRole(sheet ? 'button' : 'menuitem', {
      name: m.library_copy_edit(),
    });
    expect(edit).toBeVisible();
    await userEvent.click(edit);
    // Wait for the current inspection before binding to an editor that remounts when its detail state changes.
    await view.findByText(m.library_copy_detail_forbidden());
    const dialog = within(view.getByRole('dialog', { name: m.library_copy_edit() }));
    expect(dialog.queryByText(recording.copies[0]!.note!)).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: m.library_copy_save() })).not.toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: m.library_copy_delete() })).not.toBeInTheDocument();
    expect(dialog.queryByRole('combobox')).not.toBeInTheDocument();
    expect(row).toBeInTheDocument();
    expect(row.textContent).toBe(rawRow);
  },
};
export const ExactCapturedStatusEdit: Story = {
  name: 'Captured status choice, native revisioned write (bounded view)',
  render: () => <HistoricView mode="known" />,
  async play() {
    const view = within(document.body);
    const status = await view.findByRole('combobox', { name: m.library_copy_new_status() });
    await chooseSelectValue(status, 'loan');
    await userEvent.click(view.getByRole('button', { name: m.library_copy_save() }));
    await view.findByText('loan', { exact: true });
    // The write response has no accepted presentation: retain raw status until another explicit inspect.
    await view.findByText(m.library_history_unavailable());
  },
};

export const HeadRenamedPairRetired: Story = {
  name: 'Owner, historical pair retired',
  render: () => <HistoricView mode="retired" />,
  async play() {
    const view = within(document.body);
    await view.findByText(m.library_copy_status_unsupported());
    expect(await view.findByText('Print at acceptance')).toBeVisible();
    expect(await view.findByRole('button', { name: m.library_copy_delete() })).toBeVisible();
  },
};

// Bounded cursor recovery cases use local rows and the installed inventory component.
function RecoveryView({
  filtered = false,
  long = false,
  unavailable = false,
}: {
  filtered?: boolean;
  long?: boolean;
  unavailable?: boolean;
}) {
  const original = recording.copies[0]!;
  const subject = subjectOf(original.subject);
  const title = subject ? displayLibraryTitle(subject.label, getLocale()) : null;
  const copy: CopyItem = {
    ...original,
    kind: null,
    subject: unavailable ? null : subject,
    idempotencyKey: '10203040-5060-4070-8090-102030405060',
    meaning: unavailable ? 'unavailable' : 'unknown',
    statusEditing: { state: 'unavailable' },
    ...(long && subject && title
      ? {
          subject: {
            ...subject,
            label: { value: `${title.text} — ${title.text} — ${title.text}`, language: title.lang ?? getLocale() },
          },
          note: `${original.note ?? ''} ${original.note ?? ''} ${original.note ?? ''}`,
        }
      : {}),
  };
  return (
    <PatternStory visitor="Signed In" path={pagePaths['library-copies']}>
      <main className="w-full max-w-4xl p-4">
        <CopiesPage
          page={{
            signedIn: true,
            subjectId: filtered ? original.subjectId : null,
            requestedCursor: 'later/keyset+page',
            copies: long || unavailable ? [copy] : [],
            next: long ? 'next/keyset+page' : null,
            addKey: copy.idempotencyKey,
          }}
        />
      </main>
    </PatternStory>
  );
}

export const EmptyLaterPage: Story = {
  name: 'Empty later page, explicit first-page recovery',
  render: () => <RecoveryView />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    expect(await canvas.findByRole('status')).toHaveTextContent(m.library_copy_page_empty());
    expect(canvas.queryByText(m.library_copy_empty())).not.toBeInTheDocument();
    const first = await canvas.findByRole('link', {
      name: (name) => name.startsWith(m.library_collections_first_page()),
    });
    expect(new URL(first.getAttribute('href')!, window.location.href).searchParams.has('cursor')).toBe(false);
    expect(canvas.queryByRole('link', { name: (name) => name.startsWith(m.prq_next()) })).not.toBeInTheDocument();
    expect(canvas.getByRole('button', { name: m.library_copy_add() })).toBeVisible();
  },
};

export const FilteredEmptyLaterPage: Story = {
  name: 'Empty later edition page retains its filter',
  render: () => <RecoveryView filtered />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByText(m.library_copy_page_empty());
    expect(canvas.queryByText(m.library_copy_filtered_empty())).not.toBeInTheDocument();
    const first = await canvas.findByRole('link', {
      name: (name) => name.startsWith(m.library_collections_first_page()),
    });
    const target = new URL(first.getAttribute('href')!, window.location.href);
    expect(target.searchParams.get('subjectId')).toBe(recording.copies[0]!.subjectId);
    expect(target.searchParams.has('cursor')).toBe(false);
    expect(canvas.getByRole('link', { name: m.library_copy_all() })).toBeVisible();
  },
};

export const LongLaterPage: Story = {
  name: 'Later page, long text and independent recovery controls',
  globals: {},
  render: () => <RecoveryView filtered long />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const copy = within(await canvas.findByRole('listitem'));
    expect(copy.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(
      await canvas.findByRole('link', { name: (name) => name.startsWith(m.library_collections_first_page()) }),
    ).toBeVisible();
    await expect(await canvas.findByRole('link', { name: (name) => name.startsWith(m.prq_next()) })).toBeVisible();
    expect(canvas.getByText(m.library_copy_history_notice())).toBeVisible();
    expect(canvas.queryByText(m.library_copy_page_empty())).not.toBeInTheDocument();
  },
};

export const UnavailableLaterPage: Story = {
  name: 'Later page with unavailable subject and meaning',
  render: () => <RecoveryView unavailable />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: m.library_subject_unavailable() });
    await expect(
      await canvas.findByRole('link', { name: (name) => name.startsWith(m.library_collections_first_page()) }),
    ).toBeVisible();
    const details = await openResourceDetails(canvasElement, m.library_copy_history_details());
    await expect(details.getByText(m.library_history_unavailable())).toBeVisible();
    await closeHistory(canvasElement);
  },
};
