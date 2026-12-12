import type { SubjectMap } from '@rezics/document';

// Original fictional street plan for this story, served by Storybook at the usual derivative address.
export const upload = '0193f000-0000-7000-8000-000000000010';
export const town: SubjectMap = {
  title: 'Lantern Bay · The last train',
  upload,
  layers: [
    { key: 'stops', label: 'Stations', color: '#0369a1', icon: 'pin', spoiler: false },
    { key: 'passage', label: 'Night service', color: '#be123c', icon: 'flag', spoiler: false },
    { key: 'district', label: 'Districts', color: '#047857', icon: 'home', spoiler: false },
    { key: 'ending', label: 'Final chapter', color: '#7e22ce', icon: 'person', spoiler: true },
  ],
  markers: [
    {
      key: 'west',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 2672, y: 5350 }],
      label: 'West Hill',
      note: 'Mira boards the last eastbound train at 23:40.',
    },
    {
      key: 'central',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 6190, y: 5063 }],
      label: 'Old Town',
      note: 'Change here for the morning ferry.',
    },
    {
      key: 'east',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 8023, y: 2775 }],
      label: 'Glasshouse',
      note: 'The station clock is seven minutes slow.',
    },
    {
      key: 'route',
      layer: 'passage',
      shape: 'path',
      label: 'Crossing the river',
      points: [
        { x: 850, y: 6570 },
        { x: 2672, y: 5350 },
        { x: 3420, y: 5063 },
        { x: 6190, y: 5063 },
        { x: 6720, y: 4830 },
        { x: 8023, y: 2775 },
        { x: 8750, y: 1625 },
      ],
    },
    {
      key: 'port',
      layer: 'district',
      shape: 'area',
      label: 'Curfew zone',
      note: 'The gates close at midnight.',
      points: [
        { x: 2240, y: 6440 },
        { x: 4200, y: 5750 },
        { x: 4650, y: 5780 },
        { x: 4740, y: 7590 },
        { x: 4490, y: 7900 },
        { x: 2230, y: 7950 },
      ],
    },
    {
      key: 'reunion',
      layer: 'ending',
      shape: 'point',
      label: 'Mira’s reunion',
      points: [{ x: 6190, y: 5063 }],
      note: 'Her brother has been waiting on the other platform.',
    },
  ],
};
