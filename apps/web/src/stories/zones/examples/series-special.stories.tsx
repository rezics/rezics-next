import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { seriesBooks, seriesCharacters, seriesComic, seriesZoneId } from '../../../kernel/fixtures/zone-examples';
import { m } from '../../../paraglide/messages.js';
import { series } from '../../../kernel/fixtures/configured-zones/rainfall-station';
import { PageStory } from '../../page';
import { followZoneHome } from '../zone-navigation';

const path = '/zones/' + seriesZoneId;
const latest = seriesBooks[2]!;
const meta = {
  title: 'Zones/Examples/Last Post at Rainfall Station',
  id: 'zones-examples-series-special',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A fictional series launch, with a free chapter excerpt, three volumes and a companion manga. The Subject Buy menu uses illustrative external destinations on reserved example domains.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={path} previewNewTabs />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SeriesHome: Story = {
  name: 'Explore the series in the selected language',
};

export const NewVolume: Story = {
  name: 'Volume 3 launch',
  globals: { locale: 'ja' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { name: series.labels.ja, level: 1 });
    const buy = view.getByRole('link', { name: '第3巻を購入' });
    expect(buy).toHaveAttribute('href', '/ja' + path + '/subjects/' + latest.id);
    expect(view.getByRole('link', { name: '試し読み' })).toHaveAttribute('href', '/ja' + path + '/sample');
    for (const person of seriesCharacters) {
      expect(view.getByRole('link', { name: person.labels.ja })).toHaveAttribute('href', '/ja/subjects/' + person.id);
    }
    await userEvent.click(buy);
    await view.findByRole('heading', { name: latest.labels.ja, level: 1 });
    await expect(await view.findByRole('button', { name: m.offer_buy() })).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: m.zone_subject_return({ name: series.labels.ja }) }));
    await view.findByRole('heading', { name: series.labels.ja, level: 1 });
  },
};

export const SampleToBookshop: Story = {
  name: 'From the chapter sample to the volume’s Buy menu',
  globals: { locale: 'zh-Hant' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const root = '/zh-Hant' + path;
    const sample = await view.findByRole('link', { name: '線上試閱' });
    expect(sample).toHaveAttribute('href', root + '/sample');
    await userEvent.click(sample);
    await view.findByRole('heading', { name: '第一章　兩張車票', level: 1 });
    expect(view.getByText('就在這時，肩上的郵袋裡傳來了敲門聲。')).toBeVisible();
    const book = view.getByRole('link', { name: /明天的郵戳/ });
    const sampleAddress = root + '/sample?focus=new-volume.' + latest.id + '.launch-volume';
    const fromSample = new URLSearchParams({ via: sampleAddress });
    expect(book).toHaveAttribute('href', root + '/subjects/' + latest.id + '?' + fromSample);
    await userEvent.click(book);
    await view.findByRole('heading', { name: latest.labels['zh-Hant'], level: 1 });
    const buy = await view.findByRole('button', { name: m.offer_buy() });
    expect(canvasElement.querySelectorAll('[data-slot="subject-buy"]')).toHaveLength(1);
    await userEvent.click(buy);
    const shop = await within(canvasElement.ownerDocument.body).findByRole('link', { name: /雨鈴文庫/ });
    expect(shop).toHaveAttribute('href', 'https://rainbell.example/zh-Hant/rainfall-3');
    await userEvent.keyboard('{Escape}');
    const back = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Sample' }) });
    expect(back).toHaveAttribute('href', sampleAddress);
    await userEvent.click(back);
    await view.findByRole('heading', { name: '第一章　兩張車票' });
    await followZoneHome(canvasElement);
    await view.findByRole('heading', { name: series.labels['zh-Hant'], level: 1 });
  },
};

export const BooksAndManga: Story = {
  name: 'Browse the backlist and companion manga',
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const root = '/en' + path;
    const volumes = await view.findByRole('link', { name: 'All volumes' });
    expect(volumes).toHaveAttribute('href', root + '/volumes');
    await userEvent.click(volumes);
    await view.findByRole('heading', { name: 'All volumes', level: 1 });
    for (const book of seriesBooks) {
      const href = root + '/subjects/' + book.id + '?' + new URLSearchParams({ via: root + '/volumes' });
      expect(view.getByRole('link', { name: new RegExp(book.labels.en) })).toHaveAttribute('href', href);
    }
    await followZoneHome(canvasElement);
    const related = await view.findByRole('region', { name: 'Companion manga' });
    const manga = within(related).getByRole('link');
    expect(manga).toHaveAttribute('href', root + '/manga');
    await userEvent.click(manga);
    await view.findByRole('heading', { name: seriesComic.labels.en, level: 1 });
    const comic = view.getByRole('link', { name: /The Lost Property Office/ });
    await userEvent.click(comic);
    const back = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Manga' }) });
    expect(back).toHaveAttribute('href', root + '/manga');
    await userEvent.click(back);
    await waitFor(() => expect(view.getByRole('link', { name: /The Lost Property Office/ })).toBeVisible());
  },
};
