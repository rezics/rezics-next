import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { labelVisit, prepareRealmBookLabels } from '../../../kernel/fake/realm-book-labels';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory, pageReady } from '../../page';
import { atView, BookStory, visit } from '../../support/book-showcase-story';
import { bookShelfState } from '../../support/book-shelf';
import { chooseSelectOptionByName } from '../../support/select-option';

const admitted = [
  'realm.book_labels',
  'realm.decide_book_label',
  'personal_library',
  'collections',
  'reading_progress',
];
type Canvas = { canvasElement: HTMLElement };

async function categories(context: Canvas) {
  await atView(context, 'overview');
  await visit(context, 'classification');
  await waitFor(() =>
    expect(within(context.canvasElement).getByRole('button', { name: m.realm_book_label_title() })).toBeVisible(),
  );
}

async function labelDialog(context: Canvas) {
  const body = within(context.canvasElement.ownerDocument.body);
  return within(await body.findByRole('dialog', { name: m.realm_book_label_title() }));
}

async function chooseRealm(dialog: ReturnType<typeof within>, address: string) {
  const trigger = await dialog.findByRole('button', { name: m.realm_picker_choose() });
  await userEvent.click(trigger);
  const directory = within(trigger.ownerDocument.body);
  await userEvent.type(await directory.findByLabelText(m.realm_picker_input()), address);
  await userEvent.click(directory.getByRole('button', { name: m.home_realm_lookup() }));
  await userEvent.click(await directory.findByRole('button', { name: m.home_realm_select() }));
}

const meta = {
  title: 'Book/Works/Realm labels',
  parameters: {
    layout: 'fullscreen',
    admitted,
    docs: {
      description: {
        component: 'See which labels a Realm manager chose for a book and follow a label to other books in that Realm.',
      },
    },
  },
  beforeEach: prepareRealmBookLabels,
  play: categories,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Club: Story = {
  parameters: {
    admitted: [...admitted, 'realm.discussion_subjects'],
    docs: {
      description: {
        story:
          'Choose night-ferry. This protected club starts with no genres and two pages of topics, including two namesakes. Paste 0193b000-0000-7000-8000-000000000963 to review Night watches.',
      },
    },
  },
  render: () => <BookStory />,
};

export const ReadOnlyManager: Story = {
  ...Club,
  parameters: {
    admitted: ['realm_book_labels', 'realm.book_labels', 'personal_library', 'collections', 'reading_progress'],
    docs: {
      description: {
        story:
          'Open night-ferry to browse its labels with a read-only session. Search and Review are unavailable even for the Realm manager.',
      },
    },
  },
};

export const Unclassified: Story = {
  render: () => <BookStory state="sparse" />,
  parameters: {
    docs: {
      description: {
        story: 'No editorial labels and no Realm endorsements. Review a Concept by ID to make the first decision.',
      },
    },
  },
};

const work = classicBooks[0]!;
const reader = { visitor: 'Signed In', accountId: participationAccountId, credentialMode: 'session' } as const;
const discussionPath = () =>
  `/${getLocale()}/realms/${interfaceRealmId}?view=classification&type=schema%3ABook&subject=${work.id}`;
const onDiscussionPage = () => new URLSearchParams(window.location.search).get('visit') === discussionPath();

function discussionTab(url: URL) {
  if (url.pathname + url.search !== discussionPath()) return;
  const tab = new URL(window.location.href);
  tab.searchParams.set('visit', discussionPath());
  return tab;
}

function readerStory(directory?: 'realm_discussion_directory' | 'realm.discussion_subjects'): Story {
  return {
    parameters: {
      admitted: directory ? [...admitted, directory] : admitted,
      docs: { description: { story: 'Read the labels chosen by Readers Across Languages without management rights.' } },
    },
    render: () => {
      if (onDiscussionPage()) return <PageStory {...reader} path={discussionPath()} />;
      const locale = getLocale();
      const label = classicSummary(work.id, locale).label.value;
      return (
        <PageStory
          {...reader}
          prepareSessionOnEntry
          previewNewTabs={discussionTab}
          prepareFixture={prepareClassicBookFixture}
          path={subjectViewHref({ id: work.id, label }, locale, 'overview')}
          audienceFixture="classic"
          ratingsFixture="subject-ratings-global"
        />
      );
    },
    play: async (context) => {
      if (onDiscussionPage()) return pageReady(context);
      await bookShelfState(context);
      await categories(context);
      const canvas = within(context.canvasElement);
      await userEvent.click(canvas.getByRole('button', { name: m.realm_book_label_title() }));
      const dialog = await labelDialog(context);
      await chooseRealm(dialog, interfaceRealmAddress);
      await expect(await dialog.findByText(m.realm_book_label_authorship())).toBeVisible();
      await expect(dialog.queryByRole('combobox', { name: m.realm_book_label_search() })).toBeNull();
      await expect(dialog.queryByText(m.realm_publication_review_button())).toBeNull();
      if (directory) {
        const action = await dialog.findByText(m.realm_book_label_discussions());
        await expect(action).toHaveAttribute('href', discussionPath());
        await expect(action).toHaveAttribute('target', '_blank');
      } else await expect(dialog.queryByText(m.realm_book_label_discussions())).toBeNull();
      const genre = dialog.getByText('Literary fiction');
      await userEvent.click(genre);
      await expect(await dialog.findByText('War and Peace')).toBeVisible();
      await expect(dialog.getByText(m.realm_book_label_authorship())).toBeVisible();
      await expect(dialog.queryByText(m.realm_book_label_discussions())).toBeNull();
      await userEvent.click(dialog.getByRole('button', { name: m.subject_connections_return() }));
      await waitFor(() => expect(dialog.getByText('Literary fiction').closest('button')).toHaveFocus());
    },
  };
}

export const Reader = readerStory('realm_discussion_directory');
export const PrivateDirectory = readerStory('realm.discussion_subjects');
export const WithoutDirectory = readerStory();

async function returnToTab(dialog: ReturnType<typeof within>) {
  const before = labelVisit.reads.length;
  const current = labelVisit.reads.at(-1);
  const previous = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  window.dispatchEvent(new Event('blur'));
  try {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(dialog.queryByText(/^r\//)).toBeNull());
    await expect(labelVisit.reads).toHaveLength(before);
  } finally {
    if (previous) Object.defineProperty(document, 'visibilityState', previous);
    else Reflect.deleteProperty(document, 'visibilityState');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  }
  await waitFor(() => expect(labelVisit.reads.slice(before)).toEqual([current]));
}

function hideSelectedConcept() {
  const selected = new URL(labelVisit.reads.at(-1)!).searchParams.get('conceptId');
  if (!selected) throw new Error('Expected a single Concept in the current visit.');
  labelVisit.hidden = selected;
}

export const ReturnToRealmLabels: Story = {
  ...Reader,
  name: 'Interaction · return to a topic, change clubs and recover an unconfirmed withdrawal',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await Reader.play!(context);
    if (onDiscussionPage()) return;
    const dialog = await labelDialog(context);
    await chooseSelectOptionByName(
      dialog.getByRole('combobox', { name: m.realm_book_label_type() }),
      m.realm_book_label_topic(),
    );
    await dialog.findByText('Family relationships');
    dialog.getByText(m.realm_book_label_discussions()).focus();
    await returnToTab(dialog);
    await expect(await dialog.findByText(m.realm_book_label_discussions())).toHaveFocus();
    await userEvent.click(await dialog.findByText('Family relationships'));
    await dialog.findByText('War and Peace');
    hideSelectedConcept();
    await returnToTab(dialog);
    await expect(await dialog.findByText(m.realm_publication_check_denied())).toBeVisible();
    await expect(dialog.queryByText('War and Peace')).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: m.subject_connections_return() }));
    await dialog.findByText(m.realm_book_label_empty());
    await userEvent.click(await dialog.findByRole('button', { name: m.realm_publication_change() }));
    await chooseRealm(dialog, 'r/night-ferry');
    await expect(await dialog.findByText('Night watches')).toBeVisible();
    await expect(dialog.getByText('r/night-ferry')).toBeVisible();
    await expect(dialog.queryByText('Family relationships')).toBeNull();
    await expect(dialog.queryByText(m.realm_book_label_discussions())).toBeNull();

    await userEvent.click(dialog.getByText(m.realm_publication_review_button()));
    const withdraw = await dialog.findByRole('button', { name: m.realm_book_label_withdraw() });
    labelVisit.loseReceipt = true;
    await userEvent.click(withdraw);
    await dialog.findByText(m.realm_book_label_uncertain());
    await returnToTab(dialog);
    await expect(await dialog.findByText(m.realm_book_label_uncertain())).toBeVisible();
    await expect(dialog.queryByText(m.realm_book_label_active())).toBeNull();
    await expect(dialog.queryByText(m.realm_book_label_inactive())).toBeNull();
    await expect(labelVisit.writes).toHaveLength(1);
    const [intent] = labelVisit.writes;
    await userEvent.click(dialog.getByRole('button', { name: m.contribution_retry() }));
    await expect(await dialog.findByText(m.realm_book_label_inactive())).toBeVisible();
    await expect(labelVisit.writes).toEqual([intent, intent]);
    await userEvent.click(dialog.getByRole('button', { name: m.realm_book_label_endorse() }));
    await dialog.findByText(m.realm_book_label_active());
    hideSelectedConcept();
    await returnToTab(dialog);
    await expect(await dialog.findByText(m.realm_publication_check_denied())).toBeVisible();
    await expect(dialog.queryByText('Night watches')).toBeNull();
    await expect(dialog.queryByText(m.realm_book_label_withdraw())).toBeNull();
  },
};
