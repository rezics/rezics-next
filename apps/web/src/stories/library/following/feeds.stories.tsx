import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { prepareRoutedReadingFixture, readingFixture, readingPageFixture } from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Following/Feeds',
  id: 'pages-library-feeds',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
const owner = '0193ca00-0000-7000-8000-000000000101';
const collectionId = '0193ca00-0000-7000-8000-000000000102';
const author = { id: '0193ca00-0000-7000-8000-000000000103', type: 'schema:Person', label: 'Ines Martin' };
const book = { id: '0193ca00-0000-7000-8000-000000000104', type: 'schema:Book', label: 'Night Train' };

const feedId = '0193ca00-0000-7000-8000-000000000105';
const authorClaim = {
  id: '0193ca00-0000-7000-8000-000000000106',
  property: { id: 'schema:author' },
  value: { type: 'value', content: author.id },
  qualifiers: [],
};

function prepareFeeds(saved = false) {
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(
    owner,
    saved
      ? readingFixture('default', {
          sidebar: {
            ...defaultSidebar,
            feeds: [{
              id: feedId,
              title: 'Book club',
              sources: ['books', 'authors'],
              events: ['releases', 'updates'],
              pinned: true,
              collectionId,
              collectionSources: ['authors'],
            }],
          },
        })
      : undefined,
  );
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === storyKernelOrigin) {
      const route = url.pathname;
      if (route === '/v1/follows')
        return Response.json({
          next: null,
          follows:
            url.searchParams.get('targetType') === 'subject'
              ? [{ state: 'following', targetType: 'subject', targetId: book.id, target: book, reason: 'explicit' }]
              : [],
        });
      if (route === '/v1/collections')
        return Response.json({
          collections: [
            { id: collectionId, curatorAccountId: owner, title: 'Writers group', membershipKind: 'curated' },
          ],
          next: null,
        });
      if (route === '/v1/collections/' + collectionId + '/members')
        return Response.json({ members: [{ subject: author, subjectId: author.id }], next: null });
      if (route === '/v1/accounts' && url.searchParams.get('agent') === author.id)
        return Response.json({ accounts: [] });
      if (route === '/v1/subjects/' + book.id)
        return Response.json({
          subject: {
            id: book.id,
            type: book.type,
            labels: { en: book.label },
            statements: {
              'schema:author': [authorClaim],
              'schema:datePublished': [{
                id: '0193ca00-0000-7000-8000-000000000107',
                property: { id: 'schema:datePublished' },
                value: { type: 'value', content: { time: '+2026-06-03T00:00:00Z', precision: 11, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' } },
                qualifiers: [],
              }],
            },
          },
        });
      if (route === '/v1/subjects/' + book.id + '/hostedCatalogues')
        return Response.json({ subjectId: book.id, items: [] });
      if (route === '/v1/subjects/' + author.id + '/links')
        return Response.json({
          links: [{
            subject: book.id,
            property: authorClaim.property.id,
            statement: authorClaim.id,
            assertion: authorClaim,
            summary: { id: book.id, type: book.type, label: { value: book.label } },
          }],
          freshness: { caught_up: true },
        });
      if (route === '/v1/subjects/' + book.id + '/links')
        return Response.json({ links: [], freshness: { caught_up: true } });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    settings();
    requests();
  };
}

export const Activity: StoryObj<typeof meta> = {
  name: 'One release from a followed book and a collected author',
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path={`/feeds/${feedId}`} prepareFixture={() => prepareFeeds(true)} />
  ),
};

export const Sources: StoryObj<typeof meta> = {
  name: 'Pinned feed sources',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path={`/feeds/${feedId}?view=sources`}
      prepareFixture={() => prepareFeeds(true)}
    />
  ),
};

export const BookClub: StoryObj<typeof meta> = {
  tags: ['interaction'],
  name: 'Followed books and writers from a collection',
  render: () => <PageStory visitor="Signed In" accountId={owner} path="/feeds/books" prepareFixture={() => prepareFeeds()} />,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: m.curation_puck_duplicate() }));
    const editor = within(await body.findByRole('dialog', { name: m.feeds_new() }));
    const name = editor.getByRole('textbox', { name: m.library_label_name() });
    await userEvent.clear(name);
    await userEvent.type(name, 'Book club');
    for (const group of [m.feeds_sources(), m.feeds_choose_members()]) {
      if (group === m.feeds_choose_members()) await userEvent.click(editor.getByText(group, { selector: 'summary' }));
      const fieldset = within(editor.getByRole('group', { name: group }));
      await userEvent.click(fieldset.getByRole('checkbox', { name: m.feeds_authors() }));
    }
    const choice = await editor.findByRole('option', { name: 'Writers group' });
    await userEvent.selectOptions(editor.getByRole('combobox'), choice);
    await userEvent.click(editor.getByRole('button', { name: m.library_copy_save() }));
    await main.findByRole('heading', { name: 'Book club', level: 1 });
    expect(readingPageFixture()?.current().sidebar?.feeds).toMatchObject([
      { title: 'Book club', pinned: true, collectionId, collectionSources: ['authors'], sources: ['books', 'authors'] },
    ]);
    const release = (await main.findByRole('heading', { name: book.label })).closest('li')!;
    await expect(within(release).getByRole('link', { name: author.label })).toBeVisible();
    await expect(release).toHaveTextContent(m.realm_question_author());
    await userEvent.click(await main.findByRole('tab', { name: m.feeds_sources() }));
    const tab = within(await main.findByRole('tabpanel', { name: m.feeds_sources() }));
    for (const { label, id } of [author, book]) {
      const link = await tab.findByRole('link', { name: new RegExp(label) });
      await expect(link).toHaveTextContent(
        id === author.id ? m.feeds_selected_collection() : m.library_following_heading(),
      );
      await expect(link.getAttribute('href')).toContain('/subjects/' + id + '/');
    }
  },
};
