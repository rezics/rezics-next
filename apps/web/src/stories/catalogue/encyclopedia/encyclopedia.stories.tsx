import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { encyclopediaEntries } from '../../../kernel/fake/reference-showcase';
import definitions from '../../../kernel/recorded/definitions-release.json';
import recording from '../../../kernel/recorded/search.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Catalogue/Encyclopedia',
  id: 'pages-catalogue-encyclopedia',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const { novel, film, author, concept } = encyclopediaEntries;
function lookupFixture(denied = false) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/search/suggestions')
      return original(input, init);
    const q = url.searchParams.get('q');
    if (denied && q === recording.query) return Response.json({ code: 'forbidden' }, { status: 403 });
    const entry = ({ id, type, labels }: typeof film, year?: number) => ({
      id,
      type,
      labels,
      summary: null,
      ...(year ? { facts: { 'schema:datePublished': [{ kind: 'time', year }] } } : {}),
    });
    const subjects = [
      entry(novel, 1965),
      entry(film, 1984),
      entry(author),
      entry(concept),
      ...recording.subjects.map(({ id, labels, type }) => ({ id, labels, type, summary: null })),
    ].filter(
      (item) => q && Object.values(item.labels).some((label) => label.toLowerCase().includes(q.trim().toLowerCase())),
    );
    return Response.json({
      as_of: recording.as_of,
      subjects,
      types: {
        'schema:Book': definitions.release.types['schema:Book'].labels,
        'schema:Movie': definitions.release.types['schema:Movie'].labels,
        'schema:Person': definitions.release.types['schema:Person'].labels,
        'skos:Concept': definitions.release.types['skos:Concept'].labels,
      },
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

async function directory(element: HTMLElement) {
  const canvas = within(element);
  const main = within(await canvas.findByRole('main'));
  await expect(await main.findByRole('heading', { level: 1, name: m.wikidesk_title() })).toBeVisible();
  const input = await canvas.findByRole('combobox', { name: m.wikidesk_find() });
  await waitFor(() => expect(input).toBeEnabled());
  await expect(element.querySelector('main input')).toBeNull();
  await expect(main.getByRole('link', { name: m.guide_title() })).toHaveAttribute(
    'href',
    `/${getLocale()}/catalogue/definitions`,
  );
  return { canvas, main, input };
}

const suggestions = () => lookupFixture();
const reader = () => (
  <PageStory path="/catalogue" visitor="Signed Out" prepareSessionOnEntry prepareFixture={suggestions} previewNewTabs />
);
const member = () => (
  <PageStory path="/catalogue" visitor="Signed In" prepareSessionOnEntry prepareFixture={suggestions} previewNewTabs />
);

export const Reader: Story = {
  render: reader,
  play: async ({ canvasElement }) => {
    const { main } = await directory(canvasElement);
    await expect(main.queryByRole('link', { name: m.prq_title() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.ctxw_title() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.rwfollowdesk_title() })).toBeNull();
  },
};
export const Contributor: Story = {
  render: member,
  play: async ({ canvasElement }) => {
    const { main } = await directory(canvasElement);
    await expect(await main.findByRole('link', { name: m.ctxw_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/contexts`,
    );
    await expect(main.getByRole('link', { name: m.rwfollowdesk_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following?kind=subject`,
    );
    await expect(main.queryByRole('button', { name: m.gapnewcomer_check() })).toBeNull();
  },
};

let guestVisit: PageStoryContext | undefined;
function captureGuest(context: PageStoryContext) {
  guestVisit = context;
  return () => {
    if (guestVisit === context) guestVisit = undefined;
  };
}

export const SameTitle: Story = {
  render: () => (
    <PageStory
      path="/catalogue"
      visitor="Signed Out"
      prepareSessionOnEntry
      prepareFixture={suggestions}
      onReady={captureGuest}
    />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const { canvas, input } = await directory(canvasElement);
    const visit = guestVisit;
    if (!visit) throw new Error('Encyclopedia router did not mount.');
    await userEvent.type(input, 'Dune');
    await expect(await canvas.findByRole('option', { name: /Dune.*1965/ })).toBeVisible();
    await expect(canvas.getByRole('option', { name: /Dune.*1984/ })).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const href = subjectHref({ id: film.id, label: 'Dune' }, getLocale()).href;
    await waitFor(() => expect(visit.router.state.location.publicHref).toBe(href));
    await canvas.findByRole('heading', { level: 1, name: 'Dune' });
    visit.router.history.back();
    const read = await canvas.findByRole('link', { name: m.wikidesk_read() });
    await waitFor(() => expect(read).toHaveFocus());
    await expect(read).toHaveAttribute('href', href);
    const actions = canvas.getByRole('navigation', { name: m.wikidesk_find() });
    await expect(actions).toHaveTextContent('1984');
    await expect(within(actions).queryByRole('link', { name: m.candidate_entry() })).toBeNull();
  },
};

export const ContributorSelection: Story = {
  render: member,
  play: async ({ canvasElement, userEvent }) => {
    const { canvas, main, input } = await directory(canvasElement);
    await userEvent.type(input, 'Du');
    const movie = await canvas.findByRole('option', { name: /Dune.*1984/ });
    await userEvent.click(within(movie).getByText('Dune'));
    await expect(await main.findByRole('link', { name: m.wikidesk_read() })).toHaveFocus();
    await expect(main.getByRole('link', { name: m.candidate_entry() })).toHaveAttribute(
      'href',
      expect.stringContaining(film.id),
    );
    await expect(main.getByRole('button', { name: m.gapnewcomer_check() })).toBeEnabled();
    await expect(main.getByRole('button', { name: m.gaplabels_check() })).toBeEnabled();
    await userEvent.type(canvas.getByRole('combobox', { name: m.wikidesk_find() }), ' 2');
    await expect(main.queryByRole('button', { name: m.gaplabels_check() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.wikidesk_read() })).toBeNull();
    const next = canvas.getByRole('combobox', { name: m.wikidesk_find() });
    await userEvent.clear(next);
    await userEvent.type(next, 'Ena');
    await canvas.findByRole('option', { name: /Ena Lin/ });
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(await main.findByRole('link', { name: m.wikidesk_read() })).toHaveAttribute(
      'href',
      subjectHref({ id: author.id, label: 'Ena Lin' }, getLocale()).href,
    );
  },
};

export const LeaveScope: Story = {
  render: reader,
  play: async ({ canvasElement, userEvent }) => {
    const { canvas, input } = await directory(canvasElement);
    await userEvent.type(input, 'Glass & Ink');
    await canvas.findByText(m.search_no_suggestions());
    await userEvent.click(
      canvas.getByRole('button', { name: m.header_search_remove_scope({ scope: m.wikidesk_title() }) }),
    );
    await expect(await canvas.findByRole('combobox', { name: m.search_label() })).toHaveValue('');
    await expect(
      canvas.getByRole('button', { name: m.header_search_in_scope({ scope: m.wikidesk_title() }) }),
    ).toBeVisible();
  },
};

const deniedSuggestions = () => lookupFixture(true);
export const UnavailableSuggestions: Story = {
  render: () => (
    <PageStory path="/catalogue" visitor="Signed In" prepareSessionOnEntry prepareFixture={deniedSuggestions} />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const { canvas, main, input } = await directory(canvasElement);
    await userEvent.type(input, recording.query);
    await canvas.findByText(m.search_suggestions_unavailable());
    await expect(main.queryByRole('link', { name: m.wikidesk_read() })).toBeNull();
    const search = await canvas.findByRole('button', { name: m.header_search_global() });
    search.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(canvasElement.querySelector('main [data-search-page]')).toBeInTheDocument();
      expect(canvasElement.querySelector('[data-header-search] input[name="q"]')).toHaveValue(recording.query);
    });
  },
};
