import type { ZonePage } from '@rezics/composition';
import type { Meta } from '@storybook/react-vite';
import { fixtureZoneId as id } from '../owner-workspace/zone-management-fixtures';
import { settingsStory } from './routed-settings';
import type { RoutedZoneFixture } from './routed-fixture';

export default {
  title: 'Zones/Settings/Guide links',
  id: 'zones-settings-guide-links',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
const prefix = '/zones/' + id + '/';
const labels = { en: 'Saturday walking club' };
const pages: ZonePage[] = [
  {
    id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
    route: '',
    document: {
      root: { props: {} },
      content: [
        { type: 'Heading', props: { id: 'title', level: 1, text: 'Welcome' } },
        { type: 'Text', props: { id: 'body', text: 'Our club meets on Saturdays.' } },
        { type: 'Section', props: { id: 'start', title: 'Your first walk', moreRoute: 'guide', children: [] } },
        {
          type: 'LinkGrid',
          props: {
            id: 'trips',
            links: [
              { label: 'Bus shelter', href: prefix + 'return?focus=shelter' },
              { label: 'Short walk', href: prefix + 'trail#zone-heading-route' },
              { label: 'Meet at the station', href: prefix + 'station' },
              { label: 'Other walks', href: 'https://example.org/walks' },
              { label: 'Club', href: '/zones/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e76/guide' },
            ],
          },
        },
      ],
    },
  },
  {
    id: '9ba29021-f190-4f7f-8e75-1d03ff47234e',
    route: 'guide',
    aliases: ['trail'],
    document: {
      root: { props: {} },
      content: [
        { type: 'Heading', props: { id: 'title', level: 1, text: 'Your first walk' } },
        { type: 'Heading', props: { id: 'route', level: 2, text: 'By the river' } },
        { type: 'Text', props: { id: 'body', text: 'Meet outside the station at ten.' } },
        {
          type: 'Stack',
          props: {
            id: 'later',
            gap: 'sm',
            children: [
              { type: 'Section', props: { id: 'after', title: 'Last bus', moreRoute: 'return', children: [] } },
            ],
          },
        },
      ],
    },
  },
  {
    id: '9ba29021-f190-4f7f-8e75-1d03ff47234f',
    route: 'return',
    document: {
      root: { props: {} },
      content: [
        { type: 'Heading', props: { id: 'title', level: 1, text: 'Getting home' } },
        { type: 'Heading', props: { id: 'market', level: 2, text: 'Market square' } },
        { type: 'Text', props: { id: 'body', text: 'The last bus leaves from the market square at five.' } },
        {
          type: 'Stack',
          props: {
            id: 'more',
            gap: 'md',
            children: [
              {
                type: 'LinkGrid',
                props: {
                  id: 'trips',
                  links: [
                    { label: 'Short walk', href: prefix + 'guide?focus=route' },
                    { label: 'Meet at the station', href: prefix + 'guide' },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  },
];
const fixture: RoutedZoneFixture = {
  id,
  created: {
    zone: {
      id,
      labels,
      primaryLanguage: 'en',
      revision: '3',
      visibility: 'public',
      navigation: pages.map(({ route }) => ({ route })),
      appearance: {},
    },
    configuration: { labels, primaryLanguage: 'en', pages, scope: [] },
    mounts: [],
  },
};
export const MoveWalk = settingsStory(fixture);
export const Interrupted = settingsStory({ ...fixture, guestUnavailable: 'guide' });

// A single preview of /guide can't confirm both fragments or the retained path.
// Simulate a narrower guest document while keeping the owner's editable configuration intact.
function guestFixture(): RoutedZoneFixture {
  const saved = structuredClone(fixture.created!);
  const [home, guide] = saved.configuration.pages;
  guide!.aliases = ['trail', 'path'];
  home!.document.content.push({
    type: 'LinkGrid',
    props: {
      id: 'directions',
      links: [
        { label: 'Last bus', href: prefix + 'trail#section-after' },
        { label: 'Bus timetable', href: prefix + 'guide?focus=after' },
        { label: 'River path', href: prefix + 'path?focus=route' },
        { label: 'Seasonal route', href: prefix + 'guide?season=spring#zone-heading-route' },
      ],
    },
  });
  return {
    id,
    created: saved,
    guestUnavailable: 'path',
    guestDocument(page) {
      if (page.route !== 'guide') return page.document;
      return { ...page.document, content: page.document.content.filter((node) => node.props.id !== 'later') };
    },
  };
}
export const GuestPaths = settingsStory(guestFixture());
export const ChangedDuringCheck = settingsStory({ ...guestFixture(), advanceBeforeGuest: 'trail' });

function longGuide() {
  const saved = structuredClone(fixture.created!);
  const [home, guide] = saved.configuration.pages;
  const paths = Array.from({ length: 12 }, (_, index) => 'river-' + (index + 1));
  guide!.aliases = ['trail', ...paths, 'unused'];
  saved.configuration.pages[2]!.aliases = ['bus'];
  home!.document.content.push(
    {
      type: 'LinkGrid',
      props: {
        id: 'archive',
        links: paths.map((path) => ({ label: path, href: prefix + path + '#zone-heading-route' })),
      },
    },
    {
      type: 'LinkGrid',
      props: { id: 'transfer', links: [{ label: 'Transfer', href: prefix + 'bus?focus=market' }] },
    },
  );
  return { id, created: saved };
}
export const ContinuePaths = settingsStory(longGuide());

// The same label occurs twice, once at the former stop and once at the top of the page.
function linkTextFixture(): RoutedZoneFixture {
  const saved = structuredClone(fixture.created!);
  const home = saved.configuration.pages[0]!;
  const label = { en: 'Where to catch the last bus', fr: 'Où prendre le dernier bus' };
  home.document.content = [
    { type: 'Heading', props: { id: 'welcome', level: 1, text: 'Saturday walking club' } },
    {
      type: 'LinkGrid',
      props: {
        id: 'directions',
        links: [
          { label, href: prefix + 'return?focus=shelter' },
          { label: { ...label }, href: prefix + 'return#' },
          { label: 'Riverside meeting point', href: prefix + 'trail#zone-heading-route' },
          { label: 'Getting home', href: prefix + 'return?focus=' },
        ],
      },
    },
  ];
  return {
    id,
    created: saved,
    guestDocument(page) {
      if (page.route !== 'guide') return page.document;
      const document = structuredClone(page.document);
      document.content[1]!.props.text = 'Riverbank entrance';
      return document;
    },
  };
}

export const LinkText = settingsStory(linkTextFixture());
