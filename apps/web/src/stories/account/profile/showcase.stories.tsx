import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { collectionStoryPaths } from '../../../kernel/fake/collection-stories';
import { conflictingSourcesFixture, paper, researchReports } from '../../../kernel/fake/knowledge-public-document';
import { seriesHref } from '../../../knowledge/series/address';
import { getLocale } from '../../../paraglide/runtime.js';
import recording from '../../../kernel/recorded/thread.json';
import { PageStory } from '../../page';
import { profilePage } from './fixtures';

const meta = {
  title: 'Account/Profile/Showcase',
  id: 'pages-account-showcase',
  parameters: { layout: 'fullscreen', admitted: ['collections'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const list = collectionStoryPaths.readerPublicMany;
const thread = recording.thread.id;
const home = { label: 'My journal', url: 'https://reader.example.org/' };
const choices = [
  { label: 'Start with these books', url: 'https://rezics.com/en/collections/' + list },
  { label: 'Read the discussion', url: 'https://rezics.com/en/threads/' + thread },
  home,
];

function showcase(mode: 'edit' | 'guest' | 'withdrawn' | 'interrupted' | 'empty' | 'notebook' | 'gap') {
  const release = conflictingSourcesFixture(mode === 'gap' ? 'withdrawn' : 'steady').prepare();
  let links = mode === 'empty' ? [] : mode === 'edit' ? [{ label: 'Website', url: 'https://example.test' }] : choices;
  const editing = mode === 'edit';
  if (mode === 'notebook' || mode === 'gap') {
    const locale = getLocale();
    const requests = [researchReports[0]!, paper, researchReports[1]!].map(
      ({ documentId, revisionId, publicationId, sha256 }) => ({
        documentId,
        revisionId,
        locale,
        citation: { publicationId, sha256 },
      }),
    );
    links = [home, { label: 'River readings', url: 'https://rezics.com' + seriesHref(locale, requests)! }];
  }
  let failed = false;
  const original = globalThis.fetch;
  const intercept = (async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = await request.clone().json();
      if (target?.account === 'reader' && !target.view) {
        const page = profilePage({
          accountOnly: true,
          empty: true,
          profile: {
            id: 'story-viewer',
            handle: 'reader',
            displayName: 'Avery Reader',
            links,
            bio: 'I collect thoughtful stories and share notes about what I read.',
            publicViews: { posts: true, reviews: true, collections: true, realms: false },
          },
        });
        return Response.json({ ...page, account: 'story-viewer', handle: 'reader' });
      }
    }
    if (request.method === 'GET' && (pathname === '/v1/threads/' + thread || pathname === '/v1/collections/' + list)) {
      if (request.headers.has('authorization')) return new Response(null, { status: 403 });
    }
    if (request.method === 'GET' && pathname === '/v1/threads/' + thread) {
      if (mode === 'withdrawn') return Response.json({ code: 'not_found' }, { status: 404 });
      if (mode === 'interrupted' && !failed) {
        failed = true;
        return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      }
    }
    if (editing && request.method === 'PATCH' && pathname === '/v1/accounts/story-viewer') {
      const patch = await request.clone().json();
      const response = await original(request);
      if (response.ok && Array.isArray(patch.links)) links = patch.links;
      return response;
    }
    return original(input, init);
  }) as typeof fetch;
  globalThis.fetch = intercept;
  return () => {
    release();
    if (globalThis.fetch === intercept) globalThis.fetch = original;
  };
}

export const Editor: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/settings?profile=normal#profile" prepareFixture={() => showcase('edit')} />
  ),
};
export const Guest: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('guest')} />,
};
export const Withdrawn: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('withdrawn')} />,
};
export const Interrupted: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('interrupted')} />,
};
export const Empty: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('empty')} />,
};

export const Notebook: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('notebook')} />,
};
export const NotebookGap: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('gap')} />,
};
