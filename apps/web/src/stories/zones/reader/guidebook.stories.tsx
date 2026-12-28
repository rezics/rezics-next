import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { id, pages, fieldSchool } from './field-school';

const meta = {
  title: 'Zones/Reader/Guidebook',
  id: 'pages-zones-guidebook',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const complete = fieldSchool('complete');
const retry = fieldSchool('retry');
const changed = fieldSchool('changed');
const entry = `/zones/${id}/maps?focus=crossings`;

function readerTab(url: URL) {
  const prefix = '/' + getLocale() + '/zones/' + id;
  if (!pages.some(([route]) => url.pathname === prefix + (route ? '/' + route : ''))) return;
  const tab = new URL('iframe.html', location.href);
  tab.searchParams.set('id', 'pages-zones-guidebook--landing');
  tab.searchParams.set('viewMode', 'story');
  tab.searchParams.set('globals', 'locale:' + getLocale());
  tab.searchParams.set('destination', url.pathname.slice(prefix.length) + url.search);
  return tab;
}

function landing() {
  const path = new URLSearchParams(location.search).get('destination') ?? '/west/return?focus=landing';
  const route = path.split('?')[0];
  return '/zones/' + id + (pages.some(([key]) => route === (key ? '/' + key : '')) ? path : '');
}

export const Crossing: Story = {
  name: 'Find the bicycle pickup from a shared crossing',
  render: () => <PageStory visitor="Signed Out" previewNewTabs={readerTab} path={entry} prepareFixture={complete} />,
};

export const Landing: Story = {
  name: 'A friend opens the western landing link',
  render: () => (
    <PageStory visitor="Signed Out" previewNewTabs={readerTab} path={landing()} prepareFixture={complete} />
  ),
};

export const Interrupted: Story = {
  name: 'Recheck a missing ferry page',
  render: () => <PageStory visitor="Signed Out" previewNewTabs={readerTab} path={entry} prepareFixture={retry} />,
};

export const Changed: Story = {
  name: 'The field school updates its guide during a search',
  render: () => <PageStory visitor="Signed Out" previewNewTabs={readerTab} path={entry} prepareFixture={changed} />,
};
