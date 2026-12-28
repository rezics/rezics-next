import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent } from 'storybook/test';
import { csvCopy } from '../../../knowledge/table/csv-copy';
import { memoSheetCopy } from '../../../knowledge/table/memo-sheet-copy';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { riverSurveys } from './river-surveys';

const meta = {
  title: 'Content/Knowledge/Memo answers',
  id: 'pages-knowledge-memo-sheet',
  parameters: { layout: 'fullscreen', admitted: [] },
} satisfies Meta;
export default meta;

export const RiverSurveys: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Choose memos 1–5. Compare the sixth with the first. Map Station to Source, Fish to a new count and Notes to Finding. Check the last reading or skip it. Open Totals to compare zero and unknown.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas }) => {
    const locale = getLocale();
    await userEvent.click(await canvas.findByRole('button', { name: csvCopy[locale].action }));
    const input = await canvas.findByLabelText(memoSheetCopy[locale].choose, { selector: 'input' });
    await userEvent.upload(input, await riverSurveys());
    await canvas.findByRole('heading', { name: m.notes_transfer_choose() });
  },
};
