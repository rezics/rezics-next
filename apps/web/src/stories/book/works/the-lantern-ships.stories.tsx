import { compareEditions } from '../../support/edition-choices';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Suspense, use } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { bodySearch, hostedBookHref, parseCanonicalChapterHref } from '../../../books/reader/address';
import { sameSelection } from '../../../books/reader/source';
import { chapterAddress } from '../../../books/reader/catalogue-contents';
import { characterTrailCopy } from '../../../books/reader/character-trail-copy';
import { m } from '../../../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { prepareChapterPlans } from '../../../kernel/fake/a-chapter-plans';
import { prepareChapterProposals } from '../../../kernel/fake/chapter-annotations';
import {
  afterwordManuscript,
  openingExcerpt,
  prepareWithdrawnRelease,
  releaseStoryChapter,
} from '../../../kernel/fake/hosted-book-release-story';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicSummary, longSerial, prepareLongSerial } from '../../../kernel/fixtures/classic-books';
import { chapterKinds } from '../../../kernel/fixtures/chapter-kinds';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../../features/pages/subject-visit-return';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Book/Works/The Lantern Ships',
  id: 'book-works-the-lantern-ships',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Jump to 1600 or search this fictional 2,000-chapter serial for extras with Mira Vale and Sol Reed. The passage also appears as main text at 16 and in a shorter edition. An interlude shares position 1601. Compare the shorter and expanded editions to follow a reprint to its cited Post version and distinguish two afterwords with the same title.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

let searchVisit: PageStoryContext | undefined;
function captureVisit(context: PageStoryContext) {
  searchVisit = context;
  return () => {
    if (searchVisit === context) searchVisit = undefined;
  };
}

function prepareSerial() {
  const release = prepareStoryServerRequests();
  const close = prepareClassicBookFixture();
  const plans = prepareChapterPlans();
  return () => {
    plans();
    close();
    release();
  };
}

function Serial({
  view,
  guest = false,
  removed = false,
  subject = longSerial.id,
  history = false,
  trail,
}: {
  view?: 'editions' | 'overview' | 'characters';
  guest?: boolean;
  removed?: boolean;
  subject?: string;
  history?: boolean;
  trail?: 'pair' | 'recap' | 'pilot';
}) {
  prepareLongSerial();
  const locale = getLocale();
  const address = (id: string, view: string, query = '') =>
    subjectViewHref({ id, label: classicSummary(id, locale).label.value }, locale, view, query);
  const chapter = longSerial.chapter(1600);
  const stale = new URLSearchParams({
    context: PAGE_GLOBAL_CONTEXT,
    focus: `chapter:${longSerial.membership(2500)}:${chapter}:1600`,
  });
  const path = removed
    ? withSubjectVisitReturn(
        address(chapter, 'overview'),
        address(longSerial.id, 'contents', stale.toString()) + '#literary-reader',
        locale,
      )
    : trail
      ? address(
          subject,
          'contents',
          new URLSearchParams({
            context: PAGE_GLOBAL_CONTEXT,
            focus:
              trail === 'recap'
                ? 'chapter:recap:' + longSerial.keeper
                : 'chapter:appearance:' + (trail === 'pair' ? longSerial.keeper + ':' : '') + longSerial.pilot,
          }).toString(),
        ) + '#literary-reader'
      : address(subject, view ?? (subject === longSerial.keeper ? 'overview' : 'contents'));
  return (
    <PageStory
      {...(history ? { onReady: captureVisit } : {})}
      previewNewTabs
      {...(guest
        ? { visitor: 'Signed Out' as const }
        : { visitor: 'Signed In' as const, accountId: catalogueContributor, credentialMode: 'session' as const })}
      prepareFixture={prepareSerial}
      path={path}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  );
}

export const Contents: Story = { name: '2,000 chapters', render: () => <Serial /> };
export const HarbourLanterns: Story = {
  name: 'Guest · one essay at three positions',
  render: () => <Serial view="overview" subject={longSerial.chapter(2003)} guest />,
};

function excerptHref({ identity, occurrence }: Awaited<ReturnType<typeof openingExcerpt>>) {
  return hostedBookHref(identity.catalogueId, getLocale(), {
    view: 'chapter',
    release: identity.revisionId,
    occurrence: occurrence.occurrenceId,
    ...bodySearch(occurrence.target),
    bodyLanguage: occurrence.selectedLanguage,
  });
}

function Excerpt() {
  return <PageStory visitor="Signed Out" path={excerptHref(use(openingExcerpt()))} />;
}

export const OpeningExcerpt: Story = {
  name: '1 · Copy the opening excerpt link',
  render: () => (
    <Suspense fallback={null}>
      <Excerpt />
    </Suspense>
  ),
};

function prepareOpeningProposal() {
  const release = prepareClassicBookFixture();
  const reset = prepareChapterProposals({ loseSecondReceipt: false });
  // The Reader copies the preview's public origin. Use it for this visit's canonical citations too.
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const previous = canonical?.href;
  if (canonical) canonical.href = window.location.origin;
  return () => {
    if (canonical && previous) canonical.href = previous;
    reset();
    release();
  };
}

function OpeningProposal() {
  prepareLongSerial();
  const locale = getLocale();
  const id = longSerial.chapter(2003);
  const { value: label, language: lang } = classicSummary(id, locale).label;
  const path = chapterAddress(
    { id, label, lang, statement: longSerial.membership(2010), position: '1' },
    { id: longSerial.revised, label: classicSummary(longSerial.revised, locale).label.value },
    { id: longSerial.revised, locale, context: PAGE_GLOBAL_CONTEXT, spoiler: 0 },
  );
  return (
    <PageStory
      path={path}
      previewNewTabs
      visitor="Signed In"
      credentialMode="session"
      accountId={catalogueContributor}
      prepareFixture={prepareOpeningProposal}
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  );
}

export const LinkOpening: Story = {
  name: '2 · Propose the excerpt for No. 1',
  render: () => <OpeningProposal />,
};

export const PendingOpening: Story = {
  name: 'Interaction · review a pending excerpt and return to its placement',
  tags: ['!dev', 'interaction'],
  render: () => <OpeningProposal />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const parent = () => page.getByRole('combobox', { name: m.book_catalogue_parent() });
    const first = longSerial.membership(2010);
    const book = classicSummary(longSerial.revised, getLocale()).label.value;
    const source = await openingExcerpt();
    const path = excerptHref(source);
    const copied = window.location.origin + path;
    await page.findByText(m.book_catalogue_unlinked());
    await expectSelectValue(parent(), first);
    await userEvent.click(page.getByText(m.chapter_edit_single()));
    await userEvent.click(page.getByText(m.book_catalogue_bind()));
    await userEvent.click(page.getByRole('textbox', { name: m.bd_guide_link() }));
    await userEvent.paste(copied);
    await expect(await page.findByRole('link', { name: source.occurrence.title })).toHaveAttribute('href', path);
    await userEvent.click(page.getByRole('checkbox', { name: m.chapter_edit_placement({ book, position: '1' }) }));
    await userEvent.tab();
    await expect(page.getByRole('button', { name: m.correction_submit() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const receipt = (await page.findByText(m.candidate_unresolved())).closest('[role="status"]');
    await waitFor(() => expect(receipt).toHaveFocus());
    await expect(receipt).toHaveTextContent(m.facts_result_proposed());
    await expect(receipt).toHaveTextContent(m.changes_revision({ revision: '2' }));
    await expect(receipt).toHaveTextContent(source.occurrence.title);
    await expect(receipt).toHaveTextContent(book);
    await expect(receipt).toHaveTextContent(m.book_catalogue_position({ position: '1' }));
    await userEvent.tab();
    await expect(page.getByRole('link', { name: m.changes_view_proposal() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const proposal = await page.findByRole('heading', { name: m.candidate_proposed() });
    const panel = proposal.closest('[data-candidate-panel="proposed"]');
    await expect(panel).toHaveTextContent(m.candidate_unresolved());
    await expect(panel).toHaveTextContent(first);
    await expect(panel?.querySelector('a')).toHaveAttribute('href', copied);
    const back = page.getByRole('link', { name: m.book_reader_back_to_chapter() });
    const via = new URL(back.getAttribute('href')!, window.location.origin).searchParams.get('via')!;
    await expect(new URL(via, window.location.origin).searchParams.get('focus')).toBe(
      `chapter:${first}:${longSerial.chapter(2003)}:1`,
    );
    await userEvent.click(back);
    await page.findByText(m.book_catalogue_unlinked());
    await expectSelectValue(parent(), first);
    await waitFor(() => expect(canvasElement.querySelector('#chapter-record')).toHaveFocus());
    await chooseSelectValue(parent(), longSerial.membership(2016));
    const read = await page.findByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) });
    const url = new URL(read.getAttribute('href')!, window.location.origin);
    url.searchParams.delete('workReturn');
    const unchanged = parseCanonicalChapterHref(url.pathname + url.search);
    const { address } = await releaseStoryChapter('current');
    await expect(unchanged?.input.catalogueId).toBe(address.publication.id);
    await expect(unchanged?.release).toBe(address.publication.releaseRevisionId);
    await expect(sameSelection(unchanged?.selection ?? null, address.selection)).toBe(true);
  },
};

export const Editions: Story = {
  name: 'Compare chapter placements',
  render: () => <Serial view="editions" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('button', { name: m.literary_edition_reading() }, { timeout: 10_000 });
  },
};
export const Volumes: Story = { name: 'Chapters across volumes', render: () => <Serial subject={longSerial.series} /> };
export const Character: Story = { name: 'Mira Vale', render: () => <Serial subject={longSerial.keeper} /> };
export const WorkCast: Story = { name: 'Follow from the cast', render: () => <Serial view="characters" guest /> };
export const MiraVale: Story = {
  name: 'Follow from Mira Vale',
  render: () => <Serial subject={longSerial.keeper} guest />,
};
export const CharacterTrail: Story = { name: 'Sol Reed across chapters', render: () => <Serial trail="pilot" /> };
export const AppearingTogether: Story = {
  name: 'Mira and Sol in the same chapter',
  render: () => <Serial trail="pair" guest />,
};
export const CharacterRecap: Story = {
  name: 'Catch up on Mira',
  parameters: {
    docs: {
      description: {
        story:
          'Try chapter 1601. Choose the first or second entry to include or exclude the interlude. The two appearances of the earlier passage are distinct places to revisit.',
      },
    },
  },
  render: () => <Serial trail="recap" guest />,
};
export const Removed: Story = {
  name: 'Removed placement',
  render: () => <Serial removed />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByText(m.book_catalogue_missing());
    await expectSelectValue(page.getByRole('combobox', { name: m.book_catalogue_parent() }), '');
    await expect(page.queryByText(m.book_catalogue_next())).toBeNull();
  },
};

async function compareChapters(canvasElement: HTMLElement, includePocket = false) {
  const canvas = within(canvasElement);
  const picker = within(
    await compareEditions(canvasElement, [
      longSerial.edition,
      longSerial.revised,
      ...(includePocket ? [longSerial.pocket] : []),
    ]),
  );
  await userEvent.click(await picker.findByRole('tab', { name: m.book_contents_chapters() }));
  const placement = (n: number) =>
    canvasElement.ownerDocument.querySelector<HTMLAnchorElement>(
      `[data-slot="edition-chapters"] a[data-placement="${longSerial.membership(n)}"]`,
    );
  await waitFor(() => expect(placement(2001)).toBeVisible());
  await waitFor(() => expect(placement(2017)).toBeVisible());
  return { canvas, picker, placement };
}

export const EditionPlacements: Story = {
  name: 'Interaction · compare repeated chapters and open the selected Post revision',
  tags: ['!dev', 'interaction'],
  render: () => <Serial view="overview" history />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: (name) => name.startsWith(m.subject_editions()) }));
    const { picker, placement } = await compareChapters(canvasElement);
    const row = (n: number) => placement(n)!.closest('tr');
    await expect(picker.getByText(m.literary_edition_chapters_counts({ chapters: 7, entries: 8 }))).toBeVisible();
    await expect(row(2006)).toBe(row(2010));
    await expect(row(2006)).toBe(row(2016));
    await expect(row(2007)).not.toBe(row(2017));
    await expect(row(2001)).toHaveTextContent(m.literary_edition_chapters_unmatched());
    await expect(placement(2018)).toBeNull();
    const order = picker.getByRole('checkbox', { name: m.literary_edition_chapters_order() });
    await userEvent.click(order);
    const ordered = (n: number) => Array.from(placement(n)!.closest('ol')!.querySelectorAll('a'));
    await expect(ordered(2002).indexOf(placement(2002)!)).toBeLessThan(ordered(2002).indexOf(placement(2003)!));
    await expect(ordered(2011).indexOf(placement(2011)!)).toBeLessThan(ordered(2011).indexOf(placement(2012)!));
    await userEvent.click(order);
    await userEvent.click(picker.getByRole('button', { name: m.disclosure_show_more() }));
    await waitFor(() => expect(placement(2018)).toHaveFocus());
    await expect(row(2001)).toBe(row(2018));
    await userEvent.click(placement(2018)!);
    await page.findByRole('navigation', { name: m.subject_contents() });
    if (!searchVisit) throw new Error('Missing the mounted edition visit');
    searchVisit.router.history.back();
    await waitFor(() => expect(placement(2018)).toHaveFocus());
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('button', {
        name: m.literary_edition_chapters_first(),
      }),
    );
    await waitFor(() => expect(placement(2010)).toBeVisible());
    await userEvent.click(placement(2010)!);
    await page.findByText(m.book_catalogue_unlinked());
    const parent = page.getByRole('combobox', { name: m.book_catalogue_parent() });
    await expectSelectValue(parent, longSerial.membership(2010));
    const readings = () => page.queryAllByRole('link', { name: (name) => name.startsWith(m.book_catalogue_read()) });
    await expect(readings()).toHaveLength(0);
    const restore = prepareWithdrawnRelease();
    try {
      await chooseSelectValue(parent, longSerial.membership(2006));
      await page.findByText(m.book_reader_unavailable());
      await expect(readings()).toHaveLength(0);
    } finally {
      restore();
    }
    await userEvent.click(page.getByRole('button', { name: m.book_reader_retry() }));
    for (const edition of ['earlier', 'current'] as const) {
      if (edition === 'current') await chooseSelectValue(parent, longSerial.membership(2016));
      const { identity, occurrence } = await releaseStoryChapter(edition);
      await waitFor(() => expect(readings()).toHaveLength(1));
      const address = new URL(readings()[0]!.getAttribute('href')!, window.location.origin);
      await expect(address.searchParams.get('release')).toBe(identity.revisionId);
      await expect(address.searchParams.get('occurrence')).toBe(occurrence.occurrenceId);
      await expect(address.searchParams.get('bodyPost')).toBe(occurrence.target.postId);
      await expect(address.searchParams.get('bodyRevision')).toBe(occurrence.target.revisionId);
      await expect(address.searchParams.get('bodySha256')).toBe(occurrence.target.sha256);
      await expect(address.searchParams.get('bodyLanguage')).toBe(occurrence.selectedLanguage);
    }
    await userEvent.click(readings()[0]!);
    await page.findByText((await releaseStoryChapter('current')).text);
    const back = await page.findByRole('link', { name: m.book_reader_back_to_chapter() });
    back.focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    const returned = await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    await waitFor(() => expectSelectValue(returned, longSerial.membership(2016)));
    const contents = within(page.getByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(contents.getByRole('link'));
    await waitFor(() =>
      expect(canvasElement.querySelector(`[data-occurrence="${longSerial.membership(2016)}"] a`)).toHaveFocus(),
    );
  },
};

export const Afterwords: Story = {
  name: 'Interaction · only the cited afterword opens a manuscript',
  tags: ['!dev', 'interaction'],
  render: () => <Serial view="editions" history guest />,
  play: async ({ canvasElement }) => {
    const { canvas, placement } = await compareChapters(canvasElement, true);
    await waitFor(() => expect(placement(2022)).toHaveTextContent('B'));
    await expect(placement(2020)).toHaveTextContent(m.literary_edition_chapters_unknown());
    await expect(placement(2021)).toHaveTextContent(m.literary_edition_chapters_entry({ number: 2 }));
    await expect(placement(2020)!.href).not.toBe(placement(2021)!.href);
    await expect(placement(2023)).toBeNull();
    await userEvent.click(placement(2007)!);
    await canvas.findByText(m.book_catalogue_unlinked());
    if (!searchVisit) throw new Error('Missing the mounted edition visit');
    searchVisit.router.history.back();
    await waitFor(() => expect(placement(2007)).toHaveFocus());
    await userEvent.click(placement(2017)!);
    const { occurrence, text } = await afterwordManuscript();
    const link = await canvas.findByRole('link', { name: (name) => name.includes(occurrence.title) });
    const address = new URL(link.getAttribute('href')!, window.location.origin);
    await expect(address.searchParams.get('bodyDocument')).toBe(occurrence.target.documentId);
    await expect(address.searchParams.has('bodyPost')).toBe(false);
    await userEvent.click(link);
    await expect(await canvas.findByText(text)).toBeVisible();
  },
};

export const ProposeReading: Story = {
  name: 'Interaction · confirm a repeated placement before proposing a reading',
  tags: ['!dev', 'interaction'],
  render: () => <Serial view="overview" subject={longSerial.chapter(2003)} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const parent = await waitFor(async () => {
      const field = page.getByRole('combobox', { name: m.book_catalogue_parent() });
      await expect(field).toBeEnabled();
      return field;
    });
    await chooseSelectValue(parent, longSerial.membership(2016));
    const read = await page.findByRole('link', { name: (label) => label.startsWith(m.book_catalogue_read()) });
    const url = new URL(read.getAttribute('href')!, window.location.origin);
    url.searchParams.delete('workReturn');
    await chooseSelectValue(parent, longSerial.membership(2010));
    await userEvent.click(page.getByText(m.chapter_edit_single()));
    await userEvent.click(page.getByText(m.book_catalogue_bind()));
    await userEvent.click(page.getByRole('textbox', { name: m.bd_guide_link() }));
    await userEvent.paste(url.pathname + url.search);
    await page.findByText(m.chapter_edit_confirm_placement());
    const submit = page.getByRole('button', { name: m.correction_submit() });
    await expect(submit).toBeDisabled();
    const book = classicSummary(longSerial.revised, getLocale()).label.value;
    await userEvent.click(page.getByRole('checkbox', { name: m.chapter_edit_placement({ book, position: '1' }) }));
    await expect(submit).toBeEnabled();
    await chooseSelectValue(parent, longSerial.membership(2016));
    await expect(await page.findByText(m.chapter_edit_changed())).toBeVisible();
    await expect(submit).toBeDisabled();
  },
};

export const Repeated: Story = {
  name: 'Interaction · return to another placement of the same chapter',
  tags: ['!dev', 'interaction'],
  render: () => <Serial history />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    // The reader's preferences can replace the initial Contents window.
    const jumpField = () =>
      waitFor(async () => {
        await expect(searchVisit?.router.state.status).toBe('idle');
        await expect(searchVisit?.queryClient.isFetching()).toBe(0);
        return page.getByRole('textbox', { name: m.book_catalogue_jump() });
      });
    await userEvent.type(await jumpField(), '1600{Enter}');
    const placement = (number: number) =>
      canvasElement.querySelector(`[data-occurrence="${longSerial.membership(number)}"] a`);
    await waitFor(() => expect(placement(1600)).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const book = await waitFor(async () => {
      const field = page.getByRole('combobox', { name: m.book_catalogue_parent() });
      await expect(field).toBeEnabled();
      return field;
    });
    await expectSelectValue(book, longSerial.membership(1600));
    await chooseSelectValue(book, longSerial.membership(16));
    await page.findByText(m.book_catalogue_previous());
    const parent = within(page.getByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(parent.getByRole('link'));
    const field = await jumpField();
    await waitFor(() => expect(placement(16)).toHaveFocus());

    await userEvent.clear(field);
    await userEvent.paste(m.atlas_reader_chapter({ chapter: '１６０２' }).replaceAll(' ', ''));
    await userEvent.keyboard('{Enter}');
    const gap = m.book_catalogue_no_number({ position: '1602' });
    await expect(await page.findByText(gap)).toBeVisible();
    await expect(placement(1603)).not.toHaveAttribute('aria-current');
    await userEvent.clear(field);
    await userEvent.paste(m.atlas_reader_chapter({ chapter: '16 01' }));
    await userEvent.keyboard('{Enter}');
    await expect(field).toHaveAccessibleDescription(m.book_catalogue_number());
    await expect(page.queryByText(gap)).toBeNull();
    await expect(field).toHaveFocus();
    await userEvent.paste(m.atlas_reader_chapter({ chapter: '１６０１' }));
    await userEvent.click(page.getByRole('button', { name: m.book_catalogue_jump() }));
    await waitFor(() => expect(placement(1601)).toHaveFocus());
    await expect(field).toHaveValue('1601');
    // The interlude has the same printed number and a distinct membership.
    await expect(placement(1602)).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: m.book_catalogue_start() }));
    await waitFor(() => expect(placement(1)).toBeVisible());
    await expect(field).toHaveValue('');
    await expect(field).toHaveFocus();
  },
};

export const RecapStop: Story = {
  name: 'Interaction · choose the second entry at a repeated chapter number',
  tags: ['!dev', 'interaction'],
  render: () => <Serial trail="recap" guest />,
  play: async ({ canvasElement }) => {
    const copy = characterTrailCopy[getLocale()];
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: copy.recap }));
    const field = dialog.getByRole('textbox', { name: copy.checkpoint });
    await userEvent.type(field, '１６０２{Enter}');
    const gap = m.book_catalogue_no_number({ position: '1602' });
    await dialog.findByText(gap);
    await userEvent.clear(field);
    await userEvent.type(field, '①６０１{Enter}');
    await expect(dialog.getByRole('alert')).toHaveTextContent(m.book_catalogue_number());
    await expect(dialog.queryByText(gap)).toBeNull();
    await userEvent.clear(field);
    await userEvent.paste(m.atlas_reader_chapter({ chapter: ' ＋０１６０１．００ ' }));
    await userEvent.keyboard('{Enter}');
    const stop = (number: number) => copy.through + ' 1601 · ' + m.literary_edition_chapters_entry({ number });
    await expect(await dialog.findByRole('button', { name: stop(1) })).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: stop(2) }));
    const page = within(canvasElement);
    await page.findByRole('heading', { level: 2, name: stop(2) });
    await expect(await page.findByRole('link', { name: m.atlas_reader_chapter({ chapter: '1601' }) })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: copy.checkpoint }));
    const changed = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: copy.recap }));
    await userEvent.type(changed.getByRole('textbox', { name: copy.checkpoint }), '1600{Enter}');
    await page.findByRole('heading', { level: 2, name: copy.through + ' 1600' });
    await userEvent.click(page.getByRole('button', { name: copy.leave }));
    await page.findByRole('textbox', { name: m.book_catalogue_jump() });
  },
};

export const ExtraWithBoth: Story = {
  name: 'Interaction · extras with two characters in the same chapter',
  tags: ['!dev', 'interaction'],
  render: () => <Serial history />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const trigger = await page.findByRole('button', { name: m.book_chapter_search_open() });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await page.findByRole('textbox', { name: m.book_catalogue_jump() });
    await userEvent.click(trigger);
    const search = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.book_chapter_search_open() }),
    );
    const locale = getLocale();
    const extra = chapterKinds.find(({ member }) => member === 'extra')!;
    const kind = await search.findByRole('button', { name: m.book_chapter_search_kind() });
    await userEvent.click(kind);
    await userEvent.click(await search.findByRole('button', { name: extra.labels[locale]! }));
    await userEvent.click(search.getByRole('button', { name: m.subject_characters() }));
    await expect(kind).toHaveAttribute('aria-expanded', 'true');
    const characters = within(search.getByRole('region', { name: m.subject_characters() }));
    const query = characters.getByRole('searchbox');
    const keeper = classicSummary(longSerial.keeper, locale).label.value;
    await userEvent.type(query, keeper);
    kind.focus();
    await userEvent.keyboard('{Enter}');
    await expect(kind).toHaveAttribute('aria-expanded', 'false');
    await expect(kind).toHaveFocus();
    await expect(characters.getByRole('searchbox')).toHaveValue(keeper);
    await userEvent.clear(query);
    for (const character of [longSerial.keeper, longSerial.pilot]) {
      const name = classicSummary(character, locale).label.value;
      await userEvent.click(await search.findByRole('button', { name }));
    }
    await expect(search.queryByText('The returning captain')).toBeNull();
    await userEvent.click(search.getByRole('checkbox', { name: m.book_chapter_search_all() }));
    await userEvent.click(search.getByRole('button', { name: m.search_submit() }));
    const matches = () => canvasElement.querySelectorAll<HTMLAnchorElement>('[data-slot="chapter-search-results"] a');
    await waitFor(() => expect(matches()).toHaveLength(1), { timeout: 5000 });
    await expect(matches()[0]).toHaveTextContent('1600');
    await userEvent.click(matches()[0]!);
    const parent = await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    await waitFor(() => expectSelectValue(parent, longSerial.membership(1600)));
    if (!searchVisit) throw new Error('Missing the mounted chapter visit');
    searchVisit.router.history.back();
    await waitFor(() => expect(matches()[0]).toHaveFocus());
    await userEvent.click(matches()[0]!);
    await page.findByRole('combobox', { name: m.book_catalogue_parent() });
    const contents = within(await page.findByRole('navigation', { name: m.subject_contents() }));
    await userEvent.click(contents.getByRole('link'));
    await waitFor(() => expect(matches()[0]).toHaveFocus());
    await userEvent.click(page.getByRole('button', { name: m.book_chapter_search_browse() }));
    await page.findByRole('textbox', { name: m.book_catalogue_jump() });
    await expect(matches()).toHaveLength(0);
  },
};

export const CharacterChapters: Story = {
  name: 'Interaction · chapter appearances keep repeated placements',
  tags: ['!dev', 'interaction'],
  render: () => <Serial subject={longSerial.keeper} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: m.book_chapter_search_appearances() }));
    const matches = () => canvasElement.querySelectorAll('[data-slot="chapter-search-results"] a');
    await waitFor(() => expect(matches()).toHaveLength(3));
    await expect(matches()[0]).toHaveTextContent('16');
    await expect(matches()[1]).toHaveTextContent('1600');
    await expect(matches()[2]).toHaveTextContent('1601');
  },
};
