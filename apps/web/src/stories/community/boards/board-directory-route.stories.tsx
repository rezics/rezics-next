import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  boardDirectoryFirstTitle,
  boardDirectoryLastTitle,
  boardDirectoryNextCursor,
  prepareBoardDirectory,
} from '../../../kernel/fake/board-directory';
import { communitySubject } from '../../../kernel/fake/subject-community';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const path = `/audiences?${new URLSearchParams({
  purpose: 'discussion',
  subject: communitySubject.id,
  subjectTitle: communitySubject.label,
})}`;

const meta = {
  title: 'Community/Boards/Routed Board Directory',
  id: 'pages-community-board-directory-route',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed Global Board Directory on its normal route. A constructed listing reuses the existing Reading Room and Little Prince board fixtures. The continuation can fail once at the same address and recover through the page’s retry action.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const firstPage = prepareBoardDirectory();
const retryPage = prepareBoardDirectory(true);

export const FirstPage: Story = {
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={firstPage} />,
};

export const ContinueAndRetry: Story = {
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={retryPage} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const next = await view.findByRole('link', { name: m.board_directory_next() });
    await expect(view.getByRole('link', { name: boardDirectoryFirstTitle, exact: true })).toBeVisible();
    const address = new URL(next.getAttribute('href')!, window.location.origin).searchParams;
    await expect(address.get('cursor')).toBe(boardDirectoryNextCursor);
    await expect(address.get('subject')).toBe(communitySubject.id);
    await expect(address.get('subjectTitle')).toBe(communitySubject.label);

    await userEvent.click(next);
    const retry = await view.findByRole('button', { name: m.board_directory_retry() });
    await expect(view.getByText(m.board_directory_unavailable())).toBeVisible();
    await expect(view.queryByText(m.board_directory_empty())).not.toBeInTheDocument();
    await userEvent.click(retry);

    await expect(await view.findByRole('link', { name: boardDirectoryLastTitle, exact: true })).toBeVisible();
    await expect(view.queryByRole('link', { name: boardDirectoryFirstTitle, exact: true })).not.toBeInTheDocument();
    await expect(view.queryByRole('link', { name: m.board_directory_next() })).not.toBeInTheDocument();
    await expect(view.getByText(m.board_directory_subject({ title: communitySubject.label }))).toBeVisible();
  },
};
