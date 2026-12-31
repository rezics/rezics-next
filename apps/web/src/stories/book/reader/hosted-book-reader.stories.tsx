import { prepareStoryServerRequests, storySessionCsrfToken } from '../../../../.storybook/react-start';
import { ChapterQuote } from '../../../books/reader/chapter-quote';
import { checkPassageChapter } from '../../../books/reader/passage-admission';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { openReaderPanel } from '../../support/reader-panel';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { HostedBookReader, type HostedBookReaderProps } from '../../../books/reader/hosted-book-reader';
import { HostedBookCheckpointControls } from '../../../books/reader/checkpoint-controls';
import {
  createHostedBookNavigation,
  HostedBookVisitView,
  parseHostedBookSearch,
  hostedBookSubjectHref,
  hostedBookSearch,
  type HostedBookVisit,
} from '../../../books/reader/route';
import { readHostedDiscovery } from '../../../books/reader/discovery';
import { observeHostedBookVisit } from '../../../books/reader/visit';
import { hostedBookAddressHref, hostedBookHref } from '../../../books/reader/address';
import {
  createIllustrativeHostedBook,
  illustrativeBookResponse,
  illustrativeBookIds,
  illustrativeBookCursor,
  illustrativeBookLastCursor,
  type IllustrativeBookState,
} from '../../../books/reader/illustrative-source';
import type {
  BookAddress,
  BookChapterAddress,
  BookChapterPage,
  BookContentsAddress,
  BookPage,
} from '../../../books/reader/source';
import { m } from '../../../paraglide/messages.js';
import { languageName } from '../../../subject/language';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/app-shell';
import { PatternStory } from '../../page';
import { AccountPassageBookmarks } from '../../../books/reader/account-passage-bookmarks';
import { DevicePassageBookmarks } from '../../../books/reader/device-passage-bookmarks-panel';
import { HostedBookDiscussion } from '../../../books/reader/discussion';
import { DownloadedBookChapters } from '../../../books/reader/downloaded-chapters';
import { offlineChapterHref } from '../../../books/reader/offline-visit';
import { OfflineBookVisitView } from '../../../books/reader/native-offline';
import {
  createOfflineHostedBookSource,
  offlineBookHref,
  type OfflineHostedBook,
} from '../../../books/reader/offline-source';
import { chapterDownload, originalFixtureText } from './book-download-fixture';
import { PassageDestination } from '../../../books/reader/passage-destination';
import { checkpointBody } from '../../../books/reader/checkpoint-api';
import type { DevicePassageAddress } from '../../../books/reader/device-passage-bookmarks';
import type { PassageOrigin } from '../../../books/reader/passage-reopen';
import { passageBookmarkChapterOf } from '../../../books/reader/passage-bookmarks';
import {
  storyPassageBookmarks,
  storyReader as defaultReader,
  translatedChapterSource,
} from './hosted-book-reader-fixtures';

type SavedReading = { address: BookChapterAddress; title: string } | 'withheld';
type CheckpointState = 'none' | 'saved' | 'withheld' | 'unavailable';
type ChapterTools = Parameters<typeof translatedChapterSource>[1];
type JourneyProps = {
  state?: IllustrativeBookState;
  chapter?: boolean;
  direct?: 'first' | 'night';
  checkpoint?: CheckpointState;
  startAtRoot?: boolean;
  replaceAdmission?: boolean;
  chapterTools?: ChapterTools;
  assistant?: boolean;
  shortChapter?: boolean;
  boundary?: 'interrupted' | 'restricted';
};

function IllustrativeCheckpoint({
  page,
  current,
  initialState,
  saved: checkpoint,
  setSaved,
  open,
}: {
  page: BookPage;
  current: () => boolean;
  initialState: CheckpointState;
  saved: SavedReading | null;
  setSaved: (value: SavedReading | null) => void;
  open: (address: BookChapterAddress, keyboard: boolean) => void;
}) {
  const [unavailable, setUnavailable] = useState(initialState === 'unavailable');
  const withheld = checkpoint === 'withheld';
  const saved = withheld ? null : checkpoint;
  const [notice, setNotice] = useState<'saved' | 'cleared' | null>(null);
  const locale = getLocale();
  const options = { locale };
  const href = saved ? hostedBookAddressHref(saved.address, locale) : null;
  return (
    <div className="min-w-0">
      <HostedBookCheckpointControls
        locale={locale}
        chapter={page.kind === 'chapter'}
        saved={!unavailable && checkpoint !== null}
        withheld={withheld}
        navigate={saved ? (_href, keyboard) => open(saved.address, keyboard) : undefined}
        {...(withheld
          ? {
              publicContentsHref: hostedBookHref(page.address.publication.id, locale, {
                subject: illustrativeBookIds.subject,
                view: 'contents',
              }),
            }
          : {})}
        resume={
          !unavailable && saved && href
            ? {
                href,
                title: saved.title,
                destination:
                  page.kind === 'chapter' && hostedBookAddressHref(page.address, locale) !== href
                    ? { kind: 'heading', cue: saved.title }
                    : null,
              }
            : null
        }
        message={
          unavailable
            ? m.book_reader_progress_unavailable({}, options)
            : withheld
              ? null
              : notice === 'saved'
                ? m.book_reader_checkpoint_saved({}, options)
                : notice === 'cleared'
                  ? m.book_reader_checkpoint_cleared({}, options)
                  : saved
                    ? null
                    : m.book_reader_checkpoint_none({}, options)
        }
        busy={false}
        blocked={false}
        isCurrent={current}
        {...(!unavailable && !withheld && page.kind === 'chapter'
          ? {
              save: () => {
                if (!current()) return;
                setSaved({ address: page.address, title: page.title });
                setNotice('saved');
              },
            }
          : {})}
        {...(!unavailable && checkpoint
          ? {
              clear: () => {
                if (!current()) return;
                setSaved(null);
                setNotice('cleared');
              },
            }
          : {})}
        {...(unavailable
          ? {
              retry: () => {
                if (current()) setUnavailable(false);
              },
            }
          : {})}
      />
    </div>
  );
}

/** A deliberately unsaved extension: checkpoint recovery must leave this local edit alone. */
function IllustrativeProgress({ current }: { current: () => boolean }) {
  const [amount, setAmount] = useState('4');
  return (
    <section
      data-reading-pending={amount !== '3'}
      aria-label={m.library_progress_measures_heading()}
      className="grid min-w-0 justify-items-start gap-3"
    >
      {amount !== '3' ? (
        <p role="status" className="text-sm">
          {m.library_progress_draft_navigation_title()}
        </p>
      ) : null}
      <label className="grid gap-2 text-sm">
        {m.library_progress_amount()}
        <Input
          className="max-w-40"
          value={amount}
          onChange={(event) => {
            if (current()) setAmount(event.target.value);
          }}
        />
      </label>
      <Button
        variant="outline"
        className="h-auto min-h-7 whitespace-normal"
        onClick={() => {
          if (current()) setAmount('3');
        }}
      >
        {m.library_progress_draft_navigation_discard()}
      </Button>
    </section>
  );
}

const storyBookmarkOrigin = { subjectId: illustrativeBookIds.subject, cursor: null };

function BookJourney({
  state = 'nested',
  chapter = false,
  direct = 'first',
  checkpoint = 'none',
  startAtRoot = false,
  replaceAdmission = false,
  chapterTools,
  assistant,
  shortChapter = false,
  boundary,
}: JourneyProps) {
  const storyReader = assistant ? knowledgeCreateAccount : defaultReader;
  const storyViewer = { kind: 'session', subject: storyReader } as const;
  const signedIn = !!chapterTools || checkpoint !== 'none';
  const [runtime] = useState(() => {
    const book = createIllustrativeHostedBook(state, !shortChapter);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(
      ['session'],
      signedIn
        ? {
            state: 'signed-in',
            subject: storyReader,
            csrfToken: assistant ? storySessionCsrfToken() : 'story-csrf-token',
          }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
    const served = chapterTools ? translatedChapterSource(book, chapterTools) : book.source;
    let interrupted = false;
    const source: typeof served = boundary
      ? {
          ...served,
          async read(request, signal) {
            if (
              request.address.kind === 'chapter' &&
              request.address.selection.occurrenceId === illustrativeBookIds.reused
            ) {
              if (boundary === 'restricted') return { state: 'denied' };
              if (!interrupted) {
                interrupted = true;
                return { state: 'unavailable' };
              }
            }
            return served.read(request, signal);
          },
        }
      : served;
    const bookmarks = storyPassageBookmarks(chapterTools === 'recover', chapterTools === 'interrupted');
    return { book, client, source, bookmarks, navigation: createHostedBookNavigation() };
  });
  const [address, setAddress] = useState<BookAddress | null>(() =>
    chapter ? null : runtime.book.contents(state === 'nested' || startAtRoot ? null : illustrativeBookIds.nested),
  );
  runtime.navigation.bind(getLocale());
  const [contentsReturn, setContentsReturn] = useState<BookContentsAddress | null>(null);
  const [saved, setSaved] = useState<SavedReading | null>(checkpoint === 'withheld' ? 'withheld' : null);
  const [discussion, setDiscussion] = useState<string>();
  const [arrival, setArrival] = useState<HostedBookReaderProps['arrival']>();
  useEffect(() => {
    if (arrival && address !== arrival.page.address) setArrival(undefined);
  }, [address, arrival]);
  const [focusOnRead, setFocusOnRead] = useState<HostedBookReaderProps['focusOnRead']>();
  useEffect(() => {
    let current = true;
    void Promise.all([
      chapter ? (direct === 'night' ? runtime.book.nightChapter() : runtime.book.chapter()) : null,
      checkpoint === 'saved' ? runtime.book.chapter(true) : null,
    ]).then(([opening, savedChapter]) => {
      if (!current) return;
      if (opening) setAddress(opening);
      if (savedChapter) setSaved({ address: savedChapter, title: 'Dawn, an echo / 再読' });
    });
    return () => {
      current = false;
    };
  }, [runtime, chapter, direct, checkpoint]);
  useEffect(
    () => () => {
      runtime.navigation.cancelFocus();
      runtime.client.clear();
    },
    [runtime],
  );
  function openPassage(page: BookChapterPage, target: DevicePassageAddress, back?: PassageOrigin) {
    if (target.publicationRevisionId !== page.address.publication.releaseRevisionId) return;
    const to: BookChapterAddress = {
      ...page.address,
      selection: {
        occurrenceId: target.occurrenceId,
        body: checkpointBody(target),
        ...(target.bodyLanguage ? { bodyLanguage: target.bodyLanguage } : {}),
      },
    };
    const href = hostedBookAddressHref(to, getLocale(), contentsReturn);
    runtime.navigation.stagePassage(storyReader, target, href, back);
    runtime.navigation.passage.observe(href);
    setFocusOnRead(undefined);
    setAddress(to);
  }
  const renderCheckpoint: NonNullable<HostedBookReaderProps['renderCheckpoint']> = (page, current, position) => (
    <>
      <IllustrativeCheckpoint
        page={page}
        current={current}
        initialState={checkpoint}
        saved={saved}
        setSaved={setSaved}
        open={(target, keyboard) => {
          setFocusOnRead(keyboard ? { owner: document.activeElement, focus: { kind: 'heading' } } : undefined);
          setAddress(target);
        }}
      />
      {chapterTools && page.kind === 'chapter' && (
        <PassageDestination
          title={page.title}
          key={JSON.stringify(page.address)}
          position={position}
          locale={getLocale()}
          isCurrent={current}
          take={(back) => runtime.navigation.passage.take(storyReader, page, back)}
          returnTo={({ address }) => openPassage(page, address)}
        />
      )}
    </>
  );
  const renderQuote: NonNullable<HostedBookReaderProps['renderQuote']> = (page, current, article) => (
    <ChapterQuote
      key={JSON.stringify(page.address)}
      page={page}
      current={current}
      article={article}
      locale={getLocale()}
      viewer={storyViewer}
      check={async (chapter, signal) => {
        const { api } = await runtime.book.ready;
        signal.throwIfAborted();
        return (await checkPassageChapter(chapter, api)).state;
      }}
    />
  );
  const renderBookmarks: NonNullable<HostedBookReaderProps['renderBookmarks']> = (page, current, position) => {
    const chapter = passageBookmarkChapterOf(page);
    if (!chapter) return null;
    const reopen = (target: DevicePassageAddress) => {
      if (!current()) return;
      const block = position.bookmark();
      openPassage(
        page,
        target,
        block
          ? {
              address: { ...chapter, documentPosition: { blockId: block.blockId, offset: 0 } },
              href: hostedBookAddressHref(page.address, getLocale(), contentsReturn),
            }
          : undefined,
      );
    };
    return (
      <>
        <AccountPassageBookmarks
          title={page.title}
          chapter={chapter}
          reopen={reopen}
          transport={runtime.bookmarks}
          viewer={storyReader}
          locale={getLocale()}
          isCurrent={current}
          position={position}
        />
        <DevicePassageBookmarks
          chapter={chapter}
          page={page}
          viewer={storyReader}
          locale={getLocale()}
          isCurrent={current}
          position={position}
          reopen={reopen}
        />
      </>
    );
  };
  const surface = (
    <div className="min-w-0">
      {address ? (
        <HostedBookReader
          address={address}
          source={runtime.source}
          readingIdentity={runtime.book}
          credentialMode={signedIn ? 'session' : 'anonymous'}
          locale={getLocale()}
          hrefForAddress={(target, origin) =>
            hostedBookAddressHref(
              target,
              getLocale(),
              origin ?? (address.kind === 'contents' ? address : contentsReturn),
            )
          }
          contentsReturn={contentsReturn}
          contentsNavigation={runtime.navigation.contents}
          stageTurn={setArrival}
          {...(arrival && address === arrival.page.address ? { arrival } : {})}
          onNavigate={(target, origin, focus) => {
            runtime.navigation.captureFocus(focus);
            setFocusOnRead(runtime.navigation.focusOnRead());
            setContentsReturn(origin);
            setAddress(target);
          }}
          {...(focusOnRead ? { focusOnRead } : {})}
          {...(chapterTools || checkpoint === 'unavailable'
            ? {
                renderProgress: (_page: BookChapterPage, current: () => boolean) => (
                  <IllustrativeProgress current={current} />
                ),
              }
            : {})}
          {...(chapterTools
            ? {
                renderDiscussion: (page: BookChapterPage, current: () => boolean) => (
                  <HostedBookDiscussion
                    address={page.address}
                    origin={storyBookmarkOrigin}
                    locale={getLocale()}
                    viewer={storyViewer}
                    isCurrent={current}
                    navigate={(href) => {
                      setDiscussion(href);
                    }}
                  />
                ),
              }
            : {})}
          {...(assistant ? { renderQuote } : {})}
          {...(signedIn ? { renderCheckpoint } : {})}
          {...(chapterTools ? { renderBookmarks } : {})}
        />
      ) : (
        <p role="status">{m.book_reader_loading()}</p>
      )}
      {discussion ? <a href={discussion}>{m.book_reader_work_discussion()}</a> : null}
      {replaceAdmission && (
        <Button variant="outline" onClick={() => runtime.book.replace()}>
          Replace publication / target / viewer admission
        </Button>
      )}
    </div>
  );
  return (
    <PatternStory
      accountId={assistant ? storyReader : undefined}
      visitor={signedIn ? 'Signed In' : 'Signed Out'}
      path={`/books/${illustrativeBookIds.catalogue}/read`}
    >
      <QueryClientProvider client={runtime.client}>
        {address?.kind === 'chapter' ? surface : <AppShell communities={null}>{surface}</AppShell>}
      </QueryClientProvider>
    </PatternStory>
  );
}

const meta = {
  title: 'Book/Reader/Hosted Book Reader',
  id: 'interfaces-hosted-book-reader',
  component: BookJourney,
  parameters: {
    layout: 'fullscreen',
    readerJourney: false,
    docs: {
      description: {
        component:
          'The mounted reader uses illustrative native-format publications and local checkpoints. The installed reader stories also exercise the file route.',
      },
    },
  },
  render: (args) => (
    <BookJourney
      key={`${args.state}:${args.chapter}:${args.direct}:${args.checkpoint}:${args.startAtRoot}:${args.chapterTools}:${args.shortChapter}:${args.boundary}`}
      {...args}
    />
  ),
  args: { state: 'nested', chapter: false },
} satisfies Meta<typeof BookJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

async function nestedJourney({
  canvasElement,
  parameters,
}: {
  canvasElement: HTMLElement;
  parameters: Record<string, unknown>;
}) {
  if (!parameters.readerJourney) return;
  const canvas = within(canvasElement);
  const part = await canvas.findByRole('button', { name: `${m.book_reader_contents()} · Part I · The journey` });
  await userEvent.click(part);
  const observatory = await canvas.findByRole('button', { name: `${m.book_reader_contents()} · The observatory` });
  await userEvent.click(observatory);
  const first = await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` });
  const narrow = (first.ownerDocument.defaultView?.innerWidth ?? 1280) < 640;
  for (const control of [part, observatory, first]) {
    const bounds = control.getBoundingClientRect();
    await expect(bounds.height).toBeGreaterThanOrEqual(narrow ? 44 : 32);
    if (narrow) await expect(bounds.width).toBeGreaterThanOrEqual(44);
  }
  await userEvent.click(first);
  await canvas.findByRole('heading', { level: 1, name: 'Dawn / 黎明' });
  await expect(canvas.getByRole('article')).toHaveTextContent('The keeper opened the eastern shutters.');
  const outline = await openReaderPanel(canvasElement, 'chapter-outline');
  await waitFor(() => expect(outline.querySelector('[aria-current="location"]')).toHaveTextContent('Dawn / 黎明'));
}

async function failedPage({
  canvasElement,
  parameters,
}: {
  canvasElement: HTMLElement;
  parameters: Record<string, unknown>;
}) {
  if (!parameters.readerJourney) return;
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_more() }));
  await canvas.findByText(m.book_reader_unavailable());
  await userEvent.click(canvas.getByRole('button', { name: m.book_reader_retry() }));
  await canvas.findByText('Dawn, an echo / 再読');
  await expect(canvas.getByText(m.book_reader_level_end())).toBeVisible();
}

// The same named behavior states use the locale/theme globals and both screenshot widths (390 / 1280).
export const NestedContents: Story = { play: nestedJourney };
export const OpeningChapter: Story = {
  args: { chapter: true, shortChapter: true },
};
export const InterruptedScroll: Story = {
  args: { chapter: true, shortChapter: true, boundary: 'interrupted' },
};
export const RestrictedScroll: Story = {
  args: { chapter: true, shortChapter: true, boundary: 'restricted' },
};
export const ExactChapter: Story = {
  args: { chapter: true, direct: 'night' },
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'book-display-settings');
    const article = canvasElement.querySelector('article')!;
    const document = article.querySelector('.post-reading-document');
    const larger = canvas.getByRole('button', { name: m.book_reader_display_larger() });
    if ((larger.ownerDocument.defaultView?.innerWidth ?? 1280) < 640) {
      const target = larger.getBoundingClientRect();
      await expect(target.width).toBeGreaterThanOrEqual(44);
      await expect(target.height).toBeGreaterThanOrEqual(44);
    }
    await userEvent.click(larger);
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_sans() }));
    await expect(article).toHaveAttribute('data-face', 'sans');
    await expect(article.querySelector('.post-reading-document')).toBe(document);
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_reset() }));
    await expect(article).toHaveAttribute('data-size', '18');
  },
};
export const SavedContinue: Story = {
  args: { checkpoint: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const name = m.book_reader_checkpoint_details();
    const trigger = canvas.getByRole('button', { name });
    await userEvent.click(trigger);
    const details = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await waitFor(() => expect(details.getByRole('button', { name: m.book_reader_checkpoint_clear() })).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(resume).toBeVisible();
    await userEvent.click(resume);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Dawn, an echo / 再読' })).toBeVisible();
    await expect(canvas.getByRole('article')).toHaveTextContent('The keeper opened the eastern shutters.');
  },
};

function summaryFor(canvas: HTMLElement, label: string) {
  const withinCanvas = within(canvas);
  return withinCanvas.findByText(label, { selector: 'summary, summary span' }).then((text) => text.closest('summary')!);
}

function AssistantJourney() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const requests = prepareStoryServerRequests();
    const memos = prepareMemos('recent');
    setReady(true);
    return () => {
      memos();
      requests();
    };
  }, []);
  return ready && <BookJourney chapter chapterTools="complete" checkpoint="saved" assistant />;
}

export const AskAboutPassage: Story = {
  parameters: {
    admitted: ['knowledge_memo.create', 'knowledge_memo.read', 'knowledge_memo.revise', 'knowledge_memo.list'],
    docs: {
      description: {
        story:
          'Select a few words in the paragraph about two notebooks. Ask about the contrast. The next chapter repeats the same words. Only this selection is shared. The reading and private memo use local fixtures.',
      },
    },
  },
  render: () => <AssistantJourney />,
};

export const ReadingChapter: Story = {
  args: { chapter: true, chapterTools: 'complete', checkpoint: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const article = await canvas.findByRole('article');
    await expect(article).toHaveTextContent('The keeper opened the eastern shutters.');
    const savedPanel = await openReaderPanel(canvasElement, 'checkpoint-panel');
    await expect(canvas.getByRole('button', { name: m.book_reader_checkpoint_save() })).toBeEnabled();
    await expect((await summaryFor(canvasElement, m.book_reader_tools())).parentElement).not.toHaveAttribute('open');
    await expect(canvas.getByRole('link', { name: m.book_reader_checkpoint_go() })).toHaveAttribute(
      'aria-description',
      'Dawn, an echo / 再読',
    );
    await userEvent.click(savedPanel.querySelector('summary')!);
    const contents = canvas.getByRole('button', { name: m.book_reader_contents() });
    const footer = contents.closest<HTMLElement>('[data-slot="chapter-footer"]')!;
    await expect(await within(footer).findByRole('slider', { name: m.book_reader_chapter_position() })).toBeVisible();
    await expect(
      article.closest('[data-slot="chapter-window"]')!.querySelector('[data-slot="chapter-steps"]'),
    ).toBeNull();
    const first = article.querySelector<HTMLElement>('[data-block-id]')!;
    const view = canvasElement.ownerDocument.defaultView!;
    if (view.innerWidth === 390 && view.innerHeight >= 800) {
      const bottom = Math.min(view.innerHeight, footer.getBoundingClientRect().top);
      await expect(first.getBoundingClientRect().top + 72).toBeLessThan(bottom);
    }
  },
};

const savedPlace = 'Two notebooks';

async function openBookmarksAt(canvasElement: HTMLElement, fragment: string, device = false) {
  const canvas = within(canvasElement);
  const article = await canvas.findByRole('article');
  const paragraph = within(article).getByText(fragment, { exact: false });
  const viewport = canvasElement.ownerDocument.defaultView!;
  await new Promise<void>((resolve) => viewport.requestAnimationFrame(() => resolve()));
  const top = canvasElement.querySelector('[data-slot="reading-position"]')!.getBoundingClientRect().bottom;
  viewport.scrollBy({ top: paragraph.getBoundingClientRect().top - top - 24, behavior: 'instant' });
  const drawer = await openReaderPanel(canvasElement, 'checkpoint-panel');
  const tools = drawer.querySelector('summary')!;
  const panel = within(drawer);
  const add = await panel.findByRole('button', { name: m.book_reader_bookmarks_add_here() });
  if (add.getAttribute('aria-expanded') !== 'true') await userEvent.click(add);
  const source = drawer.querySelector<HTMLSelectElement>('[data-slot="bookmark-source"]');
  if (source) await userEvent.selectOptions(source, device ? 'device' : 'account');
  await waitFor(() =>
    expect(panel.getByText(fragment, { exact: false, selector: '[data-slot="bookmark-passage"]' })).toBeVisible(),
  );
  return { panel, tools, paragraph };
}

async function saveNamedPassage(canvasElement: HTMLElement) {
  const { panel, tools } = await openBookmarksAt(canvasElement, 'On the desk lay two notebooks');
  const field = await panel.findByRole('textbox', { name: m.book_reader_bookmarks_name() });
  await userEvent.type(field, savedPlace);
  await userEvent.click(panel.getByRole('button', { name: m.book_reader_bookmarks_save() }));
  return { panel, tools };
}

/** The same text and block IDs occur in both chapters. Only the exact occurrence identifies the bookmark. */
export const PassageBookmarks: Story = {
  args: { chapter: true, chapterTools: 'complete' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { panel } = await saveNamedPassage(canvasElement);
    await waitFor(() => expect(panel.getByText(m.book_reader_bookmark_saved({ name: savedPlace }))).toBeVisible());
    const next = canvas.getByText(m.book_reader_next()).closest('a')!;
    next.focus({ preventScroll: true });
    await userEvent.click(next);
    await canvas.findByRole('heading', { level: 1, name: 'Dawn, an echo / 再読' });
    const reading = 'The narrow stair';
    const elsewhere = await openBookmarksAt(canvasElement, reading);
    const link = await elsewhere.panel.findByRole('button', { name: savedPlace });
    link.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: 'Dawn / 黎明' });
    await waitFor(() =>
      expect(within(canvas.getByRole('article')).getByText(/On the desk lay two notebooks/)).toHaveFocus(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.post_sections_return() }));
    await canvas.findByRole('heading', { level: 1, name: 'Dawn, an echo / 再読' });
    await waitFor(() => expect(within(canvas.getByRole('article')).getByText(/The narrow stair/)).toHaveFocus());
    const reopened = await openBookmarksAt(canvasElement, reading);
    await waitFor(() => expect(reopened.panel.getByRole('button', { name: savedPlace })).toBeVisible());
  },
};

/** Reopening Bookmarks on another paragraph must preserve the draft and its original block. */
export const InterruptedPassageDraft: Story = {
  name: 'Interaction · finish a bookmark after moving within the chapter',
  tags: ['!dev', 'interaction'],
  args: { chapter: true, chapterTools: 'complete' },
  play: async ({ canvasElement }) => {
    const first = 'The narrow stair';
    const second = 'On the desk lay two notebooks';
    for (const device of [false, true]) {
      const name = device ? 'Desk on this device' : 'Cool air on the stairs';
      const original = await openBookmarksAt(canvasElement, first, device);
      await userEvent.type(await original.panel.findByRole('textbox', { name: m.book_reader_bookmarks_name() }), name);
      await userEvent.click(original.tools);
      const { panel, paragraph } = await openBookmarksAt(canvasElement, second, device);
      await expect(panel.getByRole('textbox', { name: m.book_reader_bookmarks_name() })).toHaveValue(name);
      await expect(panel.queryByRole('button', { name })).toBeNull();
      await expect(panel.getByRole('radio', { name: /The narrow stair/ })).toBeChecked();
      const moved = panel.getByRole('radio', { name: /On the desk lay two notebooks/ });
      await expect(moved).not.toBeChecked();
      if (device) await userEvent.click(moved);
      const save = panel.getByRole('button', { name: m.book_reader_bookmarks_save() });
      await waitFor(() => expect(save).toBeEnabled());
      await userEvent.click(save);
      await panel.findByText(m.book_reader_bookmark_saved({ name }));
      const jump = await panel.findByRole('button', { name, exact: true });
      const panelBottom = () => jump.closest('[data-reader-panel]')!.getBoundingClientRect().bottom;
      await waitFor(() => expect(jump.getBoundingClientRect().bottom).toBeLessThanOrEqual(panelBottom() + 1));
      await userEvent.click(jump);
      await waitFor(() => expect(device ? paragraph : original.paragraph).toHaveFocus());
      if (device) {
        // The device store survives remounts. Remove only the bookmark just created by this interaction.
        const reopened = await openBookmarksAt(canvasElement, second, true);
        const remove = await reopened.panel.findByRole('button', { name: m.book_reader_bookmarks_remove({ name }) });
        await waitFor(() => expect(remove).toBeEnabled());
        await userEvent.click(remove);
        const alert = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
          name: m.book_reader_bookmarks_remove({ name }),
        });
        await userEvent.click(within(alert).getByRole('button', { name: m.library_remove(), exact: true }));
        await waitFor(() => expect(reopened.panel.queryByRole('button', { name, exact: true })).toBeNull());
        await userEvent.click(reopened.tools);
      }
    }
  },
};

export const PassageRecovery: Story = {
  args: { chapter: true, chapterTools: 'interrupted' },
  play: async ({ canvasElement }) => {
    const { panel } = await saveNamedPassage(canvasElement);
    await waitFor(() => expect(panel.getByText(m.book_reader_bookmark_uncertain({ name: savedPlace }))).toBeVisible());
    await expect(panel.getByRole('button', { name: m.book_reader_checkpoint_retry_save() })).toBeEnabled();
  },
};

export const ChapterReadingTools: Story = {
  args: { chapter: true, chapterTools: 'complete', checkpoint: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: 'Dawn / 黎明' });
    const article = canvas.getByRole('article');
    await expect(article).toHaveTextContent('Before leaving');
    const tools = await summaryFor(canvasElement, m.book_reader_tools());
    await expect(tools.parentElement).not.toHaveAttribute('open');
    await expect(canvasElement.querySelectorAll('[data-open-outline]')).toHaveLength(1);
    await expect(canvasElement.querySelector('[data-slot="chapter-title"]')).toHaveTextContent('Dawn / 黎明');
    await expect(
      canvasElement.querySelector('[data-slot="chapter-title"] :is([data-open-outline],summary)'),
    ).toBeNull();
    await openReaderPanel(canvasElement, 'chapter-tools');
    const find = canvas.getByRole('button', { name: m.reader_find_open() });
    await expect(find).toBeVisible();
    find.focus();
    await userEvent.keyboard('{Enter}');
    const query = canvas.getByRole('searchbox', { name: m.reader_find_query() });
    await expect(query).toHaveFocus();
    await userEvent.type(query, 'notebook{Enter}');
    await waitFor(() => expect(article.querySelector('[data-chapter-find-current]')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    await expect(find).toHaveFocus();
    await expect(article.querySelector('[data-chapter-find-current]')).toBeNull();
    await expect(canvas.getByRole('button', { name: m.book_reader_work_discussion() })).toBeVisible();

    const language = await summaryFor(canvasElement, m.book_reader_language_heading());
    const progress = await summaryFor(canvasElement, m.book_reader_library_progress());
    await userEvent.click(language);
    await expect(await within(language.parentElement!).findByText('Les volets de l’observatoire')).toBeVisible();
    await userEvent.click(language);
    await userEvent.click(progress);
    const amount = within(progress.parentElement!).getByRole('textbox', { name: m.library_progress_amount() });
    await userEvent.clear(amount);
    await userEvent.type(amount, '16');
    await userEvent.click(progress);
    await userEvent.click(progress);
    await expect(amount).toHaveValue('16');
    await userEvent.click(progress);
    await expect(canvas.getByRole('article')).toBe(article);
  },
};

export const ChapterLanguagePages: Story = {
  args: { chapter: true, chapterTools: 'paged', shortChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const article = await canvas.findByRole('article');
    await openReaderPanel(canvasElement, 'chapter-tools');
    const heading = m.book_reader_language_heading();
    const language = await summaryFor(canvasElement, heading);
    await userEvent.click(language);
    const panel = within(language.parentElement!);
    await panel.findByText(m.book_reader_language_empty());
    const next = panel.getByRole('button', {
      name: [m.search_window_next(), m.library_window_number({ page: 2 }), heading].join(' · '),
    });
    next.focus();
    await userEvent.keyboard('{Enter}');
    const retry = await panel.findByRole('button', { name: m.book_reader_language_retry() });
    await waitFor(() => expect(retry).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const french = await panel.findByText('Les volets de l’observatoire');
    await waitFor(() => expect(french.closest('button')).toHaveFocus());
    await expect(canvas.getByRole('article')).toBe(article);
  },
};

export const IndependentToolRecovery: Story = {
  args: { chapter: true, chapterTools: 'recover', checkpoint: 'withheld', shortChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shortChapter = await canvas.findByRole('article');
    await expect(shortChapter).toHaveTextContent('The keeper opened the eastern shutters.');
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    await expect(canvas.getByText(m.book_reader_checkpoint_withheld())).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="checkpoint-resume"]')).toBeNull();
    await expect(canvas.getByRole('button', { name: m.book_reader_checkpoint_details() })).toBeEnabled();
    await waitFor(() => expect(canvas.getByText(m.feed_action_unavailable())).toBeVisible());
    await expect(shortChapter).toBeVisible();
    await openReaderPanel(canvasElement, 'chapter-tools');
    const language = await summaryFor(canvasElement, m.book_reader_language_heading());
    await userEvent.click(language);
    const panel = within(language.parentElement!);
    await expect(await panel.findByText(m.book_reader_language_unavailable())).toBeVisible();
    await expect(shortChapter).toBeVisible();
    await userEvent.click(panel.getByRole('button', { name: m.book_reader_language_retry() }));
    await userEvent.click(await panel.findByText('Les volets de l’observatoire'));
    await canvas.findByRole('heading', { level: 1, name: 'Les volets de l’observatoire' });
    const translation = canvas.getByRole('article');
    await expect(translation).toHaveAttribute('lang', 'fr');
    await expect(await summaryFor(canvasElement, m.book_reader_language_heading())).toHaveTextContent(
      languageName('fr', getLocale()) ?? 'fr',
    );
    await expect(translation).toHaveTextContent('Un trait de lumière a traversé le carnet.');
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    await expect(canvas.getByText(m.book_reader_checkpoint_withheld())).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="checkpoint-resume"]')).toBeNull();
  },
};
export const IndependentCheckpointFailure: Story = { args: { chapter: true, checkpoint: 'unavailable' } };
function ExampleDownloads({ unavailable }: { unavailable: boolean }) {
  const [installed, setInstalled] = useState(false);
  const locale = getLocale();
  useEffect(() => {
    const previous = Object.getOwnPropertyDescriptor(window, 'Capacitor');
    let active = true;
    let bridge: object | undefined;
    const book = createIllustrativeHostedBook();
    void book.chapter().then((chapter) => {
      if (!active) return;
      const href = offlineChapterHref({
        catalogueId: chapter.publication.id,
        locale,
        search: hostedBookSearch(chapter),
      })!;
      const chapters = [{ href, publicationTitle: 'The keeper of the eastern sky', chapterTitle: 'Dawn / 黎明' }];
      let failed = unavailable;
      bridge = {
        isNativePlatform: () => true,
        Plugins: {
          RezicsOfflineBook: {
            readExactChapter: async () => ({ state: 'online' }),
            listExactChapters: async () => {
              if (failed) {
                failed = false;
                throw new Error('Illustrative storage unavailable');
              }
              return { chapters };
            },
            removeExactChapter: async (input: { href: string }) => {
              if (input.href === href) chapters.length = 0;
            },
          },
        },
      };
      Object.defineProperty(window, 'Capacitor', { configurable: true, value: bridge });
      setInstalled(true);
    });
    return () => {
      active = false;
      if (Object.getOwnPropertyDescriptor(window, 'Capacitor')?.value !== bridge) return;
      if (previous) Object.defineProperty(window, 'Capacitor', previous);
      else Reflect.deleteProperty(window, 'Capacitor');
    };
  }, [locale, unavailable]);
  return installed ? <DownloadedBookChapters locale={locale} /> : null;
}

/** Mount the real receiver with a fictional exact download and no native bridge. */
function DownloadedReading() {
  const locale = getLocale();
  const [book, setBook] = useState<OfflineHostedBook | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    let reading: OfflineHostedBook | null = null;
    void chapterDownload().then(async (record) => {
      reading = await createOfflineHostedBookSource({ ...record, locale });
      if (!active) reading?.retire();
      else setBook(reading);
    });
    return () => {
      active = false;
      reading?.retire();
    };
  }, [locale, attempt]);
  if (!book || book.locale !== locale) return <p role="status">{m.book_reader_loading()}</p>;
  return (
    <PatternStory visitor="Signed Out" path={offlineBookHref(book.address, book.locale)}>
      <OfflineBookVisitView
        visit={{ state: 'offline-ready', book }}
        locale={locale}
        reload={() => {
          setBook(null);
          retry(attempt + 1);
        }}
      />
    </PatternStory>
  );
}

export const OfflineChapter: Story = {
  render: () => <DownloadedReading />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('article')).toHaveTextContent(originalFixtureText);
    await canvas.findByRole('slider', { name: m.book_reader_chapter_position() });
    await expect(
      canvasElement.querySelector('[data-slot="chapter-steps"], [data-slot="chapter-footer"] :is(a,button)'),
    ).toBeNull();
  },
};

export const DownloadedChapterRecovery: Story = {
  render: () => <ExampleDownloads unavailable />,
  play: async ({ canvasElement }) => {
    const summary = await summaryFor(canvasElement, m.book_reader_offline_downloads());
    const list = within(summary.parentElement!);
    await userEvent.click(summary);
    await expect(await list.findByText(m.book_reader_offline_list_failed())).toBeVisible();
    await userEvent.click(summary);
    await expect(summary.parentElement).not.toHaveAttribute('open');
    await userEvent.click(summary);
    await expect(
      await list.findByRole('link', {
        name: `Dawn / 黎明 The keeper of the eastern sky ${m.book_reader_language_unknown()}`,
      }),
    ).toHaveAttribute('href', expect.stringContaining('bodySha256='));
    await userEvent.click(summary);
    await expect(summary).toHaveFocus();
    await expect(summary.parentElement).not.toHaveAttribute('open');
  },
};

export const SparseContinuation: Story = { args: { state: 'sparse' } };
export const LongContents: Story = {
  name: 'Contents with 243 chapters',
  args: { state: 'long-contents' },
};
export const FailedPageRecovery: Story = { args: { state: 'failed-page' }, play: failedPage };
export const MovedOccurrence: Story = { args: { state: 'moved', chapter: true } };
export const UnavailableNavigation: Story = { args: { state: 'unavailable-navigation', chapter: true } };
export const RetiredReading: Story = {
  args: { chapter: true, replaceAdmission: true },
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await canvas.findByRole('article');
    await userEvent.click(canvas.getByRole('button', { name: 'Replace publication / target / viewer admission' }));
    await canvas.findByText(m.book_reader_changed());
    await expect(canvas.queryByRole('article')).toBeNull();
  },
};

async function pageRoundTrip({
  canvasElement,
  parameters,
}: {
  canvasElement: HTMLElement;
  parameters: Record<string, unknown>;
}) {
  if (!parameters.readerJourney) return;
  const canvas = within(canvasElement);
  await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` });
  await userEvent.click(canvas.getByRole('button', { name: m.book_reader_more() }));
  const chapter = await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn, an echo / 再読` });
  const frozen = new URL(chapter.getAttribute('href')!, window.location.origin);
  await expect(frozen.searchParams.get('returnCursor')).toBe(illustrativeBookCursor);
  await expect(frozen.searchParams.get('release')).toBe(illustrativeBookIds.release);
  await expect(canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` })).toBeVisible();
  await userEvent.click(chapter);
  await canvas.findByRole('article');
  const outline = await openReaderPanel(canvasElement, 'chapter-outline');
  await waitFor(() =>
    expect(outline.querySelector('[aria-current="location"]')).toHaveTextContent('Dawn, an echo / 再読'),
  );
  await expect(await within(outline).findByText('Dawn / 黎明')).toBeVisible();
}

export const MultipleContentsPages: Story = { args: { state: 'multiple-pages' }, play: pageRoundTrip };
export const NestedLevelReturn: Story = {
  args: { state: 'multiple-pages', startAtRoot: true },
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_more() }));
    const part = await canvas.findByRole('button', { name: `${m.book_reader_contents()} · Part I · The journey` });
    await userEvent.click(part);
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_more() }));
    await userEvent.click(await canvas.findByRole('button', { name: `${m.book_reader_contents()} · The observatory` }));
    await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` });
    await userEvent.click(part);
    await expect(part).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(part);
    await expect(part).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` })).toBeVisible();
    await expect(
      canvas.getByRole('button', {
        name: `${m.book_reader_contents()} · Part II · The coast, the town, and the long way home / 海岸、町、そして帰り道`,
      }),
    ).toBeVisible();
  },
};
export const FailedPreviousRetry: Story = {
  args: { state: 'failed-previous' },
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_more() }));
    await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn, an echo / 再読` });
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_more() }));
    await canvas.findByText(m.book_reader_unavailable());
    await expect(canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_retry() }));
    await expect(
      canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn, an echo / 再読` }),
    ).toBeVisible();
  },
};

type CatalogueState = 'multiple' | 'sparse' | 'direct' | 'failed' | 'selected';

/** Actual route composition and native response decoder, with only illustrative HTTP/Router seams. */
function CatalogueJourney({ state }: { state: CatalogueState }) {
  return (
    <PatternStory visitor="Signed Out" path={`/books/${illustrativeBookIds.subject}/read`}>
      <CatalogueVisit state={state} />
    </PatternStory>
  );
}

function CatalogueVisit({ state }: { state: CatalogueState }) {
  const [runtime] = useState(() => {
    const book = createIllustrativeHostedBook();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    return { book, client, navigation: createHostedBookNavigation() };
  });
  const locale = getLocale();
  const [href, setHref] = useState(() =>
    hostedBookSubjectHref(
      illustrativeBookIds.subject,
      locale,
      state === 'multiple' || state === 'selected' ? undefined : illustrativeBookCursor,
    ),
  );
  const [retry, setRetry] = useState(0);
  const [visit, setVisit] = useState<{ href: string; locale: string; value: HostedBookVisit } | null>(null);
  const [transportReady, setTransportReady] = useState(false);
  useEffect(() => {
    let current = true;
    const fallback = globalThis.fetch;
    const transport = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (!url.pathname.startsWith(`/v1/hostedCatalogues/${illustrativeBookIds.catalogue}`))
        return fallback(input, init);
      const { api } = await runtime.book.ready;
      return illustrativeBookResponse(api, url);
    };
    globalThis.fetch = Object.assign(transport, { preconnect: fallback.preconnect });
    void runtime.book.ready.then(() => {
      if (current) setTransportReady(true);
    });
    return () => {
      current = false;
      if (globalThis.fetch === transport) globalThis.fetch = fallback;
      runtime.navigation.retire();
      runtime.client.clear();
    };
  }, [runtime]);
  useEffect(() => {
    if (!transportReady) return;
    const controller = new AbortController();
    const load = async () => {
      const url = new URL(href, window.location.origin);
      const search = parseHostedBookSearch(Object.fromEntries(url.searchParams));
      const catalogueId = decodeURIComponent(url.pathname.split('/').at(-2)!);
      let value: HostedBookVisit;
      if (search.view === 'catalogues') {
        const reply = async () => {
          if (state === 'failed' && retry === 0) {
            return Response.json({}, { status: 503 });
          }
          const row = {
            catalogueId: illustrativeBookIds.catalogue,
            revisionId: illustrativeBookIds.release,
            sourceRevisionId: illustrativeBookIds.structure,
            threadId: illustrativeBookIds.thread,
            kind: 'publication',
            title: 'The observatory, the coast, and the long way home / 天文台から海へ',
          };
          return Response.json({
            subjectId: illustrativeBookIds.subject,
            items: search.cursor === illustrativeBookCursor ? [] : [row],
            nextCursor: !search.cursor
              ? illustrativeBookCursor
              : search.cursor === illustrativeBookCursor
                ? illustrativeBookLastCursor
                : null,
          });
        };
        const native = createKernelClient('https://illustrative-discovery.test', {
          fetch: Object.assign(reply, { preconnect: globalThis.fetch.preconnect }),
        });
        const read = await readHostedDiscovery(native, null, catalogueId, search.cursor, controller.signal);
        value = read.state === 'ready' ? { state: 'catalogues', page: read.value } : read;
      } else {
        const { api } = await runtime.book.ready;
        value = await observeHostedBookVisit(
          api,
          { catalogueId, locale, search },
          { kind: 'anonymous' },
          m.book_reader_title(),
        );
      }
      if (!controller.signal.aborted) setVisit({ href, locale, value });
    };
    void load();
    return () => controller.abort();
  }, [runtime, state, href, locale, retry, transportReady]);
  const url = new URL(href, 'https://illustrative-reader.test');
  const location = {
    catalogueId: decodeURIComponent(url.pathname.split('/').at(-2)!),
    search: parseHostedBookSearch(Object.fromEntries(url.searchParams)),
  };
  return (
    <QueryClientProvider client={runtime.client}>
      <main className="min-w-0">
        {visit?.href === href && visit.locale === locale ? (
          <HostedBookVisitView
            visit={visit.value}
            locale={locale}
            navigation={runtime.navigation}
            location={location}
            navigate={(target) => {
              const path = new URL(target, window.location.origin).pathname;
              if (path !== new URL(href, window.location.origin).pathname) runtime.navigation.retireReading();
              setVisit(null);
              setHref(target);
            }}
            reload={() => {
              setVisit(null);
              setRetry((value) => value + 1);
            }}
          />
        ) : (
          <p role="status" className="px-4 py-8">
            {m.book_reader_loading()}
          </p>
        )}
      </main>
    </QueryClientProvider>
  );
}

function publicationPageLabel(page: number, direction: 'previous' | 'next') {
  return [
    direction === 'next' ? m.search_window_next() : m.search_window_previous(),
    m.library_window_number({ page }),
    m.book_reader_catalogues_heading(),
  ].join(' · ');
}

export const MultipleCataloguePages: Story = {
  render: () => <CatalogueJourney state="multiple" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: publicationPageLabel(2, 'next') }));
    await canvas.findByText(m.book_reader_catalogues_empty());
    await userEvent.click(canvas.getByRole('link', { name: publicationPageLabel(3, 'next') }));
    await userEvent.click(await canvas.findByRole('link', { name: publicationPageLabel(2, 'previous') }));
    await canvas.findByText(m.book_reader_catalogues_empty());
    await userEvent.click(canvas.getByRole('link', { name: publicationPageLabel(1, 'previous') }));
    await canvas.findByRole('link', { name: publicationPageLabel(2, 'next') });
    await expect(canvasElement.querySelector('a[rel="prev"]')).toBeNull();
  },
};
export const SparseCatalogueContinuation: Story = { render: () => <CatalogueJourney state="sparse" /> };
export const DirectCatalogueEntry: Story = {
  render: () => <CatalogueJourney state="direct" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await canvas.findByText(m.book_reader_catalogues_empty());
    await expect(canvasElement.querySelector('a[rel="prev"], [aria-current="page"]')).toBeNull();
    const first = [m.library_collections_first_page(), m.book_reader_catalogues_heading()].join(' · ');
    await expect(canvas.getByRole('link', { name: first })).toBeVisible();
  },
};
export const FailedCatalogueRetry: Story = {
  render: () => <CatalogueJourney state="failed" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_retry() }));
    await canvas.findByText(m.book_reader_catalogues_empty());
  },
};
export const SelectedCatalogueReturn: Story = {
  render: () => <CatalogueJourney state="selected" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: publicationPageLabel(2, 'next') }));
    await userEvent.click(await canvas.findByRole('link', { name: publicationPageLabel(3, 'next') }));
    await userEvent.click(await canvas.findByRole('link', { name: /The observatory/ }));
    const back = await canvas.findByRole('link', { name: m.book_reader_catalogues_return() });
    await expect(new URL(back.getAttribute('href')!, window.location.origin).searchParams.get('cursor')).toBe(
      illustrativeBookLastCursor,
    );
    await userEvent.click(back);
    await canvas.findByRole('link', { name: /The observatory/ });
    await expect(canvas.getByRole('link', { name: publicationPageLabel(2, 'previous') })).toBeVisible();
  },
};
