import { DriveError } from '@rezics/client/drive';
import {
  DRIVE_ACTIONS,
  DRIVE_CATEGORIES,
  DRIVE_CHUNK_BYTES,
  DRIVE_PAGE_SIZE,
  QUOTA_CATEGORIES,
  type DriveAction,
  type DriveCall,
  type DriveCategory,
  type DriveLink,
  type DriveNode,
  type DriveRequest,
  type DriveResponse,
  type DriveVersion,
  type SubjectCapacity,
} from '@rezics/operations/drive';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { prepareDriveSubjects } from '../../../kernel/fake/drive-subjects';
import { game, gameStudio, gameSummary } from '../../../kernel/fixtures/game-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { DriveTransportContext } from '../../../drive/transport';
import { chargePolicyFixture } from './charge-policy.fixture';
import { quotaPolicyFixture } from './quota-policy.fixture';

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

const gameId = game.id;
const initial: DriveResponse['subjectRules'] = {
  revision: '1',
  limitBytes: 1_000_000_000,
  purposes: [
    { purpose: 'cover', limitBytes: 50_000_000, limitFiles: 16, maxFileBytes: 10_000_000 },
    { purpose: 'screenshot', limitBytes: 200_000_000, limitFiles: 64, maxFileBytes: 20_000_000 },
    { purpose: 'trailer', limitBytes: 900_000_000, limitFiles: 24, maxFileBytes: 900_000_000 },
    { purpose: 'gameplay', limitBytes: 500_000_000, limitFiles: 16, maxFileBytes: 500_000_000 },
  ],
};
function subjectCapacity(
  defaults: DriveResponse['subjectRules'],
  override?: DriveResponse['subjectRules'],
): SubjectCapacity {
  const limits = override ?? defaults;
  const counts = {
    cover: [2_308_408, 2],
    screenshot: [32_034_491, 10],
    trailer: [406_234_156, 1],
    gameplay: [126_302_041, 1],
  } as const;
  const purposes = limits.purposes.map((row) => {
    const [usedBytes, files] = counts[row.purpose];
    return { ...row, usedBytes, files, reservedBytes: 0, reservedFiles: 0 };
  });
  return {
    subjectId: gameId,
    subjectType: 'schema:VideoGame',
    revision: limits.revision,
    defaultRevision: defaults.revision,
    overridden: !!override,
    limitBytes: limits.limitBytes,
    usedBytes: purposes.reduce((sum, row) => sum + row.usedBytes, 0),
    reservedBytes: purposes.reduce((sum, row) => sum + row.reservedBytes, 0),
    purposes,
  };
}

type Measures = Partial<Record<DriveCategory, [bytes: number, files: number, resources: number]>>;
const totals: Record<DriveResponse['usage']['ownerKind'], Measures> = {
  subject: {
    wiki: [34_342_899, 12, 2],
    video: [532_536_197, 2, 2],
  },
  platform: { wiki: [845_377_112, 328, 82] },
  zone: { zone: [854_334, 8, 3] },
  realm: { realm: [3_504_234, 12, 1] },
  account: {
    post: [14562711, 27, 10],
    book: [129500332, 18, 2],
    game: [160032436, 12, 1],
    music: [542227239, 22, 6],
    video: [2901782358, 6, 3],
    drive: [412036777, 20, 20],
    avatar: [129827, 1, 1],
    save: [1704402, 3, 1],
    model: [1062987234, 4, 1],
    gallery_pending: [0, 0, 1],
  },
};

function usage(
  input: DriveRequest['usage'],
  game: SubjectCapacity,
  policies: ReturnType<typeof quotaPolicyFixture>,
): DriveResponse['usage'] {
  const scope = input.scope ?? { ownerKind: 'account', ownerId: account };
  const subject = scope.ownerKind === 'subject' && scope.ownerId === gameId ? game : null;
  const measures = totals[scope.ownerKind];
  return {
    ...scope,
    subject,
    platformPools:
      scope.ownerKind === 'platform'
        ? { distributionBytes: '73054235541258921', archiveBytes: '30252344513086409' }
        : null,
    contributions:
      scope.ownerKind === 'account'
        ? [
            { category: 'wiki', files: 18, bytes: 37018625 },
            { category: 'realm', files: 2, bytes: 728719 },
          ]
        : [],
    items: DRIVE_CATEGORIES.filter(
      (category) => scope.ownerKind !== 'subject' || (subject && (category === 'wiki' || category === 'video')),
    ).map((category) => {
      const [usedBytes = 0, files = 0, resources = 0] = measures[category] ?? [];
      const distributionBytes = category === 'game' && usedBytes ? 80_000_000 : 0;
      const archiveBytes = category === 'game' && usedBytes ? 20_000_000 : 0;
      const reservedBytes =
        scope.ownerKind !== 'account'
          ? 0
          : category === 'gallery_pending'
            ? 71_205_037
            : category === 'drive'
              ? 83930441
              : 0;
      const quota = QUOTA_CATEGORIES.find((kind) => kind === category);
      const policy =
        scope.ownerKind === 'account' && quota
          ? policies.read({ accountId: scope.ownerId, category: quota }).effective
          : undefined;
      const mode = policy?.mode ?? 'observe';
      const limitBytes = policy?.limitBytes ?? null;
      const limitFiles = policy?.limitFiles ?? null;
      const chargedBytes = usedBytes - distributionBytes - archiveBytes;
      return {
        category,
        usedBytes,
        files,
        resources,
        distributionBytes,
        archiveBytes,
        chargedBytes,
        physicalBytes: Math.floor(usedBytes * 1.2),
        reservedBytes,
        reservedFiles: reservedBytes ? 1 : 0,
        mode,
        limitBytes,
        warning:
          mode !== 'observe' &&
          ((limitBytes !== null && chargedBytes + reservedBytes >= limitBytes) ||
            (limitFiles !== null && files + Number(!!reservedBytes) >= limitFiles)),
        limitFiles,
      };
    }),
  };
}

function fixture(grants: readonly DriveAction[], interrupted: boolean, ruleChanged: boolean): DriveCall {
  const nodes = names.map(node);
  const charges = chargePolicyFixture();
  const uploads = new Map<string, DriveResponse['begin']>();
  const policies = quotaPolicyFixture();
  let defaults = initial;
  let override: DriveResponse['subjectRules'] | undefined;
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
        if (read.scope && !grants.includes('admin')) throw new DriveError(403);
        return usage(input as DriveRequest['usage'], subjectCapacity(defaults, override), policies);
      case 'subjectCapacity':
        return {
          subject:
            (input as DriveRequest['subjectCapacity']).subjectId === gameId
              ? subjectCapacity(defaults, override)
              : null,
        };
      case 'chargeRule':
      case 'chargePolicy':
        return charges(operation, input as DriveRequest[typeof operation]);
      case 'quotaRule':
        return policies.read(input as DriveRequest['quotaRule']);
      case 'policy': {
        const change = input as DriveRequest['policy'];
        if (ruleChanged) {
          ruleChanged = false;
          policies.apply({ ...change, settings: { ...policies.read(change).effective, limitFiles: 13 } });
        }
        return policies.apply(change);
      }
      case 'subjectRules':
        return defaults;
      case 'subjectPolicy': {
        const policy = input as DriveRequest['subjectPolicy'];
        const current = policy.subjectId ? (override ?? defaults) : defaults;
        if (policy.expectedRevision !== current.revision || policy.expectedDefaultRevision !== defaults.revision)
          throw new DriveError(409);
        if (policy.subjectType !== 'schema:VideoGame' || (policy.subjectId !== null && policy.subjectId !== gameId))
          throw new DriveError(400);
        if (!policy.settings) {
          if (!policy.subjectId) throw new DriveError(400);
          override = undefined;
        } else {
          const updated = { ...policy.settings, revision: String(++fresh) };
          if (policy.subjectId) override = updated;
          else defaults = updated;
        }
        return { done: true };
      }
      case 'resources': {
        if (read.scope && !grants.includes('admin')) throw new DriveError(403);
        const owner = usage(read, subjectCapacity(defaults, override), policies);
        const row = owner.items.find((row) => row.category === read.category)!;
        if (owner.subject)
          return {
            items: owner.subject.purposes.flatMap(
              ({ purpose, files, usedBytes, reservedBytes, reservedFiles }, index) => {
                const image = purpose === 'cover' || purpose === 'screenshot';
                if (image !== (read.category === 'wiki')) return [];
                return [
                  {
                    ...row,
                    resourceId: id(420 + index),
                    purpose,
                    files,
                    usedBytes,
                    chargedBytes: usedBytes,
                    physicalBytes: Math.floor(usedBytes * 1.2),
                    reservedBytes,
                    reservedFiles,
                    ruleRevision: '0',
                    name: null,
                  },
                ];
              },
            ),
            next: null,
          };
        const owned = !read.scope && nodes.find((node) => node.category === read.category);
        return {
          items:
            row.files || row.reservedFiles
              ? [
                  {
                    ...row,
                    resourceId: owned ? owned.id : id(411),
                    purpose: null,
                    ruleRevision: '3',
                    name: owned ? owned.name : null,
                  },
                ]
              : [],
          next: null,
        };
      }
      case 'traffic':
        return { items: [{ category: 'book', operation: 'upload', requests: 7, bytes: 7020531 }] };
      case 'links':
        if (read.queue === 'received' && !read.cursor) return { items: [], next: 'after-withdrawn-offers' };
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
  ruleChanged = false,
}: {
  path?: string;
  grants?: readonly DriveAction[];
  guest?: boolean;
  interrupted?: boolean;
  ruleChanged?: boolean;
}) {
  const call = useMemo(() => fixture(grants, interrupted, ruleChanged), [grants, interrupted, ruleChanged]);
  return (
    <DriveTransportContext value={call}>
      <PageStory
        path={path}
        visitor={guest ? 'Signed Out' : 'Signed In'}
        accountId={guest ? undefined : account}
        {...(path.startsWith('/drive?view=storage') ? { prepareFixture: prepareDriveSubjects } : {})}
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
export const Storage: Story = {
  parameters: { admitted: [...defaultStoryAdmissions, 'search'] },
  render: () => <Entry path="/drive?view=storage" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.drive_owner_help(), {}, { timeout: 15000 });
  },
};
export const AdminPolicy: Story = {
  ...Storage,
  render: () => <Entry grants={DRIVE_ACTIONS} path="/drive?view=storage" />,
};
export const ChangedPolicy: Story = {
  ...Storage,
  render: () => <Entry grants={DRIVE_ACTIONS} path="/drive?view=storage" ruleChanged />,
};
export const SubjectPolicy: Story = {
  parameters: { admitted: [...defaultStoryAdmissions, 'search'] },
  render: () => <Entry grants={DRIVE_ACTIONS} path={'/drive?view=storage&subject=' + gameId} />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.drive_display_help(), {}, { timeout: 15000 });
    await within(canvasElement).findByText(gameSummary(gameId, getLocale()).label.value, {}, { timeout: 15000 });
  },
};
export const SubjectAllowance: Story = {
  ...SubjectPolicy,
  render: () => <Entry path={'/drive?view=storage&subject=' + gameId} />,
};
export const SubjectIneligible: Story = {
  parameters: { admitted: [...defaultStoryAdmissions, 'search'] },
  render: () => <Entry grants={DRIVE_ACTIONS} path={'/drive?view=storage&subject=' + gameStudio.id} />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.drive_display_none(), {}, { timeout: 15000 });
    await within(canvasElement).findByText(gameSummary(gameStudio.id, getLocale()).label.value, {}, { timeout: 15000 });
  },
};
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
    const label = [m.search_window_next(), m.library_window_number({ page: 2 }), m.drive_files()].join(' · ');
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
    const second = [m.search_window_next(), m.library_window_number({ page: 2 }), m.drive_files()].join(' · ');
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
