import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import definitions from '../../../kernel/recorded/definitions-release.json';
import recording from '../../../kernel/recorded/search.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Catalogue/Encyclopedia',
  id: 'pages-catalogue-encyclopedia',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory(element: HTMLElement) {
  const main = within(await within(element).findByRole('main'));
  await expect(await main.findByRole('heading', { level: 1, name: m.wikidesk_title() })).toBeVisible();
  await expect(await main.findByRole('combobox', { name: m.wikidesk_find() })).toBeEnabled();
  await expect(main.getByRole('link', { name: m.guide_title() })).toHaveAttribute(
    'href',
    `/${getLocale()}/catalogue/definitions`,
  );
  return main;
}

export const Reader: Story = {
  render: () => (
    <PageStory path="/catalogue" visitor="Signed Out" prepareSessionOnEntry prepareFixture={lookupFixture} />
  ),
  play: async ({ canvasElement }) => {
    const main = await directory(canvasElement);
    await expect(main.queryByRole('link', { name: m.prq_title() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.ctxw_title() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.rwfollowdesk_title() })).toBeNull();
    await expect(main.getByRole('link', { name: m.search_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search`,
    );
  },
};

export const Contributor: Story = {
  render: () => (
    <PageStory path="/catalogue" visitor="Signed In" prepareSessionOnEntry prepareFixture={lookupFixture} />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const main = await directory(canvasElement);
    await expect(await main.findByRole('link', { name: m.ctxw_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/contexts`,
    );
    await expect(main.getByRole('link', { name: m.rwfollowdesk_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following?kind=subject`,
    );
    await expect(main.queryByRole('button', { name: m.gapnewcomer_check() })).toBeNull();
    const input = main.getByRole('combobox', { name: m.wikidesk_find() });
    await userEvent.type(input, film.label);
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Dune.*1984/ }));
    await expect(await main.findByRole('button', { name: m.gapnewcomer_check() })).toBeEnabled();
    await expect(main.getByRole('button', { name: m.gaplabels_check() })).toBeEnabled();
    await userEvent.type(input, ' 2');
    await expect(main.queryByRole('button', { name: m.gaplabels_check() })).toBeNull();
  },
};

const film = { id: '018f0000-0000-7000-8000-00a000000002', label: 'Dune' };
function lookupFixture() {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/search/suggestions')
      return original(input, init);
    const q = url.searchParams.get('q');
    if (q === recording.query) return Response.json({ code: 'forbidden' }, { status: 403 });
    const entry = (id: string, type: string, year: number) => ({
      id,
      type,
      labels: { en: film.label },
      summary: null,
      facts: { 'schema:datePublished': [{ kind: 'time', year }] },
    });
    return Response.json({
      as_of: recording.as_of,
      subjects:
        q === film.label
          ? [entry('018f0000-0000-7000-8000-00a000000001', 'schema:Book', 1965), entry(film.id, 'schema:Movie', 1984)]
          : [],
      types: {
        'schema:Book': definitions.release.types['schema:Book'].labels,
        'schema:Movie': definitions.release.types['schema:Movie'].labels,
      },
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

export const SameTitle: Story = {
  render: () => (
    <PageStory path="/catalogue" visitor="Signed Out" prepareSessionOnEntry prepareFixture={lookupFixture} />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const main = await directory(canvasElement);
    const input = main.getByRole('combobox', { name: m.wikidesk_find() });
    await userEvent.type(input, film.label);
    const popup = within(canvasElement.ownerDocument.body);
    await expect(await popup.findByRole('option', { name: /Dune.*1965/ })).toBeVisible();
    await userEvent.click(await popup.findByRole('option', { name: /Dune.*1984/ }));
    await expect(await main.findByRole('link', { name: m.wikidesk_read() })).toHaveAttribute(
      'href',
      subjectHref(film, getLocale()).href,
    );
    const actions = main.getByRole('navigation', { name: m.wikidesk_find() });
    await expect(actions).toHaveTextContent('1984');
    await expect(within(actions).queryByRole('link', { name: m.candidate_entry() })).toBeNull();
    await userEvent.type(input, ' 2');
    await expect(main.queryByRole('link', { name: m.wikidesk_read() })).toBeNull();
    await userEvent.clear(input);
    await userEvent.type(input, 'Glass & Ink');
    await main.findByText(m.search_no_suggestions());
    await userEvent.keyboard('{Escape}');
    await expect(await main.findByRole('link', { name: m.header_search_global() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search?q=Glass+%26+Ink`,
    );
  },
};

export const UnavailableSuggestions: Story = {
  render: () => (
    <PageStory path="/catalogue" visitor="Signed In" prepareSessionOnEntry prepareFixture={lookupFixture} />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const main = await directory(canvasElement);
    const input = main.getByRole('combobox', { name: m.wikidesk_find() });
    await userEvent.type(input, recording.query);
    await main.findByText(m.search_suggestions_unavailable());
    await userEvent.keyboard('{Escape}');
    await expect(main.queryByRole('link', { name: m.wikidesk_read() })).toBeNull();
    const search = await main.findByRole('link', { name: m.header_search_global() });
    await expect(search).toHaveAttribute('href', `/${getLocale()}/search?q=${recording.query}`);
    search.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(canvasElement.querySelector('main [data-search-page]')).toBeInTheDocument();
      expect(canvasElement.querySelector('[data-header-search] input[name="q"]')).toHaveValue(recording.query);
    });
  },
};
