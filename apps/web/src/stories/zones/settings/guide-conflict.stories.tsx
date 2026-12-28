import type { ZonePage } from '@rezics/composition';
import type { Meta } from '@storybook/react-vite';
import { fixtureZoneId as id } from '../owner-workspace/zone-management-fixtures';
import { settingsStory } from './routed-settings';

export default {
  title: 'Zones/Settings/Guide conflict',
  id: 'zones-settings-guide-conflict',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

const labels = { en: 'Saturday walking club' };
function guide(time = '09:00', welcome = 'Rendez-vous à la gare.'): ZonePage[] {
  return [
    {
      id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
      route: '',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'title', level: 1, text: { en: 'First walk', fr: 'Première balade' } } },
          { type: 'Text', props: { id: 'body', text: { en: 'Meet at the station.', fr: welcome } } },
          { type: 'Section', props: { id: 'start', title: 'When to arrive', moreRoute: 'timetable', children: [] } },
        ],
      },
    },
    {
      id: '9ba29021-f190-4f7f-8e75-1d03ff47234e',
      route: 'timetable',
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'title', level: 1, text: 'Timetable' } },
          { type: 'Text', props: { id: 'body', text: 'Saturday departure at ' + time + '.' } },
        ],
      },
    },
  ];
}

const pages = guide();
function concurrent(...versions: ZonePage[][]) {
  return competingVisit(versions);
}

function competingVisit(concurrentVersions: ZonePage[][], access?: 'withdraw' | 'unlisted') {
  return settingsStory({
    id,
    created: {
      zone: {
        id,
        labels,
        primaryLanguage: 'en',
        revision: '7',
        visibility: 'private',
        navigation: pages.map(({ route }) => ({ route })),
        appearance: {},
      },
      configuration: { labels, primaryLanguage: 'en', pages, scope: [] },
      mounts: [],
    },
    concurrentVersions,
    ...(access && { concurrentAccess: access }),
  });
}

export const Independent = concurrent(guide('10:30'));
export const OtherLanguage = concurrent(guide('10:30', 'Accueil dans le hall de la gare.'));
export const AnotherSave = concurrent(guide('10:30'), guide('11:00'));
const moved = guide('10:30');
moved[1]!.route = 'departures';
moved[1]!.aliases = ['timetable'];
export const Moved = concurrent(moved);
const removed = guide().slice(0, 1);
removed[0]!.document.content.pop();
export const Removed = concurrent(removed);

const walkBack: ZonePage = {
  id: '9ba29021-f190-4f7f-8e75-1d03ff47234f',
  route: 'walk-back',
  aliases: ['return'],
  document: {
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: { en: 'Walking back', fr: 'Au retour' } } },
      {
        type: 'Text',
        props: { id: 'body', text: { en: 'Take the footbridge by the mill.', fr: 'Prenez la passerelle du moulin.' } },
      },
    ],
  },
};
const appended = [...guide(), walkBack];
const weather: ZonePage = {
  id: '9ba29021-f190-4f7f-8e75-1d03ff472350',
  route: 'weather',
  document: {
    root: { props: {} },
    content: [{ type: 'Text', props: { id: 'rain', text: 'In heavy rain, wait inside the station.' } }],
  },
};

export const Appended = concurrent(appended);
export const AppendedAgain = concurrent(appended, [
  ...guide('10:30', 'Accueil dans le hall de la gare.'),
  walkBack,
  weather,
]);
export const AppendedThenRemoved = concurrent(appended, guide());
export const AppendedAndMoved = concurrent([...moved, walkBack]);
export const AppendedAndShared = competingVisit([appended], 'unlisted');
export const AccessWithdrawn = competingVisit([appended], 'withdraw');
