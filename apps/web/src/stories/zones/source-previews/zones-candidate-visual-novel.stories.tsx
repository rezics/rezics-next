import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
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
          'Development preview · deferred. This candidate has no adopted official-instance roster and makes no public dynamic-release claim. Fictional work names are authored preview copy.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function routePath(zoneId: string, route = ''): string {
  return `/zones/${zoneId}${route ? `/${route}` : ''}`;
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
  parameters: {
    docs: {
      description: {
        story:
          'The real Zone route is admitted for this development preview. Its TypeList uses no fixture reads; all visible work names are fictional copy, and the official-instance roster remains deferred.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.preview)} />,
} satisfies Story;

export const ReleaseReturn: Story = {
  render: AdmittedPreview.render,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('heading', { name: 'Visual novels', level: 1 });
    await view.findByText(/Paper Moon Archive/);

    await followZoneMenu(canvasElement, 'Releases');
    await view.findByRole('heading', { name: 'Releases', level: 1 });
    const releases = await readZone(visualNovelZoneIds.preview, 'releases');
    expect(releases.status).toBe(200);
    const releasePage = await releases.json();
    expect(releasePage).toHaveProperty('template', { scope: 'route', key: 'releases' });
    expect(releasePage).toHaveProperty('reads', {});

    await followZoneHome(canvasElement);
    await view.findByRole('heading', { name: 'Visual novels', level: 1 });
  },
};

export const ReadyEmpty: Story = {
  name: 'Empty Home',
  parameters: {
    docs: {
      description: {
        story: 'The home route is ready and empty. It does not imply a public roster or invented catalogue count.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.empty)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await within(canvasElement).findByText(/ready-empty preview shows no work rows/i);
    const response = await readZone(visualNovelZoneIds.empty);
    expect(response.status).toBe(200);
    const page = await response.json();
    expect(page).toHaveProperty('template', { scope: 'route', key: '' });
    expect(page).toHaveProperty('reads', {});
  },
};

export const SparseHome: Story = {
  name: 'Sparse Home',
  parameters: {
    docs: {
      description: {
        story:
          'A sparse authored preview with fictional copy. Its example is not a semantic result or a release claim.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.sparse)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await within(canvasElement).findByText(/Cartographer of Small Fires/);
    const response = await readZone(visualNovelZoneIds.sparse);
    expect(response.status).toBe(200);
    const page = await response.json();
    expect(page).toHaveProperty('template', { scope: 'route', key: '' });
    expect(page).toHaveProperty('reads', {});
  },
};

export const Releases: Story = {
  name: 'Releases Guide',
  parameters: {
    docs: {
      description: {
        story:
          'The configured releases route stays static and has no release read, publication dates, or producer roster.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={routePath(visualNovelZoneIds.preview, 'releases')} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await within(canvasElement).findByText(/no release feed, publication dates, or producer roster/i);
    const response = await readZone(visualNovelZoneIds.preview, 'releases');
    expect(response.status).toBe(200);
    const page = await response.json();
    expect(page).toHaveProperty('template', { scope: 'route', key: 'releases' });
    expect(page).toHaveProperty('reads', {});
    await within(canvasElement).findByRole('link', { name: /visual novels/i });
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
    expect(releases.status).toBe(200);
    expect(await releases.json()).toHaveProperty('reads', {});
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
