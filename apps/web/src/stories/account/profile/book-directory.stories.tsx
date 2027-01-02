import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import {
  atlasBiographyDocument,
  book,
  bookAuthor,
  bookSubjectRead,
  bookSummary,
  bookSubjectMap,
} from '../../../kernel/fixtures/book-showcase';
import { collectionStoryPaths } from '../../../kernel/fake/collection-stories';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { profilePage } from './fixtures';

const meta = {
  title: 'Account/Profile/Book directory',
  id: 'pages-account-profile-books',
  parameters: { layout: 'fullscreen', admitted: ['collections'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Scenario = 'visit' | 'sparse' | 'returned' | 'interrupted' | 'withdrawn' | 'unverified' | 'empty';

function prepare(scenario: Scenario) {
  const release = prepareBookShowcase();
  const original = globalThis.fetch;
  const locale = getLocale();
  const handle = 'nao';
  const person = { ...bookAuthor, type: 'schema:Person' };
  const verified = scenario !== 'unverified';
  const profile = profilePage({
    verified,
    accountOnly: !verified,
    empty: true,
    profile: {
      handle,
      displayName: bookAuthor.label,
      avatar: null,
      subject: verified ? person : null,
      verified,
      bio: 'I write about the people who work on the river.',
      links: [
        { label: 'My reading list', url: 'https://rezics.com/en/collections/' + collectionStoryPaths.readerPublicMany },
      ],
      publicViews: { posts: false, reviews: false, collections: true, realms: false },
    },
  });
  if (verified) {
    profile.subject = person.id;
    const biography = atlasBiographyDocument();
    profile.reads.r0!.body = {
      ...bookSubjectRead(person.id, locale),
      documents: { [biography.candidateId]: biography },
    };
    for (const [id, read] of Object.entries(profile.reads))
      if (/^r([2-9]|10)$/.test(id)) read.body = { links: [], next: null, count: { value: 0, exact: true } };
    const links = [...bookSubjectMap.values()].flatMap((work) => {
      const assertion = work.statements['schema:author']?.find(
        (row) => row.value.type === 'value' && row.value.content === person.id,
      );
      if (!assertion || work.type !== 'schema:Book') return [];
      const summary = bookSummary(work.id, locale);
      return [
        {
          subject: work.id,
          property: 'schema:author',
          statement: assertion.id,
          assertion,
          summary,
          type: work.type,
          label: summary.label.value,
        },
      ];
    });
    profile.reads.r2!.body = {
      links: links.slice(0, 11),
      count: { value: links.length, exact: true },
      next: 'preview',
    };
  }
  let failed = false;
  let visited = false;
  const intercept = (async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = await request.clone().json();
      if (target?.subject === person.id && verified)
        return Response.json({ redirect: { from: person.id, to: handle } }, { status: 308 });
      if (target?.account === handle && !target.view)
        return Response.json({ ...profile, account: profile.account!.id, handle });
    }
    if (request.method === 'GET' && pathname === '/v1/accounts' && searchParams.get('agent') === person.id && verified)
      return Response.json(profile.reads.r1!.body);
    if (
      request.method === 'GET' &&
      pathname === '/v1/subjects/' + person.id + '/links' &&
      searchParams.get('type') === 'schema:Book' &&
      searchParams.get('limit') === '20'
    ) {
      if (!verified || request.headers.has('authorization'))
        return Response.json({ code: 'forbidden' }, { status: 403 });
      if (scenario === 'interrupted' && !failed) {
        failed = true;
        return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      }
      if (scenario === 'returned') {
        const source = new URL(request.url);
        const cursor = source.searchParams.get('cursor');
        source.searchParams.delete('cursor');
        const data = await (await original(new Request(source, request))).json();
        if (!cursor) return Response.json({ ...data, links: [], partial: true, next: 'books-visible' });
        if (cursor === 'books-visible')
          return Response.json({
            ...data,
            links: visited ? [] : data.links.slice(0, 1),
            partial: visited,
            next: 'books-later',
          });
        visited = true;
        return Response.json({ ...data, links: data.links.slice(1, 2), next: null });
      }
      const response = await original(request);
      const data = await response.json();
      if (scenario === 'sparse' && !searchParams.has('cursor'))
        return Response.json({ ...data, links: [], partial: true });
      if (scenario === 'empty')
        return Response.json({ ...data, links: [], next: null, count: { value: 0, exact: true } });
      if (scenario === 'withdrawn' && visited) data.links.splice(1, 1);
      visited = true;
      return Response.json(data);
    }
    return original(input, init);
  }) as typeof fetch;
  globalThis.fetch = intercept;
  return () => {
    if (globalThis.fetch === intercept) globalThis.fetch = original;
    release();
  };
}

function visit(mode: Scenario) {
  const fixture = () => prepare(mode);
  return function Visit() {
    const locale = getLocale();
    const path =
      mode === 'visit'
        ? subjectViewHref({ id: book.id, label: bookSummary(book.id, locale).label.value }, locale, 'overview')
        : mode === 'withdrawn'
          ? '/@nao'
          : '/@nao?booksBy=' + bookAuthor.id;
    return (
      <PageStory visitor="Signed Out" credentialMode="anonymous" path={path} prepareFixture={fixture} previewNewTabs />
    );
  };
}
export const FromBook: Story = { render: visit('visit') };
export const Sparse: Story = { render: visit('sparse') };
export const ChangedPrevious: Story = {
  tags: ['interaction', '!dev'],
  render: visit('returned'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const next = await view.findByRole('link', { name: visitedPageName('next') });
    await userEvent.click(next);
    const back = await view.findByRole('link', { name: visitedPageName('previous') });
    await expect(back).toHaveAttribute('href', expect.stringContaining('bookCursor=books-visible'));
    await userEvent.click(back);
    await expect(await view.findByText(m.public_read_sparse())).toBeVisible();
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      next.getAttribute('href')!,
    );
  },
};
export const Interrupted: Story = { render: visit('interrupted') };
export const Withdrawn: Story = { render: visit('withdrawn') };
export const Unverified: Story = { render: visit('unverified') };
export const Empty: Story = { render: visit('empty') };
