import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { NarrataLanguage } from './book';
import { narrataReaderCopy } from './reader-copy';
import { NarrataReaderView, ReadingMaps } from './reader-view';
import { PlaybackFrame } from './playback-frame';
import { playReadingLinks } from './reading-address';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/app-shell';
import { PatternStory } from '../stories/page';
import { catalogueStressId } from '../kernel/fixtures/book-catalogue-stress';
import { harborLightsMap, stormHiddenEndingTitle } from './map/harbor-lights-map-fixture';
import { NarrataMap } from './map/narrata-map';
import { openStormLedger } from './storm-ledger-reader-fixture';

const catalogueId = catalogueStressId(970_410);
const release = catalogueStressId(970_411);

function StormLedgerPreview() {
  const locale = getLocale();
  const [language, setLanguage] = useState<NarrataLanguage>('en');
  const [reader, setReader] = useState<ReturnType<typeof openStormLedger>>();
  const copy = useMemo(() => narrataReaderCopy(locale), [locale]);
  useEffect(() => {
    const opened = openStormLedger();
    setReader(opened);
    return () => opened.controller.dispose();
  }, []);
  return (
    <PatternStory visitor="Signed In" path={`/books/${catalogueId}/play?release=${release}`}>
      <AppShell communities={null}>
        <PlaybackFrame locale={locale} links={playReadingLinks(catalogueId, locale, { release })}>
          {reader ? (
            <>
              <NarrataReaderView {...reader} language={language} onLanguage={setLanguage} locale={locale} copy={copy} />
              <ReadingMaps copy={copy} route={null} full={null} />
            </>
          ) : (
            <p role="status">{copy.messages.loading}</p>
          )}
        </PlaybackFrame>
        <nav aria-label="Storybook previews" className="mx-auto mt-8 flex max-w-3xl flex-wrap gap-2 border-t py-3">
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
      </AppShell>
    </PatternStory>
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
    const copy = narrataReaderCopy(getLocale());
    await expect(await canvas.findByRole('heading', { name: 'The signal desk at high tide' })).toBeVisible();
    const contents = canvas.getByRole('link', { name: m.book_reader_contents() });
    await expect(contents).toHaveAttribute('href', playReadingLinks(catalogueId, getLocale(), { release }).contents);
    await expect(canvas.getByRole('button', { name: copy.route })).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: copy.full })).toBeNull();
    const appearance = canvas.getByText(m.book_reader_display_settings()).closest('summary')!;
    await userEvent.click(appearance);
    const serif = canvas.getByRole('button', { name: m.book_reader_display_serif() });
    const originalFace = serif.getAttribute('aria-pressed');
    await userEvent.click(serif);
    await expect(canvasElement.querySelector('.book-reading-display')).toHaveAttribute('data-face', 'serif');
    if (originalFace === 'false')
      await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_sans() }));
    await userEvent.keyboard('{Escape}');
    await expect(appearance).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Relay the corrected course' })).toBeDisabled();
    canvas.getByRole('button', { name: 'Read the storm ledger' }).focus();
    await userEvent.keyboard('{Enter}');
    const heading = await canvas.findByRole('heading', { name: 'The storm ledger' });
    await expect(heading).toBeVisible();
    await waitFor(() => expect(heading).toHaveFocus());
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: copy.language }), 'zh-Hans');
    await expect(await canvas.findByRole('heading', { name: '风暴日志' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '返回信号台' }));
    const relay = await canvas.findByRole('button', { name: '发出订正后的航向' });
    await expect(relay).toBeEnabled();
    await userEvent.click(relay);
    await expect(await canvas.findByRole('heading', { name: '港口回应了信号' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: copy.messages.previous }));
    await expect(await canvas.findByRole('heading', { name: '涨潮时的信号台' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: '发出订正后的航向' })).toBeEnabled();
  },
};

function SavedRoutePreview() {
  const copy = useMemo(() => narrataReaderCopy('en'), []);
  const route = useMemo(() => harborLightsMap({ kind: 'revealed' }, 'en'), []);
  const section = useMemo(() => harborLightsMap({ kind: 'section', group: 0, section: 0 }, 'en'), []);
  return (
    <main className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-4 px-3 py-5">
      <ReadingMaps
        copy={copy}
        route={<NarrataMap {...route} label={copy.route} scope="saved" labels={copy.mapLabels} />}
        full={<NarrataMap {...section} label={copy.full} scope="section" labels={copy.mapLabels} />}
      />
    </main>
  );
}

export const ConfirmedRouteAndMap: Story = {
  render: () => <SavedRoutePreview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const route = canvas.getByRole('button', { name: 'My route' });
    const full = canvas.getByRole('button', { name: 'Full story map' });
    await expect(route).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region')).toBeNull();
    await userEvent.click(route);
    await expect(route).toHaveAttribute('aria-expanded', 'true');
    const visited = await canvas.findByRole('region', { name: 'My route' });
    await expect(within(visited).queryByText(stormHiddenEndingTitle[0])).toBeNull();
    await userEvent.click(full);
    await expect(route).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region', { name: 'My route' })).toBeNull();
    await expect(await canvas.findByRole('region', { name: 'Full story map' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(full).toHaveFocus();
    await expect(full).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region')).toBeNull();
  },
};
