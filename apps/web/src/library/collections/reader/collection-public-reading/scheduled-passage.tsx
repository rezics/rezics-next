import type { ReadingPassage } from '@rezics/operations/resource';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { parseCanonicalChapterHref } from '../../../../books/reader/address';
import { openReportPassage } from '../../../../books/reader/report-passage';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { readerSessionSource } from '../../../../reader/lifetime';
import { productAnchor } from '../../../../product-entry-navigation';

export function ScheduledPassage({ passage, owner }: { passage: ReadingPassage; owner: string | null }) {
  const router = useRouter({ warn: false });
  const client = useQueryClient();
  const chapter = parseCanonicalChapterHref(passage.href);
  if (!chapter) return <p role="status">{m.book_reader_bookmarks_position_unavailable()}</p>;
  // A new tab or an anonymous visit can still use Reader's visible-passage finder.
  return (
    <p>
      <a
        className="ui-control inline-flex min-w-0 flex-wrap items-center gap-x-2 font-medium underline underline-offset-4"
        href={productAnchor(router, passage.href)}
        onClick={(event) => {
          if (
            !router ||
            !owner ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          void openReportPassage(
            router,
            readerSessionSource(client),
            owner,
            getLocale(),
            chapter,
            passage,
            undefined,
            'schedule',
          );
        }}
      >
        {m.library_pair_open()} · {m.library_pair_position()} {passage.index} / {passage.total}
      </a>
    </p>
  );
}
