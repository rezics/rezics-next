import { Button } from '@rezics/ui/shadcn/button';
import { lazy, Suspense } from 'react';
import { narrataPlayLabel } from './book';
import type { ReaderScope } from './contract';
import type { SelectLanguage } from './language';
import type { parsePlaySearch } from './play-route';
import { playbackRetry, playbackUnavailable } from './playback-copy';
import { PlaybackFrame } from './playback-frame';
import { playReadingLinks } from './reading-address';

const Play = lazy(() => import('./play'));

type Props = Pick<ReaderScope, 'catalogueId' | 'locale' | 'preference'> & {
  search: ReturnType<typeof parsePlaySearch>;
  gamebookEntryId: string | null;
  chapterTitle?: string | undefined;
  selectLanguage: SelectLanguage;
};

export function PublishedPlayback({
  catalogueId,
  locale,
  preference,
  search,
  gamebookEntryId,
  chapterTitle,
  selectLanguage,
}: Props) {
  const links = playReadingLinks(catalogueId, locale, search);
  if (!gamebookEntryId) {
    return (
      <PlaybackFrame links={links} locale={locale}>
        <div className="mx-auto grid max-w-3xl justify-items-start gap-4 px-4 py-8">
          <p role="alert">{playbackUnavailable[locale]}</p>
          <Button type="button" onClick={() => window.location.reload()}>
            {playbackRetry[locale]}
          </Button>
        </div>
      </PlaybackFrame>
    );
  }
  return (
    <PlaybackFrame links={links} locale={locale} chapterTitle={chapterTitle} chapterLanguage={search.bodyLanguage}>
      <Suspense
        fallback={
          <p className="mx-auto max-w-3xl px-4 py-8" role="status">
            {narrataPlayLabel(locale)}
          </p>
        }
      >
        <Play
          catalogueId={catalogueId}
          release={search.release}
          locale={locale}
          gamebookEntryId={gamebookEntryId}
          readerOrigin={search}
          preference={preference}
          selectLanguage={selectLanguage}
        />
      </Suspense>
    </PlaybackFrame>
  );
}
