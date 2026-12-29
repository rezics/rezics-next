import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ComponentProps } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { realmShelfReturn } from '../../../community/realm-reading-return';
import { communityPublicationVisitHref } from '../../../features/pages/subject-visit-navigation';
import { prepareVerifiedPerson } from '../../../kernel/fake/agent-one-page';
import {
  clubBook,
  clubMember,
  east,
  memberWindow,
  prepareClubVisit,
  secondWindow,
} from '../../../kernel/fake/book-club-reading';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { book, bookAuthor, bookSummary, sideStories } from '../../../kernel/fixtures/book-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import novelist from '../../../kernel/recorded/agent-page.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { accountHref, subjectViewHref } from '../../../subject/subject-href';
import { openBookDetails } from '../../support/book-showcase-story';
import { bookShelfState } from '../../support/book-shelf';
import { PageStory, type PageStoryContext, type PreparePageFixture } from '../../page';

type Visitor = Pick<ComponentProps<typeof PageStory>, 'visitor'>;
const meta = {
  title: 'Subjects/Subject Page/Saved addresses',
  id: 'pages-subjects-saved-addresses',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Switch Visitor to follow the same public address signed out or as a member. Each visit opens a saved link through the application router. The book and its reading group are fictional.',
      },
    },
  },
  args: { visitor: 'Signed Out' },
  argTypes: { visitor: { control: 'radio', options: ['Signed Out', 'Signed In'] } },
} satisfies Meta<Visitor>;
export default meta;
type Story = StoryObj<Visitor>;

let router: PageStoryContext['router'] | undefined;
function observe(current: PageStoryContext) {
  router = current.router;
  return () => {
    if (router === current.router) router = undefined;
  };
}

function visit(path: (member: boolean) => string, prepare: PreparePageFixture, accountId = accounts.accounts[0]!.id) {
  return function Address({ visitor }: Visitor) {
    const member = visitor === 'Signed In';
    return (
      <PageStory
        path={path(member)}
        visitor={visitor}
        credentialMode={member ? 'session' : 'anonymous'}
        accountId={member ? accountId : undefined}
        prepareFixture={prepare}
        onReady={observe}
        previewNewTabs
      />
    );
  };
}

function clubAddress(member: boolean) {
  const locale = getLocale();
  const via = realmShelfReturn({
    href: `/${locale}/realms/${east.id}`,
    locale,
    node: 'works',
    cursor: member ? memberWindow : secondWindow,
    id: clubBook,
  })!;
  const label = locale === 'zh-Hans' ? '回潮' : 'The Return Tide';
  return communityPublicationVisitHref({ id: clubBook, label }, east.id, via, locale);
}

async function selectedReading(canvasElement: HTMLElement, member: boolean) {
  const canvas = within(canvasElement);
  await canvas.findByText(m.rwreading_selected());
  const source = await canvas.findByRole('link', { name: m.rwreading_sources() });
  await waitFor(() => expect(source.getAttribute('href')).toContain('#field-evidence='));
  await expect(router?.state.location.publicHref).toBe(clubAddress(member));
  await expect(canvas.getByRole('link', { name: m.rwreading_works() })).toHaveAttribute(
    'href',
    new URL(clubAddress(member), window.location.origin).searchParams.get('via'),
  );
  return source;
}

export const ShortReading: Story = {
  name: 'Open a reading group’s short book address',
  render: visit(
    (member) => '/subjects/' + clubBook + new URL(clubAddress(member), window.location.origin).search,
    () => prepareClubVisit('reading'),
    clubMember,
  ),
  play: async ({ canvasElement, args }) => {
    await selectedReading(canvasElement, args.visitor === 'Signed In');
  },
};

async function retryButton(canvasElement: HTMLElement, address: string) {
  const retry = await within(canvasElement).findByRole('button', { name: m.status_retry() });
  await expect(retry).toHaveAttribute('data-route-retry');
  await expect(router?.state.location.publicHref).toBe(address);
  return retry;
}

export const OpeningFailure: Story = {
  name: 'Choose how to reopen the reading group’s book',
  args: { visitor: 'Signed In' },
  render: visit(clubAddress, () => prepareClubVisit('opening-failure'), clubMember),
  play: async ({ canvasElement, args }) => {
    await retryButton(canvasElement, clubAddress(args.visitor === 'Signed In'));
    await expect(within(canvasElement).getByRole('link', { name: m.subject_context_switch_global() })).toBeVisible();
  },
};

export const RecoverSources: Story = {
  ...OpeningFailure,
  name: 'Retry the same reading and inspect the source of the chosen passage',
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement, args }) => {
    const member = args.visitor === 'Signed In';
    await userEvent.click(await retryButton(canvasElement, clubAddress(member)));
    const source = await selectedReading(canvasElement, member);
    const destination = source.getAttribute('href');
    await userEvent.click(source);
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="source-statement"]')).toBeVisible());
    await expect(router?.state.location.publicHref).toBe(destination);
    await expect(new URL(destination!, window.location.origin).searchParams.get('realm')).toBe(east.id);
  },
};

export const VerifiedPerson: Story = {
  name: 'Follow a novelist’s catalogue ID to her verified account',
  render: visit(() => '/subjects/' + novelist.subject, prepareVerifiedPerson),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const account = novelist.reads.r1.body.accounts[0]!;
    await canvas.findByRole('heading', { level: 1, name: account.displayName });
    await expect(canvas.getByText('@' + account.handle)).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="agent-verified"] a')).toHaveAttribute(
      'href',
      expect.stringContaining('/subjects/' + novelist.subject + '/'),
    );
    await expect(router?.state.location.publicHref).toBe(accountHref(getLocale(), account.handle));
  },
};

const work = () => ({ id: book.id, label: bookSummary(book.id, getLocale()).label.value });
const storyTitle = () => bookSummary(sideStories[0]!.id, getLocale()).label.value;
export const RestrictedEditions: Story = {
  name: 'Read the rest of the book when Editions is restricted',
  render: visit(
    () => subjectViewHref(work(), getLocale(), 'overview'),
    () => prepareBookShowcase('editions-denied'),
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: work().label });
    if (args.visitor === 'Signed In') await bookShelfState({ canvasElement });
    const shelf = await canvas.findByRole('region', { name: m.work_franchise_title() });
    await expect(shelf).toHaveTextContent(storyTitle());
    const details = await openBookDetails({ canvasElement });
    const denial = await within(details).findByText(m.public_read_denied());
    await expect(denial.closest('#editions')).toHaveTextContent(m.subject_editions());
    denial.scrollIntoView({ block: 'center' });
  },
};

const stream = '?node=side-stories&streamProperty=rezics%3AsideStoryOf&streamDirection=inverse#side-stories';
const relations = (label = work().label) => subjectViewHref({ id: book.id, label }, getLocale(), 'relations', stream);
const renamed = () => relations('Atlas of the Tides');
const ready = () => prepareBookShowcase();

async function sideStoriesSelected({ canvasElement }: { canvasElement: HTMLElement }) {
  await waitFor(() =>
    expect(canvasElement.querySelector('[data-slot="subject-streams"] [aria-current="page"]')).toHaveAttribute(
      'href',
      expect.stringContaining('node=side-stories#side-stories'),
    ),
  );
  await expect(router?.state.location.publicHref).toBe(relations());
  const section = canvasElement.querySelector<HTMLElement>('[data-node="side-stories"]')!;
  await expect(section).toHaveAttribute('id', 'side-stories');
  await expect(within(section).getByRole('heading', { level: 2, name: storyTitle() })).toBeVisible();
}

export const ShortRelations: Story = {
  name: 'Open Side stories from a short Relations address',
  render: visit(() => '/subjects/' + book.id + '/relations' + stream, ready),
  play: sideStoriesSelected,
};

export const QuotationsFromSideStories: Story = {
  ...ShortRelations,
  name: 'Return from Quotations to the selected Side stories',
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement }) => {
    await sideStoriesSelected({ canvasElement });
    const menu = canvasElement.querySelector<HTMLElement>('[data-slot="subject-tools"]')!;
    await userEvent.click(menu.querySelector('summary')!);
    await userEvent.click(within(menu).getByRole('link', { name: m.quotation_title() }));
    const back = await within(canvasElement).findByRole('link', { name: m.quotation_return() });
    await expect(back).toHaveAttribute('href', relations());
    await userEvent.click(back);
    await sideStoriesSelected({ canvasElement });
  },
};

export const RenamedRelations: Story = {
  name: 'Open Side stories after the book was renamed',
  args: { visitor: 'Signed In' },
  render: visit(renamed, ready),
  play: sideStoriesSelected,
};

export const InterruptedRelations: Story = {
  name: 'Reopen a temporarily unavailable Relations page',
  render: visit(renamed, () => prepareBookShowcase('relations-retry')),
  play: async ({ canvasElement }) => {
    await retryButton(canvasElement, relations());
  },
};

export const RetryRelations: Story = {
  ...InterruptedRelations,
  name: 'Retry and read the selected Side stories',
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement }) => {
    const retry = await retryButton(canvasElement, relations());
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await sideStoriesSelected({ canvasElement });
  },
};

const authorProperty = '?property=schema%3Aauthor';
const lastVolume = 'River notebooks · Volume 48';
function bibliography() {
  return subjectViewHref(bookAuthor, getLocale(), 'relations', authorProperty);
}

async function sparseWindow(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByText(m.public_read_sparse());
  const next = canvas.getByRole('link', { name: m.subject_relations_more() });
  const target = new URL(next.getAttribute('href')!, window.location.origin);
  await expect(target.searchParams.get('cursor')).toBeTruthy();
  target.searchParams.delete('cursor');
  await expect(target.pathname + target.search).toBe(bibliography());
  return next;
}

async function fullWindow(canvasElement: HTMLElement) {
  const list = await waitFor(() => {
    const group = canvasElement.querySelector<HTMLElement>('[data-slot=relation-group]');
    if (!group) throw new Error('Waiting for the author’s published books.');
    return group;
  });
  await expect(list).toHaveTextContent(lastVolume);
  return list;
}

export const AuthorBooks: Story = {
  name: 'Browse Nao Mizuno’s bibliography',
  args: { visitor: 'Signed In' },
  render: visit(() => '/subjects/' + bookAuthor.id + '/relations' + authorProperty, ready),
  play: async ({ canvasElement }) => {
    await fullWindow(canvasElement);
    await expect(router?.state.location.publicHref).toBe(bibliography());
  },
};

export const SparseBibliography: Story = {
  name: 'Continue past an empty window of books',
  render: visit(bibliography, () => prepareBookShowcase('bibliography-gap')),
  play: async ({ canvasElement }) => {
    await sparseWindow(canvasElement);
  },
};

export const ContinueBooks: Story = {
  ...SparseBibliography,
  name: 'Continue to the last volume of River notebooks',
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement }) => {
    const next = await sparseWindow(canvasElement);
    await userEvent.click(next);
    const list = await fullWindow(canvasElement);
    await expect(router?.state.location.publicHref).toBe(next.getAttribute('href'));
    const last = within(list).getAllByRole('link').at(-1)!;
    await expect(last).toHaveTextContent(lastVolume);
    const destination = last.getAttribute('href');
    last.focus();
    await expect(last).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await within(canvasElement).findByRole('heading', { level: 1, name: lastVolume });
    await expect(router?.state.location.publicHref).toBe(destination);
  },
};

async function interruptedBooks(canvasElement: HTMLElement) {
  await userEvent.click(await sparseWindow(canvasElement));
  const canvas = within(canvasElement);
  await canvas.findByText(m.subject_section_failed());
  const restart = canvas.getByRole('link', { name: m.subject_relation_restart() });
  await expect(restart).toHaveAttribute('href', bibliography());
  return restart;
}

export const FailedBibliography: Story = {
  name: 'Restart a failed window in the same bibliography',
  args: { visitor: 'Signed In' },
  render: visit(bibliography, () => prepareBookShowcase('bibliography-restart')),
  play: async ({ canvasElement }) => {
    await interruptedBooks(canvasElement);
  },
};

export const RestartBooks: Story = {
  ...FailedBibliography,
  name: 'Refresh the first page after a failed continuation',
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement }) => {
    await userEvent.click(await interruptedBooks(canvasElement));
    await fullWindow(canvasElement);
    await expect(router?.state.location.publicHref).toBe(bibliography());
  },
};
