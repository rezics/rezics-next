import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { useState } from 'react';
import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Navigation/Pagination',
  component: PageNavigation,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof PageNavigation>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <PageNavigation aria-label="Result pages">
      <PageLink href="#page-1" direction="previous">
        Previous
      </PageLink>
      <PagePosition>Page 2</PagePosition>
      <PageLink href="#page-3" direction="next">
        Next
      </PageLink>
    </PageNavigation>
  ),
  async play({ canvasElement }) {
    const nav = within(within(canvasElement).getByRole('navigation', { name: 'Result pages' }));
    await expect(nav.getByText('Page 2')).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '#page-3');
    await expect(nav.getByRole('link', { name: 'Previous' })).toHaveAttribute('rel', 'prev');
  },
};

export const CJKLabels: Story = {
  render: () => (
    <PageNavigation aria-label="分页">
      <PageLink href="#page-1">首页</PageLink>
      <PageLink href="#page-3" direction="previous">
        上一页
      </PageLink>
      <PagePosition>第 4 页</PagePosition>
      <PageLink href="#page-5" direction="next">
        下一页
      </PageLink>
    </PageNavigation>
  ),
};

function PrivatePages() {
  const [page, setPage] = useState(1);
  return (
    <PageNavigation aria-label="Saved items">
      <PageButton direction="previous" disabled={page === 1} onClick={() => setPage(page - 1)}>
        Previous
      </PageButton>
      <PagePosition role="status">Page {page}</PagePosition>
      <PageButton direction="next" disabled={page === 3} onClick={() => setPage(page + 1)}>
        Next
      </PageButton>
    </PageNavigation>
  );
}

export const FirstPage: Story = {
  render: () => <PrivatePages />,
  async play({ canvasElement }) {
    const nav = within(within(canvasElement).getByRole('navigation', { name: 'Saved items' }));
    await expect(nav.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await expect(nav.queryByRole('link')).toBeNull();
  },
};
