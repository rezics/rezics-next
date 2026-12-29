import { useState } from 'react';
import { matchesLibraryQuery, type LibraryResource, type LibraryScope } from '@rezics/library-contract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Resources } from '../../../library/resources/workspace';
import { addressOf, resourceHref, type Address } from '../../../library/resources/common';
import type { Access } from '../../../library/resources/operations';
import { LibraryNavigation } from '../../../library/workspace/library-nav';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Resources',
  id: 'pages-library-resources',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Fixture data. Changes last until this story closes. Search for Harbor to cross an empty window.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (n: number) => '019aba00-0000-7000-8000-' + String(n).padStart(12, '0');
const team = { id: id(300), displayName: 'Paper Kite Studio', handle: 'paperkite', owner: true };
const project: LibraryResource = {
  id: id(1),
  name: 'REZICS Next',
  kind: 'project',
  revision: 3,
  tags: ['Engineering', 'Web'],
  description: 'Reader tools and the shared services behind them.',
  targets: [
    { name: 'Web', kind: 'folder', id: id(101), repositoryId: id(5), relativePath: 'apps/web' },
    { name: 'Kernel', kind: 'folder', id: id(102), repositoryId: id(5), relativePath: 'services/kernel' },
  ],
};
const names = [
  'Source tree',
  'Garden notes',
  'Map archive',
  'Game kit',
  'Illustrations',
  'Bookshelf',
  'Cover art',
  'Typography',
  'Language packs',
  'Reader themes',
  'Press kit',
  'Page previews',
  'Audio masters',
  'Mobile builds',
  'Autumn edition',
  'Winter edition',
  'Art direction',
  'Audio tools',
  'Translation',
  'Samples',
  'Harbor notebooks',
];
const rows: LibraryResource[] = [
  project,
  {
    id: id(2),
    name: 'Weekend obby',
    kind: 'game',
    revision: 1,
    tags: ['Roblox'],
    targets: [{ id: id(103), kind: 'roblox', name: 'Obstacle course', url: 'https://www.roblox.com/games/1818' }],
  },
  {
    id: id(3),
    name: 'Cedar Valley',
    kind: 'game',
    revision: 4,
    tags: ['Minecraft'],
    targets: [
      { id: id(104), name: 'Builder pack', kind: 'minecraft' },
      { id: id(105), name: 'River house', kind: 'world' },
      { id: id(106), name: 'Winter garden', kind: 'world' },
    ],
  },
  { id: id(4), name: 'Paper Kite', kind: 'asset', revision: 1, targets: [], tags: ['Textures'] },
  ...names.map((name, i): LibraryResource => ({
    id: id(5 + i),
    name,
    kind: 'repository',
    revision: 1,
    targets: [
      { name, kind: 'repository', id: id(107 + i), ...(i ? {} : { url: 'https://github.com/rezics/rezics-next' }) },
    ],
  })),
];

// One project has two components, and a later project has a separate destination outside this repository.
const teamProjects = (
  [
    ['Reading room', 'Reader', 'apps/reader'],
    ['Catalogue', 'Search', 'services/search'],
    ['Artwork', 'Covers', 'packages/covers'],
    ['Library', 'Desktop', 'apps/library'],
    ['Language support', 'Messages', 'packages/messages'],
    ['Design system', 'Controls', 'packages/ui'],
    ['Contributor guide', 'Handbook', 'docs'],
    ['Release tools', 'Release notes', 'tools/release/README.md'],
  ] as const
).map(([name, component, relativePath], index): LibraryResource => ({
  id: id(40 + index),
  kind: 'project',
  revision: 1,
  name,
  targets: [
    { id: id(200 + index), name: component, kind: index === 7 ? 'file' : 'folder', repositoryId: id(5), relativePath },
    { id: id(210 + index), name: 'Local edits', kind: 'folder' },
  ],
}));

type SaveMode = 'success' | 'uncertain' | 'withdrawn';

function fixture(mode: SaveMode): Access {
  const records = new Map<LibraryScope, LibraryResource[]>([
    ['personal', rows.slice()],
    [`organization:${team.id}`, [project, rows[4]!, ...teamProjects]],
  ]);
  let interrupted: string | undefined;
  return {
    current: () => true,
    writable: true,
    async send(request) {
      switch (request.op) {
        case 'teams':
          return { op: 'teams', value: { items: [team], next: null } };
        case 'team':
          return { op: 'team', value: team };
        case 'get':
          return { op: 'get', value: records.get(request.scope)?.find((row) => row.id === request.id) ?? null };
        case 'find': {
          const query = request.query;
          if (mode === 'withdrawn' && query.repositoryId) return { op: 'failed', status: 403 };
          const all = (records.get(query.scope) ?? []).filter(
            (row) =>
              (!query.kind || query.kind === row.kind) &&
              (!query.repositoryId || row.targets.some((target) => target.repositoryId === query.repositoryId)),
          );
          const start = Number(query.cursor ?? 0);
          const end = start + (query.limit ?? 24);
          const items = all.slice(start, end).filter((row) => matchesLibraryQuery(row, query));
          return { op: 'find', value: { items, next: end < all.length ? String(end) : null } };
        }
        case 'save': {
          if (mode === 'withdrawn') return { op: 'failed', status: 403 };
          const { scope, id, expectedRevision, draft } = request.change;
          const current = records.get(scope) ?? [];
          const revision = expectedRevision + 1;
          if (interrupted === JSON.stringify(request.change)) return { op: 'save', value: { id, revision } };
          if ((current.find((row) => row.id === id)?.revision ?? 0) !== expectedRevision)
            return { op: 'failed', status: 409 };
          if (!draft && current.some((row) => row.targets.some((target) => target.repositoryId === id)))
            return { op: 'failed', status: 409 };
          const keep = current.filter((row) => row.id !== id);
          if (draft) keep.push({ id, revision, ...draft });
          records.set(
            scope,
            keep.sort((a, b) => a.id.localeCompare(b.id)),
          );
          if (mode === 'uncertain' && !interrupted) {
            interrupted = JSON.stringify(request.change);
            return { op: 'failed', status: 503 };
          }
          return { op: 'save', value: { id, revision } };
        }
      }
    },
  };
}

function Example({ initial, mode = 'success' }: { initial: Address; mode?: SaveMode }) {
  const [access] = useState(() => fixture(mode));
  const [address, open] = useState(initial);
  return (
    <PatternStory visitor="Signed In" path="/library/resources">
      <AppShell>
        <Resources
          key={address.scope}
          access={access}
          address={address}
          navigate={(to) => open(addressOf(new URL(resourceHref(to), 'https://rezics.com').search)!)}
          navigation={<LibraryNavigation current="resources" besideTitle pins={{ state: 'closed' }} collections={[]} />}
        />
      </AppShell>
    </PatternStory>
  );
}

const scope = `organization:${team.id}` as const;
const component = { scope, resourceId: project.id, targetId: id(101) };
export const Personal: Story = { render: () => <Example initial={{ scope: 'personal' }} /> };
export const TeamRepository: Story = {
  render: () => <Example initial={{ scope, ref: { scope, resourceId: id(5) } }} />,
};
export const TeamComponent: Story = { render: () => <Example initial={{ scope, ref: component }} /> };
export const MissingPin: Story = { render: () => <Example initial={{ scope, ref: { ...component, revision: 2 } }} /> };
export const InterruptedSave: Story = {
  render: () => <Example mode="uncertain" initial={{ scope, ref: { scope, resourceId: project.id } }} />,
};
export const WithdrawnMembership: Story = {
  render: () => <Example mode="withdrawn" initial={{ scope, ref: component }} />,
};
