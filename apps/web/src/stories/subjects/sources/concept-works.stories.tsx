import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { workTagReturnHref } from '../../../features/pages/subject-visit-navigation';
import definitions from '../../../kernel/recorded/definitions-release.json';
import prince from '../../../kernel/recorded/subject.json';
import { storySubjects } from '../../../kernel/story-subjects';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const source = '00000000-0000-4000-8000-000000000101';
const scheme = '00000000-0000-4000-8000-000000000141';
const role = 'schema:genre';
const settings = { id: '018f0000-0000-7000-8000-000000000012', label: 'Settings' };
const themes = { id: '018f0000-0000-7000-8000-000000000011', label: 'Themes' };
const geography = { id: '018f0000-0000-7000-8000-000000000014', label: 'Geography' };
const deserts = { id: '018f0000-0000-7000-8000-000000000022', label: 'Deserts', schemes: [themes, settings] };
const namesake = { id: '018f0000-0000-7000-8000-000000000024', label: 'Deserts', schemes: [geography] };
const concept: SubjectRead = {
  subject: {
    id: source,
    type: 'skos:Concept',
    release: definitions.digest,
    revision: 1,
    context: PAGE_GLOBAL_CONTEXT,
    labels: { en: 'Time loop' },
    aliases: {},
    descriptions: { en: 'A period of time repeats within the story.' },
    statements: {
      'skos:inScheme': [
        {
          id: '00000000-0000-4000-8000-000000000151',
          rank: 'normal',
          property: { id: 'skos:inScheme', data_type: 'wikibase-item' },
          value: { type: 'value', content: scheme },
          qualifiers: [],
          references: [],
          rezics: { release: definitions.digest, revision: 1 },
        },
      ],
    },
    resolution: {},
    relationCounts: {},
    sourceRecords: [],
  },
  related: { [scheme]: { type: 'skos:ConceptScheme', labels: { en: 'Narrative structure' } } },
  summary: null,
  account: null,
};

function prepareWorks() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  let preparing = true;
  let waiting = true;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    const as_of = '2026-12-19T00:00:00Z';
    if (url.origin === location.origin && url.pathname === '/api/search/suggestions') {
      if (url.searchParams.get('digest') !== definitions.digest) return new Response(null, { status: 409 });
      const selected = [deserts, namesake].find(({ id }) => id === url.searchParams.get('concept'));
      if (selected === deserts && preparing) {
        preparing = false;
        return new Response(null, { status: 202, headers: { 'retry-after': '1' } });
      }
      if (selected) return Response.json({ status: 'ready', ...selected });
      if (!url.searchParams.get('filter')?.includes('skos:Concept')) return new Response(null, { status: 422 });
      const query = url.searchParams.get('q')?.toLowerCase() ?? '';
      const subjects = [deserts, namesake]
        .filter(({ label }) => label.toLowerCase().includes(query))
        .map(({ id, label }) => ({ id, type: 'skos:Concept', labels: { en: label }, summary: null }));
      return Response.json({ subjects, as_of, types: { 'skos:Concept': { en: 'Tag' } } });
    }
    if (url.origin === storyKernelOrigin) {
      const path = decodeURIComponent(url.pathname);
      if (path === '/v1/definitions/active') return Response.json({ digest: definitions.digest });
      if (path === '/v1/definitions/releases/' + definitions.digest) return Response.json(definitions);
      if (path === '/v1/subjects/' + source) return Response.json(concept);
      if (path === '/v1/subjects/' + source + '/links')
        return Response.json({
          links: [],
          next: null,
          count: { exact: true, value: 0 },
          freshness: { caught_up: true },
        });
      const item = [deserts, namesake, settings, themes, geography].find(({ id }) => path === '/v1/subjects/' + id);
      if (item)
        return Response.json({ subject: { id: item.id, labels: { en: item.label }, context: PAGE_GLOBAL_CONTEXT } });
      if (path === '/v1/subjects:search' && request.method === 'POST') {
        const body = await request.clone().json();
        if (waiting) {
          waiting = false;
          return Response.json({ code: 'semantic_not_ready' }, { status: 503, headers: { 'Retry-After': '1' } });
        }
        const excluded = body.filter?.and?.[0]?.and?.[1]?.not?.statement;
        const narrowed = excluded?.in?.[0] === deserts.id && excluded.concept?.scheme === settings.id;
        const hits = (narrowed ? [prince.subject] : [prince.subject, storySubjects[1]!]).map(
          ({ id, type, labels }) => ({
            key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
            matchEvidence: { state: 'unavailable' },
            summary: {
              kind: 'subject',
              value: {
                id,
                type,
                types: [type],
                label: { value: labels.en, language: 'en' },
                creativeWork: true,
                cover: null,
              },
            },
          }),
        );
        return Response.json({
          as_of,
          hits: body.cursor === 'private-first' ? hits : [],
          next: body.cursor === 'private-first' ? null : 'private-first',
          freshness: { state: 'current' },
          kinds: { values: [], next: null },
          applicability: { type: 'all', statement: 'all' },
        });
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
  title: 'Subjects/Sources/Concept Works',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Two namesakes. Retry the first, choose Settings and exclude. Only Apply narrows the two sample results. */
export const ExcludeNamesake: Story = {
  render: () => {
    const locale = getLocale();
    const returnTo = workTagReturnHref(
      undefined,
      '/' + locale + '/subjects/00000000-0000-4000-8000-000000000001/the-summer-we-remember',
      locale,
      { statement: '00000000-0000-4000-8000-000000000201', property: role, spoiler: 1 },
    );
    const params = new URLSearchParams({
      role,
      returnTo,
      scheme,
      type: 'schema:Book',
      spoiler: '1',
      tagQualifiers: JSON.stringify([{ property: 'rezics:spoilerLevel', in: ['1'] }]),
    });
    return (
      <PageStory
        prepareSessionOnEntry
        visitor="Signed Out"
        path={'/subjects/' + source + '/time-loop/concepts?' + params}
        prepareFixture={prepareWorks}
      />
    );
  },
};

export const IncompleteCondition: Story = {
  ...ExcludeNamesake,
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement);
    const scope = within(await page.findByRole('region', { name: m.rw_works_search() }));
    const stop = await scope.findByRole('button', { name: m.search_collection_check_stop() });
    await userEvent.click(stop);
    await userEvent.click(await scope.findByRole('button', { name: m.search_collection_check_start() }));
    await scope.findByRole('button', { name: m.search_book_add_tag() });
    const result = () =>
      canvasElement.querySelector<HTMLAnchorElement>('[data-slot="concept-tagged-works-results"] a[href*="via="]');
    await waitFor(() => expect(result()).toBeVisible(), { timeout: 5000 });
    await expect(page.queryByRole('button', { name: m.search_collection_check_stop() })).toBeNull();
    const results = within(canvasElement.querySelector<HTMLElement>('[data-slot=concept-tagged-works-results]')!);
    await expect(results.queryByRole('navigation', { name: m.rw_works_search() })).toBeNull();
    const original = result()!.href;
    await userEvent.click(page.getByText(m.condition_heading(), { selector: 'summary' }));
    await userEvent.click(await page.findByRole('button', { name: m.condition_add() }));
    const conditions = within(canvasElement.querySelector('#concept-works-conditions')!.parentElement!);
    await expect(conditions.getByRole('button', { name: m.search_apply() })).toBeDisabled();
    await expect(result()?.href).toBe(original);
    await userEvent.click(conditions.getByRole('button', { name: m.action_cancel() }));
    await expect(page.getByRole('button', { name: m.search_book_add_tag() })).toBeEnabled();
    await expect(result()?.href).toBe(original);
  },
};
