import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import type { NarrataLanguage } from './book';
import { narrataReaderCopy } from './reader-copy';
import { NarrataReaderView } from './reader-view';
import { openStormLedger } from './storm-ledger-reader-fixture';

function StormLedgerPreview() {
  const [language, setLanguage] = useState<NarrataLanguage>('en');
  const [reader, setReader] = useState<ReturnType<typeof openStormLedger>>();
  const copy = useMemo(() => narrataReaderCopy(language), [language]);
  useEffect(() => {
    const opened = openStormLedger();
    setReader(opened);
    return () => opened.controller.dispose();
  }, []);
  useEffect(() => {
    if (reader) void reader.controller.setContext({ languages: [language] });
  }, [reader, language]);
  return (
    <main className="mx-auto grid min-w-0 max-w-3xl gap-5 px-4 py-6 sm:py-10" lang={language}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-4">
        <nav aria-label="Storybook previews" className="flex flex-wrap gap-2">
          <a
            className={buttonVariants({ variant: 'outline' })}
            href="/?path=/story/book-reader-interactive-map-harbor-lights--thousand-chapter-atlas"
            target="_top"
          >
            {language === 'en' ? 'Thousand-chapter atlas' : '千章地图'}
          </a>
          <a
            className={buttonVariants({ variant: 'ghost' })}
            href="/?path=/story/connected-studio-narrata-choices--large-interactive-book"
            target="_top"
          >
            {language === 'en' ? 'Edit choices' : '编辑选项'}
          </a>
        </nav>
        <label className="flex items-center gap-2 text-sm">
          {copy.language}
          <select
            className="min-h-10 rounded-md border bg-background px-2"
            value={language}
            onChange={(event) => setLanguage(event.target.value === 'zh-Hans' ? 'zh-Hans' : 'en')}
          >
            <option value="en">English</option>
            <option value="zh-Hans">简体中文</option>
          </select>
        </label>
      </header>
      {reader ? (
        <NarrataReaderView {...reader} language={language} copy={copy} />
      ) : (
        <p role="status">{copy.messages.loading}</p>
      )}
    </main>
  );
}

const meta = {
  title: 'Book/Reader/Interactive Reading',
  component: StormLedgerPreview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StormLedgerPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StormLedger: Story = {};

export const ExploresDetoursAndReturns: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'The signal desk at high tide' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Relay the corrected course' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Read the storm ledger' }));
    await expect(await canvas.findByRole('heading', { name: 'The storm ledger' })).toBeVisible();
    await userEvent.selectOptions(canvas.getByRole('combobox'), 'zh-Hans');
    await expect(await canvas.findByRole('heading', { name: '风暴日志' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '返回信号台' }));
    const relay = await canvas.findByRole('button', { name: '发出订正后的航向' });
    await expect(relay).toBeEnabled();
    await userEvent.click(relay);
    await expect(await canvas.findByRole('heading', { name: '港口回应了信号' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '上一步' }));
    await expect(await canvas.findByRole('heading', { name: '涨潮时的信号台' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: '发出订正后的航向' })).toBeEnabled();
  },
};
