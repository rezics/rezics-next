import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../../../paraglide/runtime.js';
import { configuredStaticZoneGuideFake as atlas } from '../../../zones/static-fakes';
import { PageStory } from '../../page';
import { zoneReadVisit } from './zone-read-visit';

const meta = {
  title: 'Zones/Reader/Guidebook',
  id: 'pages-zones-guidebook',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e83';
const pages = [
  ['', 'Tideglass field school', 'Choose a workshop or look up a crossing in the island atlas.'],
  ['accommodation', 'Staying overnight', 'Leave your room key with the warden before boarding.'],
  ['atlas', 'Reading the atlas', ''],
  ['east/return', 'Island ferry', 'Collect your bicycle by the blue shed on the eastern quay.'],
  ['fieldwork', 'Fieldwork', 'Join the shoreline survey on the beach at midday.'],
  ['food', 'Lunch', 'Pick up packed lunches in the school kitchen.'],
  ['groups', 'Group visits', 'Allow ten minutes to sign in at the desk.'],
  ['harbour', 'Harbour office', 'Return borrowed maps here before you leave.'],
  ['kayaks', 'Boat hire', 'Paddles are available beside the small slipway.'],
  ['luggage', 'Day lockers', 'Find the lockers under the library stairs.'],
  ['map-room', 'Reading room', 'View the original survey sheets with an archivist.'],
  ['observatory', 'After sunset', 'Book a viewing at the front desk.'],
  ['packing', 'What to bring', 'Bring a raincoat and pencils for your notebook.'],
  ['survey', 'Survey dates', 'We measure the dunes each spring.'],
  ['tickets', 'Tickets', 'Show your field school pass at the harbour office.'],
  ['west/return', 'Island ferry', 'Collect your bicycle at the red boathouse on the western quay.'],
] as const;

function fieldSchool(mode: 'complete' | 'retry' | 'changed') {
  return zoneReadVisit(id, (target, index) => {
    if (!('route' in target)) return;
    const route = target.route === 'maps' ? 'atlas' : target.route;
    const page = pages.find(([path]) => path === route);
    if (!page || (mode === 'retry' && index === 4)) return Response.json({ code: 'not_found' }, { status: 404 });
    const [, title, text] = page;
    const ferry = route.endsWith('/return');
    return Response.json({
      ...atlas,
      zone: {
        ...atlas.zone,
        id,
        labels: { en: pages[0][1] },
        primaryLanguage: 'en',
        navigation: pages.map(([path]) => ({ route: path })),
        revision: mode === 'changed' && index >= 4 ? '2' : '1',
      },
      template: { scope: 'route', key: route },
      ...(target.route !== route ? { alias: target.route } : {}),
      document:
        route === 'atlas'
          ? atlas.document
          : {
              root: { props: {} },
              content: [
                { type: 'Heading', props: { id: 'title', level: 1, text: title } },
                ...(ferry
                  ? [
                      { type: 'Text', props: { id: 'intro', text: 'Keep your pass for the return crossing.' } },
                      { type: 'Heading', props: { id: 'landing', level: 2, text: 'After landing' } },
                    ]
                  : []),
                { type: 'Text', props: { id: 'body', text } },
              ],
            },
    });
  }).prepare;
}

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
