import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { letterReleases, visualNovel } from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { visualNovelZoneIds } from '../../../kernel/fake/zone-candidates/visual-novel';

const meta = {
  title: 'Zones/Source Previews/Visual Novels',
  id: 'zones-candidates-visual-novels',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The starter lists games in the visual novel genre and separately lists their releases. The preview uses fictional records from the Game reader.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function routePath(zoneId: string, route = ''): string {
  return `/zones/${zoneId}${route ? `/${route}` : ''}`;
}

function title(item: typeof visualNovel) {
  return pickText(item.labels, getLocale()).text;
}

async function readZone(zoneId: string, route = ''): Promise<Response> {
  return fetch(`${storyKernelOrigin}/v1/zones/${zoneId}:readPage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: { route } }),
  });
}

async function assertFailure(zoneId: string, status: number, error: string, retryAfter?: string): Promise<void> {
  const response = await readZone(zoneId);
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
  expect(response.headers.get('retry-after')).toBe(retryAfter ?? null);
}

export const AdmittedPreview = {
  name: 'Home',
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.preview)} previewNewTabs />,
} satisfies Story;

export const ReleaseReturn: Story = {
  render: AdmittedPreview.render,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    const workLink = () => view.findByRole('link', { name: title(visualNovel) });
    const work = await workLink();
    expect(work.getAttribute('href')).toContain(routePath(visualNovelZoneIds.preview, 'subjects/' + visualNovel.id));

    await followZoneMenu(canvasElement, m.subject_releases());
    const cartridge = await view.findByRole('link', { name: title(letterReleases[1]!) });
    expect(cartridge.getAttribute('href')).toContain(
      routePath(visualNovelZoneIds.preview, 'subjects/' + letterReleases[1]!.id),
    );
    const digital = await view.findByRole('link', { name: title(letterReleases[0]!) });
    expect(digital.getAttribute('href')).toContain(
      routePath(visualNovelZoneIds.preview, 'subjects/' + letterReleases[0]!.id),
    );
    await followZoneHome(canvasElement);
    expect(await workLink()).toBeVisible();
  },
};

export const OpenGame: Story = {
  render: AdmittedPreview.render,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('link', { name: title(visualNovel) }));
    await view.findByRole('heading', { name: title(visualNovel), level: 1 });
    await view.findByText('Playing The Ferryman’s Letters');
    expect(view.queryByText(m.subject_section_failed())).toBeNull();
  },
};

export const ReadyEmpty: Story = {
  name: 'Empty Home',
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.empty)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByText(m.search_no_results());
    expect(canvasElement.querySelector('[data-slot="next-page"]')).toBeNull();
  },
};

export const SparseHome: Story = {
  name: 'Sparse Home',
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.sparse)} />,
};

export const Releases = {
  name: 'Releases',
  render: () => (
    <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.preview, 'releases')} previewNewTabs />
  ),
} satisfies Story;

export const OpenRelease: Story = {
  render: Releases.render,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    const cartridge = title(letterReleases[1]!);
    await userEvent.click(await view.findByRole('link', { name: cartridge }));
    await view.findByRole('heading', { name: cartridge, level: 1 });
    const facts = canvasElement.querySelector<HTMLElement>('[data-slot="reference-facts"]');
    if (!facts) throw new Error('Missing game release facts');
    const link = await within(facts).findByRole('link', { name: title(visualNovel) });
    expect(link.getAttribute('href')).toContain(visualNovel.id);
    expect(view.queryByText(m.subject_section_failed())).toBeNull();
  },
};

export const ContinueReleases: Story = {
  name: 'Continue from an empty release window',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.sparse, 'releases')} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByText(m.public_read_sparse());
    const next = canvasElement.querySelector<HTMLAnchorElement>('[data-slot="next-page"]');
    if (!next) throw new Error('A sparse release window needs a continuation');
    expect(next.href).toContain('cursor=next_window');
    await userEvent.click(next);
    await view.findByRole('link', { name: title(letterReleases[1]!) });
  },
};

export const PlatformClosed: Story = {
  name: 'Platform Closed',
  tags: ['!dev'],
  parameters: {
    docs: { description: { story: 'The platform gate denies this candidate with platform_closed.' } },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.closed)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await assertFailure(visualNovelZoneIds.closed, 403, 'platform_closed');
  },
};

export const SemanticUnavailable: Story = {
  name: 'Source Unavailable',
  tags: ['!dev'],
  parameters: {
    docs: { description: { story: 'The semantic home read returns semantic_not_ready and Retry-After: 1.' } },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.unavailable)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await assertFailure(visualNovelZoneIds.unavailable, 503, 'semantic_not_ready', '1');
    const releases = await readZone(visualNovelZoneIds.unavailable, 'releases');
    expect(releases.status).toBe(503);
    expect(releases.headers.get('retry-after')).toBe('1');
  },
};

export const PrivateZone: Story = {
  name: 'Concealed Private Zone',
  tags: ['!dev'],
  parameters: {
    docs: {
      description: { story: 'Private visibility is concealed behind the same not-found response as a missing Zone.' },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.private)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await assertFailure(visualNovelZoneIds.private, 404, 'not_found');
  },
};

export const MissingZone: Story = {
  name: 'Missing Zone',
  tags: ['!dev'],
  parameters: {
    docs: {
      description: { story: 'A missing Zone is concealed with the same not-found response as private visibility.' },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.missing)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await assertFailure(visualNovelZoneIds.missing, 404, 'not_found');
  },
};
