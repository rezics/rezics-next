import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { createStoryFetch } from '../../../../.storybook/cloudflare-workers';
import { createStoryRecordedKernelFetch } from '../../../kernel/fake';
import { setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import { PageStory, pagePaths, pageReady } from '../../page';
import recorded from '../../../kernel/recorded/library-collection.json';
import page from '../../../kernel/recorded/library-collection-members.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';

const book = page.members[0]!;
const title = book.subject.label.value;
const first = {
  id: book.id,
  target: book.target,
  subjectId: book.subjectId,
  note: 'Start with the reflection in the train window.',
  addedAt: book.addedAt,
};
const second = {
  ...first,
  id: '01a17a3b-6ea0-7370-82d5-f4ccb3199f5d',
  note: 'Reread alongside the translation. Compare the opening image of the train in both versions.',
};
const outside = { ...first, id: '01a17a3b-6ea0-7370-82d5-f4ccb3199f5e' };
const applied = {
  id: '01a17a3b-6bc3-764f-8727-7872d197bd95',
  title: 'Winter · 冬の旅と雪国の物語 — Stories from the northern railway',
  year: 2017,
};
const other = { ...applied, id: '01a17a3b-6bc3-764f-8727-7872d197bd96', year: 2020 };

// Keep the shell, owner admission, member reader and applied-member request on their ordinary paths.
function prepareApplications() {
  setCollectionStoryMode('private');
  const previous = globalThis.fetch;
  const recordedFetch = createStoryRecordedKernelFetch();
  const collection = '/v1/collections/' + recorded.collection.id;
  let failed = false;
  const bridge = createStoryFetch(previous, (async (input, init) => {
    const request = new Request(input, init);
    const { pathname, searchParams } = new URL(request.url);
    if (!request.headers.has('authorization') || request.method !== 'GET') return recordedFetch(request);
    const cursor = searchParams.get('cursor');
    if (pathname === collection + '/members') {
      const rows = cursor ? [outside, page.members[1]!] : [first, second];
      return Response.json({
        members: rows.map((row) => ({ subject: book.subject, ...row })),
        next: cursor ? null : 'later',
      });
    }
    if (pathname === collection + '/applications/' + other.id + '/members')
      return Response.json({ members: [], next: null });
    if (pathname !== collection + '/applications/' + applied.id + '/members') return recordedFetch(request);
    if (!cursor) {
      failed = false;
      return Response.json({ members: [first], next: 'sparse' });
    }
    if (cursor === 'sparse') return Response.json({ members: [], next: 'continued' });
    if (cursor === 'terminal') return Response.json({ members: [], next: null });
    if (cursor !== 'continued') return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    if (!failed) {
      failed = true;
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }
    return Response.json({ members: [second, outside], next: 'terminal' });
  }) as typeof fetch);
  const transport = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/search/suggestions') return bridge(input, init);
    const needle = url.searchParams.get('q')?.trim().toLowerCase();
    return Response.json({
      subjects: [applied, other]
        .filter((item) => needle && item.title.toLowerCase().includes(needle))
        .map((item) => ({
          id: item.id,
          type: 'schema:Book',
          labels: { en: item.title },
          facts: { 'schema:datePublished': [{ kind: 'time', year: item.year }] },
          summary: null,
        })),
      types: { 'schema:Book': { en: 'Book', 'zh-Hant': '書籍' } },
    });
  }) as typeof fetch;
  globalThis.fetch = transport;
  return () => {
    if (globalThis.fetch === transport) globalThis.fetch = previous;
    setCollectionStoryMode('many');
  };
}

function AppliedMembers({ layout }: { layout: 'list' | 'grid' }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-collection'] + (layout === 'grid' ? '?layout=grid' : '')}
      prepareFixture={prepareApplications}
    />
  );
}

const meta = {
  title: 'Library/Collections/Applied subject results',
  id: 'patterns-library-collection-applications',
  component: AppliedMembers,
  args: { layout: 'list' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Recorded Collection and book with illustrative repeated occurrences, equal-title applied Subjects and a recoverable failure between result pages.',
      },
    },
  },
} satisfies Meta<typeof AppliedMembers>;
export default meta;
type Story = StoryObj<typeof meta>;

async function chooseWinter(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const popup = within(canvasElement.ownerDocument.body);
  await pageReady({ canvasElement });
  await userEvent.click(await canvas.findByRole('button', { name: m.collection_application_filter() }));
  const picker = await popup.findByRole('combobox', { name: m.library_collection_find_subject() });
  await userEvent.type(picker, 'Win');
  await userEvent.click(await popup.findByRole('option', { name: /Winter.*2017/ }));
  const name = m.rwappdetails_matches({ title: applied.title });
  const heading = await canvas.findByRole('heading', { name });
  const results = within(canvas.getByRole('region', { name }));
  await expect(await results.findByText(first.note)).toBeVisible();
  return { canvas, popup, heading, results };
}

export const ContinuedMatches = {
  name: 'Find a matching entry',
  play: async ({ canvasElement }) => {
    await chooseWinter(canvasElement);
  },
} satisfies Story;

function matchPage(page: number) {
  return { name: (name: string) => name.includes(m.library_window_number({ page })) };
}

export const IndependentPages = {
  name: 'Matches on page two, collection on page one',
  play: async ({ canvasElement }) => {
    const { canvas, results, heading } = await chooseWinter(canvasElement);
    await waitFor(() => expect(heading).toHaveFocus());
    const collectionNext = () =>
      canvas.getByRole('link', {
        name: m.collection_member_pages() + ' · ' + m.subject_connections_page_status({ page: 2 }),
      });
    const address = collectionNext().getAttribute('href')!;
    await expect(address).toContain('cursor=later');
    results.getByRole('button', matchPage(2)).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await results.findByText(m.collection_application_page({ page: 2 }))).toBeVisible();
    await expect(heading).toHaveFocus();
    await expect(results.getByRole('button', matchPage(3))).toBeEnabled();
    await expect(collectionNext()).toHaveAttribute('href', address);
    await expect(canvasElement.querySelector('[data-collection-pager] [aria-current="page"]')).toHaveAccessibleName(
      m.collection_member_pages() + ' · ' + m.subject_connections_page_status({ page: 1 }),
    );
  },
} satisfies Story;

export const RecoverLaterMatch = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const { canvas, popup, heading, results } = await chooseWinter(canvasElement);
    await waitFor(() => expect(heading).toHaveFocus());
    await expect(results.getByText(first.note)).toBeVisible();
    await userEvent.click(results.getByRole('button', matchPage(2)));
    await expect(heading).toHaveFocus();
    await expect(await results.findByText(m.rwappdetails_sparse())).toBeVisible();
    await expect(results.queryByText(m.collection_application_empty())).toBeNull();
    await userEvent.click(results.getByRole('button', matchPage(3)));
    await expect(await results.findByRole('alert')).toHaveTextContent(
      m.collection_application_page_failed({ page: 3 }),
    );
    const retry = results.getByRole('button', { name: m.collection_application_retry({ page: 3 }) });
    await expect(retry).toHaveAccessibleDescription(expect.stringContaining(applied.title));
    await userEvent.click(retry);
    await expect(await results.findByText(second.note)).toBeVisible();
    const links = results.getAllByRole('link', { name: title });
    await expect(links).toHaveLength(2);
    for (const link of links) {
      await expect(link).toHaveAttribute('href', subjectHref({ id: book.subjectId, label: title }, getLocale()).href);
      await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
    }
    const locate = results.getByRole('button', { name: m.rwappdetails_find() });
    await expect(locate).toHaveAccessibleDescription(expect.stringContaining(second.note));
    await expect(results.getByText(m.library_collection_return_missing_occurrence())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rwappdetails_back() })).toBeNull();
    locate.focus();
    await userEvent.keyboard('{Enter}');
    const row = canvasElement.querySelector<HTMLElement>(`[data-collection-member-id="${second.id}"]`)!;
    await expect(row).toHaveFocus();
    within(row).getByRole('button', { name: m.rwappdetails_back() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(locate).toHaveFocus();
    await userEvent.click(results.getByRole('button', matchPage(4)));
    await expect(await results.findByText(m.collection_application_page({ page: 4 }))).toBeVisible();
    await expect(results.getByText(m.rwappdetails_sparse())).toBeVisible();
    await expect(results.queryByRole('button', matchPage(5))).toBeNull();
    await expect(heading).toHaveFocus();
    await userEvent.click(results.getByRole('button', matchPage(3)));
    await expect(await results.findByText(m.collection_application_page({ page: 3 }))).toBeVisible();
    await expect(results.getByText(second.note)).toBeVisible();
    await userEvent.click(results.getByRole('button', matchPage(1)));
    await expect(await results.findByText(m.collection_application_page({ page: 1 }))).toBeVisible();
    await expect(results.getByText(first.note)).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.rwappdetails_filter() }));
    const picker = await popup.findByRole('combobox', { name: m.library_collection_find_subject() });
    await userEvent.clear(picker);
    await userEvent.type(picker, 'Wint');
    const replacement = await popup.findByRole('option', { name: /Winter.*2020/ });
    await expect(results.getByText(first.note)).toBeInTheDocument();
    await userEvent.click(replacement);
    const replacementEmpty = await canvas.findByText(m.collection_application_empty());
    await expect(replacementEmpty).toBeVisible();
    await expect(heading).not.toBeInTheDocument();
    await expect(within(replacementEmpty.closest('section')!).queryByText(first.note)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.collection_application_filter() })).toHaveFocus());
  },
} satisfies Story;

export const Grid: Story = {
  args: { layout: 'grid' },
  play: async ({ canvasElement }) => {
    const { results } = await chooseWinter(canvasElement);
    await userEvent.click(await results.findByRole('button', { name: m.rwappdetails_find() }));
    const row = canvasElement.querySelector<HTMLElement>(`[data-collection-member-id="${first.id}"]`)!;
    await expect(row).toHaveFocus();
    await expect(within(row).getByRole('button', { name: m.rwappdetails_back() })).toBeVisible();
  },
};
