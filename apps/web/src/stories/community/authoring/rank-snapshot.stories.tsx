import type { Meta, StoryObj } from '@storybook/react-vite';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { createBoard } from '../../../threads/subject-boards/layout';
import { boardInput } from '../../../threads/subject-boards/editor-input';

const meta = {
  id: 'pages-rank-snapshot',
  title: 'Community/Authoring/Rank snapshots',
  component: PageStory,
  parameters: { layout: 'fullscreen' },
  args: { path: '/rank', visitor: 'Signed Out', credentialMode: 'anonymous' },
} satisfies Meta<typeof PageStory>;
export default meta;

// Save this board, move the second Finch and save a copy. Add a new entry, then compare either save.
// Only the visitor chooses whether to read or write browser storage.
export const ReadingList: StoryObj<typeof meta> = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByRole('textbox', { name: m.board_layout_title() }, { timeout: 15000 });
    const board = {
      ...createBoard('tier'),
      title: 'Harbour · May',
      items: [
        { key: 'finch-first', label: 'Finch', note: 'First edition', cell: 0 },
        { key: 'pier', label: 'Old Pier', cell: 0 },
        { key: 'finch-revised', label: 'Finch', note: 'Revised edition', cell: 1 },
        { key: 'beacon', label: 'Beacon Hill', cell: 2 },
        { key: 'inlet', label: 'Inlet', cell: -1 },
      ],
    };
    const file = new File([JSON.stringify(boardInput(board))], 'harbour.json', { type: 'application/json' });
    await userEvent.upload(canvasElement.querySelector<HTMLInputElement>('input[type=file][accept*="json"]')!, file);
  },
};
