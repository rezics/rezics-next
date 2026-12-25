import { afterAll, expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { fromPlainText } from '@rezics/document';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedOwnedBook } from './hosted-contract';
import type { ManuscriptView } from './manuscript-contract';

const dom = installPostReadingDom();
const { getByRole, waitFor } = await import('@testing-library/dom');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('../../tests/helpers/authoring-mount');
const { manuscriptNative } = await import('./manuscript-actions');
const { ManuscriptBookTools, ManuscriptOutlineEditor } = await import('./manuscript-workspace');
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

test('recover an unplaced chapter on a sparse page, inspect an older version, and protect the working title', async () => {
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
    await act(async () => button('Next drafts').click());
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
    const inspect = button('Inspect version');
    const version = screen.host.ownerDocument.getElementById(inspect.getAttribute('aria-describedby')!);
    expect(version?.textContent).toContain(prior.title);
    expect(version?.textContent).toContain(prior.revisionId);
    await act(async () => inspect.click());
    await waitFor(() => expect(screen.host.textContent).toContain('A cloud over the valley.'));
    expect(field.value).toBe('Thunder');
    expect(read.mock.calls.map(([data]) => data.revisionId)).toEqual([head.revisionId, undefined, prior.revisionId]);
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

test('a chapter link binds the exact occurrence and refuses a newer outline before opening any text', async () => {
  setAuthoringFixtureLocale('en');
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: viewer.accountId, csrfToken: 'session-fixture' });
  const source = historicalReaderSource(client);
  const read = spyOn(manuscriptNative, 'readDocument').mockResolvedValue({ ok: true, value: head });
  const structure = {
    catalogueId,
    revision: owner.item.headRevisionId,
    canOrganize: true,
    limits: { maxDepth: 16, maxPlacements: 512 },
    placements: [head, prior].map((document, index) => ({
      occurrenceId: id(20 + index),
      parentOccurrenceId: null,
      title: 'Same title',
      target: { kind: 'chapter' as const, document },
    })),
  };
  const open = (revision: string) =>
    mountAuthoringFixture(
      <ManuscriptOutlineEditor
        owner={owner}
        structure={structure}
        current={() => true}
        occurrenceId={id(21)}
        revision={revision}
        bookHref="/studio"
        source={source}
        csrfToken="session-fixture"
        locale="en"
      />,
    );
  try {
    const stale = await open(id(30));
    try {
      expect(getByRole(stale.host, 'alert').textContent).toContain('outline changed');
      expect(read).not.toHaveBeenCalled();
    } finally {
      await stale.close();
    }
    const exact = await open(structure.revision);
    try {
      await waitFor(() => getByRole(exact.host, 'button', { name: 'Review outline change' }));
      expect(read.mock.calls[0]?.[0]).toMatchObject({ expectedViewer: viewer, catalogueId, documentId: head.documentId });
      expect(exact.host.textContent).toContain('Pinned version: ' + prior.revisionId);
    } finally {
      await exact.close();
    }
  } finally {
    read.mockRestore();
    client.clear();
  }
});
