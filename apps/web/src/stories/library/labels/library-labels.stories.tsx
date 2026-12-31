import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { openPrivateLabels } from '../../support/book-shelf';
import { likeVisit } from '../../support/like-visit';
import { prepareSubjectCollections } from '../../../kernel/fake/collection-subject-choice';
import { toggleSubjectDisclosure } from '../../subjects/open-view';
import { PageStory, PatternStory, libraryHeadingReady, pagePaths, pageReady } from '../../page';
import { LabelsPageView } from '../../../library/labels-page';
import type { LabelsPage } from '../../../library/labels-read';
import { getLocale } from '../../../paraglide/runtime.js';
import { labelOperations } from '../../../kernel/fake/library-labels';
import { setFakeAdmitted } from '../../../kernel/fake';
import { holdLabelRemovalReply, setLibraryLabelStorySizes } from '../../../kernel/fake/library-label-assignments';
import { unprofiledSubjectId } from '../../../kernel/fake/library-unprofiled-subject';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Library/Labels/Labels',
  id: 'pages-library-labels',
  parameters: {
    layout: 'fullscreen',
    admitted: labelOperations,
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

async function labelsReady(context: { canvasElement: HTMLElement }) {
  await libraryHeadingReady(context, m.library_labels_heading);
}

async function openAction(
  context: { canvasElement: HTMLElement },
  operation: 'rename' | 'delete',
  name = 'Winter reads',
) {
  await labelsReady(context);
  const view = within(context.canvasElement);
  await userEvent.click(await view.findByRole('button', { name: m.library_label_actions({ name }) }));
  const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
  const menu = await within(document.body).findByRole(
    sheet ? 'dialog' : 'menu',
    sheet ? { name: m.library_labels_heading() } : undefined,
  );
  const title = operation === 'rename' ? m.library_label_rename() : m.library_label_delete();
  await userEvent.click(within(menu).getByRole(sheet ? 'button' : 'menuitem', { name: title }));
  const dialog = await within(document.body).findByRole('dialog', { name: title });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

export const SignedIn: Story = {
  name: 'Signed In',
  play: labelsReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="catalogue" />,
};

export const LabelActions: Story = {
  ...SignedIn,
  name: 'Interaction · reach label actions from the label link',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    const link = await view.findByRole('link', { name: 'Winter reads' });
    const article = link.closest('article')!;
    await expect(await view.findByRole('searchbox', { name: m.library_labels_prefix() })).toBeVisible();
    await expect(within(article).getByRole('link', { name: m.nav_library() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library`,
    );
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    const row = link.closest('li')!;
    await expect(row.querySelector('input')).toBeNull();
    await expect(link).toHaveAttribute('lang', getLocale());
    const actions = within(row).getByRole('button', { name: m.library_label_actions({ name: 'Winter reads' }) });
    await expect(actions).toBeVisible();
    link.focus();
    await userEvent.tab();
    await expect(actions).toHaveFocus();
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
  },
};

export const SignedOut: Story = {
  name: 'Signed Out',
  play: async (context) => {
    await labelsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    await expect(await within(main).findByText(m.library_sign_in(), { exact: true })).toBeVisible();
    expect(within(main).getAllByText(m.library_sign_in(), { exact: true })).toHaveLength(1);
    await expect(within(main).getByRole('link', { name: m.library_sign_in() })).toHaveAttribute(
      'href',
      '/auth/sign-in?return_to=%2Fen%2Flibrary%2Flabels',
    );
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths['library-labels']} />,
};
export const SignedOutLaterPage: Story = {
  render: () => <PageStory visitor="Signed Out" path="/library/labels?q=Winter%20%2B&cursor=opaque%2F2" />,
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement).getByRole('main');
    const signIn = await within(view).findByRole('link', { name: m.library_sign_in() });
    const search = new URLSearchParams({ q: 'Winter +', cursor: 'opaque/2' });
    const destination = new URL(signIn.getAttribute('href')!, window.location.origin);
    await expect(destination.searchParams.get('return_to')).toBe(`/${getLocale()}/library/labels?${search}`);
    await expect(view.querySelector('form, [data-library-label-link]')).toBeNull();
  },
};

export const Empty: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="empty" />,
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await view.findByText(m.library_labels_empty());
    await expect(view.getByRole('button', { name: m.library_label_create() })).toBeEnabled();
    await expect(view.queryByRole('search', { name: m.library_labels_prefix() })).toBeNull();
  },
};
export const NextPage: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="next" />,
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await view.findByRole('button', { name: (name) => name.startsWith(m.search_window_next()) });
    const minimum = window.matchMedia('(width < 48rem), (pointer: coarse)').matches ? 44 : 36;
    async function target(element: HTMLElement) {
      element.scrollIntoView({ block: 'nearest' });
      // The confirmation scales in, so its touch targets reach full size after opening.
      await waitFor(() => {
        const bounds = element.getBoundingClientRect();
        expect(bounds.height).toBeGreaterThanOrEqual(minimum);
        expect(bounds.width).toBeGreaterThanOrEqual(minimum);
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
      });
      await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
      await expect(getComputedStyle(element).whiteSpace).toBe('normal');
    }
    async function focused(element: HTMLElement) {
      await expect(element).toHaveFocus();
      await expect(element.matches(':focus-visible')).toBe(true);
      await waitFor(() => {
        const style = getComputedStyle(element);
        const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
        expect(outline || style.boxShadow !== 'none').toBe(true);
      });
    }
    const prefix = view.getByRole('searchbox', { name: m.library_labels_prefix() });
    await userEvent.click(prefix);
    await userEvent.type(prefix, 'Winter');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.queryByRole('link', { name: '読み返したい本 · Books to revisit' })).toBeNull());
    await view.findByRole('link', { name: 'Winter reads' });
    const clear = await view.findByRole('button', { name: m.library_clear_state() });
    await userEvent.click(clear);
    await view.findByRole('link', { name: '読み返したい本 · Books to revisit' });

    const trigger = () => view.getByRole('button', { name: m.library_label_actions({ name: 'Winter reads' }) });
    const rename = await openAction(context, 'rename');
    const name = rename.getByRole('textbox', { name: m.library_label_name() });
    await userEvent.click(name);
    await userEvent.tab();
    const cancel = rename.getByRole('button', { name: m.action_cancel() });
    await focused(cancel);
    await target(cancel);
    await userEvent.tab();
    const save = rename.getByRole('button', { name: m.library_label_rename() });
    await focused(save);
    await target(save);
    await userEvent.click(cancel);
    await waitFor(() => expect(trigger()).toHaveFocus());

    const edit = await openAction(context, 'rename');
    const draft = edit.getByRole('textbox', { name: m.library_label_name() });
    const longName = '読み返したい本'.repeat(12);
    await userEvent.clear(draft);
    await userEvent.type(draft, longName);
    await userEvent.click(edit.getByRole('button', { name: m.library_label_rename() }));
    await view.findByRole('link', { name: longName });
    const confirmation = await openAction(context, 'delete', longName);
    await expect(confirmation.getByText(m.library_label_delete_confirmation({ name: longName }))).toBeVisible();
    const dialog = within(document.body).getByRole('dialog', { name: m.library_label_delete() });
    await expect(dialog.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    await expect(dialog.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    await expect(dialog.clientHeight).toBeLessThanOrEqual(window.innerHeight - 32);
    await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
    await expect(getComputedStyle(dialog).overflowY).toBe('auto');
    const remove = confirmation.getByRole('button', { name: m.library_label_delete() });
    await target(remove);
    await target(confirmation.getByRole('button', { name: m.action_cancel() }));
    await userEvent.click(remove);
    const status = (await view.findByRole('button', { name: m.library_label_undo() })).closest('form')!;
    await expect(status).toHaveTextContent(m.library_label_deleted({ name: longName }));
    const key = new FormData(status as HTMLFormElement).get('idempotencyKey');
    let more = view.getByRole('button', { name: (name) => name.startsWith(m.search_window_next()) });
    await target(more);
    await userEvent.click(more);
    await view.findByText(m.library_labels_page_empty());
    const carried = await view.findByRole('button', { name: m.library_label_undo() });
    await expect(new FormData(carried.closest('form')!).get('idempotencyKey')).toBe(key);
    const previous = view.getByRole('button', { name: (name) => name.startsWith(m.search_window_previous()) });
    await target(previous);
    await userEvent.click(previous);
    const undo = await view.findByRole('button', { name: m.library_label_undo() });
    await target(undo);
    await userEvent.click(undo);
    await expect(await view.findByRole('link', { name: longName })).toHaveFocus();
    const article = context.canvasElement.querySelector('article')!;
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth);
    more = view.getByRole('button', { name: (name) => name.startsWith(m.search_window_next()) });
    await userEvent.click(more);
    await view.findByText(m.library_labels_page_empty());
    const first = view.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 1 })) });
    await target(first);
    await userEvent.click(first);
    await view.findByRole('link', { name: longName });
  },
};
export const RenameConflict: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="conflict" />,
  play: async (context) => {
    const view = within(context.canvasElement);
    const dialog = await openAction(context, 'rename');
    const rename = dialog.getByRole('button', { name: m.library_label_rename() });
    const field = dialog.getByRole('textbox');
    await userEvent.clear(field);
    await userEvent.type(field, 'Outdated draft');
    await userEvent.click(rename);
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.library_label_stale());
    await expect(field).toHaveValue('Outdated draft');
    await expect(view.getByRole('link', { name: 'Winter reads' })).toBeVisible();
  },
};
export const Undo: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="undo" />,
  play: async (context) => {
    const confirmation = await openAction(context, 'delete');
    await userEvent.click(confirmation.getByRole('button', { name: m.library_label_delete() }));
    const undo = await waitFor(() => {
      const form = context.canvasElement.querySelector<HTMLFormElement>('form[role="status"]');
      expect(form).toHaveTextContent(m.library_label_deleted({ name: 'Winter reads' }));
      return form!;
    });
    const button = within(undo).getByRole('button', { name: m.library_label_undo() });
    await expect(button).toBeEnabled();
    await waitFor(() => expect(button).toHaveFocus());
    await expect(within(document.body).getAllByRole('button', { name: m.library_label_undo() })).toHaveLength(1);
  },
};

export const LiteralPrefix: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${pagePaths['library-labels']}?q=Winter`} labelsFixture="catalogue" />
  ),
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await expect(await view.findByDisplayValue('Winter')).toBeVisible();
    await expect(await view.findByRole('link', { name: 'Winter reads' })).toBeVisible();
    const field = view.getByRole('searchbox', { name: m.library_labels_prefix() });
    await userEvent.clear(field);
    await userEvent.type(field, '%_\\');
    await userEvent.keyboard('{Escape}');
    await expect(field).toHaveValue('Winter');
  },
};

export const SparsePrefix: Story = {
  render: () => <PageStory visitor="Signed In" path={`${pagePaths['library-labels']}?q=%25_`} labelsFixture="next" />,
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await view.findByText(m.library_labels_page_empty());
    await userEvent.click(await view.findByRole('button', { name: (name) => name.startsWith(m.search_window_next()) }));
    await view.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 1 })) });
    await expect(view.getByRole('searchbox', { name: m.library_labels_prefix() })).toHaveValue('%_');
  },
};

export const EmptyPrefix: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${pagePaths['library-labels']}?q=No%20match`} labelsFixture="catalogue" />
  ),
  play: async (context) => {
    await labelsReady(context);
    await within(context.canvasElement).findByText(m.library_subject_label_no_results());
  },
};

export const LaterPagePrefix: Story = {
  name: 'Empty later page, keep the filter',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${pagePaths['library-labels']}?${new URLSearchParams({ q: 'No match %_ + 読書', cursor: 'next-label-page' })}`}
      labelsFixture="catalogue"
    />
  ),
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await view.findByText(m.library_labels_page_empty());
    await expect(view.queryByText(m.library_labels_empty())).toBeNull();
    await expect(view.queryByText(m.library_subject_label_no_results())).toBeNull();
    const first = await view.findByRole('button', { name: m.library_collections_first_page() });
    await userEvent.click(first);
    await view.findByText(m.library_subject_label_no_results());
    await expect(view.getByRole('searchbox', { name: m.library_labels_prefix() })).toHaveValue('No match %_ + 読書');
  },
};

// Supplied presentation states illustrate recovery only; they do not establish native outcomes.
function RecoveryState({ uncertain = false }: { uncertain?: boolean }) {
  const page: LabelsPage = {
    signedIn: true,
    state: uncertain ? 'loaded' : 'unavailable',
    query: '読み返したい本 · Books to revisit · '.repeat(4),
    operations: ['library_label.list', 'library_label.create'],
    csrfToken: 'illustrative-csrf',
    createKey: '00000000-0000-4000-8000-000000000001',
    undoKey: '00000000-0000-4000-8000-000000000002',
    labels: [],
    next: null,
    feedback: uncertain
      ? {
          ok: false,
          reason: 'unavailable',
          operation: 'create',
          name: '読み返したい本 · Books to revisit · '.repeat(3),
        }
      : { ok: false, reason: 'stale_cursor' },
  };
  return (
    <PatternStory visitor="Signed In" path={pagePaths['library-labels']}>
      <div className="min-w-0 p-4">
        <LabelsPageView page={page} cursor="exact+/old-page==" />
      </div>
    </PatternStory>
  );
}

export const StalePage: Story = {
  name: 'Stale page, restart with the same filter',
  render: () => <RecoveryState />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('alert')).toHaveTextContent(m.library_labels_stale_cursor());
    await expect(view.getByRole('link', { name: m.library_collections_first_page() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/labels?${new URLSearchParams({ q: '読み返したい本 · Books to revisit · '.repeat(4) })}`,
    );
    await expect(view.queryByRole('link', { name: m.subject_view_retry() })).toBeNull();
  },
};

export const UnconfirmedChange: Story = {
  name: 'Unconfirmed create, retained long draft',
  render: () => <RecoveryState uncertain />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('alert')).toHaveTextContent(m.library_label_unconfirmed());
    await expect(view.getByRole('textbox', { name: m.library_label_name() })).toHaveValue(
      '読み返したい本 · Books to revisit · '.repeat(3),
    );
    await expect(view.getByRole('button', { name: m.subject_view_retry() })).toBeEnabled();
    await view.findByText(m.library_labels_page_empty());
  },
};

export const RetainedUndoAfterStale: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="conflict" />,
  play: async (context) => {
    const view = within(context.canvasElement);
    const confirmation = await openAction(context, 'delete');
    await userEvent.click(confirmation.getByRole('button', { name: m.library_label_delete() }));
    await waitFor(() => expect(context.canvasElement.querySelector('form[role="status"]')).not.toBeNull());
    const undo = context.canvasElement.querySelector<HTMLFormElement>('form[role="status"]')!;
    const guard = new FormData(undo);
    const dialog = await openAction(context, 'rename', '読み返したい本 · Books to revisit');
    const rename = dialog.getByRole('button', { name: m.library_label_rename() });
    const field = dialog.getByRole('textbox');
    await userEvent.clear(field);
    await userEvent.type(field, 'Changed while open');
    await userEvent.click(rename);
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.library_label_stale());
    await expect(field).toHaveValue('Changed while open');
    await userEvent.click(dialog.getByRole('button', { name: m.action_cancel() }));
    const discard = await within(document.body).findByRole('alertdialog');
    await userEvent.click(within(discard).getByRole('button', { name: m.library_label_draft_navigation_discard() }));
    const restore = await view.findByRole('button', { name: m.library_label_undo() });
    const retained = restore.closest('form')!;
    for (const key of ['id', 'library_label_revision', 'idempotencyKey'])
      await expect(new FormData(retained).get(key)).toBe(guard.get(key));
    await userEvent.click(restore);
    await expect(await view.findByRole('link', { name: 'Winter reads' })).toBeVisible();
  },
};

export const Unavailable: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${pagePaths['library-labels']}?labelRead=unavailable&q=Winter%20%25_&cursor=exact%2B%2Fpage%3D%3D`}
      labelsFixture="catalogue"
    />
  ),
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await view.findAllByText(m.library_labels_unavailable());
    await expect(view.getByRole('alert')).toHaveTextContent(m.library_labels_unavailable());
    await expect(view.getByRole('button', { name: m.subject_view_retry() })).toBeEnabled();
    await expect(view.queryByRole('searchbox', { name: m.library_labels_prefix() })).toBeNull();
    await expect(view.queryByText(m.library_labels_empty())).toBeNull();
    await expect(view.queryByText(m.library_subject_label_no_results())).toBeNull();
    await expect(view.queryByRole('link', { name: 'Winter reads' })).toBeNull();
  },
};

export const Preparing: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${pagePaths['library-labels']}?labelRead=preparing`}
      labelsFixture="catalogue"
    />
  ),
  play: async (context) => {
    await labelsReady(context);
    await within(context.canvasElement).findByText(m.library_labels_preparing());
  },
};

const member = likeVisit(false);
function prepareMemberBook() {
  const release = member.prepareFixture();
  const end = prepareSubjectCollections(false, 'library');
  return () => {
    end();
    release();
  };
}

function SubjectLabelStory({
  count,
  unprofiled = false,
  assignmentsOnly = false,
  failOnce,
}: {
  count: number;
  unprofiled?: boolean;
  assignmentsOnly?: boolean;
  failOnce?: 'assign' | 'unassign';
}) {
  setFakeAdmitted(
    assignmentsOnly
      ? ['library_label.assignment_list']
      : [
          'personal_library',
          'reading_progress',
          ...(!unprofiled ? ['collections'] : []),
          'library_label.assignment_list',
          ...labelOperations,
          'library_label.assign',
          'library_label.unassign',
        ],
  );
  setLibraryLabelStorySizes({ subject: count, failOnce, scenario: unprofiled ? 'unprofiled' : 'subject' });
  return (
    <PageStory
      visitor="Signed In"
      {...member}
      prepareFixture={unprofiled ? member.prepareFixture : prepareMemberBook}
      path={unprofiled ? `/subjects/${unprofiledSubjectId}/person` : pagePaths.subject}
    />
  );
}

export const UnprofiledSubject: Story = {
  render: () => <SubjectLabelStory count={0} unprofiled />,
  play: async (context) => {
    await pageReady(context);
    const tools = await waitFor(() => {
      const node = context.canvasElement
        .querySelector('[data-subject-label-access]')
        ?.closest('[data-slot="reading-overview-tools"]')
        ?.querySelector('summary');
      if (!(node instanceof HTMLElement)) throw new Error('Missing Subject tools');
      return node;
    });
    await toggleSubjectDisclosure(tools, true);
    const { menu: view } = await openPrivateLabels(context);
    const trigger = await view.findByRole('button', { name: m.library_subject_label_add() });
    await expect(trigger).toBeVisible();
    await userEvent.click(trigger);
    await userEvent.type(await view.findByRole('textbox', { name: m.library_subject_label_name() }), 'For later');
    await userEvent.click(
      await view.findByRole('button', { name: m.library_subject_label_create({ name: 'For later' }) }),
    );
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_review_apply() }));
    await expect(await view.findByRole('link', { name: 'For later' })).toBeVisible();
    await expect(view.queryByText(m.library_entry_profile_unsupported())).not.toBeInTheDocument();
  },
};

export const Capacity: Story = {
  render: () => <SubjectLabelStory count={32} />,
  play: async (context) => {
    await pageReady(context);
    const { menu: view, panel } = await openPrivateLabels(context);
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_add() }));
    await userEvent.type(await view.findByRole('textbox', { name: m.library_subject_label_name() }), 'One more label');
    await userEvent.click(
      await view.findByRole('button', { name: m.library_subject_label_create({ name: 'One more label' }) }),
    );
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_review_apply() }));
    await view.findByText(m.library_subject_label_capacity());
    await expect(panel.querySelectorAll('[data-subject-label-chip]')).toHaveLength(32);
  },
};

export const PickerPages: Story = {
  render: () => <SubjectLabelStory count={0} />,
  play: async (context) => {
    await pageReady(context);
    const { menu: view } = await openPrivateLabels(context);
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_add() }));
    await userEvent.click(await view.findByRole('button', { name: (name) => name.startsWith(m.search_window_next()) }));
    await expect(await view.findByRole('button', { name: 'Empty label' })).toBeVisible();
    await userEvent.type(view.getByRole('textbox', { name: m.library_subject_label_name() }), 'Reading');
    await expect(await view.findByRole('button', { name: 'Reading list' })).toBeVisible();
    await expect(view.queryByRole('button', { name: 'Empty label' })).not.toBeInTheDocument();
  },
};

async function openLabelForm(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const { menu: view, panel } = await openPrivateLabels(context);
  const trigger = await view.findByRole('button', { name: m.library_subject_label_add() });
  await waitFor(() => expect(panel.querySelector('[data-subject-label-picker]')).not.toBeInTheDocument());
  await userEvent.click(trigger);
  const input = (await view.findByRole('textbox', {
    name: m.library_subject_label_name(),
  })) as HTMLInputElement;
  await expect(input).toBeVisible();
  await expect(input).not.toBeInvalid();
  const form = input.form!;
  await userEvent.click(within(form).getByRole('button', { name: m.library_subject_label_add() }));
  await expect(input).toHaveValue('');
  await expect(input).toBeInvalid();
  await expect(input).toHaveAccessibleErrorMessage(m.library_subject_label_input_empty());
  await userEvent.type(input, 'One more label');
  await expect(input).not.toBeInvalid();
  const create = await within(form).findByRole('button', {
    name: m.library_subject_label_create({ name: 'One more label' }),
  });
  await expect(create).toBeVisible();
  await expect(create).toBeEnabled();
  return { view, panel, trigger, input, form, create };
}

export const PickerCancelAndReopen: Story = {
  render: () => <SubjectLabelStory count={31} />,
  play: async (context) => {
    const { view, panel, trigger, form } = await openLabelForm(context);
    await expect(panel.querySelectorAll('[data-subject-label-chip]')).toHaveLength(31);
    await userEvent.click(within(form).getByRole('button', { name: m.library_collection_cancel() }));
    await waitFor(() => expect(panel.querySelector('[data-subject-label-picker]')).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    const input = await view.findByRole('textbox', {
      name: m.library_subject_label_name(),
    });
    await expect(input).toHaveValue('');
    await expect(input).not.toBeInvalid();
  },
};

export const CapacityRetainsDraft: Story = {
  render: () => <SubjectLabelStory count={32} />,
  play: async (context) => {
    const { view, panel, create } = await openLabelForm(context);
    await userEvent.click(create);
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_review_apply() }));
    await view.findByText(m.library_subject_label_capacity());
    await expect(panel.querySelectorAll('[data-subject-label-chip]')).toHaveLength(32);
    await expect(view.getByText(m.library_subject_label_steps_created())).toBeVisible();
    await expect(view.getByRole('textbox', { name: m.library_subject_label_name() })).toHaveValue('One more label');
    await expect(await view.findByRole('button', { name: 'One more label' })).toBeVisible();
    await expect(
      view.queryByRole('button', { name: m.library_subject_label_create({ name: 'One more label' }) }),
    ).toBeNull();
  },
};

export const RenameSelected: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="catalogue" />,
  play: async (context) => {
    const dialog = await openAction(context, 'rename');
    const input = dialog.getByRole('textbox', { name: m.library_label_name() });
    await expect(input).toHaveValue('Winter reads');
    await userEvent.clear(input);
    await expect(input).toBeInvalid();
    await userEvent.click(dialog.getByRole('button', { name: m.action_cancel() }));
    await expect(within(document.body).queryByRole('dialog', { name: m.library_label_rename() })).toBeNull();
  },
};

export const DeleteConfirmation: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="catalogue" />,
  play: async (context) => {
    const dialog = await openAction(context, 'delete');
    await expect(dialog.getByText(m.library_label_delete_confirmation({ name: 'Winter reads' }))).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.action_cancel() }));
    await expect(within(context.canvasElement).getByRole('link', { name: 'Winter reads' })).toBeVisible();
  },
};

function LabelDirectoryStory() {
  setFakeAdmitted([
    ...labelOperations,
    'personal_library',
    'reading_progress',
    'library_label.assignment_list',
    'library_label.unassign',
  ]);
  setLibraryLabelStorySizes({ subject: 3, shelf: 3, scenario: 'reading' });
  return <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="directory" />;
}

export const DirectoryToMembers: Story = {
  name: 'Private directory to label members',
  render: () => <LabelDirectoryStory />,
  play: async (context) => {
    await labelsReady(context);
    const view = within(context.canvasElement);
    await expect(view.getByText(m.library_labels_directory_count({ count: 5 }))).toBeVisible();
    const label = view.getByRole('link', { name: 'Winter reads' });
    await expect(label).toHaveAttribute('href', `/${getLocale()}/library?label=01a17a3b-6ef3-71cc-80d0-f4ccb5814bbf`);
    await userEvent.click(label);
    await view.findByRole('heading', { level: 1, name: 'Winter reads' });
    await expect(await view.findByRole('link', { name: 'The Left Hand of Darkness' })).toBeVisible();
    await expect(view.getByText(m.library_labels_member_page_count({ count: 3 }))).toBeVisible();
    const detail = context.canvasElement.querySelector('[data-label-detail-navigation]')!;
    await userEvent.click(within(detail as HTMLElement).getByRole('link', { name: m.library_labels_heading() }));
    await labelsReady(context);
    await expect(view.getByRole('link', { name: 'Family read-alouds' })).toBeVisible();
    await waitFor(() => expect(view.getByRole('link', { name: 'Winter reads' })).toHaveFocus());
  },
};

export const RenamedWhileEditing: Story = {
  name: 'Rename recovery keeps the draft beside the current name',
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="rename-recovery" />,
  play: async (context) => {
    const dialog = await openAction(context, 'rename');
    const field = dialog.getByRole('textbox', { name: m.library_label_name() });
    await userEvent.clear(field);
    await userEvent.type(field, 'My winter reading');
    await userEvent.click(dialog.getByRole('button', { name: m.library_label_rename() }));
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.library_label_stale());
    await expect(field).toHaveValue('My winter reading');
    await expect(
      dialog.getByText(m.library_labels_current_name({ name: 'Winter reading · shared update' })),
    ).toBeVisible();
    await expect(
      within(context.canvasElement).getByRole('link', { name: 'Winter reading · shared update' }),
    ).toBeVisible();
  },
};

export const UncertainRename: Story = {
  name: 'Uncertain rename retries the original change',
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="uncertain-rename" />,
  play: async (context) => {
    const dialog = await openAction(context, 'rename');
    const input = dialog.getByRole('textbox', { name: m.library_label_name() });
    await userEvent.clear(input);
    await userEvent.type(input, 'Long winter evenings');
    const form = (input as HTMLInputElement).form!;
    const original = new FormData(form);
    await userEvent.click(dialog.getByRole('button', { name: m.library_label_rename() }));
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.library_label_unconfirmed());
    await expect(input).toHaveValue('Long winter evenings');
    await expect(new FormData(form).get('idempotencyKey')).toBe(original.get('idempotencyKey'));
    await expect(new FormData(form).get('library_label_revision')).toBe(original.get('library_label_revision'));
    await userEvent.click(dialog.getByRole('button', { name: m.library_label_rename() }));
    await waitFor(() =>
      expect(within(document.body).queryByRole('dialog', { name: m.library_label_rename() })).toBeNull(),
    );
    await expect(within(context.canvasElement).getByRole('link', { name: 'Long winter evenings' })).toBeVisible();
  },
};

export const UncertainDeletion: Story = {
  name: 'Missing label keeps the original delete until its receipt returns',
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-labels']} labelsFixture="uncertain-delete" />,
  play: async (context) => {
    const dialog = await openAction(context, 'delete');
    await userEvent.click(dialog.getByRole('button', { name: m.library_label_delete() }));
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.library_label_unconfirmed());
    await expect(dialog.getByText(m.library_labels_recovery_off_page())).toBeVisible();
    await expect(within(context.canvasElement).queryByRole('link', { name: 'Winter reads' })).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: m.library_label_delete() }));
    await waitFor(() =>
      expect(within(document.body).queryByRole('dialog', { name: m.library_label_delete() })).toBeNull(),
    );
    const undo = context.canvasElement.querySelector<HTMLFormElement>('form[role="status"]')!;
    await expect(undo).toBeVisible();
    await expect(new FormData(undo).get('library_label_revision')).toBe('73');
    await userEvent.click(within(undo).getByRole('button', { name: m.library_label_undo() }));
    await expect(await within(context.canvasElement).findByRole('link', { name: 'Winter reads' })).toBeVisible();
  },
};

export const DeliberateAssignmentAndRemoval: Story = {
  name: 'Choose, edit, assign and deliberately remove a private label',
  render: () => <SubjectLabelStory count={0} />,
  play: async (context) => {
    await pageReady(context);
    const { menu: view, panel, opener } = await openPrivateLabels(context);
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_add() }));
    const input = await view.findByRole('textbox', { name: m.library_subject_label_name() });
    await userEvent.type(input, 'Quiet weekends');
    await userEvent.click(
      await view.findByRole('button', { name: m.library_subject_label_create({ name: 'Quiet weekends' }) }),
    );
    let review = await view.findByRole('region', { name: m.library_subject_label_review_heading() });
    await expect(within(review).getByText('Quiet weekends', { exact: true })).toBeVisible();
    await expect(view.queryByRole('link', { name: 'Quiet weekends' })).toBeNull();
    await userEvent.click(within(review).getByRole('button', { name: m.library_subject_label_review_edit() }));
    await expect(await view.findByRole('textbox', { name: m.library_subject_label_name() })).toHaveValue(
      'Quiet weekends',
    );
    await userEvent.click(
      await view.findByRole('button', { name: m.library_subject_label_create({ name: 'Quiet weekends' }) }),
    );
    review = await view.findByRole('region', { name: m.library_subject_label_review_heading() });
    await userEvent.click(within(review).getByRole('button', { name: m.library_subject_label_review_discard() }));
    await expect(view.queryByRole('link', { name: 'Quiet weekends' })).toBeNull();
    await userEvent.click(
      await view.findByRole('button', { name: m.library_subject_label_create({ name: 'Quiet weekends' }) }),
    );
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_review_apply() }));
    const added = await view.findByRole('link', { name: 'Quiet weekends' });
    await waitFor(() => expect(added).toHaveFocus());
    const shelf = added.getAttribute('href');
    const remove = view.getByRole('button', { name: m.library_subject_label_remove({ name: 'Quiet weekends' }) });
    await userEvent.click(remove);
    let removal = panel.querySelector<HTMLElement>('[data-subject-label-review-card]')!;
    await expect(removal).toBeVisible();
    await expect(within(removal).getByText('Quiet weekends', { exact: true })).toBeVisible();
    await userEvent.click(within(removal).getByRole('button', { name: m.library_subject_label_review_keep() }));
    await expect(view.getByRole('link', { name: 'Quiet weekends' })).toBeVisible();
    await userEvent.click(remove);
    removal = panel.querySelector<HTMLElement>('[data-subject-label-review-card]')!;
    await userEvent.click(within(removal).getByRole('button', { name: m.library_subject_label_review_remove() }));
    const undo = await view.findByRole('button', { name: m.library_subject_label_undo() });
    await waitFor(() => expect(undo).toHaveFocus());
    await expect(view.queryByRole('link', { name: 'Quiet weekends' })).toBeNull();
    await expect(undo).toHaveAccessibleDescription(m.library_subject_label_removed({ name: 'Quiet weekends' }));
    await userEvent.click(undo);
    await expect(await view.findByRole('link', { name: 'Quiet weekends' })).toBeVisible();
    await waitFor(() => expect(view.getByRole('link', { name: 'Quiet weekends' })).toHaveFocus());
    await expect(view.getByRole('link', { name: 'Quiet weekends' })).toHaveAttribute('href', shelf);
    await expect(within(document.body).queryByRole('button', { name: m.library_subject_label_undo() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.library_menu_back() }));
    await expect(
      view.getByRole('button', { name: (name) => name.startsWith(m.library_labels_heading()) }),
    ).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
    await expect(context.canvasElement).not.toHaveTextContent('Quiet weekends');
  },
};

export const UncertainAssignment: Story = {
  name: 'Recover a lost assignment reply and open the saved label',
  render: () => <SubjectLabelStory count={0} failOnce="assign" />,
  play: async (context) => {
    await pageReady(context);
    const { menu: view } = await openPrivateLabels(context);
    const title = context.canvasElement.querySelector('main h1')!.textContent!;
    const name = 'Rainy afternoons';
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_add() }));
    await userEvent.type(await view.findByRole('textbox', { name: m.library_subject_label_name() }), name);
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_create({ name }) }));
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_review_apply() }));
    const unknown = m.library_subject_label_steps_assignment_unknown({ name });
    await expect(await view.findByText(unknown)).toBeVisible();
    await expect(view.queryByRole('link', { name })).toBeNull();
    await expect(view.queryByRole('button', { name: m.library_subject_label_add() })).toBeNull();
    const retry = view.getByRole('button', { name: m.library_subject_label_retry_original() });
    await expect(retry).toHaveAccessibleDescription(unknown);
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const link = await view.findByRole('link', { name });
    await waitFor(() => expect(link).toHaveFocus());
    await userEvent.click(link);
    const shelf = within(context.canvasElement);
    await shelf.findByRole('heading', { level: 1, name });
    await expect(await shelf.findByRole('link', { name: title })).toBeVisible();
    await expect(shelf.getByText(m.library_labels_member_page_count({ count: 1 }))).toBeVisible();
  },
};

export const UncertainRelationshipRemoval: Story = {
  name: 'Uncertain removal retains the relationship until the original retry succeeds',
  render: () => <SubjectLabelStory count={3} failOnce="unassign" />,
  play: async (context) => {
    await pageReady(context);
    const { menu, panel: first, opener } = await openPrivateLabels(context);
    await userEvent.click(
      await menu.findByRole('button', { name: m.library_subject_label_remove({ name: 'Reading list' }) }),
    );
    const review = first.querySelector<HTMLElement>('[data-subject-label-review-card]')!;
    const release = holdLabelRemovalReply();
    const { menu: view, panel } = await (async () => {
      try {
        await userEvent.click(within(review).getByRole('button', { name: m.library_subject_label_review_remove() }));
        await menu.findByText(m.library_collection_save_pending());
        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(opener).toHaveFocus());
        await waitFor(() => expect(first).not.toBeInTheDocument());
        const reopened = await openPrivateLabels(context);
        await expect(reopened.menu.getByText(m.library_collection_save_pending())).toBeVisible();
        await expect(
          reopened.menu.queryByRole('button', { name: m.library_subject_label_retry_original() }),
        ).toBeNull();
        return reopened;
      } finally {
        release();
      }
    })();
    await expect(await view.findByText(m.library_subject_label_steps_retry())).toBeVisible();
    await expect(view.getByRole('link', { name: 'Reading list' })).toBeVisible();
    await userEvent.click(await view.findByRole('button', { name: m.library_subject_label_retry_original() }));
    const undo = await view.findByRole('button', { name: m.library_subject_label_undo() });
    await waitFor(() => expect(undo).toHaveFocus());
    await expect(view.queryByRole('link', { name: 'Reading list' })).toBeNull();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.getByRole('link', { name: 'Reading list' })).toHaveFocus());
    await expect(panel.querySelectorAll('[data-subject-label-chip]')).toHaveLength(3);
  },
};

export const AssignedLabelsOnly: Story = {
  name: 'Existing assignments without a status, catalogue or write access',
  render: () => <SubjectLabelStory count={3} assignmentsOnly />,
  play: async (context) => {
    await pageReady(context);
    const { menu, controls } = await openPrivateLabels(context);
    await expect(menu.getByRole('link', { name: 'Reading list' })).toBeVisible();
    await expect(controls.querySelector('form,button')).toBeNull();
    await expect(menu.queryByRole('link', { name: m.library_labels_manage() })).toBeNull();
    await expect(menu.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
  },
};

export const WishList: Story = {
  name: 'Set up a private wish list, then choose whether to add this book',
  render: () => <SubjectLabelStory count={3} />,
  play: async (context) => {
    await pageReady(context);
    const { menu, controls } = await openPrivateLabels(context);
    await userEvent.click(await menu.findByRole('button', { name: m.library_wishlist() }));
    const input = await menu.findByRole('textbox', { name: m.library_label_name() });
    await userEvent.clear(input);
    await userEvent.type(input, 'Next birthday');
    await userEvent.click(menu.getByRole('button', { name: m.library_wishlist_create() }));
    const add = await menu.findByRole('button', { name: m.library_wishlist_add() });
    await expect(controls.querySelectorAll('[data-subject-label-chip]')).toHaveLength(3);
    await userEvent.click(add);
    const link = await menu.findByRole('link', { name: 'Next birthday' });
    await expect(controls.querySelectorAll('[data-subject-label-chip]')).toHaveLength(4);
    await userEvent.click(await menu.findByRole('button', { name: m.library_wishlist_remove() }));
    await userEvent.click(await menu.findByRole('button', { name: m.library_subject_label_review_keep() }));
    await expect(link).toBeVisible();
  },
};
