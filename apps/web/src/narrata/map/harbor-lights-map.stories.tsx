import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import {
  harborLightsBook,
  harborLightsChapter,
  harborLightsCounts,
  harborLightsMap,
  harborLightsScopeTitle,
  localizedStormText,
  stormHiddenEndingTitle,
  stormKeeperTitle,
  stormSignalTitle,
  type HarborLightsLocale,
  type HarborLightsScope,
} from './harbor-lights-map-fixture';
import { narrataMapLabels } from './map-copy';
import { NarrataMap } from './narrata-map';

type DemoProps = { initial: 'work' | 'every' | 'revealed' | 'firstWarning' };

function HarborLightsDemo({ initial }: DemoProps) {
  const [scope, setScope] = useState<HarborLightsScope>(
    initial === 'firstWarning' ? { kind: 'section', group: 0, section: 0 } : { kind: initial },
  );
  const [locale, setLocale] = useState<HarborLightsLocale>('en');
  const [chapter, setChapter] = useState<string>();
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const map = useMemo(() => harborLightsMap(scope, locale), [scope, locale]);
  const mapTitle = harborLightsScopeTitle(scope, locale);
  const activeScope = scope.kind === 'group' || scope.kind === 'section' ? 'work' : scope.kind;
  const revealed = scope.kind === 'revealed';
  const text = (en: string, zhHant: string) => localizedStormText([en, zhHant], locale);
  const labels = useMemo(() => {
    const labels = narrataMapLabels(locale);
    return revealed
      ? labels
      : { ...labels, status: { ...labels.status, ending: localizedStormText(['Ending', '結局'], locale) } };
  }, [locale, revealed]);
  const openChapter = chapter ? harborLightsChapter(chapter, locale, scope) : null;
  const chapterDetails = openChapter ?? harborLightsChapter('storm-1-1-1', locale, scope);
  const totals = new Intl.NumberFormat(locale);

  useEffect(() => {
    function fromHash() {
      const value = window.location.hash.match(/^#chapter-(storm-\d+-\d+-\d+)$/)?.[1];
      setChapter(value);
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  useEffect(() => {
    if (!chapter || !openChapter) return;
    chapterHeading.current?.focus();
    chapterHeading.current?.scrollIntoView({ block: 'nearest' });
  }, [chapter, openChapter?.title]);

  function back() {
    setScope(scope.kind === 'section' ? { kind: 'group', group: scope.group } : { kind: 'work' });
  }

  return (
    <main lang={locale} className="mx-auto grid max-w-6xl gap-4 px-4 py-5 sm:gap-5 sm:px-8 sm:py-7">
      <header className="grid gap-3">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {localizedStormText(harborLightsBook.title, locale)}
        </h1>
        <p className="text-sm font-medium">
          {text(
            `${totals.format(harborLightsCounts.chapters)} chapters · ${harborLightsCounts.sections} sections · ${harborLightsCounts.districts} districts`,
            `${totals.format(harborLightsCounts.chapters)} 章・${harborLightsCounts.sections} 區・${harborLightsCounts.districts} 個街區`,
          )}
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
        <div role="group" aria-label={text('Map view', '地圖檢視')} className="flex flex-wrap gap-2">
          {(['work', 'every', 'revealed'] as const).map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant={activeScope === kind ? 'default' : 'outline'}
              aria-pressed={activeScope === kind}
              onClick={() => setScope({ kind })}
            >
              {harborLightsScopeTitle({ kind }, locale)}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          {text('Map language', '地圖語言')}
          <select
            value={locale}
            className="min-h-9 rounded-md border bg-background px-2"
            onChange={(event) => setLocale(event.target.value === 'zh-Hant' ? 'zh-Hant' : 'en')}
          >
            <option value="en" lang="en">
              English
            </option>
            <option value="zh-Hant" lang="zh-Hant">
              繁體中文
            </option>
          </select>
        </label>
      </div>
      <div className="grid gap-2">
        <h2 className="font-heading text-lg font-semibold">{mapTitle}</h2>
        {scope.kind === 'work' && (
          <p className="text-sm text-muted-foreground">
            {text('Start with Old Quay, then open The First Warning.', '先打開舊碼頭，再進入第一道警訊。')}
          </p>
        )}
        {revealed && (
          <p className="text-sm text-muted-foreground">{localizedStormText(harborLightsBook.route, locale)}</p>
        )}
        <NarrataMap
          {...map}
          label={mapTitle}
          scope={JSON.stringify([scope, chapter])}
          labels={labels}
          onBack={scope.kind === 'group' || scope.kind === 'section' ? back : undefined}
          onDrillDown={({ enter }) => {
            if (enter)
              setScope(
                enter.partition === undefined
                  ? { kind: 'group', group: enter.cluster }
                  : { kind: 'section', group: enter.cluster, section: enter.partition },
              );
          }}
        />
      </div>
      <nav aria-label={text('Book demos', '作品展示')} className="flex flex-wrap items-center gap-2">
        <a
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          target="_top"
          href="./?path=/story/book-reader-interactive-reading--storm-ledger"
        >
          {text('Read the storm chapter', '閱讀風暴章節')}
        </a>
        <a
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          target="_top"
          href="./?path=/story/connected-studio-narrata-choices--large-interactive-book"
        >
          {text('Edit the storm choices', '編輯風暴選項')}
        </a>
      </nav>
      {chapterDetails && (
        <article
          id={openChapter ? `chapter-${chapter}` : undefined}
          className="grid max-w-3xl gap-2 rounded-xl border bg-card p-4 sm:p-5"
        >
          <h2 ref={chapterHeading} tabIndex={-1} className="font-serif text-xl font-medium focus-visible:outline-none">
            {chapterDetails.title}
          </h2>
          <p className="max-w-prose text-sm leading-relaxed">{chapterDetails.excerpt}</p>
        </article>
      )}
    </main>
  );
}

const meta = {
  title: 'Book/Reader/Interactive Map/Harbor Lights',
  id: 'book-reader-interactive-map-harbor-lights',
  component: HarborLightsDemo,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'A backend-free interactive edition with a 1,000-chapter atlas and a saved route.' },
    },
  },
} satisfies Meta<DemoProps>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ThousandChapterAtlas: Story = { args: { initial: 'work' } };
export const RevealedStormRoute: Story = { args: { initial: 'revealed' } };
export const EveryChapter: Story = { args: { initial: 'every' } };
export const FirstWarning: Story = { args: { initial: 'firstWarning' } };

export const AtlasWalk: Story = {
  args: { initial: 'work' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const dialog = (name: string) => page.findByRole('dialog', { name });
    await expect(canvas.getByText('1,000 chapters · 40 sections · 8 districts')).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: 'Old Quay Group' }));
    await userEvent.click(within(await dialog('Old Quay')).getByRole('button', { name: 'Open detailed map' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'The First Warning Section' }));
    await userEvent.click(within(await dialog('The First Warning')).getByRole('button', { name: 'Open detailed map' }));
    const map = within(await canvas.findByRole('region', { name: 'The First Warning' }));
    const signal = await map.findByRole('button', { name: stormSignalTitle[0] + ' Chapter' });
    await userEvent.hover(signal);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="narrata-node-preview"]')).toHaveTextContent(stormSignalTitle[0]),
    );
    await waitFor(() => expect(canvasElement.querySelectorAll('.narrata-map-edge-active').length).toBeGreaterThan(5));

    const view = canvasElement.ownerDocument.defaultView!;
    const before = signal.getBoundingClientRect();
    const start = { clientX: before.x + before.width / 2, clientY: before.y + before.height / 2 };
    const end = { clientX: start.clientX + 100, clientY: start.clientY - 30 };
    await fireEvent.mouseDown(signal, { ...start, view, button: 0, buttons: 1 });
    await fireEvent.mouseMove(view, { ...end, view, buttons: 1 });
    await fireEvent.mouseUp(view, { ...end, view, button: 0 });
    await waitFor(() => expect(signal.getBoundingClientRect().x).toBeCloseTo(before.x + 100));
    await expect(page.queryByRole('dialog')).toBeNull();

    await userEvent.click(signal);
    const signalDetails = within(await dialog(stormSignalTitle[0]));
    await waitFor(() => expect(signalDetails.getByText('Wait for the waterline to fall')).toBeVisible());
    await expect(signalDetails.getByText('Relay the warning before dawn')).toBeVisible();
    await userEvent.click(signalDetails.getAllByRole('button', { name: stormHiddenEndingTitle[0] })[0]!);
    const sealed = within(await dialog(stormHiddenEndingTitle[0]));
    await expect(sealed.queryByRole('link', { name: 'Open chapter' })).toBeNull();
    await userEvent.click(sealed.getByRole('button', { name: 'Close details' }));
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Map language' }), 'zh-Hant');
    await expect(await canvas.findByRole('button', { name: stormSignalTitle[1] + ' 章節' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: '返回上一層地圖' }));
    await expect(await canvas.findByRole('region', { name: '舊碼頭' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '返回上一層地圖' }));
    await expect(await canvas.findByRole('region', { name: '港口全圖' })).toBeVisible();
  },
};

export const SavedRouteWalk: Story = {
  args: { initial: 'revealed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const route = within(canvas.getByRole('region', { name: 'My storm route' }));
    await expect(route.queryByRole('button', { name: stormHiddenEndingTitle[0] + ' Ending reached' })).toBeNull();
    await expect(route.getByRole('button', { name: 'The lights stay on until morning Ending reached' })).toBeVisible();
    route.getByRole('button', { name: 'Fit map to view' }).focus();
    await userEvent.tab();
    const keeper = route.getByRole('button', { name: stormKeeperTitle[0] + ' Visited' });
    await expect(keeper).toHaveFocus();
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="narrata-node-preview"]')).toHaveTextContent(stormKeeperTitle[0]),
    );
    await userEvent.keyboard('{Enter}');
    const details = within(await page.findByRole('dialog', { name: stormKeeperTitle[0] }));
    await waitFor(() => expect(details.getByText('Save the trapped runner')).toBeVisible());
    await expect(details.getByText('Taken')).toBeVisible();
    await expect(details.queryByText('Take the flooded stairs')).toBeNull();
    const link = details.getByRole('link', { name: 'Open chapter' });
    await expect(link).toHaveAttribute('href', '#chapter-storm-1-1-1');
    const window = canvasElement.ownerDocument.defaultView!;
    const previous = window.location.href;
    window.history.replaceState(null, '', '#chapter-storm-1-1-1');
    window.dispatchEvent(new Event('hashchange'));
    try {
      await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
      await expect(canvas.getByText(/The keeper presses a blue ledger into your hands/)).toBeVisible();
    } finally {
      window.history.replaceState(null, '', previous);
      window.dispatchEvent(new Event('hashchange'));
    }
  },
};

export const DenseMapWalk: Story = {
  args: { initial: 'every' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const map = within(canvas.getByRole('region', { name: 'All 1,000 chapters' }));
    const dense = canvasElement.querySelector<HTMLCanvasElement>('[data-slot="narrata-dense-map"]')!;
    await expect(dense).toHaveAttribute('data-node-count', '1000');
    await expect(dense).toHaveAttribute('data-edge-count', String(harborLightsCounts.edges));
    await expect(canvasElement.querySelector('.react-flow__node')).toBeNull();
    await waitFor(() => expect(Number(dense.dataset.zoom)).toBeGreaterThan(0));
    const initialZoom = Number(dense.dataset.zoom);
    const bounds = dense.getBoundingClientRect();
    await fireEvent.wheel(dense, {
      deltaY: -120,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2,
    });
    await waitFor(() => expect(Number(dense.dataset.zoom)).toBeGreaterThan(initialZoom));
    const wheelZoom = Number(dense.dataset.zoom);
    await userEvent.click(map.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() => expect(Number(dense.dataset.zoom)).toBeGreaterThan(wheelZoom));
    await userEvent.click(map.getByRole('button', { name: 'Fit map to view' }));
    await waitFor(() => expect(Number(dense.dataset.zoom)).toBeCloseTo(initialZoom, 4));

    const search = map.getByRole('combobox', { name: 'Find a chapter' });
    await userEvent.type(search, 'flood sirens fall silent');
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('option', { name: stormSignalTitle[0] }));
    const dialog = within(await page.findByRole('dialog', { name: stormSignalTitle[0] }));
    await waitFor(() => expect(dialog.getByText('Go back for the runner')).toBeVisible());
    await userEvent.click(dialog.getByRole('button', { name: 'Close details' }));
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'My storm route' }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.react-flow__node')).toHaveLength(harborLightsCounts.visited),
    );
  },
};
