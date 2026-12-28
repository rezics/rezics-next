import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, startTransition, StrictMode, Suspense, type ReactElement } from 'react';
import { knowledgeMediaSource } from '@rezics/definitions/knowledge-media';
import { fromPlainText } from '@rezics/document';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';
import {
  knowledgeExactRequest,
  knowledgeLiveRequest,
  knowledgeOtherRevisionId,
  knowledgePublicationText,
  knowledgeReady,
  knowledgeReadyDocument,
  knowledgeTitle,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';
import type { KnowledgeDocumentVisit } from '../src/knowledge/route';
import type { KnowledgeReadRequest, KnowledgeReadState } from '../src/knowledge/public-read';
import { referenceCopy } from '../src/knowledge/reference-copy';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const dom = installPostReadingDom();
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
  await import('@tanstack/react-router');
const { KnowledgeDocumentCaller, knowledgeDocumentRequest, knowledgeDocumentSearch, openKnowledgeDocumentVisit } =
  await import('../src/knowledge/route');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { readerSessionSource } = await import('../src/reader/lifetime');
const { sessionQuery } = await import('../src/session/query');
const sessionState = await import('../src/session/state');
const mediaServer = await import('../src/knowledge/media-read');
const transferServer = await import('../src/knowledge/transfer-server');
const referenceServer = await import('../src/knowledge/reference-server');

afterAll(async () => {
  notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  await dom.restore();
  mock.restore();
});

function visitOf(request: KnowledgeReadRequest, page: KnowledgeReadState, sessionRevision = 0): KnowledgeDocumentVisit {
  return { request: { ...request }, sessionRevision, page };
}

async function mount(
  visit: KnowledgeDocumentVisit,
  request: KnowledgeReadRequest,
  {
    loading = false,
    seedSession = true,
    returnTo = null,
    publicExport = false,
  }: {
    loading?: boolean;
    seedSession?: boolean;
    returnTo?: string | null;
    publicExport?: boolean;
  } = {},
) {
  setLocale('en', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (seedSession) client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  if (publicExport)
    client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: ['knowledge_document.public_export'] });
  notifyManager.setScheduler((callback) => callback());
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  await router.load();
  const retries: KnowledgeReadRequest[] = [];
  const rechecks: KnowledgeReadRequest[] = [];
  const host = dom.window.document.createElement('main') as unknown as HTMLElement;
  dom.window.document.body.append(host);
  const root = createRoot(host);
  const render = (
    nextVisit: KnowledgeDocumentVisit,
    nextRequest: KnowledgeReadRequest,
    nextLoading = loading,
    sibling?: ReactElement,
  ) => (
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterContextProvider router={router}>
          <Suspense>
            <KnowledgeDocumentCaller
              visit={nextVisit}
              request={nextRequest}
              loading={nextLoading}
              returnTo={returnTo}
              onRecheck={async (target) => {
                rechecks.push(target);
              }}
              onRetry={() => {
                retries.push({ ...nextRequest });
              }}
            />
            {sibling}
          </Suspense>
        </RouterContextProvider>
      </QueryClientProvider>
    </StrictMode>
  );
  await act(async () => {
    root.render(render(visit, request, loading) as ReactElement);
  });
  return {
    client,
    host,
    retries,
    rechecks,
    async show(nextVisit: KnowledgeDocumentVisit, nextRequest = request, nextLoading = false) {
      await act(async () => {
        root.render(render(nextVisit, nextRequest, nextLoading) as ReactElement);
      });
    },
    async suspendNavigation(nextVisit: KnowledgeDocumentVisit, nextRequest: KnowledgeReadRequest) {
      const pending = new Promise<never>(() => {});
      let suspended = false;
      function PendingDestination(): never {
        suspended = true;
        throw pending;
      }
      await act(async () => {
        startTransition(() => root.render(render(nextVisit, nextRequest, false, <PendingDestination />)));
      });
      expect(suspended).toBe(true);
    },
    async click(name: string) {
      const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
      expect(button).toBeDefined();
      await act(async () => button!.click());
    },
    async dispose() {
      await act(async () => root.unmount());
      client.clear();
      host.remove();
    },
  };
}

test('only loaded document images contribute sources and withdrawal retires the credit with its image', async () => {
  const { documentId, revisionId, sourceSha256, publicationId } = knowledgeReadyDocument;
  const source = knowledgeMediaSource(knowledgeOtherRevisionId, {
    representation: 'public',
    documentId,
    revisionId,
    sourceSha256,
    publicationId,
  });
  const credit = {
    rightsHolder: 'Maritime Museum',
    via: { name: 'Harbour archive', url: 'https://archive.test/harbour' },
    license: 'CC0-1.0',
    obligations: [],
  };
  const media = spyOn(mediaServer, 'readKnowledgeMediaRequest').mockResolvedValue({
    state: 'ready',
    images: [
      {
        source,
        presentation: {
          id: knowledgeOtherRevisionId,
          containerId: documentId,
          digest: 'a'.repeat(64),
          width: 640,
          height: 480,
          variants: [{ format: 'webp', width: 640, height: 480 }],
          placeholder: null,
          focalPoint: null,
          credit,
        },
      },
    ],
  });
  const base = fromPlainText(knowledgePublicationText, 'blocks');
  const body = {
    ...base,
    doc: {
      ...base.doc,
      content: [
        ...base.doc.content,
        { type: 'image', attrs: { id: 'harbour', src: source, alt: 'Ferry at low tide' } },
      ],
    },
  };
  const visit = visitOf(knowledgeLiveRequest, { state: 'ready', document: { ...knowledgeReadyDocument, body } });
  const mounted = await mount(visit, knowledgeLiveRequest);
  try {
    const image = mounted.host.querySelector('[data-slot="knowledge-image"] img')!;
    expect(mounted.host.textContent).not.toContain(credit.rightsHolder);
    await act(async () => {
      image.dispatchEvent(new Event('load'));
    });
    expect(image.closest('figure')?.textContent).not.toContain(credit.rightsHolder);
    const link = mounted.host.querySelector(`a[href="${credit.via.url}"]`)!;
    expect(link.closest('section')?.textContent).toContain(credit.rightsHolder);
    expect(link.closest('section')?.textContent).toContain(credit.license);
    await mounted.show(visitOf(knowledgeLiveRequest, { state: 'denied', status: 403 }));
    expect(mounted.host.textContent).not.toContain(credit.rightsHolder);
    expect(link.isConnected).toBe(false);
  } finally {
    media.mockRestore();
    await mounted.dispose();
  }
});

test('sign-in to reuse a public document returns to the exact publication and keeps withdrawal unavailable', async () => {
  const subjectReturn = `/en/subjects/${knowledgeReadyDocument.subjectId}/selected-public-knowledge`;
  const mounted = await mount(visitOf(knowledgeLiveRequest, knowledgeReady), knowledgeLiveRequest, {
    returnTo: subjectReturn,
  });
  const signInLink = () =>
    Array.from(mounted.host.querySelectorAll('a[href^="/auth/sign-in?"]')).find(
      (link) => link.textContent === m.knowledge_transfer_copy(),
    );
  try {
    expect(signInLink()).toBeDefined();
    const signIn = new URL(signInLink()!.getAttribute('href')!, 'https://site.test');
    const returned = new URL(signIn.searchParams.get('return_to')!, 'https://site.test');
    expect(returned.pathname).toBe(`/en/knowledge/documents/${knowledgeReadyDocument.documentId}`);
    const search = knowledgeDocumentSearch(Object.fromEntries(returned.searchParams));
    expect(search.returnTo).toBe(subjectReturn);
    const request = knowledgeDocumentRequest(knowledgeReadyDocument.documentId, search.revisionId, 'en', search);
    expect(request).toEqual({
      ...knowledgeExactRequest,
      citation: { sha256: knowledgeReadyDocument.sourceSha256, publicationId: knowledgeReadyDocument.publicationId },
    });
    expect(Array.from(mounted.host.querySelectorAll('button'), (button) => button.textContent)).not.toContain(
      m.knowledge_transfer_copy(),
    );
    await mounted.show(visitOf(request!, { state: 'not-found', status: 404 }), request!);
    expect(mounted.host.textContent).toContain(m.knowledge_not_found());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    expect(signInLink()).toBeNull();
  } finally {
    await mounted.dispose();
  }
});

test('replacement retires the old public body and ignores a late former result', async () => {
  const first = visitOf(knowledgeLiveRequest, knowledgeReady);
  const mounted = await mount(first, knowledgeLiveRequest);
  try {
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
    const nextRequest = { ...knowledgeLiveRequest, documentId: knowledgeOtherRevisionId };
    await mounted.show(first, nextRequest);
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    expect(mounted.host.querySelector('[data-slot="document-body"]')).toBeNull();
    await mounted.click(m.knowledge_retry());
    expect(mounted.retries).toEqual([nextRequest]);
    first.page = {
      state: 'ready',
      document: { ...knowledgeReadyDocument, title: 'Late former title', body: knowledgeReadyDocument.body },
    };
    await mounted.show(first, nextRequest);
    expect(mounted.host.textContent).not.toContain('Late former title');
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
  } finally {
    await mounted.dispose();
  }
});

test('an abandoned navigation leaves the committed public document and its exact sign-in available', async () => {
  const first = visitOf(knowledgeLiveRequest, knowledgeReady);
  const next = { ...knowledgeLiveRequest, documentId: knowledgeOtherRevisionId };
  const mounted = await mount(first, knowledgeLiveRequest);
  const signInHref = () =>
    Array.from(mounted.host.querySelectorAll('a[href^="/auth/sign-in?"]'))
      .find((link) => link.textContent === m.knowledge_transfer_copy())
      ?.getAttribute('href');
  try {
    const originalHref = signInHref();
    expect(originalHref).toBeDefined();
    await mounted.suspendNavigation(visitOf(next, { state: 'preparing' }), next);
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
    await mounted.show(first, knowledgeLiveRequest);
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
    expect(signInHref()).toBe(originalHref);
  } finally {
    await mounted.dispose();
  }
});

test('a suspended publication replacement leaves the visible exact export available', async () => {
  const send = spyOn(transferServer, 'exportKnowledgePublicTransferRequest').mockResolvedValue({
    state: 'unavailable',
  });
  const first = visitOf(knowledgeLiveRequest, knowledgeReady);
  const next = visitOf(knowledgeLiveRequest, {
    state: 'ready',
    document: { ...knowledgeReadyDocument, publicationId: knowledgeOtherRevisionId },
  });
  const mounted = await mount(first, knowledgeLiveRequest, { publicExport: true });
  try {
    await mounted.suspendNavigation(next, knowledgeLiveRequest);
    await mounted.click(m.knowledge_transfer_export());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toEqual({
      data: {
        representation: 'public',
        documentId: knowledgeReadyDocument.documentId,
        revisionId: knowledgeReadyDocument.revisionId,
      },
    });
    await mounted.show(first, knowledgeLiveRequest);
    expect(mounted.host.textContent).toContain(m.knowledge_transfer_export());
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
  } finally {
    send.mockRestore();
    await mounted.dispose();
  }
});

test('keyboard inspection enters its result and Close returns to the exact citing row', async () => {
  const copy = referenceCopy('en');
  const inspect = spyOn(referenceServer, 'inspectKnowledgePublicReferenceRequest').mockResolvedValue({
    state: 'unavailable',
  });
  const target = {
    kind: 'revision' as const,
    documentId: knowledgeReadyDocument.documentId,
    revisionId: knowledgeOtherRevisionId,
    sha256: 'a'.repeat(64),
  };
  const page = visitOf(knowledgeLiveRequest, {
    state: 'ready',
    document: {
      ...knowledgeReadyDocument,
      references: [
        { id: 'first-citation', role: 'cites', target },
        { id: 'selected-citation', role: 'cites', target: { ...target, blockId: 'statement' } },
      ],
    },
  });
  const mounted = await mount(page, knowledgeLiveRequest);
  const button = (label: string, region = mounted.host) =>
    [...region.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
  try {
    const selected = mounted.host.querySelector<HTMLElement>('[data-reference-id="selected-citation"]')!;
    expect(mounted.host.querySelector('[data-reference-id="first-citation"]')?.textContent).toContain(copy.whole);
    expect(selected.textContent).toContain(copy.passage);
    const opener = button(copy.inspect, selected);
    await act(async () => {
      opener.focus();
      opener.click();
    });
    expect(inspect.mock.calls[0]?.[0]).toMatchObject({ data: { target: { blockId: 'statement' } } });
    const result = mounted.host.querySelector<HTMLElement>(`[aria-label="${copy.inspect}"]`)!;
    expect(document.activeElement === result).toBe(true);
    expect(mounted.rechecks).toEqual([]);

    const close = button(copy.close, result);
    await act(async () => {
      close.focus();
      close.click();
    });
    expect(result.isConnected).toBe(false);
    expect(document.activeElement === opener).toBe(true);
  } finally {
    inspect.mockRestore();
    await mounted.dispose();
  }
});

test('late source refusal cannot move another publication, and a current refusal pins the displayed live analysis', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const inspect = spyOn(referenceServer, 'inspectKnowledgePublicReferenceRequest')
    .mockImplementationOnce(async () => {
      await pending;
      return { state: 'not-found' as const };
    })
    .mockResolvedValue({ state: 'denied' });
  const target = {
    kind: 'revision' as const,
    documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000082',
    revisionId: knowledgeOtherRevisionId,
    sha256: 'a'.repeat(64),
    blockId: 'errata',
  };
  const analysis = {
    ...knowledgeReadyDocument,
    references: [
      { id: 'report', role: 'cites' as const, target },
      {
        id: 'correction',
        role: 'cites' as const,
        target: { ...target, revisionId: '0192f3a0-6c1e-7b2a-9d4e-100000000012' },
      },
    ],
  };
  const first = visitOf(knowledgeLiveRequest, { state: 'ready', document: analysis });
  const replacement = { ...analysis, publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000095' };
  const mounted = await mount(first, knowledgeLiveRequest);
  try {
    const details = [...mounted.host.querySelectorAll('[data-reference-id] p[id]')];
    expect(details).toHaveLength(2);
    expect(details[0]!.querySelector('bdi')!.textContent).not.toBe(details[1]!.querySelector('bdi')!.textContent);
    expect(inspect).not.toHaveBeenCalled();
    await mounted.click(m.knowledge_reference_inspect());
    await mounted.show(visitOf(knowledgeLiveRequest, { state: 'ready', document: replacement }));
    await act(async () => release());
    expect(mounted.rechecks).toEqual([]);
    expect(mounted.host.querySelector('[data-reference-inspection]')).toBeNull();

    await mounted.click(m.knowledge_reference_inspect());
    expect(mounted.rechecks).toEqual([
      {
        ...knowledgeExactRequest,
        citation: { sha256: replacement.sourceSha256, publicationId: replacement.publicationId },
      },
    ]);
    expect(mounted.host.innerHTML).not.toContain(target.documentId);
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    expect(mounted.retries).toEqual([]);
  } finally {
    release();
    inspect.mockRestore();
    await mounted.dispose();
  }
});

test('retry keeps its exact operands and a failed reading leaves no former public body', async () => {
  const opened = await openKnowledgeDocumentVisit(0, knowledgeExactRequest, async () => ({
    state: 'unavailable',
    status: 503,
  }));
  expect(opened.request).toEqual(knowledgeExactRequest);
  const unavailable = visitOf(knowledgeExactRequest, { state: 'unavailable', status: 503 });
  const mounted = await mount(unavailable, knowledgeExactRequest);
  try {
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    await mounted.click(m.knowledge_retry());
    expect(mounted.retries).toEqual([knowledgeExactRequest]);
    await mounted.show(unavailable, knowledgeExactRequest);
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    unavailable.page = knowledgeReady;
    await mounted.show(unavailable, knowledgeExactRequest);
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    expect(mounted.host.textContent).not.toContain(knowledgeTitle);
  } finally {
    await mounted.dispose();
  }
});

test('initial browser session discovery keeps an independently admitted public reading', async () => {
  const session = spyOn(sessionState, 'readSessionIdentity').mockResolvedValue({
    state: 'signed-out',
    csrfToken: null,
  });
  const mounted = await mount(visitOf(knowledgeLiveRequest, knowledgeReady), knowledgeLiveRequest, {
    seedSession: false,
  });
  try {
    await act(async () => {
      await mounted.client.ensureQueryData(sessionQuery);
    });
    expect(session).toHaveBeenCalledTimes(1);
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
    await act(async () => {
      await mounted.client.invalidateQueries({ queryKey: ['session'], refetchType: 'none' });
    });
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
  } finally {
    session.mockRestore();
    await mounted.dispose();
  }
});

test('credential replacement fences former content and permits fresh exact admission without reviving old data', async () => {
  const ready = visitOf(knowledgeExactRequest, knowledgeReady, 0);
  const mounted = await mount(ready, knowledgeExactRequest);
  try {
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
    await act(async () => {
      mounted.client.setQueryData(['session'], {
        state: 'signed-in',
        subject: knowledgeOtherRevisionId,
        csrfToken: 'rotated',
      });
    });
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    ready.page = knowledgeReady;
    await mounted.show(ready, knowledgeExactRequest);
    expect(mounted.host.textContent).not.toContain(knowledgePublicationText);
    await mounted.click(m.knowledge_retry());
    expect(mounted.retries).toEqual([knowledgeExactRequest]);
    const fresh = visitOf(knowledgeExactRequest, knowledgeReady, readerSessionSource(mounted.client).snapshot());
    await mounted.show(fresh, knowledgeExactRequest);
    expect(mounted.host.textContent).toContain(knowledgePublicationText);
  } finally {
    await mounted.dispose();
  }
});

test('copy pins the publication on Main and a new publication drops its feedback', async () => {
  const writes: string[] = [];
  const clipboard = {
    writeText: async (value: string) => {
      writes.push(value);
    },
  };
  setLocale('en', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  notifyManager.setScheduler((callback) => callback());
  const host = dom.window.document.createElement('main') as unknown as HTMLElement;
  dom.window.document.body.append(host);
  const root = createRoot(host);
  const { KnowledgeDocumentPage } = await import('../src/knowledge/page');
  const canonical = dom.window.document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = 'https://main.test/en/knowledge';
  dom.window.document.head.append(canonical);
  const show = (page: KnowledgeReadState) =>
    act(async () => {
      root.render(
        <StrictMode>
          <QueryClientProvider client={client}>
            <KnowledgeDocumentPage request={knowledgeLiveRequest} page={page} clipboard={clipboard} />
          </QueryClientProvider>
        </StrictMode>,
      );
    });
  try {
    await show(knowledgeReady);
    const button = [...host.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === m.knowledge_citation_copy(),
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
    const { documentId, revisionId, sourceSha256, publicationId } = knowledgeReadyDocument;
    expect(writes).toEqual([
      `https://main.test/en/knowledge/documents/${documentId}?revisionId=${revisionId}&sha256=${sourceSha256}&publicationId=${publicationId}`,
    ]);
    expect(host.textContent).toContain(m.knowledge_citation_copied());
    await show({
      state: 'ready',
      document: { ...knowledgeReadyDocument, publicationId: knowledgeOtherRevisionId },
    });
    expect(host.textContent).not.toContain(m.knowledge_citation_copied());
  } finally {
    canonical.remove();
    await act(async () => root.unmount());
    host.remove();
  }
});

test('a recovery callback captured before session replacement cannot drive the new reader', async () => {
  const visit = visitOf(knowledgeExactRequest, { state: 'unavailable', status: 503 });
  const mounted = await mount(visit, knowledgeExactRequest);
  try {
    const button = mounted.host.querySelector<HTMLButtonElement>('button')!;
    const key = Object.getOwnPropertyNames(button).find((key) => key.startsWith('__reactProps$'))!;
    const former = (button as unknown as Record<string, { onClick: () => void }>)[key]!.onClick;
    await act(async () =>
      mounted.client.setQueryData(['session'], {
        state: 'signed-in',
        subject: knowledgeOtherRevisionId,
        csrfToken: 'new-credential',
      }),
    );
    await act(async () => former());
    expect(mounted.retries).toEqual([]);
    expect(mounted.host.textContent).toContain(m.knowledge_unavailable());
    await mounted.click(m.knowledge_retry());
    expect(mounted.retries).toEqual([knowledgeExactRequest]);
  } finally {
    await mounted.dispose();
  }
});
