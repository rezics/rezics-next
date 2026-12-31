import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useState } from 'react';
import { IndexedPageNavigation, PageNavigation } from '@rezics/ui/page-navigation';
import { pageNavigationLabels } from './page-navigation-messages';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Navigation/Pagination',
  component: PageNavigation,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof PageNavigation>;
export default meta;
type Story = StoryObj<typeof meta>;

function Catalogue({ locale, initial = 1 }: { locale?: string; initial?: number }) {
  const [page, setPage] = useState(initial);
  return (
    <IndexedPageNavigation
      page={page}
      pages={677}
      labels={{ navigation: locale ? '目录页码' : 'Result pages' }}
      {...(locale ? { locale } : {})}
      hrefForPage={(target) => `#page-${target}`}
      onPageChange={setPage}
    />
  );
}

export const Default: Story = {
  render: () => <Catalogue />,
  async play({ canvasElement, globals }) {
    const nav = within(within(canvasElement).getByRole('navigation', { name: 'Result pages' }));
    const labels = pageNavigationLabels(globals.locale);
    await expect(nav.getByRole('status')).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: labels.page(2) })).toHaveAttribute('rel', 'next');
    await expect(nav.getByRole('link', { name: labels.page(677) })).toHaveAttribute('href', '#page-677');
    await expect(nav.getAllByRole('link')).toHaveLength(3);
    await expect(nav.getByRole('button', { name: labels.jump })).toBeVisible();
    await expect(nav.queryByRole('textbox')).toBeNull();
  },
};

export const CJKLabels: Story = {
  render: () => <Catalogue locale="zh-Hans" initial={338} />,
};

function PrivatePages({ disabled = false }: { disabled?: boolean }) {
  const [page, setPage] = useState(1);
  return (
    <IndexedPageNavigation
      labels={{ navigation: 'Saved items' }}
      page={page}
      pages={677}
      onPageChange={setPage}
      disabled={disabled}
    />
  );
}

export const FirstPage: Story = { render: () => <PrivatePages /> };
export const Disabled: Story = { render: () => <PrivatePages disabled /> };

export const PrivateJump: Story = {
  ...FirstPage,
  tags: ['!dev', '!autodocs'],
  async play({ canvasElement, globals }) {
    const nav = within(within(canvasElement).getByRole('navigation', { name: 'Saved items' }));
    const body = within(canvasElement.ownerDocument.body);
    const { jump, page, range } = pageNavigationLabels(globals.locale);
    await expect(nav.queryByRole('link')).toBeNull();
    await userEvent.click(nav.getByRole('button', { name: jump }));
    const dialog = within(await body.findByRole('dialog', { name: jump }));
    await userEvent.type(dialog.getByRole('textbox'), '338');
    await userEvent.click(dialog.getByRole('button', { name: jump }));
    await waitFor(() => expect(nav.getByRole('status', { name: page(338) })).toHaveFocus());
    const gaps = nav.getAllByRole('button', { name: jump });
    await expect(gaps).toHaveLength(2);
    const earlier = gaps[0]!;
    earlier.focus();
    await userEvent.keyboard('{Enter}');
    const field = await body.findByRole('textbox', { name: jump });
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.keyboard('678{Enter}');
    await expect(body.getByRole('alert')).toHaveTextContent(range(1, 677));
    await expect(nav.getByRole('status', { name: page(338) })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(earlier).toHaveFocus());
    await expect(body.queryByRole('textbox', { name: jump })).toBeNull();
    await userEvent.click(nav.getByRole('button', { name: page(339) }));
    await expect(nav.getByRole('status', { name: page(339) })).toHaveFocus();
    await userEvent.click(nav.getAllByRole('button', { name: jump })[1]!);
    await waitFor(() => expect(body.getByRole('textbox', { name: jump })).toHaveFocus());
    await userEvent.keyboard('661{Enter}');
    await waitFor(() => expect(nav.getByRole('status', { name: page(661) })).toHaveFocus());
  },
};
