import { DriveError } from '@rezics/client/drive';
import {
  DRIVE_ACTIONS,
  DRIVE_CATEGORIES,
  DRIVE_CHUNK_BYTES,
  DRIVE_PAGE_SIZE,
  type DriveAction,
  type DriveCall,
  type DriveLink,
  type DriveNode,
  type DriveRequest,
  type DriveResponse,
  type DriveVersion,
} from '@rezics/operations/drive';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { DriveTransportContext } from '../../../drive/transport';

const meta = {
  title: 'Library/Private Data/Drive',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const account = '01a1a3b1-b7d4-7736-9cd2-2200583c3cf5';
const id = (n: number) => '0193c100-0005-7000-8000-' + String(n).padStart(12, '0');
const names = [
  'Ada · Character models',
  'Atlas of Night',
  'Book covers',
  'Builds',
  'Field recordings',
  'Reference',
  'Release packages',
  'Arctic expedition — session 4.sav',
  'Atlas of Night — Linux.zip',
  'Badge.svg',
  'Chapter 04.epub',
  'Cinematic trailer.webm',
  'Coastal trail.glb',
  'Crane wings.webp',
  'Dawn field recording.flac',
  'Dialogue.csv',
  'Flight notes.txt',
  'Harbor.png',
  'Installation guide.pdf',
  'Lighthouse.obj',
  'Lighthouse.mtl',
  'North sea sunset.avif',
  'Orchestration.md',
  'Preview.mp4',
  'River study — chapter seven, page 03, revised illustrations with publisher annotations.png',
  'Scene 9.wav',
  'Stage lighting.json',
];
const timestamp = '2026-12-15T12:05:00.000Z';
const release: DriveLink = {
  id: id(300),
  senderId: null,
  nodeId: id(8),
  recipientId: null,
  kind: 'release',
  state: 'active',
  name: names[8]!,
  anonymous: true,
  expiresAt: null,
  version: version(8),
  transferBytes: null,
  transferFiles: null,
  release: { label: 'Atlas of Night · Linux 1.2.0', license: 'MIT', credit: 'Night sky workshop', dependencies: [] },
};

function version(index: number): DriveVersion {
  return {
    id: id(index + 90),
    fileId: id(index),
    bytes: (index + 4) * 1240730,
    createdAt: new Date(Date.parse(timestamp) - index * 86400000).toISOString(),
    sha256: '6c595b7e8747db3a'.repeat(4),
  };
}
function node(name: string, index: number): DriveNode {
  const kind = index < 2 ? 'project' : index < 7 ? 'folder' : 'file';
  return {
    id: id(index),
    parentId: null,
    name,
    kind,
    category: index === 0 ? 'model' : index === 1 ? 'game' : 'drive',
    projectId: null,
    revision: 1,
    modifiedAt: version(index).createdAt,
    trashedAt: null,
    version: kind === 'file' ? version(index) : null,
  };
}

function usage(input: DriveRequest['usage']): DriveResponse['usage'] {
  const measures = {
    post: [14562711, 27, 10],
    book: [129500332, 18, 2],
    game: [160032436, 12, 1],
    music: [542227239, 22, 6],
    video: [2901782358, 6, 3],
    drive: [412036777, 20, 20],
    avatar: [129827, 1, 1],
    save: [1704402, 3, 1],
    model: [1062987234, 4, 1],
  };
  return {
    ...(input.scope ?? { ownerKind: 'account', ownerId: account }),
    contributions: [
      { category: 'wiki', files: 18, bytes: 37018625 },
      { category: 'realm', files: 2, bytes: 728719 },
    ],
    items: DRIVE_CATEGORIES.map((category) => {
      const [usedBytes, files, resources] = (measures as Record<string, number[]>)[category] ?? [];
      return {
        category,
        usedBytes: usedBytes ?? 0,
        files: files ?? 0,
        resources: resources ?? 0,
        physicalBytes: Math.floor((usedBytes ?? 0) * 1.2),
        reservedBytes: category === 'drive' ? 83930441 : 0,
        reservedFiles: category === 'drive' ? 1 : 0,
        mode: category === 'video' ? 'enforce' : category === 'music' ? 'warn' : 'observe',
        warning: category === 'music',
        limitBytes: category === 'video' ? 4294967296 : category === 'music' ? 524288000 : null,
        limitFiles: null,
      };
    }),
  };
}

function fixture(grants: readonly DriveAction[], interrupted: boolean): DriveCall {
  const nodes = names.map(node);
  const uploads = new Map<string, DriveResponse['begin']>();
  let fresh = 600;
  const proposal: DriveLink = {
    ...release,
    id: id(301),
    senderId: id(309),
    kind: 'transfer',
    name: names[1]!,
    state: 'pending',
    recipientId: account,
    release: null,
    version: null,
    anonymous: false,
    transferBytes: 160032436,
    transferFiles: 12,
  };
  const offered: DriveLink[] = [proposal];
  const sent: DriveLink[] = [release];
  let offline = interrupted;
  return (async (operation, input) => {
    const read = input as DriveRequest['list'] &
      DriveRequest['links'] &
      DriveRequest['get'] &
      DriveRequest['versions'] &
      DriveRequest['resources'];
    const find = (reference: string) => {
      const found = nodes.find((row) => row.id === reference);
      if (!found) throw new DriveError(404);
      return found;
    };
    switch (operation) {
      case 'capabilities':
        return { accountId: account, actions: grants, sequence: '405' };
      case 'changes':
        return { items: [], sequence: '405', more: false };
      case 'list': {
        if (offline) {
          offline = false;
          throw new DriveError(503);
        }
        const results = nodes.filter(
          (row) =>
            !!row.trashedAt === !!read.trash &&
            (read.search
              ? row.name.toLowerCase().startsWith(read.search.toLowerCase())
              : row.parentId === read.parentId),
        );
        results.sort((a, b) => {
          const by =
            read.trash || read.sort === 'modified'
              ? (a.trashedAt ?? a.modifiedAt).localeCompare(b.trashedAt ?? b.modifiedAt)
              : read.sort === 'size'
                ? (a.version?.bytes ?? 0) - (b.version?.bytes ?? 0)
                : (!read.search && Number(a.kind === 'file') - Number(b.kind === 'file')) ||
                  a.name.localeCompare(b.name);
          return (by || a.id.localeCompare(b.id)) * (read.direction === 'desc' ? -1 : 1);
        });
        const offset = Number(read.cursor ?? 0);
        return {
          items: results.slice(offset, offset + DRIVE_PAGE_SIZE).map((row) => ({ ...row })),
          next: results.length > offset + DRIVE_PAGE_SIZE ? String(offset + DRIVE_PAGE_SIZE) : null,
        };
      }
      case 'get':
        return { ...find(read.id) };
      case 'versions': {
        const current = find(read.fileId).version!;
        return {
          items: [current, { ...current, id: id(400), bytes: 4752019, createdAt: '2026-04-12T05:35:15Z' }],
          next: null,
        };
      }
      case 'usage':
        return usage(input as DriveRequest['usage']);
      case 'resources': {
        const row = usage({}).items.find((row) => row.category === read.category)!;
        return { items: row.files ? [{ ...row, resourceId: id(411), name: 'Atlas of Night' }] : [], next: null };
      }
      case 'traffic':
        return { items: [{ category: 'book', operation: 'upload', requests: 7, bytes: 7020531 }] };
      case 'links':
        return {
          items:
            read.queue === 'received' ? offered : read.queue === 'review' ? [{ ...release, state: 'pending' }] : sent,
          next: null,
        };
      case 'resolve':
        return release;
      case 'uploads':
        return {
          items: [
            {
              id: id(302),
              fileId: null,
              parentId: null,
              name: 'Game build.zip',
              sha256: release.version!.sha256,
              bytes: 83930441,
              nextIndex: 37,
              expiresAt: '2027-01-01T06:30:00Z',
            },
          ],
          next: null,
        };
      case 'decide':
        offered.splice(0, 1);
        return { done: true };
      case 'revoke':
        sent[0] = { ...release, state: 'revoked' };
        return { done: true };
      case 'share': {
        const share = input as DriveRequest['share'];
        const item = nodes.find((row) => row.version?.id === share.versionId);
        if (!item) throw new DriveError(404);
        const link: DriveLink = {
          ...release,
          id: id(fresh++),
          kind: 'share',
          anonymous: false,
          release: null,
          recipientId: share.recipientId,
          nodeId: item.id,
          name: item.name,
          version: item.version,
          expiresAt: share.expiresAt ?? null,
        };
        sent.unshift(link);
        return link;
      }
      case 'begin': {
        const { bytes, sha256, name, parentId, replace } = input as DriveRequest['begin'];
        const upload = {
          id: id(fresh++),
          fileId: replace?.id ?? null,
          bytes,
          sha256,
          name,
          parentId,
          nextIndex: 0,
          expiresAt: timestamp,
        };
        uploads.set(upload.id, upload);
        return { ...upload };
      }
      case 'status':
      case 'cancel':
      case 'append':
      case 'complete': {
        const upload = uploads.get(read.id);
        if (!upload) throw new DriveError(404);
        if (operation === 'status') return { ...upload };
        if (operation === 'cancel') return { done: uploads.delete(upload.id) };
        if (operation === 'append') {
          const part = input as DriveRequest['append'];
          if (
            part.index !== upload.nextIndex ||
            ('sourceVersionId' in part &&
              !nodes.some((row) => !row.trashedAt && row.version?.id === part.sourceVersionId))
          )
            throw new DriveError(409);
          return { nextIndex: ++upload.nextIndex };
        }
        if (upload.nextIndex * DRIVE_CHUNK_BYTES < upload.bytes) throw new DriveError(409);
        const existing = upload.fileId && find(upload.fileId);
        if (
          !existing &&
          nodes.some((row) => !row.trashedAt && row.parentId === upload.parentId && row.name === upload.name)
        )
          throw new DriveError(409);
        const file = existing || { ...node(upload.name, fresh++), parentId: upload.parentId };
        file.version = {
          id: upload.id,
          bytes: upload.bytes,
          sha256: upload.sha256,
          fileId: file.id,
          createdAt: timestamp,
        };
        if (!existing) nodes.push(file);
        else file.revision++;
        uploads.delete(upload.id);
        return file.version;
      }
      case 'edit': {
        const edit = input as DriveRequest['edit'];
        const item = find(edit.id);
        if (
          item.revision !== edit.revision ||
          (item.parentId !== edit.parentId && nodes.some((row) => row.parentId === item.id))
        )
          throw new DriveError(409);
        return Object.assign(item, { name: edit.name, parentId: edit.parentId, revision: item.revision + 1 });
      }
      case 'folder': {
        const edit = input as DriveRequest['folder'];
        const created: DriveNode = {
          ...node(edit.name, 2),
          id: id(nodes.length + 510),
          parentId: edit.parentId,
          kind: edit.project ? 'project' : 'folder',
          category: edit.project ?? 'drive',
        };
        nodes.unshift(created);
        return created;
      }
      case 'trash':
        if (nodes.some((row) => row.parentId === read.id)) throw new DriveError(409);
        find(read.id).revision++;
        find(read.id).trashedAt = timestamp;
        return { done: true };
      case 'restore':
        find(read.id).revision++;
        find(read.id).trashedAt = null;
        return find(read.id);
      default:
        throw new DriveError(403);
    }
  }) as DriveCall;
}
const participant = DRIVE_ACTIONS.filter((action) => !['admin', 'review'].includes(action));

function Entry({
  path = '/drive',
  grants = participant,
  guest = false,
  interrupted = false,
}: {
  path?: string;
  grants?: readonly DriveAction[];
  guest?: boolean;
  interrupted?: boolean;
}) {
  const call = useMemo(() => fixture(grants, interrupted), [grants, interrupted]);
  return (
    <DriveTransportContext value={call}>
      <PageStory
        path={path}
        visitor={guest ? 'Signed Out' : 'Signed In'}
        accountId={guest ? undefined : account}
        prepareSessionOnEntry
      />
    </DriveTransportContext>
  );
}

export const Browse: Story = {
  render: () => <Entry />,
  play: async ({ canvasElement }) => {
    // The shell can finish its own render before Drive receives its first page.
    await within(canvasElement).findByText(names[7]!, {}, { timeout: 15000 });
  },
};
export const Storage: Story = { render: () => <Entry path="/drive?view=storage" /> };
export const AdminPolicy: Story = { render: () => <Entry grants={DRIVE_ACTIONS} path="/drive?view=storage" /> };
export const Versions: Story = { render: () => <Entry path={'/drive?item=' + id(8)} /> };
export const EmptyProject: Story = { render: () => <Entry path={'/drive?folder=' + id(1)} /> };
export const Resume: Story = { render: () => <Entry path="/drive?view=uploads" /> };
export const Transfer: Story = { render: () => <Entry path="/drive?view=received" /> };
export const ReleaseReview: Story = { render: () => <Entry grants={DRIVE_ACTIONS} path="/drive?view=review" /> };
export const PublicRelease: Story = { render: () => <Entry guest path={'/files/' + release.id} /> };
export const ReadOnly: Story = { render: () => <Entry grants={['read']} /> };
export const Unavailable: Story = { render: () => <Entry grants={[]} /> };
export const Retry: Story = { render: () => <Entry interrupted /> };

export const ReturnToSecondPage: Story = {
  tags: ['!dev'],
  render: () => <Entry />,
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    const label = m.library_window_number({ page: 2 }) + ' · ' + m.drive_files();
    await userEvent.click(await screen.findByRole('button', { name: label }));
    await userEvent.click(await screen.findByText(names[24]!));
    await userEvent.click(await screen.findByRole('button', { name: m.atlas_reader_back() }));
    await waitFor(() => expect(screen.getByText(names[24]!)).toBeVisible());
    await expect(screen.queryByText(names[0]!)).toBeNull();
  },
};

export const MultiSelect: Story = {
  tags: ['!dev'],
  render: () => <Entry />,
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    const checkbox = (name: string) => screen.findByRole('checkbox', { name });
    const select = (index: number) => checkbox(m.library_collection_select_member({ title: names[index]! }));
    const all = m.collection_workbench_select_page();
    await userEvent.click(await select(7));
    await userEvent.keyboard('{Shift>}');
    await userEvent.click(await select(9));
    await userEvent.keyboard('{/Shift}');
    await expect(await select(8)).toHaveAttribute('aria-checked', 'true');
    await expect(await checkbox(all)).toHaveAttribute('aria-checked', 'mixed');
    await expect(screen.getByText(m.library_collection_selection_count({ count: 3 }))).toBeVisible();
    await userEvent.click(await checkbox(all));
    await expect(screen.getByText(m.library_collection_selection_count({ count: DRIVE_PAGE_SIZE }))).toBeVisible();
    const second = m.library_window_number({ page: 2 }) + ' · ' + m.drive_files();
    await userEvent.click(screen.getByRole('button', { name: second }));
    await expect(await select(24)).toHaveAttribute('aria-checked', 'false');
    await expect(await checkbox(all)).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(await checkbox(all));
    await expect(
      screen.getByText(m.library_collection_selection_count({ count: names.length - DRIVE_PAGE_SIZE })),
    ).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(await checkbox(all)).toHaveAttribute('aria-checked', 'false');
  },
};
