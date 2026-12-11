import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { parse } from 'valibot';
import { PageStory, pageReady } from './page';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchLoaderDeps, searchParams } from '../search/search-params';
import { readSearchOverlay } from '../search/search-overlay-address';
import { parseSearch } from '../router-search';
import { interfaceRealmId, type interfaceRealmHome } from '../kernel/fake/realm-home-interface';

const meta = {
  title: 'Realms/Appearance/Catalogue Navigation',
  id: 'pages-community-realm-catalogue-navigation',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The shared search bar on the routed Space page uses its current Realm. Browse all works, rating discovery, boards and editorial publications remain available in the page.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/realms/by-address/readers-realm" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function catalogue(canvasElement: HTMLElement) {
  await pageReady({ canvasElement });
  return within(canvasElement).findByRole('region', { name: m.realm_catalogue_heading() });
}

function searchRequest(form: HTMLFormElement) {
  return searchLoaderDeps(parse(searchParams, Object.fromEntries(new FormData(form))));
}

async function openSharedSearch(canvasElement: HTMLElement) {
  const owner = canvasElement.querySelector<HTMLElement>('[data-header-search]')!;
  const form = owner.querySelector('form')!;
  await waitFor(() => expect(searchRequest(form).resourceScope?.kind).toBe('realm'));
  const trigger = owner.querySelector<HTMLButtonElement>('.header-search-trigger')!;
  if (trigger.getClientRects().length) await userEvent.click(trigger);
  const field = await within(form).findByRole('combobox', { name: m.search_label() });
  await userEvent.click(field);
  return { form, field };
}

async function inspectEntry({ canvasElement }: { canvasElement: HTMLElement }) {
  const region = await catalogue(canvasElement);
  const view = within(region);
  const browse = await view.findByRole('link', { name: m.realm_catalogue_browse() });
  const ratings = view.getByRole('link', { name: m.realm_catalogue_ratings_entry() });
  const url = new URL(browse.getAttribute('href')!, canvasElement.ownerDocument.location.origin);
  const overlay = readSearchOverlay(url.hash);
  await expect(overlay).toBeDefined();
  const deps = searchLoaderDeps(parseSearch(overlay!.search));
  await expect(url.pathname).toBe(`/${getLocale()}/realms/by-address/readers-realm`);
  await expect(deps.resourceScope?.kind).toBe('realm');
  await expect(deps.ratingPopulation).toBeUndefined();
  await expect(deps.cursor).toBeUndefined();
  await expect(ratings).toHaveAttribute('href', browse.getAttribute('href'));
  await expect(view.getByText(m.realm_catalogue_ratings_context())).toBeVisible();
  await expect(within(canvasElement).getByText(m.realm_catalogue_publications_context())).toBeVisible();
  await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
  await expect(region.querySelector('form, input, button')).toBeNull();
  await expect(canvasElement.querySelector('main input[name="q"]:not([type="hidden"])')).toBeNull();
  for (const element of [browse, ratings]) {
    await expect(element.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
  browse.focus();
  await userEvent.tab();
  await expect(ratings).toHaveFocus();

  const { form, field } = await openSharedSearch(canvasElement);
  await expect(field).toHaveFocus();
  await userEvent.type(field, '雪 & slow reading');
  const entered = searchRequest(form);
  await expect(entered.query).toBe('雪 & slow reading');
  await expect(entered.resourceScope).toEqual(deps.resourceScope);
  await expect(entered.ratingPopulation).toBeUndefined();
  await userEvent.clear(field);
  await expect(field).toHaveValue('');
  await expect(field).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect(form.closest('[data-header-search]')).toHaveAttribute('data-expanded', 'false');
}

export const CompleteVisit: Story = {
  play: inspectEntry,
};

export const EmptyQuery: Story = {
  name: 'Empty query retains Realm membership',
  play: async ({ canvasElement }) => {
    await catalogue(canvasElement);
    const { form, field } = await openSharedSearch(canvasElement);
    const deps = searchRequest(form);
    await expect(deps.query).toBe('');
    await expect(deps.resourceScope?.kind).toBe('realm');
    await expect(form.querySelector('button[type="submit"]')).toBeEnabled();
    await expect(field).toHaveValue('');
  },
};

export const OversizedQuery: Story = {
  name: 'Multibyte overflow keeps the previous draft',
  play: async ({ canvasElement }) => {
    await catalogue(canvasElement);
    const { field, form } = await openSharedSearch(canvasElement);
    await userEvent.type(field, 'accepted draft');
    await userEvent.paste('界'.repeat(171));
    await expect(field).toHaveValue('accepted draft');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(within(form).getByRole('alert')).toHaveTextContent(m.search_query_limit_error());
    await userEvent.clear(field);
    await expect(field).toHaveFocus();
    await expect(field).not.toHaveAttribute('aria-invalid', 'true');
    const boundary = '界'.repeat(170) + 'ab';
    await userEvent.paste(boundary);
    await expect(field).toHaveValue(boundary);
    await expect(searchRequest(form).query).toBe(boundary);
  },
};

const longName = `A community for readers across languages — ${'UnbrokenCommunityName'.repeat(30)}`;
function preparedSource(state: 'long' | 'unreadable') {
  return () => {
    const previous = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (
          url.origin !== 'http://kernel.local' ||
          request.method !== 'GET' ||
          url.pathname !== `/v1/realms/${interfaceRealmId}/home`
        )
          return previous(input, init);
        if (state === 'unreadable') return Response.json({ code: 'not_found' }, { status: 404 });
        const response = await previous(input, init);
        if (!response.ok) return response;
        const body = (await response.clone().json()) as ReturnType<typeof interfaceRealmHome>;
        body.realm.title = longName;
        if (body.presentation) body.presentation.name = longName;
        return Response.json(body, { status: response.status, headers: response.headers });
      },
      { preconnect: previous.preconnect },
    ) as typeof fetch;
    return () => {
      globalThis.fetch = previous;
    };
  };
}

const prepareLongLocalizedName = preparedSource('long');
const prepareUnreadableRealm = preparedSource('unreadable');

export const LongLocalizedName: Story = {
  name: 'Long community name · German',
  render: () => (
    <PageStory visitor="Signed Out" path="/realms/by-address/readers-realm" prepareFixture={prepareLongLocalizedName} />
  ),
  globals: { locale: 'de' },
  play: async (context) => {
    await inspectEntry(context);
    const region = await catalogue(context.canvasElement);
    await expect(region.textContent).toContain(longName);
    await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
  },
};

export const UnreadableRealm: Story = {
  name: 'Space with no readable Realm',
  render: () => (
    <PageStory visitor="Signed Out" path="/realms/by-address/readers-realm" prepareFixture={prepareUnreadableRealm} />
  ),
  play: async ({ canvasElement }) => {
    const region = await catalogue(canvasElement);
    await expect(await within(region).findByText(m.realm_catalogue_unavailable())).toBeVisible();
    await expect(region.querySelector('a, form, input')).toBeNull();
    await expect(canvasElement.querySelector('[data-header-search] input[name="filter"]')).toBeNull();
    await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
  },
};
