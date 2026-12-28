import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { tableCopy } from '../../../knowledge/table/copy';
import { emptyTable, type ResearchTable } from '../../../knowledge/table/records';
import { csvCopy } from '../../../knowledge/table/csv-copy';
import { memoSheetCopy } from '../../../knowledge/table/memo-sheet-copy';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { correctedSurveys, riverSurveys } from './river-surveys';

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

export const CorrectedSurveys: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'The table has 200 entries. Choose memos 2–10. Match Source or page with Survey Day. Map Station to Source, Survey Day and Fish to the existing properties. Review North and South, compare East and West across pages, then undo.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const locale = getLocale();
    const copy = tableCopy[locale];
    const observations = new Map<number, [string, number, number]>([
      [1, ['North', 1, 2]],
      [199, ['South', 1, 12]],
      [2, ['East', 2, 5]],
      [200, ['East', 2, 6]],
      [3, ['South', 4, 3]],
      [4, ['South', 5, 5]],
      [5, ['North', 3, 7]],
      [6, ['West', 2, 5]],
    ]);
    const register: ResearchTable = {
      ...emptyTable,
      nextId: 201,
      properties: [
        { key: 'p1', name: 'Survey Day', type: 'text' },
        { key: 'p2', name: 'Fish', type: 'count' },
      ],
      rows: Array.from({ length: 200 }, (_, i) => {
        const id = i + 1;
        const [source, day, count] = observations.get(id) ?? ['Point ' + id, 1, 1];
        return {
          id,
          title: 'Reading ' + id,
          source,
          year: 2025,
          status: 'reading',
          finding: 'Logged by hand',
          answers: { p1: 'May ' + day, p2: count },
        };
      }),
    };
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(register)], 'Register.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Reading 1');
    await userEvent.click(canvas.getByRole('button', { name: csvCopy[locale].action }));
    const input = await canvas.findByLabelText(memoSheetCopy[locale].choose, { selector: 'input' });
    await userEvent.upload(input, await correctedSurveys());
    await canvas.findByRole('heading', { name: m.notes_transfer_choose() });
  },
};
