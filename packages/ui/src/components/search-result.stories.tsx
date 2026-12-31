import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { expect, userEvent, within } from 'storybook/test';
import { withSurface } from '../stories/support.tsx';
import { Cover } from './cover.tsx';
import { SearchResultRow } from './search-result.tsx';

const title = 'The Quiet Harbours Atlas';
const subject = { id: 'harbours', title, types: ['schema:Book'] };
const meta = {
  title: 'Data Display/Search Result',
  component: SearchResultRow,
  decorators: [withSurface],
  args: { title, href: '#atlas', titleLang: 'en' },
} satisfies Meta<typeof SearchResultRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithMatchAndCredit: Story = {
  render: (args) => (
    <ul className="max-w-3xl">
      <SearchResultRow
        {...args}
        visual={
          <div className="w-[72px] sm:w-24">
            <Cover subject={subject} {...storyCover(subject.id)} size="fill" decorative />
          </div>
        }
        matchEvidence={
          <p className="mt-1 text-sm">
            Matched title: <mark>Harbours</mark>
          </p>
        }
        metadata={
          <p>
            Book · by{' '}
            <a href="#author" className="underline">
              Nao Mizuno
            </a>
          </p>
        }
        preview={<p>A night surveyor discovers that the tide has been quietly redrawing the old city.</p>}
      />
    </ul>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: title });
    link.focus();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: 'Nao Mizuno' })).toHaveFocus();
  },
};
