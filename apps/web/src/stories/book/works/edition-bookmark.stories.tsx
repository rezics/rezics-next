import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { literaryAddress } from '../../../features/catalogue/literary-reader/navigation';
import { editionProperty } from '../../../features/catalogue/work-release-cards';
import { pageContext } from '../../../features/pages/page-model';
import { bookShowcasePage, prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { book, bookEditions, bookRealm, bookSummary, editionSpecs } from '../../../kernel/fixtures/book-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';

const oldTitle = 'Atlas of the Tides';
const anniversary = 13;
const edition = bookEditions[anniversary]!;
const statement = edition.statements[editionProperty]![0]!.id;
const node = 'editions';

// Use the reading group's own next cursor. The old title is the only obsolete part of this bookmark.
function bookmark(label: string) {
  const locale = getLocale();
  const first = bookShowcasePage(book.id, 'editions', { realm: bookRealm, locale });
  const plan = planReads(platformRegistry, first.document as CompositionDocument, pageContext(first));
  const { next } = first.reads[plan.nodes[node]!]!.body as { next: string };
  if (!next) throw new Error('Expected a second Editions page for this reading group');
  return literaryAddress({
    id: book.id,
    label,
    locale,
    view: 'editions',
    realm: bookRealm,
    context: first.context,
    stream: { node, property: editionProperty, direction: 'inverse' },
    continuation: { node, cursor: next },
    focus: node + ':' + statement,
    previous: [{ view: 'editions', node, streamProperty: editionProperty, streamDirection: 'inverse' }],
  });
}

let router: PageStoryContext['router'] | undefined;
function observe(current: PageStoryContext) {
  router = current.router;
  return () => {
    if (router === current.router) router = undefined;
  };
}
const prepareRead = () => prepareBookShowcase();
const prepareRetry = () => prepareBookShowcase('edition-bookmark-retry');

function Bookmark({ interrupted = false, member = false }: { interrupted?: boolean; member?: boolean }) {
  return (
    <PageStory
      path={bookmark(oldTitle)}
      visitor={member ? 'Signed In' : 'Signed Out'}
      accountId={member ? accounts.accounts[0]!.id : undefined}
      credentialMode={member ? 'session' : 'anonymous'}
      prepareFixture={interrupted ? prepareRetry : prepareRead}
      onReady={observe}
      ratingsFixture="book-showcase-ratings"
      previewNewTabs
    />
  );
}

const meta = {
  title: 'Book/Works/Edition bookmark',
  id: 'pages-book-edition-bookmark',
  component: Bookmark,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Bookmark>;
export default meta;
type Story = StoryObj<typeof meta>;

async function selectedEdition(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const locale = getLocale();
  const title = bookSummary(book.id, locale).label.value;
  const address = bookmark(title);
  await canvas.findByRole('heading', { level: 1, name: m.subject_editions() });
  const link = await canvas.findByRole('link', { name: bookSummary(edition.id, locale).label.value });
  await waitFor(() => expect(link).toHaveFocus());
  await expect(router?.state.location.publicHref).toBe(address);
  await expect(link.closest('li')).toHaveAttribute('data-statement-id', statement);
  await expect(canvas.queryByRole('link', { name: bookSummary(bookEditions[0]!.id, locale).label.value })).toBeNull();
  const target = new URL(link.getAttribute('href')!, window.location.origin);
  await expect(target.pathname).toContain('/subjects/' + edition.id + '/');
  await expect(target.searchParams.get('realm')).toBe(bookRealm);
  await expect(target.searchParams.get('via')).toBe(address);
}

function firstWindow(label: string) {
  const first = new URL(bookmark(label), window.location.origin);
  for (const key of ['cursor', 'focus', 'history']) first.searchParams.delete(key);
  return first.pathname + first.search + first.hash;
}

export const RenamedWork: Story = {
  name: 'Find the bookmarked anniversary edition after the work was renamed',
  play: async ({ canvasElement }) => {
    await selectedEdition(canvasElement);
  },
};

export const Interrupted: Story = {
  name: 'Choose how to reopen a temporarily unavailable Editions page',
  args: { interrupted: true, member: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: m.subject_view_retry() })).toBeEnabled();
    await expect(router?.state.location.publicHref).toBe(bookmark(oldTitle));
    await expect(canvas.getByRole('link', { name: m.subject_view_restart() })).toHaveAttribute(
      'href',
      firstWindow(oldTitle),
    );
  },
};

export const RetryAndReturn: Story = {
  args: { interrupted: true, member: true },
  name: 'Interaction · retry the bookmark and return from the anniversary edition',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, canvas }) => {
    const retry = await canvas.findByRole('button', { name: m.subject_view_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await selectedEdition(canvasElement);
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: bookSummary(edition.id, getLocale()).label.value });
    const group = m.subject_context_selected({ title: 'The Tide Archive reading group' });
    await expect(canvas.getByRole('link', { name: group })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${bookRealm}`,
    );
    await expect(canvasElement.querySelector('[data-slot="book-publication"]')).toHaveTextContent(
      editionSpecs[anniversary][4],
    );
    const back = await canvas.findByRole('link', { name: m.recording_reader_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await selectedEdition(canvasElement);
  },
};

export const StartAgain: Story = {
  name: 'Interaction · start again at the first edition in the same reading group',
  args: { interrupted: true },
  tags: ['!dev', 'interaction'],
  play: async ({ canvas }) => {
    const restart = await canvas.findByRole('link', { name: m.subject_view_restart() });
    restart.focus();
    await userEvent.keyboard('{Enter}');
    const locale = getLocale();
    await canvas.findByRole('heading', { level: 1, name: m.subject_editions() });
    await canvas.findByRole('link', { name: bookSummary(bookEditions[0]!.id, locale).label.value });
    await expect(router?.state.location.publicHref).toBe(firstWindow(bookSummary(book.id, locale).label.value));
    await expect(canvas.queryByText(m.literary_visit_currentness())).toBeNull();
    await expect(
      canvas.queryByRole('link', { name: (name) => name.includes(m.library_window_number({ page: 1 })) }),
    ).toBeNull();
  },
};
