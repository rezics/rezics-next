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
    if (cursor !== 'continued') return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    if (!failed) {
      failed = true;
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }
    return Response.json({ members: [second, outside], next: null });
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
  await expect(await canvas.findByRole('searchbox', { name: m.rw_collections_query() })).toBeVisible();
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

export const RecoverLaterMatch = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const { canvas, popup, heading, results } = await chooseWinter(canvasElement);
    await waitFor(() => expect(heading).toHaveFocus());
    await userEvent.click(results.getByRole('button', { name: m.library_selection_show_ids() }));
    await expect(results.getByText(m.rwappdetails_occurrence({ id: first.id }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await expect(heading).toHaveFocus();
    await expect(await results.findByText(m.rwappdetails_sparse())).toBeVisible();
    await expect(results.queryByText(m.collection_application_empty())).toBeNull();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await userEvent.click(await results.findByRole('button', { name: m.collection_discovery_retry() }));
    await expect(await results.findByText(second.note)).toBeVisible();
    const links = results.getAllByRole('link', { name: title });
    await expect(links).toHaveLength(2);
    for (const link of links) {
      await expect(link).toHaveAttribute('href', subjectHref({ id: book.subjectId, label: title }, getLocale()).href);
      await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
    }
    const locate = results.getByRole('button', { name: m.rwappdetails_find() });
    await expect(locate).toHaveAccessibleDescription(m.rwappdetails_occurrence({ id: second.id }));
    await expect(results.getByText(m.library_collection_return_missing_occurrence())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rwappdetails_back() })).toBeNull();
    locate.focus();
    await userEvent.keyboard('{Enter}');
    const row = canvasElement.querySelector<HTMLElement>(`[data-collection-member-id="${second.id}"]`)!;
    await expect(row).toHaveFocus();
    within(row).getByRole('button', { name: m.rwappdetails_back() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(locate).toHaveFocus();
    await userEvent.click(results.getByRole('button', { name: m.library_label_previous_page() }));
    await expect(await results.findByText(m.rwappdetails_sparse())).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await expect(await results.findByText(m.subject_connections_page_status({ page: 3 }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_collections_first_page() }));
    await expect(await results.findByText(m.rwappdetails_occurrence({ id: first.id }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.rwappdetails_filter() }));
    const picker = await popup.findByRole('combobox', { name: m.library_collection_find_subject() });
    await userEvent.clear(picker);
    await userEvent.type(picker, 'Wint');
    const replacement = await popup.findByRole('option', { name: /Winter.*2020/ });
    await expect(results.getByText(m.rwappdetails_occurrence({ id: first.id }))).toBeInTheDocument();
    await userEvent.click(replacement);
    await expect(await canvas.findByText(m.collection_application_empty())).toBeVisible();
    await expect(canvas.queryByText(m.rwappdetails_occurrence({ id: first.id }))).toBeNull();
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
