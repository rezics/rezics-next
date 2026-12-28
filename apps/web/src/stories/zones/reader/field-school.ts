import { configuredStaticZoneGuideFake as atlas } from '../../../kernel/fixtures/static-zones';
import { zoneReadVisit } from './zone-read-visit';

export const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e83';
export const pages = [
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

// Several instructions under one linkable heading, including a fallback translation.
const directions = [
  'Use the north gate before nine. The garden crew keeps that gate unlocked until the first cart arrives. Families who arrive later should wait at the shelter. The side gate opens only for school groups.',
  'The train from the capital stops at the harbour station. Walk past the ticket office, turn left beside the museum and follow the wall. The east gate has steps. If you have a pushchair, follow the painted birds to the level entrance.',
  'Keep your receipt for the crossing. If the weather turns, listen for the bell and return to the shelter.',
  'At low tide the path along the wall is closed. Follow the wooden signs to the rose garden and continue past the benches. Turn right at the fountain. From the café, 🧑🏽‍🦽‍➡️ follow the blue   gate signs past the orchard. After sunset ring twice at the WEST GATE for the last boat.',
  {
    ja: '潮が満ちたら西門から入ってください。西門の先で船に乗ります。',
  },
];

export function fieldSchool(mode: 'complete' | 'retry' | 'changed' | 'unlisted' | 'removed' | 'interrupted') {
  return zoneReadVisit(id, (target, index) => {
    if (!('route' in target)) return;
    const route = target.route === 'maps' ? 'atlas' : target.route;
    const page = pages.find(([path]) => path === route);
    if (!page || (mode === 'retry' && index === 4)) return Response.json({ code: 'not_found' }, { status: 404 });
    const [, title, text] = page;
    const ferry = route.endsWith('/return');
    if (mode === 'interrupted' && index === 0) return Response.json({ code: 'unavailable' }, { status: 503 });
    const replaced = mode === 'removed' && route === 'west/return' && index >= 2;
    return Response.json({
      ...atlas,
      zone: {
        ...atlas.zone,
        id,
        ...(mode === 'unlisted' ? { visibility: 'unlisted' } : {}),
        labels: { en: pages[0][1] },
        primaryLanguage: 'en',
        navigation: pages.map(([path]) => ({ route: path })),
        revision: replaced || (mode === 'changed' && index >= 4) ? '2' : '1',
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
                      {
                        type: 'Heading',
                        props: { id: replaced ? 'replacement' : 'landing', level: 2, text: 'After landing' },
                      },
                    ]
                  : []),
                { type: 'Text', props: { id: 'body', text } },
                ...(route === 'west/return'
                  ? directions.map((text, index) => ({
                      type: 'Text',
                      props: { id: 'directions-' + index, text },
                    }))
                  : []),
              ],
            },
    });
  }).prepare;
}
