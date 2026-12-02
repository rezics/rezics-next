import type { Meta, StoryObj } from '@storybook/react-vite';
import { NarrataStudioReview } from './narrata-studio-review';

const meta = {
  title: 'Content/Studio/Interactive Choices',
  id: 'connected-studio-narrata-choices',
  component: NarrataStudioReview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NarrataStudioReview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LargeInteractiveBook: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Harbor Lights: The Storm Ledger spans eight districts and 1,000 fictional chapters. Open Choices on the keeper’s chapter to edit its four branches. Change a label or destination, open Conditions and effects, or add a choice after a paragraph. Save the chapter to retain its marker while browsing the fixture. Chapter text and labels are available in English and Simplified Chinese. The demo uses local Studio and Narrata port responses.',
      },
    },
  },
};
