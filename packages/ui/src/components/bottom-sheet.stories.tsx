import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent } from 'storybook/test';
import { useState } from 'react';
import { BottomSheet } from './bottom-sheet.tsx';
import { useLocale } from './locale.tsx';
import { Button } from '../shadcn/button.tsx';

type Kind = 'short' | 'tall' | 'back';
const copy = {
  en: {
    open: 'Open sheet',
    title: 'Filters',
    back: 'Back',
    long: 'Scrollable sheet content',
    short: 'Short sheet content',
    done: 'Done',
  },
  ja: {
    open: 'シートを開く',
    title: 'フィルター',
    back: '戻る',
    long: '長いシートの内容',
    short: '短いシートの内容',
    done: '完了',
  },
};

function Example({ kind }: { kind: Kind }) {
  const [open, setOpen] = useState(false);
  const { locale } = useLocale();
  const language = locale === 'ja' ? 'ja' : 'en';
  const labels = copy[language];
  return (
    <div lang={language} className="p-4">
      <Button onClick={() => setOpen(true)}>{labels.open}</Button>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={labels.title}
        closeControlId="close-filters"
        before={kind === 'back' ? <Button variant="ghost">{labels.back}</Button> : undefined}
      >
        {kind === 'tall' ? (
          <div className="space-y-4">
            {Array.from({ length: 24 }, (_, index) => (
              <p key={index}>
                {labels.long} {index + 1}
              </p>
            ))}
          </div>
        ) : (
          <p>{labels.short}</p>
        )}
      </BottomSheet>
    </div>
  );
}

const meta = { title: 'Overlays/Bottom Sheet', component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

function story(kind: Kind): Story {
  return {
    args: { kind },
    name: kind === 'short' ? 'Short content' : kind === 'tall' ? 'Scrollable content' : 'Back action available',
    play: async ({ globals }) => {
      const locale = String(globals.locale ?? 'en');
      const labels = copy[locale === 'ja' ? 'ja' : 'en'];
      await expect(document.documentElement).toHaveClass(globals.theme === 'dark' ? 'dark' : 'light');
      await userEvent.click(await screen.findByRole('button', { name: labels.open }));
      const sheet = await screen.findByRole('dialog', { name: labels.title });
      await expect(sheet).toBeVisible();
      const done = sheet.querySelector<HTMLButtonElement>('[data-responsive-control-id="close-filters"]')!;
      await expect(done).toBeVisible();
      if (locale === 'en' || locale === 'ja') await expect(done).toHaveAccessibleName(labels.done);
      if (kind === 'back') await expect(screen.getByRole('button', { name: labels.back })).toBeVisible();
      if (kind === 'tall') {
        const body = sheet.querySelector<HTMLElement>('[data-slot="bottom-sheet-body"]')!;
        await expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
        done.focus();
        await userEvent.tab();
        await expect(document.activeElement === body).toBe(true);
      }
    },
  };
}

export const ShortEnglish = story('short');
export const TallEnglish = story('tall');
export const BackEnglish = story('back');
