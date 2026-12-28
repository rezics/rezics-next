import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { prepareSubjectCollections } from '../../../kernel/fake/collection-subject-choice';
import { likeVisit } from '../../support/like-visit';
import { collectionItemCount } from '../../../shell/collection-item-count';
import { getLocale } from '../../../paraglide/runtime.js';
import { readerStateText } from '../../../shell/reader-facts';
import { m } from '../../../paraglide/messages.js';
import {
  BOOK_CANDIDATE_SUBJECT_IDS,
  BOOK_CANDIDATE_ZONE_IDS,
  bookZoneName,
} from '../../../kernel/fake/zone-candidates/book';

const meta = {
  title: 'Zones/Source Previews/Books',
  id: 'zones-candidates-books',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `${bookZoneName}. Fictional source responses for the Books starter and a reading group’s custom Home.`,
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function zonePath(zoneId: string, route = ''): string {
  return `/zones/${zoneId}${route ? `/${route}` : ''}`;
}

async function notFoundState({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const main = within(canvasElement).getByRole('main');
  await within(main).findByText(/not found/i);
  await expect(main).not.toHaveTextContent(/The Archive of Quiet Stars|The Mapmaker’s Winter/);
}

export const AdmittedFictionalPreview = {
  name: 'Home',
  parameters: {
    docs: {
      description: {
        story:
          'A synthetic admitted-source response for development preview only; it does not establish an official Books site or a public live catalogue.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.admitted)} previewNewTabs />,
} satisfies Story;

const reader = likeVisit(true);
function prepareShelf() {
  const stopReader = reader.prepareFixture();
  const stopShelf = prepareSubjectCollections(false, 'first');
  return () => {
    stopShelf();
    stopReader();
  };
}

export const Member: Story = {
  name: 'Reading room as a member',
  render: () => (
    <PageStory
      visitor="Signed In"
      {...reader}
      prepareFixture={prepareShelf}
      path={zonePath(BOOK_CANDIDATE_ZONE_IDS.admitted)}
      previewNewTabs
    />
  ),
};

export const CreateFirstCollection: Story = {
  ...Member,
  name: 'Keep a book on the second page',
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const title = 'Night train favourites';
    const prince = () => page.findByRole('link', { name: /^The Little Prince/ });
    await userEvent.click(await page.findByRole('link', { name: 'All books' }));
    await userEvent.click(await page.findByRole('link', { name: m.library_next_page() }));
    const item = await prince();
    item.focus();
    await userEvent.keyboard('{Enter}');
    const opener = await page.findByRole('button', {
      name: m.library_subject_add_collection(),
    });
    await waitFor(() => expect(opener).toHaveAttribute('data-add-to-collection'));
    const shelf = await page.findByRole('combobox', { name: m.library_subject_entry() });
    await expect(shelf).toHaveTextContent(readerStateText('schema:Book', 'completed', getLocale())!);
    await expect(canvasElement).not.toHaveTextContent(m.subject_rating_control_preparing());
    await expect(canvasElement).not.toHaveTextContent(m.subject_synopsis_unavailable());
    await expect(canvasElement).toHaveTextContent('A poetic novella');
    await userEvent.click(opener);
    await userEvent.click(await body.findByRole('link', { name: m.library_collection_new() }));
    await userEvent.type(await body.findByRole('textbox', { name: m.library_collection_title() }), title);
    await userEvent.click(await body.findByRole('button', { name: m.library_collection_create() }));
    const confirm = await body.findByRole('button', { name: m.library_subject_add_private() });
    const panel = within(await body.findByRole('dialog', { name: m.library_subject_add_collection() }));
    await expect(confirm.closest('[role="dialog"]')).toHaveTextContent(title);
    await userEvent.click(confirm);
    await panel.findByText(m.library_subject_collection_added());
    const target = await panel.findByRole('button', { name: /^Night train favourites/ });
    await expect(target).toHaveTextContent(m.library_visibility_private());
    await expect(target).not.toHaveTextContent(collectionItemCount(0));
    await userEvent.click(panel.getByRole('button', { name: m.library_destination_inspect_named({ title }) }));
    await expect(panel.getByText(m.library_destination_heading()).closest('section')).not.toHaveTextContent(
      collectionItemCount(0),
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
    const back = await page.findByRole('link', { name: m.zone_subject_return({ name: 'Works' }) });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await prince();
    await waitFor(() => expect(returned).toHaveFocus());
  },
};

export const Printings: Story = {
  name: 'Choose a printing beside a filtered list',
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.printings)} previewNewTabs />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const shelf = within(await within(canvasElement).findByRole('group', { name: 'Winter reading' }));
    const { winter, illustrated, paperback } = BOOK_CANDIDATE_SUBJECT_IDS;
    for (const [name, id] of [
      ['The Mapmaker’s Winter · ' + m.discovery_work_context_kind_work(), winter],
      [/Illustrated edition \(2023\)/, illustrated],
      [/Paperback \(2017\)/, paperback],
    ] as const) {
      const link = shelf.getByRole('link', { name });
      const url = new URL(link.getAttribute('href')!, window.location.href);
      expect(url.pathname).toContain('/subjects/' + id);
      expect(new URL(url.searchParams.get('via')!, url).searchParams.get('focus')).toBe('winter.' + id);
    }
  },
};

export const Editions: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.admitted, 'editions')} previewNewTabs />
  ),
};

async function laterTitle(canvasElement: HTMLElement, route: 'Works' | 'Editions') {
  const main = within(canvasElement);
  const next = await main.findByRole('link', { name: m.library_next_page() });
  expect(canvasElement.querySelectorAll('[data-slot="type-list"] a[href*="/subjects/"]')).toHaveLength(12);
  next.focus();
  await userEvent.keyboard('{Enter}');
  const title = 'The Mapmaker’s Winter';
  const choices =
    route === 'Works'
      ? [{ id: BOOK_CANDIDATE_SUBJECT_IDS.winter, format: '' }]
      : [
          { id: BOOK_CANDIDATE_SUBJECT_IDS.illustrated, format: 'Illustrated edition (2023)' },
          { id: BOOK_CANDIDATE_SUBJECT_IDS.paperback, format: 'Paperback (2017)' },
        ];
  for (const { id, format } of choices) {
    const find = () => main.findByRole('link', { name: format ? title + ' · ' + format : /^The Mapmaker’s Winter/ });
    const item = await find();
    const href = new URL(item.getAttribute('href')!, window.location.href);
    const source = href.searchParams.get('via')!;
    expect(source).toContain('/' + route.toLowerCase() + '?cursor=');
    expect(href.pathname).toContain('/subjects/' + id);
    expect(new URL(source, href).searchParams.get('focus')).toBe(route.toLowerCase() + '.' + id);
    item.focus();
    await userEvent.keyboard('{Enter}');
    const back = await main.findByRole('link', { name: m.zone_subject_return({ name: route }) });
    expect(back).toHaveAttribute('href', source);
    await main.findByRole('heading', { name: title, level: 1 });
    if (format) {
      expect(canvasElement).toHaveTextContent(format);
    } else {
      const save = await main.findByRole('link', { name: 'Sign in to save' });
      const destination = new URL(save.getAttribute('href')!, window.location.href).searchParams.get('return_to');
      expect(destination).toBe(href.pathname + href.search);
    }
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await find();
    await waitFor(() => expect(returned).toHaveFocus());
  }
}

export const BookReturn: Story = {
  render: AdmittedFictionalPreview.render,
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement);
    const statistic = await main.findByRole('link', { name: '16 Books' });
    const shelf = main.getByRole('link', { name: 'All books' });
    expect(statistic).toHaveAttribute('href', shelf.getAttribute('href'));
    await userEvent.click(shelf);
    await laterTitle(canvasElement, 'Works');
  },
};

export const EditionsReturn: Story = {
  render: AdmittedFictionalPreview.render,
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await followZoneMenu(canvasElement, 'Editions');
    await laterTitle(canvasElement, 'Editions');
    await followZoneHome(canvasElement);
    await within(canvasElement).findByRole('link', { name: 'All books' });
  },
};

export const ReadyEmpty: Story = {
  name: 'Empty Home',
  globals: { locale: 'en' },
  parameters: {
    docs: {
      description: {
        story:
          'The source read succeeds and returns no book works. The empty result is distinct from gate closure and owner unavailability.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.readyEmpty)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    await within(main).findByRole('heading', { name: bookZoneName, level: 1 });
    expect(main.querySelector('a[href*="/subjects/"]')).toBeNull();
    await expect(within(main).getByRole('link', { name: '0 Books' })).toBeVisible();
  },
};

export const Sparse: Story = {
  name: 'Sparse Home',
  parameters: {
    docs: {
      description: {
        story:
          'One fictional Book work is returned with optional author, publication date and word-count facts absent.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.sparse)} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    await within(main).findByRole('heading', { name: bookZoneName, level: 1 });
    expect(main.querySelectorAll('a[href*="/subjects/"]')).toHaveLength(1);
    await within(main).findByRole('link', { name: /^The Mapmaker’s Winter/ });
  },
};

export const PrivateConcealed: Story = {
  name: 'Concealed Private Zone',
  tags: ['!dev', '!autodocs'],
  parameters: {
    docs: {
      description: {
        story:
          'An unreadable private Zone returns the same concealed 404 as a missing Zone and discloses no shell or book content.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.private)} />,
  play: notFoundState,
};

export const MissingConcealed: Story = {
  name: 'Missing Zone',
  tags: ['!dev', '!autodocs'],
  parameters: {
    docs: {
      description: {
        story:
          'A missing Zone returns the same concealed 404 as an unreadable private Zone and discloses no shell or book content.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={zonePath(BOOK_CANDIDATE_ZONE_IDS.missing)} />,
  play: notFoundState,
};
