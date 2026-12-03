import type { Meta, StoryObj } from '@storybook/react-vite';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import { useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { StudioWorkbenchReview } from '../../content/studio/studio-workbench-review';
import bookMeta from '../../book/reader/hosted-book-reader.stories';
import knowledgeMeta, { NestedOutline } from '../../content/knowledge/knowledge-workspace.stories';

const Book = bookMeta.component;
const Knowledge = knowledgeMeta.component;
const meta = {
  title: 'Site Shell/Navigation/Contextual Selection',
  id: 'site-shell-navigation-contextual-selection',
  component: StudioWorkbenchReview,
  globals: { visitor: 'Signed In' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StudioWorkbenchReview>;
export default meta;
type Story = StoryObj<typeof meta>;
const page = () => within(document.body);
const navigationName = () => ({ name: m.shell_navigation(), exact: true });
const compact = (canvas: HTMLElement) => canvas.ownerDocument.defaultView!.matchMedia('(max-width: 767px)').matches;
const menuClosed = () => waitFor(() => expect(page().queryByRole('dialog', navigationName())).not.toBeInTheDocument());

async function openNavigation(canvas: HTMLElement) {
  const view = within(canvas);
  if (compact(canvas)) {
    const trigger = await view.findByRole('button', { name: m.shell_open_navigation(), exact: true });
    await waitFor(() => expect(trigger).toBeEnabled());
    await userEvent.click(trigger);
    return page().findByRole('dialog', navigationName());
  }

  const expand = view.queryByRole('button', { name: m.shell_expand_navigation(), exact: true });
  if (expand) {
    await waitFor(() => expect(expand).toBeEnabled());
    await userEvent.click(expand);
  }
  return view.findByRole('navigation', navigationName());
}

async function selectionAccepted(canvas: HTMLElement) {
  if (compact(canvas)) await menuClosed();
  else await expect(await within(canvas).findByRole('navigation', navigationName())).toBeVisible();
}
const studioSelection: Story['play'] = async ({ canvasElement, args }) => {
  const canvas = within(canvasElement);
  const title = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
  const selectTitleRange = () => {
    const input = canvas.getByRole('textbox', { name: m.studio_workspace_title() }) as HTMLInputElement;
    input.focus();
    input.setSelectionRange(1, 3);
    return input;
  };
  const restoredTitleRange = (input: HTMLInputElement) =>
    waitFor(() => {
      expect(input).toHaveFocus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
    });
  const before = (title as HTMLInputElement).value;
  const second = args.profile === 'book' ? 'A map drawn from memory' : 'The case for taking the slow ferry';
  const originalTitle = selectTitleRange();
  const navigation = within(await openNavigation(canvasElement));
  const choice = await navigation.findByRole('button', { name: second });
  choice.focus();
  await userEvent.keyboard('{Enter}');
  await selectionAccepted(canvasElement);
  if (args.scenario === 'dirty') {
    const review = canvas.getByRole('region', { name: m.studio_workspace_switch_region() });
    await expect(review).toBeVisible();
    await waitFor(() => expect(review.contains(document.activeElement)).toBe(true));
    await userEvent.click(within(review).getByRole('button', { name: m.studio_workspace_keep_editing() }));
    await expect(title).toHaveValue(before);
    await restoredTitleRange(originalTitle);
  } else {
    await waitFor(() => expect(canvas.getByRole('heading', { name: second, level: 2 })).toHaveFocus());
  }
  const selected =
    args.scenario === 'dirty'
      ? args.profile === 'book'
        ? 'The lighthouse before dawn'
        : 'What the harbour keeps'
      : second;
  const currentTitle = selectTitleRange();
  const currentNavigation = within(await openNavigation(canvasElement));
  const currentRow = await currentNavigation.findByRole('button', { name: selected });
  await expect(currentRow).toHaveAttribute('aria-current', 'page');
  await userEvent.click(currentRow);
  await selectionAccepted(canvasElement);
  await restoredTitleRange(currentTitle);
};
export const BookStudio: Story = { args: { profile: 'book', scenario: 'populated' }, play: studioSelection };
export const ColumnStudio: Story = { args: { profile: 'column', scenario: 'populated' }, play: studioSelection };
export const BookDirtyReview: Story = { args: { profile: 'book', scenario: 'dirty' }, play: studioSelection };
export const ColumnDirtyReview: Story = { args: { profile: 'column', scenario: 'dirty' }, play: studioSelection };
export const BookChapter: Story = {
  render: () => <Book state="nested" chapter direct="night" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1 });
    const surface = await openNavigation(canvasElement);
    const navigation = within(surface);
    await userEvent.click(await navigation.findByRole('button', { name: m.book_reader_root(), exact: true }));
    await userEvent.click(
      await navigation.findByRole('button', { name: `${m.book_reader_contents()} · Part I · The journey` }),
    );
    await userEvent.click(
      await navigation.findByRole('button', { name: `${m.book_reader_contents()} · The observatory` }),
    );
    await expect(surface).toBeVisible();
    (await navigation.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` })).focus();
    await userEvent.keyboard('{Enter}');
    await selectionAccepted(canvasElement);
    await waitFor(() =>
      expect(within(canvasElement).getByRole('heading', { level: 1, name: 'Dawn / 黎明' })).toHaveFocus(),
    );
  },
};
export const KnowledgePlacement: Story = {
  render: () => <Knowledge scenario="branches" locale="en" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByLabelText(m.knowledge_private_document_title(), { selector: 'input' });
    let navigation = within(await openNavigation(canvasElement));
    await userEvent.click(navigation.getByRole('button', { name: m.knowledge_workspace_navigation_open() }));
    const link = await navigation.findByRole('link', {
      name: `${m.knowledge_navigation_open_document()}: Inspiration: the offered cup`,
    });
    link.focus();
    await userEvent.keyboard('{Enter}');
    await selectionAccepted(canvasElement);
    await waitFor(() =>
      expect(canvas.getByLabelText(m.knowledge_private_document_title(), { selector: 'input' })).toHaveValue(
        'Inspiration: the offered cup',
      ),
    );
    navigation = within(await openNavigation(canvasElement));
    await userEvent.click(navigation.getByRole('button', { name: m.knowledge_workspace_navigation_open() }));
    await userEvent.click(
      await navigation.findByRole('link', {
        name: `${m.knowledge_navigation_open_document()}: Inspiration: the offered cup`,
      }),
    );
    await selectionAccepted(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector('#main-content')).toHaveFocus());
  },
};
export const KnowledgeBranchMoreRetryRetention = {
  ...NestedOutline,
  args: { ...knowledgeMeta.args, ...NestedOutline.args },
  render: () => <Knowledge scenario="branches" locale="en" />,
};

const replaceReaderAdmission = 'Replace publication / target / viewer admission';
const unmountReader = 'Unmount reader';

function MenuLifecycle() {
  const mobile = useIsMobile();
  const [scope, setScope] = useState<object>(() => ({}));
  const [mounted, setMounted] = useState(true);
  if (mobile) {
    return (
      <>
        <Button type="button" onClick={() => setMounted(false)}>
          {unmountReader}
        </Button>
        {mounted && <Book state="nested" chapter direct="night" />}
      </>
    );
  }
  // The desktop shell uses a rail. Mount the same overlay separately to exercise its dismissal.
  return (
    <main className="space-y-4 p-4">
      <h1 id="menu-reader">{m.book_reader_title()}</h1>
      {mounted && (
        <Menu
          title={m.shell_navigation()}
          closeOnNavigation
          navigationScope={scope}
          navigationAddress="#menu-reader"
          content={<a href="#menu-reader">{m.book_reader_contents()}</a>}
          trigger={<Button type="button">{m.shell_open_navigation()}</Button>}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setScope({})}>
          {replaceReaderAdmission}
        </Button>
        <Button type="button" onClick={() => setMounted(false)}>
          {unmountReader}
        </Button>
      </div>
    </main>
  );
}

const frames = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

export const MenuDismissalFocus: Story = {
  render: () => <MenuLifecycle />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    if (compact(canvasElement)) {
      await waitFor(() => expect(canvasElement.querySelector('[data-open-navigation]')).toBeEnabled());
    }
    const trigger = await canvas.findByRole('button', { name: m.shell_open_navigation(), exact: true });
    const openMenu = async () => {
      await userEvent.click(trigger);
      await page().findByRole('dialog', navigationName());
      await frames();
    };
    const escapeAndRestore = async () => {
      await userEvent.keyboard('{Escape}');
      await menuClosed();
      await waitFor(() => expect(trigger).toHaveFocus());
    };

    await openMenu();
    await escapeAndRestore();
    await openMenu();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(trigger);
    await frames();
    const reopened = page().getByRole('dialog', navigationName());
    await expect(reopened).toBeVisible();
    if (compact(canvasElement)) {
      await expect(trigger).not.toHaveFocus();
      const close = reopened.querySelector<HTMLButtonElement>('button[data-responsive-control-id]');
      await expect(close).toBeVisible();
      await userEvent.click(close!);
      await menuClosed();
      await waitFor(() => expect(trigger).toHaveFocus());
    } else {
      const link = within(reopened).getByRole('link', { name: m.book_reader_contents(), exact: true });
      link.focus();
      await frames();
      await expect(link).toHaveFocus();
      await escapeAndRestore();
    }

    for (const name of [replaceReaderAdmission, unmountReader]) {
      const destination = canvas.getByRole('button', { name, exact: true });
      await openMenu();
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      fireEvent.click(destination);
      destination.focus();
      await frames();
      await menuClosed();
      await expect(destination).toHaveFocus();
    }
  },
};
