import type { Workspace } from '../../../browser/src/workspace/store';

const counts = '40000000-0000-4000-8000-000000000001';
const shore = '10000000-0000-4000-8000-000000000001';
const sources = '10000000-0000-4000-8000-000000000002';
const studio = '10000000-0000-4000-8000-000000000003';
const atlas = '20000000-0000-4000-8000-000000000001';
const guide = '20000000-0000-4000-8000-000000000002';
const field = '20000000-0000-4000-8000-000000000003';
const ssh = '20000000-0000-4000-8000-000000000004';
const audio = '20000000-0000-4000-8000-000000000005';
const folder = '20000000-0000-4000-8000-000000000006';

export const research: Workspace = {
  id: shore,
  name: 'Coastal archive',
  folders: [
    { id: sources, name: 'Fieldwork' },
    { id: studio, name: 'Audio lab' },
  ],
  items: [
    {
      id: atlas,
      name: 'Coastal survey atlas',
      kind: 'site',
      url: 'https://atlas.example.invalid/coast',
      folderId: sources,
    },
    {
      id: guide,
      name: 'Migratory birds of the North Sea',
      kind: 'site',
      url: 'https://library.example.invalid/shorebirds',
      folderId: sources,
    },
    { id: field, name: 'Field journal.md', kind: 'file', folderId: sources },
    {
      id: audio,
      name: 'Field recordings',
      kind: 'sftp',
      host: 'sounds.example.invalid',
      username: 'mira',
      port: 2222,
      folderId: studio,
    },
    {
      id: ssh,
      name: 'Analysis server',
      kind: 'ssh',
      host: 'lab.example.invalid',
      username: 'mira',
      port: 22,
      folderId: studio,
    },
    { id: folder, name: 'Interview transcripts', kind: 'directory', folderId: studio },
  ],
  layouts: [
    {
      id: '50000000-0000-4000-8000-000000000001',
      name: 'Survey comparison',
      itemIds: [atlas, field, guide],
      split: true,
    },
    {
      id: '50000000-0000-4000-8000-000000000002',
      name: 'Recording session',
      itemIds: [guide, audio, ssh],
      split: true,
    },
    {
      id: '50000000-0000-4000-8000-000000000003',
      name: 'Review field notes',
      itemIds: [atlas, counts],
      split: true,
    },
  ],
  notes: [
    {
      id: counts,
      name: 'Where the winter counts overlap',
      body: 'Check the estuary survey against the dates in the field journal.',
      references: [field, atlas],
      updated: 1788307200000,
    },
    {
      id: '40000000-0000-4000-8000-000000000002',
      name: 'Sound map · North Pier',
      body: 'Match the dawn recording to the tide chart.',
      references: [audio],
      updated: 1788107200000,
    },
  ],
  workflows: [
    {
      id: '30000000-0000-4000-8000-000000000001',
      name: 'Compare surveys',
      questions: ['Which survey dates overlap?', 'Where do the two counts disagree?'],
    },
  ],
};

export const researchTabs = [
  { id: 1, groupId: -1, title: 'Coastal survey atlas', url: 'https://atlas.example.invalid/coast' },
  { id: 2, groupId: -1, title: 'Tide tables · Winter', url: 'https://harbor.example.invalid/winter' },
  { id: 3, groupId: -1, title: 'Field recording techniques', url: 'https://library.example.invalid/audio/field' },
  { id: 4, groupId: -1, title: 'Reading list', url: 'https://books.example.invalid/summer' },
];
