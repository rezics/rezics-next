import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { useCallback, useRef } from 'react';
import { expect, userEvent as interact, waitFor, within } from 'storybook/test';
import release from '../../../kernel/recorded/definitions-release.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { filterApplicationCopy } from '../../../search/filter-application-copy';
import { openingDiscoveryCopy } from '../../../search/original-opening-copy';
import { PageStory, type PageStoryContext, type PreparePageFixture } from '../../page';
import { openResourceDetails } from '../../support/resource-details';
import { hostedOpeningHref } from '../../../books/reader/address';
import { lanternBooks } from './book-namesakes';
import { openStoryCriteria, openStoryFilters, searchStoryResults, storyRemoval } from './search-results-story';

const independent = ['018f0000-0000-7000-8000-000000000031', '018f0000-0000-7000-8000-000000000032'];
const openings = independent.map((catalogueId, i) => ({
  catalogueId,
  revisionId: '018f0000-0000-7000-8000-00000000004' + i,
  title: 'The Lantern Ferry',
}));
const introductions = [
  'At midnight, a child rows a paper ferry under the city bridges.',
  'An engineer takes the last crossing to inspect a lighthouse with no keeper.',
];
const as_of = '2026-12-19T00:00:00Z';
const scheme = { id: '018f0000-0000-7000-8000-000000000011', label: 'Themes' };
const setting = { id: '018f0000-0000-7000-8000-000000000012', label: 'Settings' };
const namesakes = Array.from({ length: 9 }, (_, index) => ({
  id: '018f0000-0000-7000-8001-00000000000' + (index + 1),
  label: '猫',
  schemes: [index === 8 ? setting : scheme],
}));
const tags = [
  { id: '018f0000-0000-7000-8000-000000000021', label: 'Journeys', schemes: [scheme] },
  { id: '018f0000-0000-7000-8000-000000000022', label: 'Deserts', schemes: [scheme, setting] },
  { id: '018f0000-0000-7000-8000-000000000023', label: 'Friendship', schemes: [scheme] },
  ...namesakes,
];

/** A plain title finds two namesakes. Combined filters reach a terminal empty page. */
function prepareBooks(changeDuringPreview = false, preparing = false) {
  let pageWaiting = preparing;
  let detailWaiting = preparing;
  const release = prepareStoryServerRequests();
  let unlisted: string | undefined;
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    if (
      url.origin === location.origin &&
      url.pathname === '/api/search/suggestions' &&
      url.searchParams.has('digest')
    ) {
      const concept = tags.find(({ id }) => id === url.searchParams.get('concept'));
      if (concept?.id === namesakes[8]!.id && detailWaiting) {
        detailWaiting = false;
        return Response.json({ code: 'index_not_ready' }, { status: 503, headers: { 'retry-after': '1' } });
      }
      if (concept) return Response.json({ status: 'ready', ...concept });
      const query = url.searchParams.get('q')?.toLowerCase() ?? '';
      const match = url.searchParams.get('match');
      const paged = url.searchParams.has('page');
      const offset = url.searchParams.get('cursor') === 'more-cats' ? 8 : 0;
      if (offset && pageWaiting) {
        pageWaiting = false;
        return new Response(null, { status: 202 });
      }
      const matching = tags.filter(({ id, label }) => (match ? id === match : label.toLowerCase().includes(query)));
      const subjects = matching.slice(offset, offset + 8).map(({ id, label }) => ({
        id,
        type: 'skos:Concept',
        labels: { en: label },
        summary: null,
      }));
      const types = { 'skos:Concept': { en: 'Tag' } };
      return Response.json(
        paged || match
          ? { subjects, next: offset + 8 < matching.length ? 'more-cats' : null, types }
          : { subjects, as_of, types },
      );
    }
    if (url.origin === storyKernelOrigin) {
      if (url.pathname === '/v1/hostedCatalogues/openings' && request.method === 'GET') {
        const title = url.searchParams.get('title');
        if (title !== 'The Lantern Ferry' || request.headers.has('authorization'))
          return new Response(null, { status: 400 });
        const cursor = url.searchParams.get('cursor');
        if (cursor === 'later') return Response.json({ items: [], nextCursor: null });
        return Response.json({
          items: openings.filter((item) => item.catalogueId !== unlisted),
          nextCursor: 'later',
        });
      }
      const index = openings.findIndex(
        ({ catalogueId }) => url.pathname === `/v1/hostedCatalogues/${catalogueId}/opening`,
      );
      if (index >= 0) {
        if (request.method !== 'GET' || url.search || request.headers.has('authorization'))
          return new Response(null, { status: 400 });
        const item = openings[index]!;
        // One author withdraws only the listing. The other republishes under the same title.
        if (changeDuringPreview && index === 0) unlisted = item.catalogueId;
        const revisionId =
          changeDuringPreview && index === 1 ? '018f0000-0000-7000-8000-000000000099' : item.revisionId;
        const body = fromPlainText(introductions[index]!, 'blocks', () => revisionId);
        const bytes = new TextEncoder().encode(serializeDocument(body));
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        return Response.json({
          ...item,
          documentId: item.catalogueId,
          revisionId,
          body,
          sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
          licence: 'CC0-1.0',
          subjectIds: [],
        });
      }
      const item = [...tags, scheme, setting].find(({ id }) => url.pathname === '/v1/subjects/' + id);
      if (item)
        return Response.json({ subject: { id: item.id, labels: { en: item.label }, context: PAGE_GLOBAL_CONTEXT } });
      if (url.pathname === '/v1/subjects:search' && request.method === 'POST') {
        const body = await request.clone().json();
        if (body.text === 'The Lantern Ferry' && !body.representation) {
          return Response.json({
            subjects: lanternBooks.map(({ id, type, labels, facts }) => ({
              id,
              type,
              labels,
              facts,
              summary: {
                id,
                type,
                types: [type],
                creativeWork: true,
                label: { language: 'en', value: labels.en },
                cover: null,
              },
            })),
            next: null,
            as_of,
          });
        }
        if (body.representation === 'discovery-v1') {
          return Response.json({
            as_of,
            hits: [],
            next: null,
            kinds: { values: [], next: null },
            applicability: { type: 'all', statement: 'all' },
            ...(body.text === 'The Lantern Fery' &&
              body.emptyRecovery !== false && {
                emptyRecovery: {
                  status: 'ready',
                  actions: [{ kind: 'edit-query' }],
                  alternatives: [{ label: 'The Lantern Ferry', query: 'The Lantern Ferry' }],
                },
              }),
          });
        }
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

const meta = {
  title: 'Discover/Search/Book Criteria',
  parameters: {
    admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'],
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose Advanced filters in Search options. In Chinese, select 万字 or 萬字 and enter 80 and 120.5 for 800,000 to 1,205,000 characters. Try Journeys, Friendship and Deserts. Enter 猫 and choose Search all matches, then Next to find the ninth tag in Settings. Paste 018f0000-0000-7000-8001-000000000009 to reach it directly. Deserts has two schemes. Combined filters return a completed empty page so each constraint can be removed independently.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function NamesakeResults({ prepare = prepareBooks }: { prepare?: PreparePageFixture }) {
  return (
    <PageStory prepareSessionOnEntry path="/search?q=The+Lantern+Ferry&type=schema%3ABook" prepareFixture={prepare} />
  );
}

const misspelled = new URLSearchParams({
  q: 'The Lantern Fery',
  type: 'schema:Book',
  'f.schema:keywords': tags[0]!.id,
  'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90000 }),
});
export const NearbyTitle: Story = {
  globals: { visitor: 'guest' },
  render: () => <PageStory path={'/search?' + misspelled} prepareFixture={prepareBooks} />,
  play: async ({ canvasElement }) => {
    const results = within(await searchStoryResults(canvasElement));
    const correction = await results.findByRole('link', {
      name: m.search_empty_try_query({ query: 'The Lantern Ferry' }),
    });
    const corrected = new URL(correction.getAttribute('href')!, location.origin).searchParams;
    await expect(corrected.get('q')).toBe('The Lantern Ferry');
    await expect(corrected.get('type')).toBe('schema:Book');
    await expect(corrected.get('f.schema:keywords')).toBe(tags[0]!.id);
    await expect(JSON.parse(corrected.get('r.schema:wordCount')!)).toMatchObject({ gte: 90000, unit: '1' });
    await expect(results.getByRole('link', { name: m.search_empty_book_family() })).toBeVisible();
  },
};
export const Namesakes: Story = {
  globals: { visitor: 'guest' },
  render: () => <NamesakeResults />,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(await searchStoryResults(canvasElement));
    const options = await page.findByRole('button', { name: m.search_context_about() });
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(options);
    const panel = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_context_about() }),
    );
    const feed = await panel.findByText(m.feeds_search_save(), { selector: 'a' });
    await expect(feed).toBeVisible();
    const href = feed.getAttribute('href')!;
    const returnTo = new URL(href, location.origin).searchParams.get('return_to')!;
    const search = new URL(returnTo, location.origin);
    await expect(search.searchParams.get('q')).toBe('The Lantern Ferry');
    await expect(search.searchParams.get('type')).toBe('schema:Book');
    await expect(panel.getByRole('button', { name: m.search_edit_criteria() })).toBeVisible();
    await expect(panel.getByText(m.search_analysis())).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

async function openBookCriteria(canvasElement: HTMLElement) {
  const form = within(await openStoryFilters(canvasElement));
  // The first Book results can settle before the released fields and quick choices arrive.
  const advanced = await waitFor(
    () => {
      const minimum = form.queryByRole('textbox', { name: m.search_book_words() + ' · ' + m.search_book_min() });
      return minimum ? undefined : form.getByRole('button', { name: m.search_advanced_filters(), pressed: false });
    },
    { timeout: 5000 },
  );
  if (advanced) await interact.click(advanced);
}

const prepareNinthTag = () => prepareBooks(false, true);

export const NinthTag: Story = {
  render: () => <NamesakeResults prepare={prepareNinthTag} />,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await openBookCriteria(canvasElement);
    const minimum = await page.findByRole('textbox', { name: m.search_book_words() + ' · ' + m.search_book_min() });
    await userEvent.type(minimum, '250');
    const book = within(minimum.closest<HTMLElement>('[data-book-criteria]')!);
    const add = () => book.getByRole('button', { name: m.search_book_add_tag() });
    await userEvent.click(add());
    const input = await book.findByRole('textbox', { name: m.search_book_find_tag() });
    const sheet = input.closest('[data-slot="bottom-sheet-body"]');
    await expect(input).toHaveFocus();
    if (sheet) await expect(minimum).not.toBeVisible();
    await userEvent.type(input, '猫');
    const results = m.condition_concept_results();
    const quick = await book.findByRole('list', { name: results });
    const choices = within(quick).getAllByRole('button');
    await expect(choices).toHaveLength(8);
    await expect(input).toHaveFocus();
    if (sheet) {
      const first = choices[0]!.getBoundingClientRect();
      await expect(first.top).toBeGreaterThanOrEqual(sheet.getBoundingClientRect().top);
      await expect(first.bottom).toBeLessThanOrEqual(sheet.getBoundingClientRect().bottom);
    }
    await userEvent.click(book.getByRole('button', { name: m.condition_concept_browse() }));
    const nextPage = { name: [m.search_window_next(), m.library_window_number({ page: 2 }), results].join(' · ') };
    await book.findByRole('button', nextPage);
    await userEvent.click(book.getByRole('button', { name: /000008/ }));
    await waitFor(() =>
      expect(book.getByRole('combobox', { name: m.condition_concept_scheme() })).toHaveTextContent('Themes'),
    );
    await userEvent.click(book.getByRole('button', { name: m.search_book_back_to_tags() }));
    await expect(book.getByRole('button', { name: /000008.*Themes/ })).toHaveFocus();
    await expect(book.getByRole('textbox', { name: m.search_book_find_tag() })).toHaveValue('猫');
    await userEvent.click(book.getByRole('button', nextPage));
    await book.findByRole('button', { name: m.search_collection_check_stop() });
    const ninth = await book.findByRole('button', { name: /000009/ }, { timeout: 5000 });
    await expect(ninth.closest('ul')).toHaveFocus();
    await userEvent.click(ninth);
    await book.findByRole('button', { name: m.search_collection_check_stop() });
    const scheme = await book.findByRole('combobox', { name: m.condition_concept_scheme() });
    await waitFor(() => expect(scheme).toHaveFocus(), { timeout: 5000 });
    await userEvent.click(book.getByRole('button', { name: m.search_book_require() }));
    await expect(add()).toHaveFocus();
    await expect(minimum).toHaveValue('250');
    const required = () => book.getByRole('button', { name: /000009.*Settings/ });
    await expect(required()).toBeVisible();
    await userEvent.click(add());
    await userEvent.click(book.getByRole('button', { name: m.condition_concept_cancel() }));
    await expect(add()).toHaveFocus();
    await userEvent.click(add());
    await userEvent.type(book.getByRole('textbox', { name: m.search_book_find_tag() }), 'Journeys');
    await userEvent.click(await book.findByRole('button', { name: 'Journeys' }));
    await userEvent.click(book.getByRole('button', { name: m.search_book_cancel_tag() }));
    await expect(add()).toHaveFocus();
    await expect(required()).toBeVisible();
    await expect(minimum).toHaveValue('250');
  },
};

export const RevisitNinthTag: Story = {
  render: () => {
    const search = new URLSearchParams({
      q: 'The Lantern Ferry',
      type: 'schema:Book',
      'r.schema:wordCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '250' }),
      condition: JSON.stringify({
        statement: { property: 'schema:keywords', in: [namesakes[8]!.id], concept: { scheme: setting.id } },
      }),
    });
    return <PageStory prepareSessionOnEntry path={'/search?' + search} prepareFixture={prepareBooks} />;
  },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const title = m.search_book_tag_required({ tag: '猫 · Settings' });
    await page.findByRole('link', { name: (name) => name.includes(title) });
    await openBookCriteria(canvasElement);
    const chip = await page.findByRole('button', { name: m.refinement_remove({ value: title }) });
    const editor = chip.closest<HTMLElement>('[data-book-criteria]')!;
    const label = m.subject_details() + ' · ' + m.search_book_tags();
    const trigger = within(editor).getByRole('button', { name: label });
    await expect(editor).not.toHaveTextContent(namesakes[8]!.id);
    const details = await openResourceDetails(editor, label);
    const tag = within(await details.findByRole('region', { name: title }));
    await expect(tag.getByText(namesakes[8]!.id, { selector: 'code' })).toBeVisible();
    await expect(tag.getByText(setting.id, { selector: 'code' })).toBeVisible();
    await userEvent.click(details.getByRole('button', { name: m.post_sections_close() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(chip).toBeVisible();
    await expect(
      within(editor).getByRole('textbox', { name: m.search_book_words() + ' · ' + m.search_book_min() }),
    ).toHaveValue('250');
  },
};

export const OriginalOpenings: Story = {
  name: 'Original openings alongside same-title catalogue books',
  render: () => <NamesakeResults />,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(await searchStoryResults(canvasElement));
    const locale = getLocale();
    const copy = openingDiscoveryCopy[locale];
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('button', { name: m.search_context_about() }));
    await userEvent.click(await body.findByRole('button', { name: copy.find }));
    const dialog = within(await body.findByRole('dialog', { name: copy.find }));
    const links = await dialog.findAllByRole('link', { name: (name) => name.startsWith(copy.read) });
    await expect(links.map((link) => link.getAttribute('href'))).toEqual(
      independent.map((id) => hostedOpeningHref(id, locale)),
    );
    const previews = dialog.getAllByRole('button', { name: (name) => name.startsWith(copy.preview) });
    for (const [index, preview] of previews.entries()) {
      await userEvent.click(preview);
      await waitFor(() => expect(body.getByText(introductions[index]!)).toBeVisible());
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(preview).toHaveFocus());
    }
    await expect(links[0]!).toBeVisible();
    await expect(links[1]!).toBeVisible();
    const destination = (page: number) => ({
      name: (name: string) => name.endsWith([m.library_window_number({ page }), copy.find].join(' · ')),
    });
    await userEvent.click(dialog.getByRole('button', destination(2)));
    await expect(await dialog.findByText(copy.empty)).toBeVisible();
    await userEvent.click(dialog.getByRole('button', destination(1)));
    await expect(await dialog.findAllByRole('link', { name: (name) => name.startsWith(copy.read) })).toHaveLength(2);
  },
};

const changingOpenings = () => prepareBooks(true);

export const OriginalOpeningChanged: Story = {
  render: () => <NamesakeResults prepare={changingOpenings} />,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(await searchStoryResults(canvasElement));
    const copy = openingDiscoveryCopy[getLocale()];
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('button', { name: m.search_context_about() }));
    await userEvent.click(await body.findByRole('button', { name: copy.find }));
    const dialog = within(await body.findByRole('dialog', { name: copy.find }));
    const previews = await dialog.findAllByRole('button', { name: (name) => name.startsWith(copy.preview) });
    await expect(previews).toHaveLength(2);
    for (const preview of previews) {
      await userEvent.click(preview);
      await waitFor(() => expect(body.getByText(copy.previewFailed)).toBeVisible());
      for (const text of introductions)
        await expect(within(canvasElement.ownerDocument.body).queryByText(text)).toBeNull();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(preview).toHaveFocus());
    }
    await expect(dialog.getAllByRole('link', { name: (name) => name.startsWith(copy.read) })).toHaveLength(2);
  },
};

export const TitleAndTags: Story = {
  render: () => (
    <PageStory prepareSessionOnEntry path="/search?q=Prince&type=schema%3ABook" prepareFixture={prepareBooks} />
  ),
};

const visits = new WeakMap<HTMLDivElement, PageStoryContext>();
const selected = new URLSearchParams({
  q: 'Prince',
  type: 'schema:Book',
  language: 'en',
  filter: JSON.stringify({ saved: 'book/before-2000' }),
  'r.rezics:characterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '1000000' }),
  'r.rezics:chapterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '100' }),
  condition: JSON.stringify({
    and: [
      { statement: { property: 'schema:keywords', in: [tags[0]!.id], concept: { scheme: scheme.id } } },
      { not: { statement: { property: 'schema:keywords', in: [tags[1]!.id], concept: { scheme: setting.id } } } },
    ],
  }),
});

export const CharacterRange: Story = {
  render: () => {
    const search = new URLSearchParams({
      q: '渡口',
      type: 'schema:Book',
      'r.rezics:chapterCount': selected.get('r.rezics:chapterCount')!,
      condition: selected.get('condition')!,
    });
    return <PageStory prepareSessionOnEntry path={'/search?' + search} prepareFixture={prepareBooks} />;
  },
};

function EmptyVisit() {
  const host = useRef<HTMLDivElement>(null);
  const onReady = useCallback((visit: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    visits.set(element, visit);
    return () => {
      visits.delete(element);
    };
  }, []);
  return (
    <div ref={host} data-book-search-visit>
      <PageStory prepareSessionOnEntry prepareFixture={prepareBooks} path={'/search?' + selected} onReady={onReady} />
    </div>
  );
}

export const ReviewBeforeChangingExclusion: Story = {
  render: () => <EmptyVisit />,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await openStoryFilters(canvasElement);
    const { router } = visits.get(canvasElement.querySelector<HTMLDivElement>('[data-book-search-visit]')!)!;
    const original = router.state.location.publicHref;
    await userEvent.click(await page.findByRole('button', { name: m.search_book_add_tag() }));
    const input = await page.findByRole('textbox', { name: m.search_book_find_tag() });
    const sheet = input.closest('[data-slot="bottom-sheet-body"]');
    await userEvent.type(input, 'Deserts');
    const apply = filterApplicationCopy(getLocale()).apply;
    if (sheet) await expect(page.queryByRole('button', { name: apply })).toBeNull();
    else await expect(page.getByRole('button', { name: apply })).toBeEnabled();
    await userEvent.click(await page.findByRole('button', { name: 'Deserts' }));
    const scheme = await page.findByRole('combobox', { name: m.condition_concept_scheme() });
    await waitFor(() => expect(scheme).toBeEnabled());
    await expect(page.getByRole('button', { name: m.search_book_exclude() })).toBeDisabled();
    await userEvent.click(scheme);
    await userEvent.click(await page.findByRole('option', { name: 'Settings' }));
    const tag = 'Deserts';
    const group = page.getByRole('group', { name: m.search_book_tag_question({ tag }) });
    await expect(within(group).getByRole('button', { name: m.search_book_exclude(), pressed: true })).toBeEnabled();
    const review = m.search_book_finish_tag({ tag });
    if (sheet) await expect(page.queryByRole('button', { name: review })).toBeNull();
    else {
      await userEvent.click(page.getByRole('button', { name: review }));
      await expect(group).toHaveFocus();
    }
    await expect(router.state.location.publicHref).toBe(original);
    await userEvent.click(within(group).getByRole('button', { name: m.search_book_require() }));
    await userEvent.click(page.getByRole('button', { name: apply }));
    await waitFor(() => expect(router.state.location.publicHref).not.toBe(original));
    const result = new URL(router.state.location.publicHref, location.origin).searchParams;
    const [first, second] = JSON.parse(selected.get('condition')!).and;
    await expect(JSON.parse(result.get('condition')!)).toEqual({ and: [first, second.not] });
  },
};

export const RemoveOne: Story = {
  render: () => <EmptyVisit />,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.search_no_results() });
    const { router } = visits.get(canvasElement.querySelector<HTMLDivElement>('[data-book-search-visit]')!)!;
    const original = router.state.location.publicHref;
    const excluded = m.search_book_tag_excluded({ tag: 'Deserts · Settings' });
    const remove = await storyRemoval(canvasElement, (text) => text.includes(excluded));
    await userEvent.click(remove);
    if (remove.tagName === 'BUTTON')
      await userEvent.click(
        await within(canvasElement.ownerDocument.body).findByRole('button', {
          name: filterApplicationCopy(getLocale()).apply,
        }),
      );
    await waitFor(() => expect(router.state.location.publicHref).not.toBe(original));
    const remaining = new URL(router.state.location.publicHref, location.origin).searchParams;
    for (const key of ['q', 'type', 'language', 'filter', 'r.rezics:chapterCount', 'r.rezics:characterCount'])
      await expect(remaining.get(key)).toBe(selected.get(key));
    await expect(JSON.parse(remaining.get('condition')!)).toEqual(JSON.parse(selected.get('condition')!).and[0]);
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(original));
    await expect(await storyRemoval(canvasElement, (text) => text.includes(excluded))).toBeVisible();
  },
};

export const RemoveNamedFilter: Story = {
  render: () => <EmptyVisit />,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    const list = () => canvas.getByRole('list', { name: filterApplicationCopy(getLocale()).current });
    const id = 'book/before-2000';
    const name = release.release.filters[id].labels[getLocale()];
    await waitFor(() => expect(list()).toHaveTextContent(name));
    const { router } = visits.get(canvasElement.querySelector<HTMLDivElement>('[data-book-search-visit]')!)!;
    const original = router.state.location.publicHref;
    const reference = await storyRemoval(canvasElement, (text) => text.includes(id) && text.includes(name));
    await userEvent.click(reference);
    await waitFor(() => expect(router.state.location.publicHref).not.toBe(original));
    const remaining = new URL(router.state.location.publicHref, location.origin).searchParams;
    await expect(remaining.has('filter')).toBe(false);
    for (const key of ['q', 'type', 'language', 'r.rezics:chapterCount', 'r.rezics:characterCount'])
      await expect(remaining.get(key)).toBe(selected.get(key));
    await expect(JSON.parse(remaining.get('condition')!)).toEqual(JSON.parse(selected.get('condition')!));
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(original));
    await waitFor(() => expect(list()).toHaveTextContent(name));

    const scope = { collection: { id: '018f0000-0000-7000-8000-000000000031' } };
    const expression = { or: [{ saved: id }, { type: { in: ['bf:Instance'] } }] };
    const missing = 'book/retired';
    const scoped = new URLSearchParams({
      q: 'Prince',
      filter: JSON.stringify({ and: [scope, expression] }),
      condition: JSON.stringify({ saved: missing }),
    });
    await router.navigate({ href: `/${getLocale()}/search?${scoped}` });
    await waitFor(() => expect(list()).toHaveTextContent(missing));
    const group = await storyRemoval(canvasElement, (text) => text.includes(m.search_constraint_expression()));
    await expect(group).toHaveTextContent(m.condition_or());
    await expect(group).not.toHaveTextContent(name);
    const after = new URL(group.getAttribute('href')!, location.origin).searchParams;
    await expect(JSON.parse(after.get('filter')!)).toEqual(scope);
    await expect(after.get('condition')).toBe(scoped.get('condition'));
    if (group.closest('[role=dialog]')) {
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(group).not.toBeInTheDocument());
    }
    await openStoryCriteria(canvasElement);
    const details = canvasElement.ownerDocument.querySelectorAll('[data-search-constraint-details] code');
    await expect(Array.from(details, (element) => JSON.parse(element.textContent!))).toContainEqual({
      filter: expression,
    });
    await userEvent.keyboard('{Escape}');
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(original));
    await waitFor(() => expect(list()).toHaveTextContent(name));
  },
};
