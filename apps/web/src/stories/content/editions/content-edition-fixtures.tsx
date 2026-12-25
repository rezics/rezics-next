import { useMemo } from 'react';
import { documentVersion, normalizeDocument } from '@rezics/document';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type { EditionApi, EditionMetadata, EditionRevision } from '../../../content-editions/edition-api';
import {
  editionDocumentDigest,
  loadContentEdition,
  type ContentEditionState,
} from '../../../content-editions/edition-model';
import { ContentEditionReader } from '../../../content-editions/edition-view';
import type { DocumentImagePresentation } from '../../../threads/document-media';
import { AppShell } from '../../../shell/shell';
import { EditionRoute } from '../../../content-editions/edition-route';
import { deLocalizeUrl, localizeUrl } from '../../../paraglide/runtime.js';
import { setStoryRequestContext } from '../../../../.storybook/react-start';

export const editionId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
export const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
export const creatorId = '0192f3a0-6c1e-7b2a-9d4e-000000000090';
export const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
export const editionText =
  'On the last page of my copy there is a pencil mark beside a drawing of two low hills. I used to think it was a third hill.';
export const editionEnding = 'I left the pencil mark where it was.';
const passage = [
  editionText,
  'The line runs partway up the slope, stops, then starts again a little higher. When I was seven I put a fingertip on it every time my father reached the end. I wanted him to read that part again.',
  'Years later I bought another copy. The hills were still there. The little line was gone.',
];
const longPassage = [
  ...passage,
  'For a while I had the two books open on the kitchen table. The new one lay flat. The old one had to be held open with the salt cellar. I was supposed to be packing for a move.',
  'My sister came in carrying a roll of tape. She bent over the table and said, “Oh, I remember doing that.”',
  'She had been trying to draw a path over the hill.',
  'In her version of the story the little figure walked out of sight, took the long way round and came back on the other side. She wanted to know where to look for him when he did.',
  'I asked why she had stopped halfway.',
  '“The pencil broke.”',
  'There was a jar of pencils on the windowsill. For the first time in years we sat down to read together. She read the words and I turned the pages. The afternoon light moved across the table until the salt cellar cast a shadow the length of a finger.',
  'When we reached the drawing she held the book out to me. I could hear the removal van backing into the lane.',
  'There was room to finish the path. It would have taken a couple of seconds.',
  editionEnding,
];
export const editionImageAlt = 'Three connected panels lead from a draft to the highlighted fixed edition.';
export const editionImage: DocumentImagePresentation = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000070',
  containerId: '0192f3a0-6c1e-7b2a-9d4e-000000000071',
  digest: '723ef41a1bb70dc6b4fc06c67b20ecc48dc996c5ab5773f98735f57e725efdc6',
  width: 640,
  height: 320,
  variants: [
    { format: 'webp', width: 320, height: 160 },
    { format: 'webp', width: 640, height: 320 },
  ],
  placeholder: null,
  focalPoint: null,
  credit: {
    rightsHolder: 'Lina Park',
    via: { name: 'Paper Studio', url: 'https://example.org/illustrations/quiet-ending' },
    license: 'CC0-1.0',
    obligations: [],
  },
};
export type EditionExampleState =
  | 'published'
  | 'published-images'
  | 'missing-image'
  | 'longtext'
  | 'loading'
  | 'unavailable'
  | 'refused'
  | 'withdrawn'
  | 'version-mismatch';

/** Constructed exact native responses, never a recording or proof of buyer delivery. */
export async function editionFixture(state: EditionExampleState = 'published') {
  // Paragraph IDs participate in the canonical digest. Repeated reads of this revision must keep them.
  const lines = state === 'longtext' ? longPassage : passage;
  const illustrated = state === 'published-images' || state === 'missing-image';
  const body = normalizeDocument({
    version: documentVersion,
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        ...lines.map((text, index) => ({
          type: 'paragraph',
          attrs: { id: `edition-paragraph-${index + 1}` },
          content: [{ type: 'text', text }],
        })),
        ...(illustrated
          ? [{ type: 'image', attrs: { id: 'edition-illustration', src: editionImage.id, alt: editionImageAlt } }]
          : []),
      ],
    },
  });
  const metadata: EditionMetadata = {
    editionId,
    editionRevision: '1',
    state: state === 'withdrawn' ? 'withdrawn' : 'published',
    targetSubjectId: subjectId,
    creatorAccountId: creatorId,
    revisionId,
    sha256: await editionDocumentDigest(body),
    licence: 'CC-BY-SA-4.0',
  };
  const revision: EditionRevision = {
    editionId,
    revisionId: state === 'version-mismatch' ? creatorId : revisionId,
    sha256: metadata.sha256,
    licence: metadata.licence,
    body,
  };
  const calls: string[] = [];
  const read = async (path: string, authorization: string) => {
    if (authorization !== 'Bearer story-buyer') throw new Error('Example requires its explicit buyer fixture');
    calls.push(path);
    if (state === 'unavailable') return { state: 'unavailable', status: 503, reason: 'dependency' } as const;
    if (state === 'refused') return { state: 'refused', status: 403 } as const;
    if (path === `/v1/contentEditions/${editionId}`) return { state: 'available', value: metadata } as const;
    if (path === `/v1/contentEditions/${editionId}/revision`) return { state: 'available', value: revision } as const;
    throw new Error(`Unexpected edition example read: ${path}`);
  };
  const api: EditionApi = {
    async readMetadata(id, authorization) {
      const result = await read(`/v1/contentEditions/${id}`, authorization);
      if (result.state !== 'available') return result;
      // Each fixture endpoint returns only its assigned closed representation.
      if (!('editionRevision' in result.value)) throw new Error('Wrong fixture endpoint');
      return { state: 'available', value: result.value };
    },
    async readRevision(id, authorization) {
      const result = await read(`/v1/contentEditions/${id}/revision`, authorization);
      if (result.state !== 'available') return result;
      if (!('body' in result.value)) throw new Error('Wrong fixture endpoint');
      return { state: 'available', value: result.value };
    },
  };
  return { api, metadata, revision, calls };
}

async function readExample(state: EditionExampleState): Promise<ContentEditionState> {
  if (state === 'loading') return { state: 'loading' };
  const { api } = await editionFixture(state);
  return loadContentEdition(api, editionId, 'Bearer story-buyer', {
    subject: async (id) => ({ id, label: 'Reading the quiet ending' }),
    creator: async (id) => ({ id, name: 'Mina Chen' }),
    // Constructed independent media responses; omission makes no claim about why an image is unavailable.
    media: async () => ({
      kind: 'ready',
      images: new Map(state === 'published-images' ? [[editionImage.id, editionImage]] : []),
    }),
  });
}

/** Both presentations mount the served reader route with one isolated fixture loader and retry. */
export function ContentEditionExample({
  state = 'published',
  shell = false,
  recoverOnRetry = false,
}: {
  state?: EditionExampleState;
  shell?: boolean;
  /** Only the explicitly constructed recovery transition changes its source response after retry. */
  recoverOnRetry?: boolean;
}) {
  const url = localizeUrl(new URL(`/editions/${editionId}`, 'https://site.example'));
  const entry = url.pathname;
  setStoryRequestContext({ visitor: 'Signed In', url: entry });
  const { router, queryClient } = useMemo(() => {
    const queryClient = new QueryClient();
    const root = createRootRoute({
      component: () =>
        shell ? (
          <AppShell>
            <Outlet />
          </AppShell>
        ) : (
          <div className="p-4 sm:p-8">
            <Outlet />
          </div>
        ),
    });
    let reads = 0;
    const edition = createRoute({
      getParentRoute: () => root,
      path: '/editions/$id',
      staleTime: 0,
      gcTime: 0,
      pendingMs: 0,
      loader: () => readExample(reads++ > 0 && recoverOnRetry ? 'published' : state),
      pendingComponent: () => <ContentEditionReader editionId={editionId} page={{ state: 'loading' }} />,
      component: EditionRoute,
    });
    const router = createRouter({
      routeTree: root.addChildren([edition]),
      history: createMemoryHistory({ initialEntries: [entry] }),
      context: { queryClient, credentialMode: 'session' },
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
    return { router, queryClient };
  }, [entry, state, recoverOnRetry, shell]);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export const editionViewports = {
  phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
  desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
};
