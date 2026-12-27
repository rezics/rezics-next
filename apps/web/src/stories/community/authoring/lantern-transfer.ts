import { atlas, drawings } from './lantern-atlas';
import { town } from './lantern-bay';

// Several entrances share a stop name, and the tram and rail entrances nearly coincide.
const stops: [string, number, number][] = [
  ['West library', 1690, 4100],
  ['Quarry', 1400, 2300],
  ['West garden', 1840, 2680],
  ['Radio tower', 5380, 2020],
  ['Lime Street', 2390, 4720],
  ['South bank', 3600, 7110],
  ['Dock gate', 3250, 6550],
  ['Clock tower', 6600, 3770],
  ['Waterworks', 3470, 1240],
  ['East library', 8890, 2660],
  ['Rain garden', 8710, 6110],
  ['Windmill', 9130, 5590],
  ['Dry dock', 2430, 6780],
  ['Ferry ticket office', 3820, 7350],
  ['First market', 6440, 4260],
  ['Old Town', 6100, 4960],
  ['Second market', 7290, 3960],
  ['Glass factory', 8190, 1530],
  ['North bridge', 4110, 2330],
  ['West viaduct', 1140, 5840],
];
const district = {
  ...town,
  markers: [
    ...town.markers,
    ...stops.map(([label, x, y], i) => ({
      key: 'stop-' + i,
      layer: 'stops',
      shape: 'point' as const,
      label,
      points: [{ x, y }],
      ...(label === 'Old Town' ? { note: 'The market tram stop on the east side of the tracks.' } : {}),
    })),
  ],
};
export const crossings = {
  ...atlas,
  id: '0193f000-0000-7000-8000-000000000199',
  title: 'Lantern Bay at midnight',
  description: 'Find the platform at Old Town before the market gates close.',
  definition: {
    ...atlas.definition,
    events: [
      ...atlas.definition.events,
      {
        key: 'signal',
        at: -8,
        title: 'The signal turns red',
        note: 'Mira sees the platform lights from the bridge.',
        sheet: 'bay',
        marker: 'central',
      },
      { key: 'curfew', at: 0, title: 'The gates close', sheet: 'bay', marker: 'central' },
      { key: 'ticket', at: null, title: 'A ticket under the clock', sheet: 'old-town', marker: 'hall' },
      { key: 'call', at: -5, title: 'A call from the driver', sheet: 'old-town', marker: 'hall', spoiler: true },
      { key: 'train', at: 5, title: 'A delayed departure', sheet: 'bay', marker: 'central', branch: 'Night train' },
      { key: 'tram', at: -6, title: 'The market tram arrives', sheet: 'bay', marker: 'stop-15' },
    ],
  },
};
export const routes = [{ ...drawings[0]!, map: district }, drawings[1]!];
