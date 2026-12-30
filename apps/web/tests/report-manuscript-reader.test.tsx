import { expect, mock, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { BookChapterPage, BookSelection, HostedBookSource } from '../src/books/reader/source';
import type { ReportDraft } from '../src/report/draft';
import { installPostReadingDom } from './post-reading-dom';

const id = (n: number) => '00000000-0000-7000-8000-' + String(n).padStart(12, '0');
const publication = { id: id(1), structureRevisionId: id(2), releaseRevisionId: id(3) };
const body = { documentId: id(5), revisionId: id(6), sha256: 'a'.repeat(64) };
const selection = { occurrenceId: id(4), bodyLanguage: 'zh-Hant', body };
const anonymous = { state: 'signed-out', subject: null, csrfToken: null };
const signedIn = { state: 'signed-in', subject: 'reader', csrfToken: 'reader-csrf' };
const verification = { sitekey: 'test', scriptUrl: 'https://verification.invalid' };

async function waitFor<T>(find: () => T | null | undefined): Promise<T> {
  const deadline = performance.now() + 1500;
  for (;;) {
    const control = find();
    if (control) return control;
    if (performance.now() >= deadline) throw new Error('Missing chapter report control');
    await act(async () => new Promise<void>((done) => setTimeout(done, 10)));
  }
}

test('only the admitted online chapter can submit or recover its exact report under the original viewer', async () => {
  const dom = installPostReadingDom();
  const calls: { data: ReportDraft; headers: HeadersInit }[] = [];
  let uncertain = true;
  let proof = 0;
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => start);
  mock.module('cloudflare:workers', () => ({ env: {} }));
  mock.module('../src/report/actions', () => ({
    sendReport: async (command: (typeof calls)[number]) => {
      calls.push(command);
      if (uncertain) throw new Error('Delivery uncertain');
      return { ok: true, reportId: id(12) };
    },
  }));
  mock.module('../src/report/turnstile', () => ({
    Verification: ({ onToken }: { onToken: (token: string) => void }) => (
      <button type="button" onClick={() => onToken(`test-proof-${++proof}`)}>
        Verify
      </button>
    ),
  }));
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { HostedBookReader } = await import('../src/books/reader/hosted-book-reader');
  const { ChapterActions } = await import('../src/books/reader/reading-actions');
  const { parseCanonicalChapterHref } = await import('../src/books/reader/address');
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const { m } = await import('../src/paraglide/messages.js');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['session'], anonymous);
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  const mount = async (
    mode: 'anonymous' | 'session' | 'offline-public',
    selected: BookSelection = selection,
    denied = false,
    language = selected.bodyLanguage ?? null,
  ) => {
    const address = {
      kind: 'chapter' as const,
      publication,
      selection: selected,
      languagePreference: { language: 'fr', preferredLanguages: [] },
    };
    const page: BookChapterPage = {
      kind: 'chapter',
      address,
      language,
      direction: 'auto',
      publicationTitle: 'Book',
      title: 'Released chapter',
      currentStructureRevisionId: id(8),
      currentReleaseRevisionId: id(9),
      body: { document: fromPlainText('Disclosed text') },
      contents: { ...address, kind: 'contents', parentOccurrenceId: null, cursor: null },
      ancestors: [],
      previous: { state: 'end' },
      next: { state: 'end' },
    };
    const observation = { state: 'current' } as const;
    const source: HostedBookSource = {
      getSnapshot: () => observation,
      subscribe: () => () => {},
      read: async () => (denied ? { state: 'denied' } : { state: 'ready', page }),
    };
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <HostedBookReader
            address={address}
            source={source}
            readingIdentity={source}
            credentialMode={mode}
            locale="en"
            renderChapterActions={(current, isCurrent) => (
              <ChapterActions
                page={current}
                isCurrent={isCurrent}
                viewer={mode === 'session' ? { kind: 'session', subject: 'reader' } : { kind: 'anonymous' }}
                verification={verification}
                locale="en"
              />
            )}
          />
        </QueryClientProvider>,
      ),
    );
    if (!denied) await waitFor(() => host.querySelector('article'));
  };

  const control = (label: string, selector = 'button') =>
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (node) => node.getAttribute('aria-label') === label || node.textContent?.trim() === label,
    );
  const click = async (find: () => HTMLElement | undefined) => {
    const node = await waitFor(find);
    await act(async () => node.click());
  };
  const openTools = async () => {
    const tools = await waitFor(() => host.querySelector<HTMLDetailsElement>('[data-slot="chapter-tools"]'));
    if (!tools.open) await click(() => tools.querySelector('summary') ?? undefined);
  };
  const chapterAction = (label: string) => control(label, '[data-slot="reading-actions"] button');
  const expectNoChapterActions = () => {
    expect(host.querySelector('[data-slot="reading-actions"] :is(button, a)')).toBeNull();
  };
  const submit = async (checkNote = false) => {
    await openTools();
    if (checkNote) {
      const note = await waitFor(() => control(m.book_reader_chapter_note(), 'a'));
      const url = new URL(note.getAttribute('href')!, 'https://example.org');
      expect(url.pathname).toBe('/en/knowledge/new');
      expect([...url.searchParams.keys()]).toEqual(['chapter']);
      expect(parseCanonicalChapterHref(url.searchParams.get('chapter')!)).toMatchObject({
        release: publication.releaseRevisionId,
        selection,
      });
    }
    await click(() => chapterAction(m.report_chapter_title()));
    await click(() =>
      [...document.querySelectorAll<HTMLElement>('[role=radio]')].find(
        (radio) =>
          document.getElementById(radio.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() === m.report_spam(),
      ),
    );
    await click(() => control('Verify'));
    await click(() => control(m.report_submit()));
  };
  const retry = () => control(m.editorial_retry(), '[data-slot="report-recovery"] button');
  try {
    await mount('offline-public');
    expectNoChapterActions();
    await mount('anonymous', selection, true);
    expectNoChapterActions();
    await mount('anonymous', {
      ...selection,
      body: { postId: body.documentId, revisionId: body.revisionId, sha256: body.sha256 },
    });
    await openTools();
    await waitFor(() => chapterAction(m.report_copy()));
    expect(control(m.book_reader_chapter_note(), 'a')).toBeUndefined();
    expect(chapterAction(m.report_chapter_title())).toBeUndefined();
    expect(chapterAction(m.report_action())).toBeUndefined();
    await mount('anonymous', selection, false, 'fr');
    expectNoChapterActions();
    await mount('session');
    expectNoChapterActions();

    await mount('anonymous');
    await submit();
    await waitFor(retry);
    expect(calls[0]!.data).toMatchObject({
      target: { kind: 'manuscript', id: body.documentId },
      revisionId: body.revisionId,
      manuscript: {
        catalogueId: id(1),
        publicationId: id(3),
        occurrenceId: id(4),
        sha256: body.sha256,
        language: 'zh-Hant',
      },
      reason: 'spam',
      botToken: 'test-proof-1',
    });
    expect(new Headers(calls[0]!.headers).get('x-csrf-token')).toBe('');
    uncertain = false;
    expect(retry()?.hasAttribute('disabled')).toBe(true);
    await click(retry);
    expect(calls).toHaveLength(1);
    await click(() => control('Verify', '[data-slot="report-recovery"] button'));
    expect(calls).toHaveLength(1);
    await click(retry);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.data).toEqual({ ...calls[0]!.data, botToken: 'test-proof-2' });
    expect(new Headers(calls[1]!.headers).get('x-csrf-token')).toBe('');
    expect(retry()).toBeUndefined();
    expect(host.querySelector('a[href*="/moderation/reports/"]')).toBeNull();

    await act(async () => {
      client.setQueryData(['session'], signedIn);
    });
    expectNoChapterActions();
    await mount('session');
    const viewer = browserObservation(client).getSnapshot();
    if (viewer.state !== 'signed-in') throw new Error('Missing reader session');
    const exposure = viewerExposureQuery(viewer.observation);
    await act(async () => {
      await client.cancelQueries({ queryKey: exposure.queryKey });
      client.setQueryData(exposure.queryKey, {
        subject: viewer.observation.subject,
        admitted: [
          'knowledge_notebook.owned_list',
          'knowledge_notebook.outline',
          'knowledge_document.create',
          'knowledge_document.private_read',
        ],
      });
    });
    uncertain = true;
    await submit(true);
    await waitFor(retry);
    expect(new Headers(calls[2]!.headers).get('x-csrf-token')).toBe(signedIn.csrfToken);
    await mount('session', { ...selection, occurrenceId: id(13) });
    expect(retry()).toBeUndefined();
    await submit();
    await waitFor(retry);
    expect(calls[3]!.data.idempotencyKey).not.toBe(calls[2]!.data.idempotencyKey);
    expect(calls[3]!.data.manuscript?.occurrenceId).toBe(id(13));
    await act(async () => {
      client.setQueryData(['session'], anonymous);
    });
    expect(retry()).toBeUndefined();
    expectNoChapterActions();
    expect(calls).toHaveLength(4);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    mock.restore();
    await dom.restore();
  }
});
