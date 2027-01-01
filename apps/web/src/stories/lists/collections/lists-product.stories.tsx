import { readingTarget } from '@rezics/operations/resource';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicSummary, longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import { prepareCollectionDirectory } from '../../../kernel/fake/a-collection-review';
import { interruptNextGuideNote, setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import {
  exactCollectionShare,
  exactCollectionShareFixture,
  type CalendarCase,
} from '../../../kernel/fake/collection-exact-share';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { changeSession } from '../../../library/collections/reader/collection-public-reading/session-notes';
import { m } from '../../../paraglide/messages.js';
import { productLink } from '../../../product-entry-navigation';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Lists/Collections/Lists',
  id: 'pages-lists-product',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepareOwner(empty = false, ruleWindows = false) {
  setCollectionStoryMode(empty ? 'first-guide' : 'many', empty);
  setLibraryNavigationStoryState({
    builtins: empty ? 'none' : 'everything-liked',
    collectionCount: empty ? 0 : 2,
    directoryPages: !empty,
    ruleWindows,
    pinCount: 0,
    previews: 'recorded',
  });
  return () => {
    setCollectionStoryMode('many');
    setLibraryNavigationStoryState({});
  };
}

const first = () => prepareOwner(true);
const archive = () => prepareOwner();

export const MyLists: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/collections/mine" prepareFixture={archive} />
  ),
};

const filteredWindows = () => prepareOwner(false, true);
export const FilteredWindows: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/collections/mine?layout=previews"
      prepareFixture={filteredWindows}
    />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement);
    await page.findAllByText('Le cinéma de la rive gauche');
    const links = () => Array.from(canvasElement.querySelectorAll<HTMLAnchorElement>('[data-collection-pager] a'));
    const link = async (cursor: string) => {
      await waitFor(() => expect(links().some((row) => row.href.includes('cursor=' + cursor))).toBe(true));
      return links().find((row) => row.href.includes('cursor=' + cursor))!;
    };
    await userEvent.click(await link('directory-40'));
    const back = await link('directory-20');
    await expect(links().some((row) => row.href.includes('cursor=directory-40'))).toBe(false);
    await userEvent.click(back);
    await page.findAllByText('Le cinéma de la rive gauche');
  },
};
export const LimitedWindows: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/collections/mine?layout=previews&cursor=directory-80"
      prepareFixture={filteredWindows}
    />
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByText(m.collection_lists_page_empty())).toBeVisible();
    await expect(canvasElement.querySelector('[data-collection-pager] a[href*="cursor=directory-160"]')).toBeVisible();
  },
};
export const FirstList: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/collections/mine" prepareFixture={first} />
  ),
};

function prepareDelayedDirectory() {
  const clear = prepareCollectionDirectory('preparing');
  const release = prepareOwner();
  return () => {
    clear();
    release();
  };
}

export const DiscoveryPreparing: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/collections"
      prepareFixture={prepareDelayedDirectory}
    />
  ),
};

const guide = exactCollectionShareFixture();
const { collection, original, duplicate } = exactCollectionShare;
const list = '/collections/' + collection.id;
const point = list + '/members/' + duplicate.id;
export const OpenSharedList: Story = {
  render: () => <PageStory visitor="Signed Out" path="/collections" prepareFixture={guide.prepare} />,
};
export const ReadInOrder: Story = {
  render: () => <PageStory visitor="Signed Out" path={point + '?view=context'} prepareFixture={guide.prepare} />,
};

const readings = [
  '[readalong 2026-12-01] Chapter 1\nWhy do the adults see a hat?',
  '[readalong 2027-01-12] Chapter 2\nWhat makes the last drawing of the sheep different?',
] as const;
const club = exactCollectionShareFixture({ readings });
const weekly = exactCollectionShareFixture({ readings, paginated: true });

export const ReadingClub: Story = {
  render: () => <PageStory visitor="Signed Out" path={list} previewNewTabs prepareFixture={club.prepare} />,
};

export const ClubByChapter: Story = {
  render: () => <PageStory visitor="Signed Out" path={list} previewNewTabs prepareFixture={weekly.prepare} />,
};

function programmeStory(calendar: CalendarCase): Story {
  const fixture = exactCollectionShareFixture({
    calendar,
    readings: [
      readings[0],
      readings[1].replace(']', ' 01a17a3b-09b4-77bf-a24b-1234ebeab5b2/01a17a3b-09b4-77c0-86c5-123438ddb82b]'),
    ],
  });
  return {
    render: () => <PageStory visitor="Signed Out" path={list} previewNewTabs prepareFixture={fixture.prepare} />,
  };
}

export const ClubProgramme: Story = programmeStory('programme');
export const RescheduledChapter: Story = programmeStory('changed');
export const WithdrawnChapter: Story = programmeStory('withdrawn');
export const RevisedProgramme: Story = programmeStory('revised');
export const LastMinuteChange: Story = programmeStory('last-minute');
export const RepeatedChapter: Story = programmeStory('twins');
export const InterruptedAgenda: Story = programmeStory('interrupted');

export const OpenClubEntry: Story = {
  render: () => <PageStory visitor="Signed Out" path="/collections" previewNewTabs prepareFixture={club.prepare} />,
};

function prepareQuestions() {
  const release = club.prepare();
  const notes = [original, duplicate].map((member, index) => {
    const { day, chapter } = readingTarget(readings[index])!;
    return {
      collectionId: collection.id,
      id: member.id,
      target: 'subject/' + member.subjectId,
      title: member.subject.label.value,
      guide: 'Winter reading club',
      chapter,
      day,
      finished: index === 0,
      question: index ? 'Why a box instead of a sheep?' : 'Who else sees a hat?',
    };
  });
  const created = notes.filter((row) => changeSession(null, row, undefined, row) === 'saved');
  return () => {
    release();
    for (const row of created) changeSession(null, row, row, null);
  };
}

export const CompareSavedReadings: Story = {
  name: 'Compare questions from two readings of the same book',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path="/collections" prepareFixture={prepareQuestions} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByText(m.collection_session_list({ count: 2 })));
    const shelf = canvasElement.querySelector<HTMLElement>('[data-saved-readings]')!;
    const [first, second] = await within(shelf).findAllByRole('listitem');
    const chapter = first!.querySelector('summary')!;
    await userEvent.click(chapter);
    await userEvent.click(await within(first!).findByRole('button', { name: m.collection_session_check() }));
    const current = await within(first!).findByRole('link');
    await userEvent.click(second!.querySelector('summary')!);
    await within(second!).findByText('Why a box instead of a sheep?');
    await expect(current).toBeVisible();
    await expect(club.reads.map((entry) => entry.memberId)).toEqual([original.id]);
    await userEvent.click(chapter);
    await waitFor(() => expect(current).not.toBeInTheDocument());
    await expect(chapter).toHaveFocus();
    await expect(within(second!).getByText('Why a box instead of a sheep?')).toBeVisible();
  },
};

export const RevealFirstChapter: Story = {
  ...OpenClubEntry,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const form = within(await canvas.findByRole('form', { name: m.collection_lists_open() }));
    await userEvent.type(form.getByRole('textbox'), point);
    await userEvent.click(form.getByRole('button', { name: m.collection_lists_go() }));
    const prompt = 'What makes the last drawing of the sheep different?';
    await canvas.findByText('Chapter 2');
    await expect(canvas.queryByText(prompt)).toBeNull();
    await userEvent.click(canvas.getByText(m.collection_lists_reading_reveal(), { selector: 'summary' }));
    await expect(await canvas.findByText(prompt)).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.collection_reading_find_in_collection() }));
    await canvas.findByText('Chapter 1');
    await expect(canvas.queryByText(prompt)).toBeNull();
    const [first] = canvas.getAllByText(m.collection_lists_reading_reveal(), { selector: 'summary' });
    await userEvent.click(first!);
    await expect(await canvas.findByText('Why do the adults see a hat?')).toBeVisible();
    await expect(canvas.queryByText(prompt)).toBeNull();
    await expect(club.listCursors).toHaveLength(0);
  },
};

export const ContinueSharedList: Story = {
  ...OpenSharedList,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const form = within(await canvas.findByRole('form', { name: m.collection_lists_open() }));
    const field = form.getByRole('textbox');
    const open = form.getByRole('button', { name: m.collection_lists_go() });
    await userEvent.type(field, 'https://example.org' + point);
    await userEvent.click(open);
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(guide.reads).toHaveLength(0);
    await userEvent.clear(field);
    const fragment = '#collection-member-' + duplicate.id;
    await userEvent.type(field, point + '?layout=list&cursor=expired&returnTo=private' + fragment);
    await userEvent.click(open);
    const context = await canvas.findByRole('link', { name: m.collection_reading_find_in_collection() });
    await expect(context).toHaveAttribute('href', '/' + getLocale() + point + '?layout=list&view=context');
    await expect(canvasElement.querySelector('[data-slot="collection-member-note"]')).toHaveTextContent(
      duplicate.note,
      { normalizeWhitespace: false },
    );
    await userEvent.click(context);
    const previous = await canvas.findByRole('link', { name: m.collection_lists_previous() });
    await expect(previous).toHaveAttribute(
      'href',
      '/' + getLocale() + list + '/members/' + original.id + '?layout=list#collection-member-' + original.id,
    );
    await userEvent.click(previous);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="collection-member-note"]')).toHaveTextContent(original.note!),
    );
    await expect(guide.reads.at(-1)).toMatchObject({ memberId: original.id, hasAuthorization: false });
    await expect(guide.listCursors).toHaveLength(0);
  },
};

export const CreateAfterInterruption: Story = {
  ...FirstList,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    await userEvent.click(await main.findByRole('link', { name: m.collection_lists_new() }));
    const title = await main.findByRole('textbox', { name: m.library_collection_title() });
    const value = 'One winter, two readings';
    await userEvent.type(title, value);
    await userEvent.click(main.getByRole('link', { name: m.collection_lists_mine() }));
    const prompt = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(prompt).getByRole('button', { name: m.library_collection_draft_navigation_stay() }));
    await expect(title).toHaveValue(value);
    await userEvent.click(main.getByText(m.library_visibility_private(), { selector: 'strong' }));
    await userEvent.click(main.getByRole('button', { name: m.library_collection_create() }));
    await expect(await main.findByRole('heading', { name: value, level: 1 })).toBeVisible();
    await expect(main.getByRole('link', { name: m.collection_lists_mine() })).toHaveAttribute(
      'href',
      '/' + getLocale() + '/collections/mine',
    );
    await expect(main.queryByRole('button', { name: m.collection_reading_public_order() })).toBeNull();
    await userEvent.click(await main.findByRole('button', { name: m.library_collection_add_items() }));
    await expect(await main.findByRole('combobox', { name: m.library_collection_find_subject() })).toBeVisible();
  },
};

// Reuse the site's actual output policy. A Library return would leave this preview for Main.
function onListsHost({ router }: PageStoryContext) {
  const site = {
    entry: { mode: 'site', product: 'lists', origin: window.location.origin },
    website: 'https://main.rezics.invalid',
  } as const;
  router.update({
    ...router.options,
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => productLink(localizeUrl(url), site),
    },
  });
}

const later = '/collections/mine?layout=previews&cursor=winter-reading';
export const LaterPrivateGuide: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={later} prepareFixture={first} onReady={onListsHost} />
  ),
};

export const ReturnAfterSaving: Story = {
  ...LaterPrivateGuide,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const directory = '/' + getLocale() + later;
    const mine = () => main.findByRole('link', { name: m.collection_lists_mine() });
    const newList = await main.findByRole('link', { name: m.collection_lists_new() });
    await userEvent.click(newList);
    const title = await main.findByRole('textbox', { name: m.library_collection_title() });
    await expect(await mine()).toHaveAttribute('href', directory);
    const label = 'Two journeys in winter';
    await userEvent.type(title, label);
    await userEvent.click(main.getByText(m.library_visibility_private(), { selector: 'strong' }));
    await userEvent.click(main.getByRole('button', { name: m.library_collection_create() }));
    await main.findByRole('heading', { level: 1, name: label });
    const rows = () => canvasElement.querySelectorAll<HTMLElement>('[data-collection-member-id]');
    const body = within(canvasElement.ownerDocument.body);
    for (const note of ['Start with the train scene.', 'Read the scene again.']) {
      const count = rows().length;
      await userEvent.click(await main.findByRole('button', { name: m.library_collection_add_items() }));
      const form = within(await main.findByRole('form', { name: m.library_collection_add_items() }));
      await userEvent.type(form.getByRole('combobox', { name: m.library_collection_find_subject() }), 'Snow');
      await userEvent.click(await body.findByRole('option', { name: /Snow Country/ }));
      await userEvent.click(form.getByText(m.library_member_note(), { selector: 'summary' }));
      const draft = form.getByRole('textbox', { name: m.library_member_note() });
      await userEvent.type(draft, note);
      if (!count) {
        await userEvent.click(await mine());
        const prompt = await body.findByRole('alertdialog');
        await userEvent.click(
          within(prompt).getByRole('button', { name: m.library_collection_draft_navigation_stay() }),
        );
        await expect(draft).toHaveValue(note);
      }
      await userEvent.click(form.getByRole('button', { name: m.library_collection_add_selected() }));
      await waitFor(() => expect(rows()).toHaveLength(count + 1));
    }
    const second = rows()[1]!.dataset.collectionMemberId!;
    const returnToRow = async () => {
      const link = await mine();
      await expect(link).toHaveAttribute('href', directory);
      await userEvent.click(link);
      const result = await main.findByRole('link', { name: label });
      await waitFor(() => expect(result).toHaveFocus());
      return result;
    };
    await userEvent.click(await returnToRow());
    await waitFor(() => expect(rows()[1]).toHaveAttribute('data-collection-member-id', second));
    await userEvent.click(rows()[1]!.querySelector('[data-collection-detail-opener]')!);
    await userEvent.click(await main.findByRole('button', { name: m.collection_reading_edit_item() }));
    const item = await main.findByDisplayValue('Read the scene again.');
    await userEvent.clear(item);
    const updated = 'What changed in the reflection?';
    await userEvent.type(item, updated);
    interruptNextGuideNote();
    await userEvent.click(main.getByRole('button', { name: m.library_collection_save() }));
    const retry = await main.findByRole('button', { name: m.collection_save_retry_original() });
    await expect(item).toHaveValue(updated);
    await userEvent.click(retry);
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement === rows()[1]).toBe(true));
    await expect(rows()[1]).toHaveAttribute('data-collection-member-id', second);
    await expect(rows()[1]).toHaveTextContent(updated);
    await expect(rows()[0]).toHaveTextContent('Start with the train scene.');
    await returnToRow();
  },
};

function archivedUnavailable() {
  const restore = archive();
  setCollectionStoryMode('hidden');
  return restore;
}

export const ReturnAfterWithdrawal: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/collections/mine?layout=rows&title=Books&cursor=directory-100"
      prepareFixture={archivedUnavailable}
      onReady={onListsHost}
    />
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const result = () => canvasElement.querySelector<HTMLAnchorElement>(`[data-collection-row="${collection.id}"] a`);
    await waitFor(() => expect(result()).toBeVisible());
    const clean = '/' + getLocale() + '/collections/mine';
    await expect(new URL(result()!.href).searchParams.get('returnTo')).toBe(clean);
    await userEvent.click(result()!);
    const back = await main.findByRole('link', { name: m.collection_lists_mine() });
    await expect(back).toHaveAttribute('href', clean);
    await expect(main.getByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await userEvent.click(back);
    await waitFor(() => expect(result()).toHaveFocus());
    await expect(canvas.getByRole('searchbox', { name: m.library_collections_search() })).toHaveValue('Books');
  },
};

export const LegacyLibraryReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => {
    const legacy = `/${getLocale()}/library/collections?title=Confidential&cursor=private-owner`;
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        path={list + '?' + new URLSearchParams({ returnTo: legacy })}
        prepareFixture={archivedUnavailable}
        onReady={onListsHost}
      />
    );
  },
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    const back = await main.findByRole('link', { name: m.collection_lists_mine() });
    await expect(back).toHaveAttribute('href', '/' + getLocale() + '/collections/mine');
    await expect(main.getByRole('heading', { name: m.not_found_heading() })).toBeVisible();
  },
};

function prepareReading() {
  prepareLongSerial();
  const reset = prepareClassicBookFixture();
  const club = exactCollectionShareFixture({
    publication: { id: longSerial.revised, label: classicSummary(longSerial.revised).label.value },
    readings: [
      '[readalong 2027-01-12] No. 7 · Afterword\nWho put the notes together?',
      '[readalong 2027-01-19] No. 7 · Afterword\nWhat would you keep?',
    ],
  }).prepare();
  return () => {
    club();
    reset();
  };
}
function editionTab(url: URL) {
  if (!deLocalizeUrl(url).pathname.startsWith('/subjects/' + longSerial.revised + '/')) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set('id', 'pages-lists-product--read-together');
  preview.searchParams.set('globals', 'locale:' + getLocale());
  preview.searchParams.set('edition', url.pathname + url.search);
  return preview;
}
function selectedEdition() {
  const path = new URLSearchParams(window.location.search).get('edition');
  if (path?.startsWith('/' + getLocale() + '/subjects/' + longSerial.revised + '/')) return path;
  return list;
}
export const ReadTogether: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={selectedEdition()}
      prepareFixture={prepareReading}
      previewNewTabs={editionTab}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  ),
};
