import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyAccountCopy } from './account-copy';
import { visitSearchCopy } from './visit-search-copy';
import { narrataReaderCopy } from './reader-copy';
import { narrataPlayLabel } from './book';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { StormLedgerPreview } from './storm-ledger-preview';

const meta = {
  title: 'Book/Reader/Interactive Reading',
  component: StormLedgerPreview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StormLedgerPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StormLedger: Story = {};

export const EarlierDetour: Story = {
  args: { interruption: 'long-history' },
  play: async ({ canvasElement }) => {
    const locale = getLocale();
    const copy = narrataReaderCopy(locale);
    await userEvent.click(await within(canvasElement).findByText(copy.history));
    const visits = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: copy.history }));
    await userEvent.click(await visits.findByRole('button', { name: visitSearchCopy(locale).find }));
    await userEvent.type(
      await visits.findByRole('searchbox'),
      (locale.startsWith('zh-') ? '风暴日志' : 'ledger') + '{Enter}',
    );
    await expect(await visits.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ })).toBeVisible();
  },
};
export const StoryContents: Story = { args: { fromContents: true } };

export const ChangingPreview: Story = {
  args: { interruption: 'changing-preview', fromContents: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('switch', { name: copy.show }));
    await expect(await canvas.findByText(copy.unavailable)).toBeVisible();
  },
};

export const DelayedChoice: Story = {
  args: { interruption: 'late-choice' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    const choice = /Read the storm ledger|阅读风暴日志/;
    await userEvent.click(await canvas.findByRole('button', { name: choice }));
    const retry = await canvas.findByRole('button', { name: copy.retryChoice });
    await expect(retry).toBeVisible();
    await expect(retry).toHaveAccessibleDescription(choice);
    await expect(canvas.getByText(copy.visit + ' 01')).toBeVisible();
  },
};

export const DelayedReply: Story = {
  args: { interruption: 'late-reply' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /Return to the signal desk|返回信号台/ }));
    await expect(await canvas.findByText(copy.replyUnavailable)).toBeVisible();
    await expect(canvas.getByText(copy.visit + ' 03')).toBeVisible();
    canvas.getByRole('button', { name: copy.reload }).focus();
    await userEvent.keyboard('{Enter}');
    const reply = await canvas.findByText(/You mark the deep channel|你用蓝铅笔/);
    await waitFor(() => expect(reply.closest('[data-slot="choice-reply"]')).toHaveFocus());
    await expect(canvas.getByText(copy.visit + ' 03')).toBeVisible();
  },
};

export const WithdrawnDetour: Story = {
  args: { interruption: 'withdrawn-detour', fromContents: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    const title = await canvas.findByText(copy.unavailableChapter);
    await expect(title.closest('button')).toBeDisabled();
    await expect(canvas.getByRole('button', { name: /The harbor answered|港口回应了信号/ })).toBeEnabled();
  },
};

export const WithdrawnChapter: Story = {
  args: { interruption: 'withdrawn' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.visit + ' 04');
    await userEvent.click(canvas.getByRole('button', { name: copy.previous }));
    await expect(await canvas.findByText(copy.visit + ' 03')).toBeVisible();
    await userEvent.click(canvas.getByText(copy.history));
    const page = within(canvasElement.ownerDocument.body);
    const visits = within(await page.findByRole('dialog', { name: copy.history }));
    const withdrawn = await visits.findByText(copy.unavailableChapter);
    await expect(withdrawn.closest('button')).toBeDisabled();
    await expect(visits.queryByText(/The harbor answered|港口回应了信号/)).toBeNull();
  },
};

export const IndependentReading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const copy = narrataReaderCopy(locale);
    const ending = /The closed causeway|封闭的堤道/;
    const detour = /The storm ledger|风暴日志/;
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await canvas.findByRole('heading', { name: detour });
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_contents({}, { locale }) }));
    await userEvent.click(await canvas.findByRole('tab', { name: copy.chapters }));
    await userEvent.click(await canvas.findByRole('link', { name: ending }));
    await canvas.findByRole('heading', { name: ending });
    await userEvent.click(await canvas.findByRole('link', { name: narrataPlayLabel(locale) }));
    await expect(await canvas.findByRole('heading', { name: detour })).toBeVisible();
    await expect(canvas.getByText(copy.visit + ' 02')).toBeVisible();
    const back = canvas.getByRole('link', { name: ending });
    await expect(back).toHaveTextContent(m.book_reader_return_chapter({}, { locale }));
    await userEvent.click(back);
    await expect(await canvas.findByRole('heading', { name: ending })).toBeVisible();
  },
};

export const ReturnToEnding: Story = {
  args: { fromChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const locale = getLocale();
    const copy = narrataReaderCopy(locale);
    const press = async (en: string, zh: string) =>
      userEvent.click(await canvas.findByRole('button', { name: locale.startsWith('zh-') ? zh : en }));
    await press('Read the storm ledger', '阅读风暴日志');
    await press('Return to the signal desk', '返回信号台');
    await press('Relay the corrected course', '发出订正后的航向');
    await press(copy.lastFork, copy.lastFork);
    await press('Close the causeway for the night', '封闭堤道至天亮');
    await userEvent.click(await canvas.findByText(copy.history));
    const visits = within(await page.findByRole('dialog', { name: copy.history }));
    await expect(await visits.findByText(/The closed causeway|封闭的堤道/)).toBeVisible();
    const ending = await visits.findByRole('button', { name: /The harbor answered|港口回应了信号/ });
    ending.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvas.getByRole('heading', { name: /The harbor answered|港口回应了信号/ })).toHaveFocus(),
    );
  },
};

export const ProgressChanged: Story = {
  args: { interruption: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.conflict);
    await expect(
      canvas.getByRole('button', { name: /Inspect the flooded rail switch|检查被淹没的道岔/ }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: copy.reload }));
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: /Read the storm ledger|阅读风暴日志/ })).toBeEnabled(),
    );
  },
};

export const LostBookmark: Story = { args: { interruption: 'uncertain' } };

export const LostConfirmation: Story = {
  args: { interruption: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.uncertain);
    await expect(await canvas.findByText(storyAccountCopy(getLocale()).changed)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: copy.verify }));
    await expect(await canvas.findByRole('heading', { name: /The storm ledger|风暴日志/ })).toBeVisible();
    await expect(canvas.getByText(copy.visit + ' 02')).toBeVisible();
  },
};
