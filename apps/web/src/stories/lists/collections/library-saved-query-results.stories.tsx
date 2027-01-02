import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DynamicCollectionPage } from '../../../library/collections/reader/dynamic-collection-page';
import type { DynamicCollectionPage as Page } from '../../../library/collections/reader/dynamic-collection';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  resetSavedQueryStory,
  savedQueryDirectoryCursor,
  savedQueryManagedId,
} from '../../../kernel/fake/collection-rules';
import { setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import { PageStory, PatternStory, pageReady } from '../../page';

const meta = {
  title: 'Lists/Collections/Saved Query Results',
  id: 'pages-library-saved-query-results',
  beforeEach: () => {
    resetSavedQueryStory();
    setCollectionStoryMode('many');
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Collection reader displays the published results of a saved query. Public outcomes use the current Collection route. Signed-in owners can return to the rule editor or manage the saved Collection from My Collections. These stories use contract-shaped local responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const recovered: Page = {
  id: 'saved /%二?&',
  title: 'Saved query',
  description: null,
  curator: null,
  curatorAccountId: 'story-viewer',
  members: [
    {
      subject: {
        id: 'saved-subject',
        type: 'schema:Book',
        types: ['schema:Book'],
        label: 'The Long Way to a Small, Quiet Library',
        cover: null,
      },
    },
  ],
  cursor: ' expired/+==?f.=old&cursor=other#二% ',
  next: ' native-next/+==?f.=next ',
  preparing: false,
  unavailable: false,
  retryAfterMs: 1000,
  cursorRestarted: true,
};

function pageLink(page: 1 | 2) {
  const move = page === 1 ? m.search_window_previous() : m.search_window_next();
  return { name: [move, m.library_window_number({ page }), m.library_collection_members()].join(' · ') };
}

export const OwnerReady: Story = {
  name: 'Owner, current unique-subject results',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const path = `/${getLocale()}/collections/dynamic-saved`;
    const firstTitle = 'The Long Way to a Small, Quiet Library';
    const laterTitle = 'A Room of One’s Own';
    const first = `${path}?layout=list`;
    const later = `${path}?${new URLSearchParams({ cursor: 'saved/next+1', layout: 'list' })}`;
    // A public loader can briefly display the same book. Resolve all controls from the same owner render.
    const ownerWindow = (address: string, bookTitle: string, expectFocus = true) =>
      waitFor(async () => {
        const title = canvas.getByRole('heading', { level: 1, name: 'Saved query' });
        const actions = title
          .closest('[data-slot="collection-hero"]')!
          .querySelector<HTMLElement>('[data-slot="collection-actions"]')!;
        const edit = within(actions).getByRole('link', { name: m.library_rule_edit() });
        const directory = canvas.getByRole('link', { name: m.rwsavedrun_directory() });
        await expect(directory).toHaveAttribute(
          'href',
          `/${getLocale()}/library/collections#saved-query-directory-heading`,
        );
        await expect(
          canvas.getByText(address === first ? m.rwsavedrun_first() : m.rwsavedrun_continued()),
        ).toBeVisible();
        await expect(edit).toHaveAttribute('href', `${path}/rule?${new URLSearchParams({ returnTo: address })}`);
        await expect(edit).toBeVisible();
        const book = canvas.getByRole('link', { name: bookTitle });
        await expect(book).toBeVisible();
        await expect(title).toHaveAttribute('tabindex', '-1');
        if (expectFocus) await expect(title).toHaveFocus();
        return { edit, book };
      });
    const { edit, book } = await ownerWindow(first, firstTitle, false);
    const tools = context.canvasElement.querySelector('[data-collection-reading-tools]')!;
    await expect(book.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(tools.querySelector('[data-collection-reading-disclosure="actions"]')).not.toHaveAttribute('open');
    edit.focus();
    await expect(edit).toHaveFocus();
    await expect(canvas.queryByText(m.library_collection_builtin_rule())).toBeNull();

    const more = canvas.getByRole('link', pageLink(2));
    more.focus();
    await expect(more).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const { edit: laterEdit } = await ownerWindow(later, laterTitle);
    const previous = canvas.getByRole('link', pageLink(1));
    await expect(new URL((previous as HTMLAnchorElement).href).searchParams.has('cursor')).toBe(false);
    laterEdit.focus();
    await expect(laterEdit).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_rule_edit() })).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.library_rule_members() });
    await expect(back).toHaveAttribute('href', later);
    const tabs = context.canvasElement.querySelector('[data-phone-navigation]');
    if (tabs?.getBoundingClientRect().height) {
      const commands = context.canvasElement.querySelector('[data-collection-rule-commands]')!;
      await waitFor(() =>
        expect(commands.getBoundingClientRect().bottom).toBeLessThanOrEqual(tabs.getBoundingClientRect().top + 1),
      );
    }
    await expect(canvas.getByRole('button', { name: m.library_rule_save_and_view_results() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.condition_add_value() }));
    await expect(await canvas.findByText(m.library_rule_review_draft())).toBeVisible();
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(back);
    const stay = within(await body.findByRole('alertdialog')).getByRole('button', {
      name: m.library_rule_draft_navigation_stay(),
    });
    await waitFor(() => expect(stay).toHaveFocus());
    await userEvent.click(stay);
    await waitFor(() => expect(back).toHaveFocus());
    await expect(canvas.getByText(m.library_rule_review_draft())).toBeVisible();
    await userEvent.keyboard('{Enter}');
    const leave = within(await body.findByRole('alertdialog')).getByRole('button', {
      name: m.library_rule_draft_navigation_leave(),
    });
    await userEvent.click(leave);
    await ownerWindow(later, laterTitle);
    await expect(canvas.queryByRole('link', pageLink(1))).toBeNull();
    const restart = canvas.getByRole('link', {
      name: [m.library_collections_first_page(), m.library_collection_members()].join(' · '),
    });
    await expect(restart).toHaveAttribute('href', first);
    restart.focus();
    await expect(restart).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await ownerWindow(first, firstTitle);
    await expect(canvas.queryByRole('link', { name: laterTitle })).toBeNull();
  },
  render: () => <PageStory visitor="Signed In" path="/collections/dynamic-saved" />,
};

export const OwnerWithoutRuleGrant: Story = {
  name: 'Owner can review but cannot edit the saved rule',
  render: () => <PageStory visitor="Signed In" path="/collections/dynamic-saved-empty" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const summary = await canvas.findByText(m.library_rule_results_heading(), { selector: 'summary' });
    await expect(canvas.getByRole('link', { name: m.rwsavedrun_directory() })).toBeVisible();
    const disclosure = summary.closest('details')!;
    await expect(disclosure).not.toHaveAttribute('open');
    await expect(disclosure.querySelector('a')).toBeNull();
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(disclosure).toHaveAttribute('open');
    const review = await within(disclosure).findByRole('button', { name: m.library_rule_results_review() });
    await expect(within(disclosure).getByRole('button', { name: m.saved_filter_review_open() })).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.library_rule_edit() })).toBeNull();
    await userEvent.click(review);
    await expect(await canvas.findByRole('button', { name: m.library_rule_results_close() })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.library_rule_edit() })).toBeNull();
    const publish = canvas.getByRole('link', { name: m.library_publication_heading() });
    await expect(publish).toBeVisible();
    await expect(disclosure.contains(publish)).toBe(false);
    await userEvent.click(within(disclosure).getByRole('button', { name: m.library_rule_results_close() }));
    await expect(within(disclosure).getByRole('button', { name: m.library_rule_results_review() })).toBeVisible();
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(disclosure).not.toHaveAttribute('open');
    await expect(summary).toHaveFocus();
  },
};

export const Empty: Story = {
  name: 'Public query with no results',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_collection_empty())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.rwsavedrun_directory() })).toBeNull();
    await expect(canvas.queryByText(m.library_rule_results_heading(), { selector: 'summary' })).toBeNull();
    await expect(canvas.queryByText(m.library_dynamic_preparing())).toBeNull();
    await expect(canvas.queryByText(m.library_dynamic_unavailable())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.library_rule_edit() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path="/collections/dynamic-saved-empty" />,
};

export const Preparing: Story = {
  name: 'Public results preparing',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_dynamic_preparing())).toBeVisible();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path="/collections/dynamic-saved-preparing" />,
};

export const Denied: Story = {
  name: 'Signed out, private saved identity concealed',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.rwsavedrun_directory() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.library_rule_edit() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path="/collections/dynamic-saved-private" />,
};

export const Unavailable: Story = {
  name: 'Public results unavailable',
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_dynamic_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path="/collections/dynamic-saved-unavailable" />,
};

export const Recovery: Story = {
  name: 'Invalidated cursor restart',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_collections_cursor_reset())).toBeVisible();
    const first = canvas.getByRole('link', { name: m.library_dynamic_page_reader_first_page() });
    await expect(first).toBeVisible();
    first.focus();
    await expect(first).toHaveFocus();
    const more = canvas.getByRole('link', pageLink(2));
    await expect(more).toHaveAttribute('rel', 'next');
    await expect(canvas.getByRole('status', { name: m.library_window_number({ page: 1 }) })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const reset = new URL((first as HTMLAnchorElement).href).searchParams;
    const next = new URL((more as HTMLAnchorElement).href).searchParams;
    await expect(reset.has('cursor')).toBe(false);
    await expect(next.get('cursor')).toBe(recovered.next);
    for (const params of [reset, next]) {
      await expect(params.get('type')).toBe('schema:Book');
      await expect(params.get('f.schema:keywords')).toBe('concept-b');
    }
    await expect(canvas.getByRole('link', { name: 'The Long Way to a Small, Quiet Library' })).toBeVisible();
  },
  render: () => (
    <PatternStory path={`/collections/${encodeURIComponent(recovered.id)}`}>
      <main className="mx-auto w-full min-w-0 max-w-4xl p-4">
        <DynamicCollectionPage page={recovered} search={{ type: 'schema:Book', 'f.schema:keywords': 'concept-b' }} />
      </main>
    </PatternStory>
  ),
};

export const MetadataAndDeleteReturn: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Metadata and delete return to the same directory page (illustrative)',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/library/collections?${new URLSearchParams({ layout: 'rows', cursor: savedQueryDirectoryCursor })}`}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const directory = `/${getLocale()}/library/collections?${new URLSearchParams({ layout: 'rows', cursor: savedQueryDirectoryCursor })}`;
    await waitFor(() =>
      expect(context.canvasElement.querySelector(`[data-collection-row="${savedQueryManagedId}"]`)).not.toBeNull(),
    );
    const row = context.canvasElement.querySelector<HTMLElement>(`[data-collection-row="${savedQueryManagedId}"]`)!;
    await expect(row).toBeVisible();
    await expect(canvas.queryByText(m.library_collections_page_empty())).toBeNull();
    const open = within(row).getByRole('link', { name: 'Weekend reading' });
    await expect(open).toHaveAttribute(
      'href',
      `/${getLocale()}/collections/${savedQueryManagedId}?${new URLSearchParams({ returnTo: directory })}`,
    );
    await userEvent.click(open);
    await waitFor(() => expect(canvas.getByRole('heading', { level: 1, name: 'Weekend reading' })).toBeVisible());
    await waitFor(() => expect(canvas.getByText(m.library_dynamic_unavailable())).toBeVisible());
    const back = await canvas.findByRole('link', { name: m.rwsavedrun_directory() });
    await expect(back).toHaveAttribute('href', `${directory}#saved-query-row-${savedQueryManagedId}`);
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      const returned = context.canvasElement.querySelector<HTMLElement>(
        `[data-collection-row="${savedQueryManagedId}"]`,
      )!;
      expect(within(returned).getByRole('link', { name: 'Weekend reading' })).toHaveFocus();
    });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('heading', { level: 1, name: 'Weekend reading' })).toBeVisible());
    const manage = await canvas.findByRole('button', { name: m.library_saved_query_manage() });
    await userEvent.click(manage);
    const title = await canvas.findByRole('textbox', { name: m.library_collection_title() });
    await expect(title).toHaveFocus();
    await userEvent.clear(title);
    await userEvent.type(title, 'Quiet weekend reading');
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_save() }));
    await expect(await canvas.findByText(m.library_saved_query_management_saved())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { level: 1, name: 'Quiet weekend reading' })).toBeVisible());
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_cancel() }));
    await expect(manage).toHaveFocus();
    await userEvent.click(manage);
    await expect(await canvas.findByRole('textbox', { name: m.library_collection_title() })).toHaveValue(
      'Quiet weekend reading',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_delete() }));
    const dialog = within(context.canvasElement.ownerDocument.body).getByRole('alertdialog');
    await waitFor(() => expect(within(dialog).getByText('Quiet weekend reading')).toBeVisible());
    await expect(within(dialog).getByText(m.library_rule_collection_revision() + ' 4')).toBeVisible();
    await expect(within(dialog).getByText(savedQueryManagedId)).not.toBeVisible();
    await userEvent.click(within(dialog).getByText(m.catalogue_technical_details()));
    const copyName = [m.resource_id_copy(), m.library_saved_query_management_collection_id(), savedQueryManagedId].join(
      ' · ',
    );
    await waitFor(() => expect(within(dialog).getByRole('button', { name: copyName })).toBeVisible());
    await userEvent.click(within(dialog).getByRole('button', { name: m.library_collection_delete_confirm() }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.library_saved_queries_heading() })).toBeVisible());
    await expect(canvas.getByText(m.library_saved_queries_empty_page())).toBeVisible();
    await expect(context.canvasElement.querySelector(`[data-collection-row="${savedQueryManagedId}"]`)).toBeNull();
  },
};
