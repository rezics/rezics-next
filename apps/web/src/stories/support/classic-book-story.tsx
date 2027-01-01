import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { hostedBookHref } from '../../books/reader/address';
import { catalogueStressId } from '../../kernel/fixtures/book-catalogue-stress';
import { pickText, type View } from '@rezics/composition';
import { expect, waitFor, within } from 'storybook/test';
import { classicBook, classicSummary, redChamberChapterId } from '../../kernel/fixtures/classic-books';
import { prepareClassicBookmarks } from '../../kernel/fake/classic-bookmarks';
import { prepareClassicBookFixture } from '../../kernel/fake/classic-books';
import { prepareClassicCheckpoint } from '../../kernel/fake/library-checkpoint-story';
import accounts from '../../kernel/recorded/accounts.json';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectViewHref } from '../../subject/subject-href';
import { PageStory, type PageStoryContext } from '../page';
import { atView } from './book-showcase-story';

export const frontPageClassic = 'dream-of-the-red-chamber';

function prepareClassicReader() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseClassic = prepareClassicBookFixture();
  const releaseBookmarks = prepareClassicBookmarks();
  const releaseCheckpoint = prepareClassicCheckpoint(getLocale());
  return () => {
    releaseCheckpoint();
    releaseBookmarks();
    releaseClassic();
    releaseRequests();
  };
}

export function ClassicBookStory({
  chapter,
  read,
  member = true,
  accountId = accounts.accounts[0]!.id,
  view = 'overview',
  query = '',
  fragment = '',
  onReady,
}: {
  chapter?: number;
  read?: number;
  member?: boolean;
  accountId?: string;
  view?: View;
  query?: string;
  fragment?: string;
  onReady?: (visit: PageStoryContext) => void | (() => void);
}) {
  const locale = getLocale();
  const id = chapter === undefined ? classicBook(frontPageClassic).id : redChamberChapterId(chapter);
  const summary = classicSummary(id, locale);
  return (
    <PageStory
      previewNewTabs
      {...(onReady && { onReady })}
      prepareFixture={read || chapter || query === 'open=read' ? prepareClassicReader : prepareClassicBookFixture}
      visitor={member ? 'Signed In' : 'Signed Out'}
      accountId={member ? accountId : undefined}
      credentialMode={member ? 'session' : 'anonymous'}
      path={
        read
          ? hostedBookHref(catalogueStressId(1060), locale, {
              view: 'chapter',
              occurrence: catalogueStressId(220200 + read),
              subject: classicBook(frontPageClassic).id,
            })
          : subjectViewHref({ id, label: summary.label.value }, locale, view, query) + (fragment ? `#${fragment}` : '')
      }
      audienceFixture="classic"
      ratingsFixture="subject-ratings-global"
    />
  );
}

export function classicBookReady(member = true) {
  return async (context: { canvasElement: HTMLElement }) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const locale = getLocale();
    const work = classicBook(frontPageClassic);
    const summary = classicSummary(work.id, locale);
    const author = classicSummary(work.author.id, locale).label.value;
    await expect(await canvas.findByRole('heading', { level: 1, name: summary.label.value })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="subject-introduction"]')).toHaveTextContent(
      pickText(work.descriptions, locale, work.language).text,
    );
    await expect(context.canvasElement.querySelector('[data-slot="subject-summary"]')).toHaveTextContent(
      pickText(work.synopsis, locale, work.language).text,
    );
    await expect((await canvas.findAllByRole('link', { name: author }))[0]).toBeVisible();
    if (summary.cover) {
      await waitFor(() => {
        const images = Array.from(
          context.canvasElement.querySelectorAll<HTMLImageElement>('[data-slot="subject-header"] img'),
        );
        const loaded = images.find((image) => image.naturalWidth > 0 && image.getBoundingClientRect().width > 0);
        expect(loaded?.currentSrc).toContain(`/media/${summary.cover?.media}/webp-`);
      });
    }
    if (!member) {
      await expect(canvas.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    }
  };
}
