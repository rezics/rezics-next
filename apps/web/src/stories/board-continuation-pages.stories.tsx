import type { Meta } from '@storybook/react-vite';
import { ContinueHot as continuation } from './feeds/boards/board-continuation.stories';

const meta = {
  title: 'Community/Boards/Board Continuation Page',
  id: 'pages-community-board-continuation',
  tags: ['!dev'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
export const ContinueHot = { ...continuation };
