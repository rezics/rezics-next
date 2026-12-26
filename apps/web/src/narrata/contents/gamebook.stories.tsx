import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hostedBookAddressHref, hostedBookSearch } from '../../books/reader/address';
import { createBookContentsNavigation } from '../../books/reader/contents-navigation';
import { HostedBookReader } from '../../books/reader/hosted-book-reader';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from '../../books/reader/illustrative-source';
import type { BookAddress, BookChapterAddress, BookContentsAddress } from '../../books/reader/source';
import { getLocale } from '../../paraglide/runtime.js';
import { sessionQuery } from '../../session/query';
import { AppShell } from '../../shell/app-shell';
import { PatternStory } from '../../stories/page';
import { narrataPlayHref } from '../book';
import { narrataReaderCopy } from '../reader-copy';
import { GamebookContents } from './tabs';
import { StoryRoute, type StoryNode } from './route';

type Setup = { first?: boolean; loop?: boolean; readOnly?: boolean };

/** Revisit moves this in-memory route. Start, Continue and preview links hand off to their native URLs. */
function RouteBook(props: Setup) {
  return (
    <PatternStory visitor="Signed In" path={`/books/${ids.catalogue}/read`}>
      <PreparedBook {...props} />
    </PatternStory>
  );
}

function PreparedBook({ first, loop, readOnly }: Setup) {
  useSuspenseQuery(sessionQuery);
  const locale = getLocale();
  const t = (en: string, zh: string, tw: string) => (locale === 'zh-Hans' ? zh : locale === 'zh-Hant' ? tw : en);
  const [book] = useState(() =>
    createIllustrativeHostedBook('nested', true, t('The keeper of the eastern sky', '东方的守望者', '東方的守望者')),
  );
  const [navigation] = useState(createBookContentsNavigation);
  const [address, setAddress] = useState<BookAddress>(() => book.contents());
  const [origin, setOrigin] = useState<BookContentsAddress | null>(null);
  const [passages, setPassages] = useState<BookChapterAddress[]>([]);
  useEffect(() => {
    void Promise.all([book.chapter(), book.harborChapter(), book.chapter(true), book.nightChapter()]).then(setPassages);
  }, [book]);
  const [path, setPath] = useState(() => (first ? [0] : loop ? [0, 1, 3, 0, 2, 3] : [0, 1, 3]));
  const [revealed, setRevealed] = useState(false);
  const [expanded, setExpanded] = useState(new Set<string>());
  const [chaptersSelected, selectChapters] = useState(false);
  if (!passages.length) return null;
  const record = (index: number, title: string, choices: [string, number][]): StoryNode => ({
    id: String(index),
    title,
    href: hostedBookAddressHref(passages[index]!, locale),
    choices: choices.map(([label, target], i) => ({ id: String(i), label, target: String(target) })),
  });
  const scenes = [
    record(0, t('Dawn', '破晓', '破曉'), [
      [t('Follow the tide', '循着潮声', '循著潮聲'), 1],
      [t('Read the notebook', '翻开笔记', '翻開筆記'), 2],
    ]),
    record(1, t('The harbor at low water', '退潮的港口', '退潮的港口'), [
      [t('Take the long way home', '沿海堤回家', '沿海堤回家'), 3],
    ]),
    record(2, t('Dawn, an echo', '清晨的回音', '清晨的回音'), [[t('Wait for dusk', '等到黄昏', '等到黃昏'), 3]]),
    record(3, t('The moonless sky', '无月之夜', '無月之夜'), [
      [t('Open the shutters', '推开窗户', '推開窗戶'), 0],
      [t('Watch the harbor', '眺望港口', '眺望港口'), 1],
      ...(loop
        ? [
            [
              t(
                'Look up the day the water reached the bakery in the second notebook',
                '在第二本笔记里寻找海水淹到面包房那天的记录',
                '在第二本筆記裡尋找海水淹到麵包房那天的紀錄',
              ),
              2,
            ] as [string, number],
            ...Array.from({ length: 8 }, (_, i): [string, number] => [
              t(`Read the log for day ${i + 1}`, `读第 ${i + 1} 天的日志`, `閱讀第 ${i + 1} 天的日誌`),
              i % 3,
            ]),
          ]
        : []),
    ]),
  ];
  const offset = readOnly ? 32766 : 0;
  const steps = path.map((index, step) => ({
    ...scenes[index]!,
    step: offset + step,
    choices: scenes[index]!.choices.map((choice, i, choices) => ({
      ...choice,
      disabled: !!readOnly && i === 1,
      taken: i === choices.findIndex((c) => c.target === String(path[step + 1])),
    })),
  }));
  const current = steps.at(-1)!;
  const visible = new Set([...expanded, ...current.choices.slice(0, 2).map(({ target }) => target)]);
  const copy = narrataReaderCopy(locale);
  const action = (
    <a
      className={buttonVariants({ className: 'ui-control h-auto whitespace-normal' })}
      href={narrataPlayHref(ids.catalogue, ids.release, locale, hostedBookSearch(book.contents()))}
    >
      {path.length > 1 ? copy.resume : copy.start}
      <ArrowRight aria-hidden />
    </a>
  );
  const reader = (
    <HostedBookReader
      address={address}
      source={book.source}
      readingIdentity={book}
      locale={locale}
      contentsReturn={origin}
      contentsNavigation={navigation}
      hrefForAddress={(value, back) => hostedBookAddressHref(value, locale, back ?? origin)}
      onNavigate={(next, back) => {
        setAddress(next);
        setOrigin(back);
      }}
      renderContents={(at, chapters) => (
        <GamebookContents
          address={at}
          returnToChapters={chaptersSelected}
          onChapters={selectChapters}
          locale={locale}
          route={
            <StoryRoute
              locale={locale}
              steps={steps}
              currentStep={current.step}
              actions={action}
              busy={false}
              canRevisit={!readOnly}
              revealed={revealed}
              onReveal={(selected) => {
                setRevealed(selected);
                setExpanded(new Set());
              }}
              revealedNodes={new Map(scenes.filter(({ id }) => visible.has(id)).map((scene) => [scene.id, scene]))}
              onExpand={(id) => setExpanded(new Set([...expanded, id]))}
              onRevisit={(step) => {
                setPath(path.slice(0, step - offset + 1));
                setRevealed(false);
                setExpanded(new Set());
              }}
            />
          }
        >
          {chapters}
        </GamebookContents>
      )}
    />
  );
  return address.kind === 'chapter' ? reader : <AppShell communities={null}>{reader}</AppShell>;
}

const meta = {
  title: 'Book/Reader/Gamebook contents',
  component: RouteBook,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RouteBook>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StoryInProgress: Story = {};
export const FirstVisit: Story = { args: { first: true } };
export const RepeatedVisit: Story = { args: { loop: true } };
export const ReadOnly: Story = { args: { readOnly: true } };
