import { visitedPageName } from '../stories/support/visited-page-name';
import { afterAll, expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fromPlainText } from '@rezics/document';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedOwnedBook } from './hosted-contract';
import type { ManuscriptView } from './manuscript-contract';

const dom = installPostReadingDom();
const { fireEvent, getByRole, waitFor } = await import('@testing-library/dom');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('../../tests/helpers/authoring-mount');
const { manuscriptNative } = await import('./manuscript-actions');
const { ManuscriptBookTools } = await import('./manuscript-workspace');
afterAll(() => dom.restore());

const id = (n: number) => '00000000-0000-8000-8000-' + String(n).padStart(12, '0');
const viewer = { accountId: id(1), authnEpoch: 8 };
const catalogueId = id(2);
const owner: HostedOwnedBook = {
  viewer,
  scope: { kind: 'all-homes', route: 0, crossHome: 'complete' },
  item: {
    catalogueId,
    threadId: null,
    title: 'Summer',
    documentRevisionId: id(3),
    visibility: 'draft',
    headRevisionId: id(4),
    publicationId: null,
    createdAt: '2026-09-01T00:00:00Z',
  },
};
const head: ManuscriptView = {
  catalogueId,
  documentId: id(5),
  revisionId: id(6),
  sha256: 'a'.repeat(64),
  headRevisionId: id(6),
  authorId: viewer.accountId,
  title: 'Rain',
  body: fromPlainText('A shower.', 'blocks'),
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [],
  visibility: 'draft',
};
const prior = {
  ...head,
  revisionId: id(7),
  sha256: 'b'.repeat(64),
  title: 'Forecast',
  body: fromPlainText('A cloud over the valley.', 'blocks'),
};
const item = ({ documentId, revisionId, sha256, title }: ManuscriptView) => ({
  catalogueId,
  documentId,
  revisionId,
  sha256,
  title,
  updatedAt: '2026-09-02T00:00:00Z',
});

test('recover an unplaced chapter on a sparse page, find an older passage and protect the working title', async () => {
  setAuthoringFixtureLocale('en');
  const client = new QueryClient();
  const session = { state: 'signed-in', subject: viewer.accountId, csrfToken: 'session-fixture' };
  client.setQueryData(['session'], session);
  const list = spyOn(manuscriptNative, 'listDocuments')
    .mockResolvedValueOnce({
      ok: true,
      value: { items: [], nextCursor: 'next' },
    })
    .mockResolvedValue({ ok: true, value: { items: [item(head)], nextCursor: null } });
  const versions = spyOn(manuscriptNative, 'listRevisions').mockResolvedValue({
    ok: true,
    value: { items: [item(prior)], nextCursor: null },
  });
  const read = spyOn(manuscriptNative, 'readDocument').mockImplementation(async (request) => ({
    ok: true,
    value: request.revisionId === prior.revisionId ? prior : head,
  }));
  const edit = spyOn(manuscriptNative, 'reviseDocument').mockRejectedValue(new Error('Unexpected save'));
  const screen = await mountAuthoringFixture(
    <ManuscriptBookTools
      owner={owner}
      source={historicalReaderSource(client)}
      csrfToken={session.csrfToken}
      locale="en"
    />,
  );
  const button = (name: string) => getByRole(screen.host, 'button', { name });
  try {
    expect(list).not.toHaveBeenCalled();
    await act(async () => button('Chapter drafts').click());
    await act(async () => getByRole(screen.host, 'button', { name: visitedPageName('next') }).click());
    expect(list.mock.calls.map(([data]) => data.cursor)).toEqual([null, 'next']);
    expect(read).not.toHaveBeenCalled();
    await act(async () => button('Preview').click());
    const listed = await waitFor(() => getByRole(screen.host, 'region', { name: 'Private draft preview' }));
    expect(listed.textContent).toContain('A shower.');
    expect(read.mock.calls[0]?.[0]).toMatchObject({
      expectedViewer: viewer,
      catalogueId,
      documentId: head.documentId,
      revisionId: head.revisionId,
    });
    await act(async () => button('Close preview').click());
    expect(listed.isConnected).toBe(false);
    await act(async () => button('Edit chapter “Rain”').click());
    const field = (await waitFor(() =>
      getByRole(screen.host, 'textbox', { name: 'Document title' }),
    )) as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Thunder');
      field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => button('Preview').click());
    const preview = getByRole(screen.host, 'region', { name: 'Private draft preview' });
    expect(preview.textContent).toContain('Thunder');
    expect(preview.textContent).toContain('A shower.');
    await act(async () => button('Write').click());
    expect(getByRole(screen.host, 'textbox', { name: 'Document title' })).toBe(field);
    await act(async () => button('Version history').click());
    await act(async () => button('Find in earlier versions').click());
    const query = getByRole(screen.host, 'searchbox', { name: 'Find in earlier versions' }) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(query, { target: { value: 'valley' } });
    });
    expect(read.mock.calls.map(([data]) => data.revisionId)).toEqual([head.revisionId, undefined]);
    await act(async () => {
      fireEvent.submit(query.form!);
    });
    const inspect = await waitFor(() => button('Inspect version'));
    const version = screen.host.ownerDocument.getElementById(inspect.getAttribute('aria-describedby')!);
    expect(version?.textContent).toContain(prior.title);
    expect(screen.host.textContent).not.toContain('A cloud over the valley.');
    await act(async () => inspect.click());
    await waitFor(() => expect(screen.host.textContent).toContain('A cloud over the valley.'));
    expect(field.value).toBe('Thunder');
    expect(read.mock.calls.map(([data]) => data.revisionId)).toEqual([
      head.revisionId,
      undefined,
      prior.revisionId,
      prior.revisionId,
    ]);
    expect(versions.mock.calls[0]?.[0]).toMatchObject({
      expectedViewer: viewer,
      documentId: head.documentId,
      catalogueId,
    });
    expect(edit).not.toHaveBeenCalled();
    await act(async () => button('Close history').click());
    expect(getByRole(screen.host, 'textbox', { name: 'Document title' })).toBe(field);
    await act(async () => button('Chapter drafts').click());
    await waitFor(() => getByRole(document.body, 'alertdialog'));
    await act(async () => getByRole(document.body, 'button', { name: 'Stay' }).click());
    expect(field.value).toBe('Thunder');
    await act(async () => {
      client.setQueryData(['session'], { ...session, csrfToken: 'replacement' });
    });
    expect(screen.host.textContent).not.toContain('A cloud over the valley.');
    expect(field.isConnected).toBe(false);
  } finally {
    await screen.close();
    client.clear();
    list.mockRestore();
    versions.mockRestore();
    read.mockRestore();
    edit.mockRestore();
  }
});

test('a chapter link verifies its exact pin beyond the replacement limit, independently of the sidebar', async () => {
  setAuthoringFixtureLocale('en');
  const { default: StudioVisit } = await import('./visit');
  const actions = await import('./hosted-actions');
  const { hostedBookNative } = actions;
  const location = await import('./hosted-draft-point-location');
  const client = new QueryClient();
  const csrfToken = 'session-fixture';
  client.setQueryData(['session'], { state: 'signed-in', subject: viewer.accountId, csrfToken });
  const occurrenceId = id(521);
  const revisionId = owner.item.headRevisionId;
  const read = spyOn(manuscriptNative, 'readDocument').mockResolvedValue({ ok: true, value: head });
  const whole = spyOn(hostedBookNative, 'read').mockRejectedValue(new Error('Too large for replacement'));
  const refresh = spyOn(hostedBookNative, 'readOwn').mockResolvedValue({ ok: true, value: owner });
  const pin = {
    occurrenceId,
    parentId: null,
    position: 520,
    availability: 'available',
    kind: 'chapter',
    target: { catalogueId, documentId: prior.documentId, revisionId: prior.revisionId, sha256: prior.sha256 },
    title: 'Same title',
  } as const;
  const point = spyOn(location, 'readDraftPointLocation').mockResolvedValue(pin);
  const reused = { occurrenceId: id(1001), number: 2, parts: ['Earlier'], target: pin.target, title: pin.title };
  const selected = { ...reused, occurrenceId, number: 521, parts: ['Later'] };
  const page = spyOn(actions, 'readHostedChapterWindow').mockImplementation(async ({ data: { query } }) => {
    const byNumber = 'fromChapter' in query;
    return {
      ok: true,
      value: {
        catalogueId,
        revisionId,
        chapterCount: 521,
        firstChapter: byNumber ? 2 : 502,
        lastChapter: byNumber ? 21 : 521,
        items: [byNumber ? reused : selected],
      },
    };
  });
  const open = (outlineRevision: string, manuscript: string) =>
    mountAuthoringFixture(
      <QueryClientProvider client={client}>
        <StudioVisit
          owner={owner}
          accountId={viewer.accountId}
          csrfToken={csrfToken}
          locale="en"
          search={{
            catalogueId,
            ownerAccount: viewer.accountId,
            ownerEpoch: String(viewer.authnEpoch),
            manuscript,
            chapter: occurrenceId,
            outlineRevision,
          }}
        />
      </QueryClientProvider>,
    );
  try {
    for (const [revision, document] of [
      [id(30), head.documentId],
      [revisionId, id(31)],
    ] as const) {
      const stale = await open(revision, document);
      try {
        await waitFor(() => expect(getByRole(stale.host, 'alert').textContent).toContain('outline changed'));
        expect(read).not.toHaveBeenCalled();
      } finally {
        await stale.close();
      }
    }
    const exact = await open(revisionId, head.documentId);
    try {
      await waitFor(() => getByRole(exact.host, 'button', { name: 'Review outline change' }));
      expect(point.mock.calls.at(-1)?.[0]?.data).toEqual({
        catalogueId,
        revisionId,
        occurrenceId,
        expectedViewer: viewer,
      });
      expect(read.mock.calls[0]?.[0]).toMatchObject({
        expectedViewer: viewer,
        catalogueId,
        documentId: head.documentId,
      });
      expect(exact.host.textContent).toContain('Pinned version: ' + prior.revisionId);
      expect(whole).not.toHaveBeenCalled();
      const search = await waitFor(() => getByRole(exact.host, 'searchbox'));
      expect(page.mock.calls[0]?.[0]?.data).toMatchObject({
        catalogueId,
        revisionId,
        expectedViewer: viewer,
        query: { around: occurrenceId },
      });
      const current = () => exact.host.querySelector('[data-chapter-row][aria-current="page"]');
      expect(current()?.textContent).toMatch(/521\s*Same title/);
      const readsBeforeSearch = read.mock.calls.length;
      search.focus();
      await act(async () => {
        fireEvent.change(search, { target: { value: '第 ２ 章' } });
      });
      const other = await waitFor(() => getByRole(exact.host, 'link', { name: /2\s*Same title/ }));
      expect(other.getAttribute('href')).toContain(reused.occurrenceId);
      expect(current()).toBeNull();
      expect(page.mock.calls.at(-1)?.[0]?.data.query).toEqual({ fromChapter: 2 });
      await act(async () => {
        fireEvent.keyDown(search, { key: 'Escape' });
      });
      expect(document.activeElement).toBe(search);
      expect(current()?.textContent).toMatch(/521\s*Same title/);
      expect(read).toHaveBeenCalledTimes(readsBeforeSearch);
    } finally {
      await exact.close();
    }
  } finally {
    point.mockRestore();
    refresh.mockRestore();
    whole.mockRestore();
    page.mockRestore();
    read.mockRestore();
    client.clear();
  }
});
