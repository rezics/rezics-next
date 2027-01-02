import { useAdmittedPageTrail } from '../../../search/use-admitted-page-trail';
import { coverSrc } from '../../../media/cover-src';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { PageStory, type PageStoryContext } from '../../page';
import { getLocale } from '../../../paraglide/runtime.js';
import threadRecording from '../../../kernel/recorded/thread.json';
import realmRecording from '../../../kernel/recorded/realm.json';
import { m } from '../../../paraglide/messages.js';
import {
  OwnMediaInventoryWorkspace,
  OwnMediaTransportContext,
  type OwnMediaTransport,
} from '../../../media/own-inventory/page';
import { OWN_MEDIA_SOURCE } from '../../../media/own-inventory/inventory';
import type { OwnMediaRead } from '../../../media/own-inventory/actions';
import type { OwnMediaInventoryEntry, OwnMediaInventoryPage } from '../../../media/own-inventory/wire';

const meta = {
  title: 'Library/Private Data/My Uploaded Media',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const viewer = '01a1a3b1-b7d4-7736-9cd2-2200583c3cf5';
const thread = threadRecording.thread.id;
const mediaIds = [
  // Storybook serves the flying machine and lighthouse lens at their own webp-320 destinations.
  '0193c100-0005-7000-8000-000000000001',
  '0193d000-0000-7000-8000-000000002004',
  '01a1a3b1-b7d4-773a-bc22-2200fba1b4d3',
  '01a1a3b1-b7d4-773b-a186-22003cb5a32c',
  '01a1a3b1-b7d4-773c-9a26-2200b24b839c',
];

function entry(
  id: string,
  state: OwnMediaInventoryEntry['state'],
  options: { withheld?: boolean; longType?: boolean } = {},
): OwnMediaInventoryEntry {
  const readable = state === 'available' && !options.withheld;
  return {
    id,
    purpose: 'post-image',
    state,
    declaredMediaType: options.longType ? 'image/vnd.example.very-long-declared-media-kind' : 'image/png',
    actualMediaType: null,
    declaredByteCount: 14832,
    actualByteCount: state === 'uploaded' || state === 'available' ? 14832 : null,
    createdAt: '2026-10-01T00:00:00.000Z',
    claimedAt: state === 'available' ? '2026-10-02T12:30:00.000Z' : null,
    collectionPending: false,
    takenDown: false,
    container: options.withheld ? null : { id: thread, kind: 'thread' },
    actions: {
      read: readable
        ? { operationId: 'media.authorize_download', variants: ['original', 'webp-320'], recheckAtUse: true }
        : null,
      remove: state === 'erased' ? null : { operationId: 'media.delete' },
      resume:
        state === 'reserved' || state === 'uploaded'
          ? {
              operationId: 'media.read_reservation',
              mode: state === 'reserved' ? 'same-reservation' : 'processing',
              requiresOriginalFile: true,
            }
          : null,
      retry: state === 'rejected' ? { operationId: 'media.create', guidance: 'choose-new-file' } : null,
    },
  };
}

function page(entries: OwnMediaInventoryEntry[], nextCursor: string | null = null): OwnMediaInventoryPage {
  return { availability: 'available', entries, nextCursor };
}

function StoryRouter({
  inventory,
  onErase = async () => 'uncertain',
}: {
  inventory: OwnMediaRead;
  onErase?: (input: {
    data: import('../../../media/own-inventory/inventory').OwnMediaEraseIntent;
  }) => Promise<'acknowledged' | 'signed-out' | 'stale' | 'denied' | 'concealed' | 'uncertain'>;
}) {
  const [recovered, setRecovered] = useState(false);
  const router = useMemo(() => {
    const root = createRootRoute({ component: Outlet });
    const mediaRoute = createRoute({
      getParentRoute: () => root,
      path: '/library/media',
      validateSearch: (search: Record<string, unknown>) => search as { cursor?: string },
      component: () => {
        const search = useLocation().search;
        const cursor = typeof search.cursor === 'string' ? search.cursor : null;
        const current = cursor || recovered ? page([entry(mediaIds[2]!, 'available')]) : inventory.page;
        const trail = useAdmittedPageTrail(
          inventory.locale,
          cursor ?? undefined,
          current?.nextCursor ?? null,
          current ? 'ready' : 'reset',
        );
        return (
          <OwnMediaInventoryWorkspace
            trail={trail}
            state={recovered ? 'ready' : inventory.state}
            page={current}
            cursor={cursor ?? null}
            subject={inventory.subject}
            locale={inventory.locale}
            viewKey={cursor ?? 'storybook'}
            isCurrent={() => true}
            onRefresh={async () => setRecovered(true)}
            onErase={onErase}
          />
        );
      },
    });
    const threadRoute = createRoute({
      getParentRoute: () => root,
      path: '/threads/$id',
      component: () => <p className="p-8">Thread destination</p>,
    });
    const realmRoute = createRoute({
      getParentRoute: () => root,
      path: '/realms/$id',
      component: () => <p className="p-8">Realm destination</p>,
    });
    return createRouter({
      routeTree: root.addChildren([mediaRoute, threadRoute, realmRoute]),
      history: createMemoryHistory({ initialEntries: ['/library/media'] }),
    });
  }, [inventory.locale, recovered]);
  return <RouterProvider router={router} />;
}

function read(state: OwnMediaRead['state'], current: OwnMediaInventoryPage | null): OwnMediaRead {
  return {
    state,
    page: current,
    subject: viewer,
    cursor: null,
    locale: getLocale(),
    source: state === 'ready' ? OWN_MEDIA_SOURCE : null,
  };
}

function libraryFiles() {
  const kinds = ['post-image', 'post-image', 'avatar', 'realm-banner', 'cover', 'knowledge-image'] as const;
  return Array.from({ length: 20 }, (_, i): OwnMediaInventoryEntry => {
    const id = mediaIds[i] ?? '01a1a3b1-b7d4-773c-9a26-2200b24b' + (9000 + i);
    const file = entry(id, i === 4 ? 'uploaded' : i === 6 ? 'rejected' : 'available', { withheld: i === 8 });
    const purpose = kinds[i % kinds.length]!;
    const size = i < 2 ? 14832 : (i + 4) * 38713;
    const date = new Date(Date.UTC(2026, 10, 22, 10 - Math.floor(i / 2) * 14));
    return {
      ...file,
      purpose,
      container:
        purpose === 'avatar'
          ? { id: viewer, kind: 'account' }
          : purpose === 'realm-banner'
            ? { id: realmRecording.realm.realmId, kind: 'realm' }
            : purpose === 'post-image'
              ? file.container
              : null,
      declaredByteCount: size,
      actualByteCount: file.actualByteCount !== null ? size : null,
      createdAt: date.toISOString(),
      claimedAt: file.claimedAt && file.container ? new Date(date.getTime() + 60000).toISOString() : null,
    };
  });
}

function exampleInventory(): OwnMediaTransport {
  let files = libraryFiles();
  let earlier = [entry('01a1a3b1-b7d4-773c-9a26-2200b24b8989', 'available')];
  let failed = false;
  let removal: string | null = null;
  return {
    read: async ({ data }) => {
      const result = (state: OwnMediaRead['state'], current: OwnMediaInventoryPage | null) => ({
        ...read(state, current),
        cursor: data.cursor,
      });
      if (data.cursor === 'withheld') return result('ready', page([], 'earlier'));
      if (data.cursor === 'earlier') {
        if (!failed) {
          failed = true;
          return result('unavailable', null);
        }
        return result('ready', page(earlier, 'end'));
      }
      if (data.cursor === 'end') return result('ready', page([]));
      return result('ready', page(files, 'withheld'));
    },
    erase: async ({ data }) => {
      if (removal !== data.idempotencyKey) {
        removal = data.idempotencyKey;
        return 'uncertain';
      }
      earlier = earlier.filter((file) => file.id !== data.mediaId);
      files = files.filter((file) => file.id !== data.mediaId);
      return 'acknowledged';
    },
  };
}

let visit: PageStoryContext | undefined;
function captureVisit(context: PageStoryContext) {
  visit = context;
  return () => {
    if (visit === context) visit = undefined;
  };
}

function BrowseInventory() {
  const [transport] = useState(exampleInventory);
  return (
    <OwnMediaTransportContext.Provider value={transport}>
      <PageStory path="/library/media" visitor="Signed In" accountId={viewer} onReady={captureVisit} />
    </OwnMediaTransportContext.Provider>
  );
}

export const BrowseUploads: Story = {
  render: () => <BrowseInventory />,
  parameters: {
    docs: {
      description: {
        story:
          'The first two uploads belong to the same thread. Check each image in the removal confirmation. Keep the flying machine and find the lighthouse lens. Cancel to return to that upload.',
      },
    },
  },
};

export const CheckBeforeRemoval: Story = {
  ...BrowseUploads,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const uploads = within(await canvas.findByRole('list', { name: m.own_media_heading() }));
    const inspect = async (row: HTMLElement, id: string) => {
      const file = within(row);
      await userEvent.click(file.getByRole('button', { name: m.own_media_remove() }));
      await expect(row.querySelector('img')).toBeNull();
      await userEvent.click(file.getByRole('button', { name: m.own_media_preview_image() }));
      const image = await file.findByRole('img', { name: (name) => name.includes(shortenIdentifier(id)) });
      await expect(image).toHaveAttribute('src', coverSrc(id, 'webp', 320));
    };
    const first = uploads.getAllByRole('listitem')[0]!;
    await userEvent.click(within(first).getByRole('button'));
    await inspect(first, mediaIds[0]!);
    await userEvent.keyboard('{Escape}');
    const short = shortenIdentifier(mediaIds[1]!);
    const destination = await canvas.findByRole('link', { name: m.own_media_container_thread() + ' · ' + short });
    destination.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: threadRecording.thread.title });
    if (!visit) throw new Error('Media visit closed before returning from the thread');
    visit.router.history.back();
    const original = await canvas.findByRole('button', {
      name: (name) => name.includes(short) && name.includes(m.own_media_kind_post_image()),
    });
    await waitFor(() => expect(original).toHaveFocus());
    await expect(original).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('link', { name: m.own_media_open_original() })).toHaveAttribute(
      'href',
      '/media/' + mediaIds[1] + '/original',
    );
    const second = original.closest('li')!;
    await inspect(second, mediaIds[1]!);
    const file = within(second);
    await userEvent.click(file.getByRole('button', { name: m.own_media_cancel() }));
    await expect(file.getByRole('button', { name: m.own_media_remove() })).toHaveFocus();
    await expect(second.querySelector('img')).toBeNull();
  },
};

export const Empty: Story = {
  render: () => <StoryRouter inventory={read('ready', page([]))} />,
};

export const SparseContinuation: Story = {
  render: () => <StoryRouter inventory={read('ready', page([], 'opaque-next-cursor'))} />,
};

export const MixedLifecycle: Story = {
  render: () => (
    <StoryRouter
      inventory={read(
        'ready',
        page([
          entry(mediaIds[0]!, 'reserved'),
          { ...entry(mediaIds[1]!, 'uploaded'), purpose: 'knowledge-image', container: null },
          entry(mediaIds[2]!, 'available'),
          entry(mediaIds[3]!, 'rejected'),
          entry(mediaIds[4]!, 'erased'),
        ]),
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = await canvas.findAllByRole('listitem');
    const processing = within(rows[1]!);
    expect(processing.getByRole('button')).toHaveTextContent(m.rw_copies_knowledge_image());
    expect(processing.getByRole('button')).toHaveTextContent(m.own_media_state_uploaded());
    const ready = within(rows[2]!);
    const trigger = ready.getByRole('button');
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await expect(ready.getByRole('link', { name: m.own_media_open_original() })).toBeVisible();
    await userEvent.click(processing.getByRole('button'));
    expect(ready.queryByRole('link', { name: m.own_media_open_original() })).toBeNull();
    await expect(processing.queryByRole('link')).toBeNull();
    await expect(rows[1]).toHaveTextContent(m.editor_retry_upload());
    await expect(processing.queryByRole('button', { name: m.editor_retry_upload() })).toBeNull();
    await expect(
      processing.getByText(m.own_media_knowledge_reopen({ knowledge: m.rw_knowledge_notebooks() })),
    ).toBeVisible();
  },
};

export const WithheldAndLongText: Story = {
  globals: { locale: 'zh-Hant' },
  render: () => (
    <StoryRouter
      inventory={read('ready', page([entry(mediaIds[2]!, 'available', { withheld: true, longType: true })]))}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button'));
    expect(canvas.getByText(/image\/vnd\.example/)).toBeVisible();
    expect(canvas.queryByRole('link')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.own_media_remove() }));
    await expect(canvas.getByText(m.own_media_preview_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.own_media_preview_image() })).toBeNull();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const UnknownRemovalKeyboard: Story = {
  render: () => <StoryRouter inventory={read('ready', page([entry(mediaIds[2]!, 'available')]))} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ready = await canvas.findByRole('button', {
      name: (name) => name.includes(m.own_media_kind_post_image()) && name.includes(m.own_media_state_available()),
    });
    await expect(ready).not.toHaveTextContent(shortenIdentifier(mediaIds[2]!));
    await userEvent.tab();
    await expect(ready).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(canvas.getByRole('button', { name: m.own_media_remove() }));
    await userEvent.click(canvas.getByRole('button', { name: m.own_media_confirm_remove() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.own_media_removal_uncertain());
    await expect(canvas.getByRole('button', { name: m.own_media_retry_removal() })).toBeVisible();
  },
};

export const SessionPreparing: Story = {
  render: () => <StoryRouter inventory={read('preparing', null)} />,
};

export const DependencyFailure: Story = {
  render: () => <StoryRouter inventory={read('unavailable', null)} />,
};

export const UnresolvedRemoval: Story = {
  render: () => (
    <StoryRouter inventory={read('ready', page([entry(mediaIds[0]!, 'available'), entry(mediaIds[1]!, 'uploaded')]))} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: (name) => name.includes(shortenIdentifier(mediaIds[0]!)) && name.includes(m.own_media_state_available()),
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.own_media_remove() }));
    await userEvent.click(canvas.getByRole('button', { name: m.own_media_confirm_remove() }));
    await userEvent.click(
      canvas.getByRole('button', {
        name: (name) => name.includes(shortenIdentifier(mediaIds[1]!)) && name.includes(m.own_media_state_uploaded()),
      }),
    );
    await expect(canvas.getByRole('alert')).toHaveTextContent(shortenIdentifier(mediaIds[0]!));
    await expect(canvas.getByRole('button', { name: m.own_media_retry_removal() })).toBeEnabled();
  },
};
