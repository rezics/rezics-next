import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import { useEffect, useLayoutEffect, useState } from 'react';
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
import { hostedBookAddressHref } from '../../../books/reader/address';
import {
  createIllustrativeHostedBook,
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
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/app-shell';
import { PatternStory } from '../../page';
import { AccountPassageBookmarks } from '../../../books/reader/account-passage-bookmarks';
import { DevicePassageBookmarks } from '../../../books/reader/device-passage-bookmarks-panel';
import { HostedBookDiscussion } from '../../../books/reader/discussion';
import { DownloadedBookChapters } from '../../../books/reader/downloaded-chapters';
import { offlineChapterHref } from '../../../books/reader/native-offline';
import { passageBookmarkChapterOf } from '../../../books/reader/passage-bookmarks';
import { setStoryRequestContext } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { storyReader, translatedChapterSource } from './hosted-book-reader-fixtures';

type SavedReading = { address: BookChapterAddress; title: string };
type CheckpointState = 'none' | 'saved' | 'withheld' | 'unavailable';
type ChapterTools = 'complete' | 'recover';
type JourneyProps = {
  state?: IllustrativeBookState;
  chapter?: boolean;
  direct?: 'first' | 'night';
  checkpoint?: CheckpointState;
  startAtRoot?: boolean;
  replaceAdmission?: boolean;
  chapterTools?: ChapterTools;
  shortChapter?: boolean;
};

function IllustrativeCheckpoint({
  page,
  current,
  initialState,
  saved,
  setSaved,
  open,
}: {
  page: BookPage;
  current: () => boolean;
  initialState: CheckpointState;
  saved: SavedReading | null;
  setSaved: (value: SavedReading | null) => void;
  open: (address: BookChapterAddress) => void;
}) {
  const [unavailable, setUnavailable] = useState(initialState === 'unavailable');
  const withheld = initialState === 'withheld';
  const [notice, setNotice] = useState<'saved' | 'cleared' | null>(null);
  const locale = getLocale();
  const options = { locale };
  const href = saved ? hostedBookAddressHref(saved.address, locale) : null;
  return (
    <div
      className="contents"
      onClickCapture={(event) => {
        // The story supplies only the Router seam. Modified activation keeps the exact public link.
        const link = (event.target as Element).closest('a');
        if (
          !saved ||
          link?.getAttribute('href') !== href ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (current()) open(saved.address);
      }}
    >
      <HostedBookCheckpointControls
        locale={locale}
        chapter={page.kind === 'chapter'}
        saved={!unavailable && saved !== null}
        withheld={withheld}
        {...(withheld
          ? {
              publicContentsHref: hostedBookAddressHref(
                {
                  kind: 'contents',
                  publication: page.address.publication,
                  selection: null,
                  parentOccurrenceId: null,
                  cursor: null,
                },
                locale,
              ),
            }
          : {})}
        resume={!unavailable && saved && href ? { href, title: saved.title } : null}
        message={
          unavailable
            ? m.book_reader_progress_unavailable({}, options)
            : withheld
              ? m.book_reader_checkpoint_withheld({}, options)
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
        {...(!unavailable && saved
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
    <section aria-label={m.library_progress_measures_heading()} className="grid min-w-0 justify-items-start gap-3">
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

const dismissDeviceReopen = () => undefined;
const storyBookmarkOrigin = { subjectId: illustrativeBookIds.post, cursor: null };
const storyViewer = { kind: 'session', subject: storyReader } as const;

function ChapterToolSession({ tools }: { tools: ChapterTools | undefined }) {
  const locale = getLocale();
  useLayoutEffect(() => {
    if (!tools) return;
    const url = `/${locale}/books/${illustrativeBookIds.catalogue}/read`;
    setStoryRequestContext({ visitor: 'Signed In', accountId: storyReader, url });
  });
  useLayoutEffect(() => {
    if (!tools) return;
    const original = globalThis.fetch;
    const transport: typeof fetch = Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (
          url.origin !== storyKernelOrigin ||
          url.pathname !== '/v1/libraryPassageBookmarks' ||
          url.searchParams.get('catalogueId') !== illustrativeBookIds.catalogue ||
          url.searchParams.get('publicationRevisionId') !== illustrativeBookIds.release
        )
          return original(input, init);
        if (request.method !== 'GET' || tools === 'recover') return Response.json({}, { status: 503 });
        return Response.json({ state: 'ready', rows: [] });
      },
      { preconnect: original.preconnect },
    );
    globalThis.fetch = transport;
    return () => {
      if (globalThis.fetch === transport) globalThis.fetch = original;
    };
  }, [tools]);
  return null;
}

function BookJourney({
  state = 'nested',
  chapter = false,
  direct = 'first',
  checkpoint = 'none',
  startAtRoot = false,
  replaceAdmission = false,
  chapterTools,
  shortChapter = false,
}: JourneyProps) {
  const [runtime] = useState(() => {
    const book = createIllustrativeHostedBook(state, !shortChapter);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(
      ['session'],
      chapterTools
        ? { state: 'signed-in', subject: storyReader, csrfToken: 'story-csrf-token' }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
    const source = chapterTools ? translatedChapterSource(book, chapterTools === 'recover') : book.source;
    return { book, client, source, navigation: createHostedBookNavigation() };
  });
  const [address, setAddress] = useState<BookAddress | null>(() =>
    chapter ? null : runtime.book.contents(state === 'nested' || startAtRoot ? null : illustrativeBookIds.nested),
  );
  runtime.navigation.bind(getLocale());
  const [contentsReturn, setContentsReturn] = useState<BookContentsAddress | null>(null);
  const [saved, setSaved] = useState<SavedReading | null>(null);
  const [discussion, setDiscussion] = useState<string>();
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
  return (
    <PatternStory
      visitor={chapterTools ? 'Signed In' : 'Signed Out'}
      path={`/books/${illustrativeBookIds.catalogue}/read`}
    >
      <QueryClientProvider client={runtime.client}>
        <ChapterToolSession tools={chapterTools} />
        <AppShell communities={null}>
          <div className="min-w-0">
            <aside className="mx-auto grid max-w-[52rem] gap-2 px-4 pt-4 text-xs text-muted-foreground sm:px-8">
              <p role="note">
                Illustrative native-format Content responses through the actual mapper and shared reader. Checkpoint
                controls use local examples of the installed contract. These are not native publication or save
                acceptance. Review manually; set the readerJourney story parameter to run the retained interaction
                assertions.
              </p>
              <Button className="justify-self-start" variant="ghost" onClick={() => runtime.book.replace()}>
                Replace publication / target / viewer admission
              </Button>
            </aside>
            {address ? (
              <HostedBookReader
                address={address}
                source={runtime.source}
                readingIdentity={runtime.book}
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
                renderCheckpoint={(page, current, position) => {
                  const chapter = chapterTools && page.kind === 'chapter' ? passageBookmarkChapterOf(page) : null;
                  return (
                    <>
                      <IllustrativeCheckpoint
                        page={page}
                        current={current}
                        initialState={checkpoint}
                        saved={saved}
                        setSaved={setSaved}
                        open={(target) => {
                          setFocusOnRead({ owner: document.activeElement, focus: { kind: 'heading' } });
                          setAddress(target);
                        }}
                      />
                      {chapter && page.kind === 'chapter' ? (
                        <>
                          <AccountPassageBookmarks
                            chapter={chapter}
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
                            takeReopen={dismissDeviceReopen}
                            reopen={() => {
                              /* This fixture starts within the current exact chapter. */
                            }}
                          />
                        </>
                      ) : null}
                    </>
                  );
                }}
              />
            ) : (
              <p role="status">{m.book_reader_loading()}</p>
            )}
            {discussion ? <a href={discussion}>{m.subject_discussion()}</a> : null}
            {replaceAdmission && (
              <Button variant="outline" onClick={() => runtime.book.replace()}>
                Replace publication / target / viewer admission
              </Button>
            )}
          </div>
        </AppShell>
      </QueryClientProvider>
    </PatternStory>
  );
}

const meta = {
  title: 'Book/Reader/Hosted Book Reader',
  id: 'interfaces-hosted-book-reader',
  component: BookJourney,
  parameters: { layout: 'fullscreen', readerJourney: false },
  render: (args) => (
    <BookJourney
      key={`${args.state}:${args.chapter}:${args.direct}:${args.checkpoint}:${args.startAtRoot}:${args.chapterTools}:${args.shortChapter}`}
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
  await userEvent.click(canvas.getAllByRole('button', { name: m.book_reader_contents() })[0]!);
  await expect(
    await canvas.findByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` }),
  ).toHaveAttribute('aria-current', 'location');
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
export const ExactChapter: Story = {
  args: { chapter: true, direct: 'night' },
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.book_reader_display_settings()));
    const article = canvasElement.querySelector('article')!;
    const document = article.querySelector('.post-reading-document');
    const reader = canvasElement.querySelector('[data-slot="hosted-book-reader"]');
    const larger = canvas.getByRole('button', { name: m.book_reader_display_larger() });
    if ((larger.ownerDocument.defaultView?.innerWidth ?? 1280) < 640) {
      const target = larger.getBoundingClientRect();
      await expect(target.width).toBeGreaterThanOrEqual(44);
      await expect(target.height).toBeGreaterThanOrEqual(44);
    }
    await userEvent.click(larger);
    const unpin = canvas.queryByRole('button', { name: m.book_reader_hide_controls() });
    if (unpin) await userEvent.click(unpin);
    await expect(reader).toHaveAttribute('data-reading-mode', 'flow');
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_serif() }));
    await expect(article).toHaveAttribute('data-face', 'serif');
    await expect(article.querySelector('.post-reading-document')).toBe(document);
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_reset() }));
    await expect(article).toHaveAttribute('data-size', '17');
    await expect(reader).toHaveAttribute('data-reading-mode', 'flow');
    await userEvent.click(canvas.getByRole('button', { name: m.book_reader_show_controls() }));
    await expect(reader).toHaveAttribute('data-reading-mode', 'pinned');
  },
};
export const SavedContinue: Story = {
  args: { checkpoint: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = (await canvas.findByText(m.book_reader_checkpoint_details(), { selector: 'summary' }))!;
    const clear = within(summary.parentElement!).getByText(m.book_reader_checkpoint_clear());
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(summary).toHaveFocus();
    await expect(clear).toBeVisible();
    await userEvent.keyboard(' ');
    await expect(clear).not.toBeVisible();
    await userEvent.click(summary);
    await expect(clear).toBeVisible();
    await userEvent.click(summary);
    await expect(clear).not.toBeVisible();
    await expect(canvas.getByRole('link', { name: m.book_reader_checkpoint_resume() })).toBeVisible();
  },
};

function summaryFor(canvas: HTMLElement, label: string) {
  const withinCanvas = within(canvas);
  return withinCanvas.findByText(label).then((text) => text.closest('summary')!);
}

export const ChapterReadingTools: Story = {
  args: { chapter: true, chapterTools: 'complete', checkpoint: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: 'Dawn / 黎明' });
    const article = canvas.getByRole('article');
    await expect(article).toHaveTextContent('Before leaving');
    await expect(canvas.getByRole('button', { name: m.reader_find_open() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.subject_discussion() })).toBeVisible();

    const settings = await summaryFor(canvasElement, m.book_reader_display_settings());
    const language = await summaryFor(canvasElement, m.book_reader_language_heading());
    const account = await summaryFor(canvasElement, m.book_reader_bookmarks());
    const device = await summaryFor(canvasElement, m.book_reader_bookmarks_device_only());
    const progress = await summaryFor(canvasElement, m.book_reader_progress_review());
    for (const summary of [settings, language, account, device, progress]) {
      await expect(summary).toBeVisible();
      await expect(summary).toHaveAttribute('data-slot', 'native-disclosure-summary');
      await expect(summary.parentElement).not.toHaveAttribute('open');
    }

    await userEvent.click(account);
    const accountPanel = within(account.parentElement!);
    await expect(await accountPanel.findByText(m.book_reader_bookmarks_empty())).toBeVisible();
    await userEvent.click(account);
    await expect(account.parentElement).not.toHaveAttribute('open');

    device.focus();
    await userEvent.keyboard(' ');
    const draft = within(device.parentElement!).getByRole('textbox', { name: m.book_reader_bookmarks_name() });
    await userEvent.type(draft, 'Light across the notebook');
    await userEvent.click(device);
    await expect(device).toHaveFocus();
    await expect(draft).not.toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect(draft).toHaveValue('Light across the notebook');
    await userEvent.click(device);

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

export const IndependentToolRecovery: Story = {
  args: { chapter: true, chapterTools: 'recover', checkpoint: 'withheld', shortChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shortChapter = await canvas.findByRole('article');
    await expect(shortChapter).toHaveTextContent('The keeper opened the eastern shutters.');
    await expect(canvas.getByText(m.book_reader_checkpoint_withheld())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.book_reader_checkpoint_resume() })).toBeNull();
    const account = await summaryFor(canvasElement, m.book_reader_bookmarks());
    await userEvent.click(account);
    const accountPanel = within(account.parentElement!);
    await expect(await accountPanel.findByText(m.feed_action_unavailable())).toBeVisible();
    await userEvent.click(account);
    await expect(shortChapter).toBeVisible();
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
    await expect(translation).toHaveTextContent('Un trait de lumière a traversé le carnet.');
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

export const DownloadedChapterRecovery: Story = {
  render: () => <ExampleDownloads unavailable />,
  play: async ({ canvasElement }) => {
    const summary = await summaryFor(canvasElement, m.book_reader_offline_downloads());
    const list = within(summary.parentElement!);
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await list.findByText(m.feed_action_unavailable())).toBeVisible();
    await userEvent.click(summary);
    await expect(summary.parentElement).not.toHaveAttribute('open');
    await userEvent.click(summary);
    await expect(await list.findByRole('link', { name: 'Dawn / 黎明' })).toHaveAttribute(
      'href',
      expect.stringContaining('bodySha256='),
    );
    await userEvent.keyboard(' ');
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
  await expect(
    canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn, an echo / 再読` }),
  ).toHaveAttribute('aria-current', 'location');
  await userEvent.click(canvas.getAllByRole('button', { name: m.book_reader_contents() })[0]!);
  await expect(canvas.getByRole('link', { name: `${m.book_reader_open_chapter()} · Dawn / 黎明` })).toBeVisible();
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
  const [runtime] = useState(() => {
    const book = createIllustrativeHostedBook();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
    return { book, client, navigation: createHostedBookNavigation() };
  });
  const locale = getLocale();
  const [href, setHref] = useState(() =>
    hostedBookSubjectHref(
      illustrativeBookIds.post,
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
      const query = Object.fromEntries(url.searchParams) as Parameters<typeof api.children>[1];
      const occurrence = url.pathname.split('/occurrences/')[1]?.split('/')[0];
      const result = url.pathname.endsWith('/children')
        ? await api.children(illustrativeBookIds.catalogue, query)
        : url.pathname.endsWith('/navigation')
          ? await api.navigate(illustrativeBookIds.catalogue, occurrence!, {
              ...query,
              direction: url.searchParams.get('direction') as 'previous' | 'next',
            })
          : url.pathname.endsWith('/metadata')
            ? await api.metadata(illustrativeBookIds.catalogue, occurrence!, query)
            : occurrence
              ? await api.resolve(illustrativeBookIds.catalogue, occurrence, query)
              : await api.catalogue(illustrativeBookIds.catalogue, query);
      return Response.json(result.state === 'ready' ? result.value : {}, {
        status: result.state === 'ready' ? 200 : 503,
      });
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
            subjectId: illustrativeBookIds.post,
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
        <p role="note" className="mx-auto max-w-3xl px-4 pt-4 text-xs text-muted-foreground">
          Illustrative native-format pages through the actual chooser and reader composition. Each activation rereads
          its exact address. These examples do not establish native catalogue-to-reader acceptance.
        </p>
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

export const MultipleCataloguePages: Story = {
  render: () => <CatalogueJourney state="multiple" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_catalogues_more() }));
    await canvas.findByText(m.book_reader_catalogues_empty());
    await userEvent.click(canvas.getByRole('link', { name: m.book_reader_catalogues_more() }));
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_catalogues_previous() }));
    await canvas.findByText(m.book_reader_catalogues_empty());
    await userEvent.click(canvas.getByRole('link', { name: m.book_reader_catalogues_first() }));
    await expect(canvas.queryByRole('link', { name: m.book_reader_catalogues_previous() })).toBeNull();
  },
};
export const SparseCatalogueContinuation: Story = { render: () => <CatalogueJourney state="sparse" /> };
export const DirectCatalogueEntry: Story = {
  render: () => <CatalogueJourney state="direct" />,
  play: async ({ canvasElement, parameters }) => {
    if (!parameters.readerJourney) return;
    const canvas = within(canvasElement);
    await canvas.findByText(m.book_reader_catalogues_empty());
    await expect(canvas.queryByRole('link', { name: m.book_reader_catalogues_previous() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.book_reader_catalogues_first() })).toBeVisible();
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
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_catalogues_more() }));
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_catalogues_more() }));
    await userEvent.click(await canvas.findByRole('link', { name: /The observatory/ }));
    const back = await canvas.findByRole('link', { name: m.book_reader_catalogues_return() });
    await expect(new URL(back.getAttribute('href')!, window.location.origin).searchParams.get('cursor')).toBe(
      illustrativeBookLastCursor,
    );
    await userEvent.click(back);
    await canvas.findByRole('link', { name: /The observatory/ });
    await expect(canvas.getByRole('link', { name: m.book_reader_catalogues_previous() })).toBeVisible();
  },
};
