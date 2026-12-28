import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { collectionStoryPaths } from '../../../kernel/fake/collection-stories';
import {
  conflictingSourcesFixture,
  correctedPaper,
  paper,
  researchReports,
} from '../../../kernel/fake/knowledge-public-document';
import { knowledgeExactHref } from '../../../knowledge/public-address';
import {
  knowledgeDocumentId,
  knowledgePublicationId,
  knowledgeRevisionId,
  knowledgeSourceSha256,
} from '../../content/knowledge/knowledge-document-fixtures';
import { seriesHref } from '../../../knowledge/series/address';
import { getLocale } from '../../../paraglide/runtime.js';
import recording from '../../../kernel/recorded/thread.json';
import { PageStory } from '../../page';
import { fieldSchool, id as school } from '../../zones/reader/field-school';
import { zoneRouteHref } from '../../../zones/visit';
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

type PublicationVisit = 'publication' | 'versions' | 'lost' | 'retry';

function publicationLinks(mode: PublicationVisit) {
  const note = (label: string, source: typeof paper) => ({
    label,
    url:
      'https://rezics.com' +
      knowledgeExactHref(getLocale(), source.documentId, source.revisionId, {
        publicationId: source.publicationId,
        sha256: source.sha256,
      }),
  });
  if (mode === 'versions') return [note('Flood study', paper), note('Flood study', correctedPaper), home];
  const choice = note('My field notes', {
    documentId: knowledgeDocumentId,
    revisionId: knowledgeRevisionId,
    publicationId: knowledgePublicationId,
    sha256: knowledgeSourceSha256,
  });
  return [choice, home];
}

type GuideVisit = 'guide' | 'removed' | 'unlisted' | 'retryGuide';
function showcase(
  mode:
    | 'edit'
    | 'guest'
    | 'withdrawn'
    | 'interrupted'
    | 'empty'
    | 'notebook'
    | 'gap'
    | 'reorder'
    | 'retired'
    | 'ambiguous'
    | PublicationVisit
    | GuideVisit,
) {
  const release = conflictingSourcesFixture(mode === 'gap' ? 'withdrawn' : 'steady').prepare();
  let links = mode === 'empty' ? [] : mode === 'edit' ? [{ label: 'Website', url: 'https://example.test' }] : choices;
  const editing = mode === 'edit';
  const guide = mode === 'guide' || mode === 'removed' || mode === 'unlisted' || mode === 'retryGuide';
  const closeGuide =
    guide || editing
      ? fieldSchool(
          mode === 'retryGuide' ? 'interrupted' : mode === 'removed' || mode === 'unlisted' ? mode : 'complete',
        )()
      : undefined;
  if (guide) {
    const pick = (route: string, focus?: string) => ({
      label: focus ? 'Bike pickup' : 'Ferry guide',
      url: 'https://rezics.com' + zoneRouteHref(getLocale(), school, route, undefined, undefined, focus),
    });
    const west = pick('west/return', 'landing');
    links = mode === 'guide' ? [pick('east/return', 'landing'), west, pick('west/return'), home] : [west, home];
  }
  if (mode === 'publication' || mode === 'versions' || mode === 'lost' || mode === 'retry')
    links = publicationLinks(mode);
  let reads = 0;
  let nextOrder: typeof links | undefined;
  if (mode === 'notebook' || mode === 'gap' || mode === 'reorder' || mode === 'ambiguous' || mode === 'retired') {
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
    if (mode === 'retired') nextOrder = [home];
    if (mode === 'reorder')
      nextOrder = [
        home,
        { label: 'River readings', url: 'https://rezics.com' + seriesHref(locale, requests.slice(1))! },
      ];
  }
  let failed = false;
  const original = globalThis.fetch;
  const intercept = (async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (
      request.method === 'GET' &&
      pathname === '/v1/accounts' &&
      new URL(request.url).searchParams.get('handle') === 'reader'
    ) {
      if (request.headers.has('authorization')) return new Response(null, { status: 403 });
      const published = mode === 'ambiguous' ? [...links, { ...home, label: 'River readings' }] : links;
      const response = Response.json({
        accounts: [
          {
            id: 'story-viewer',
            state: 'active',
            handle: 'reader',
            links: published,
            ...(mode === 'retired' ? { handle: 'newreader', movedTo: 'newreader' } : {}),
          },
        ],
      });
      if (nextOrder) links = nextOrder;
      return response;
    }
    if (request.method === 'GET' && pathname === '/v1/knowledge/documents/' + knowledgeDocumentId) {
      reads++;
      if (mode === 'lost' && reads > 2) return Response.json({ code: 'not_found' }, { status: 404 });
      if (mode === 'retry' && reads === 1) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }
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
    if (globalThis.fetch === intercept) globalThis.fetch = original;
    closeGuide?.();
    release();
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
export const NotebookRevised: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('reorder')} />,
};
export const NotebookAmbiguous: Story = {
  render: () => <PageStory visitor="Signed Out" path="/@reader" prepareFixture={() => showcase('ambiguous')} />,
};
export const NotebookRetired: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/knowledge/series?shelf=%40reader%2FRiver+readings"
      prepareFixture={() => showcase('retired')}
    />
  ),
};

function publicationVisit(mode: PublicationVisit): Story {
  return {
    render: () => (
      <PageStory
        visitor="Signed Out"
        credentialMode="anonymous"
        path="/@reader"
        prepareFixture={() => showcase(mode)}
      />
    ),
  };
}

export const OnePublication = publicationVisit('publication');
export const SameTitle = publicationVisit('versions');
export const WithdrawOnReturn = publicationVisit('lost');
export const RetryPublication = publicationVisit('retry');

function guideVisit(mode: GuideVisit): Story {
  return {
    render: () => (
      <PageStory
        visitor="Signed Out"
        credentialMode="anonymous"
        path="/@reader"
        prepareFixture={() => showcase(mode)}
      />
    ),
  };
}
export const GuideLinks = guideVisit('guide');
export const GuideSectionReplaced = guideVisit('removed');
export const GuideUnlisted = guideVisit('unlisted');
export const GuideRetry = guideVisit('retryGuide');
