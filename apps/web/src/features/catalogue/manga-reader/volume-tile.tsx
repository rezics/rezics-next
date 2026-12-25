import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Info } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import type { Reader } from '../../../subject/reader';
import type { MangaReaderRow } from './model';

export function VolumeTile({
  row,
  title,
  series,
  href,
  linkRef,
  locale,
  reader,
  onInspect,
  children,
}: {
  row: MangaReaderRow;
  title: string;
  series: string;
  href: string;
  linkRef: Ref<HTMLAnchorElement>;
  locale: string;
  reader: Reader;
  onInspect: (open: boolean) => void;
  children: ReactNode;
}) {
  // Trim only a literal repeated series prefix. A caption never supplies an order or target.
  const suffix = series && title.startsWith(series) ? title.slice(series.length) : '';
  const caption = suffix.match(/^\s*[,，:：–—-]\s*(\S.*)$/u)?.[1] || title;
  const position = row.position;
  const numbered = position && caption.match(/\d+/gu)?.some((n) => n.replace(/^0+(?=\d)/, '') === position.value);
  const inspect = m.manga_reader_inspect({}, { locale: locale as never });
  return (
    <ContentItemFrame
      as="article"
      data-slot="manga-volume"
      className="min-w-0 rounded-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
    >
      <Cover
        subject={{ id: row.id, title, types: ['schema:PublicationVolume'] }}
        cover={row.cover ?? null}
        suitability={reader.suitability}
        size="fill"
        ratio="5:7"
        decorative
        src={coverSrc}
        className={row.cover?.withheld && reader.suitability !== 'show' ? 'relative z-10' : ''}
      />
      <div className="flex min-w-0 items-center justify-between gap-1 pt-1">
        <ContentItemHeading
          level={3}
          className="min-w-0 text-sm leading-snug font-semibold tabular-nums wrap-anywhere sm:text-base"
        >
          <a
            href={href}
            ref={linkRef}
            lang={row.labelLanguage}
            aria-label={title}
            className="list-row-overlay scroll-my-40 after:absolute after:inset-0 after:z-[1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <bdi>{caption}</bdi>
          </a>
        </ContentItemHeading>
        <ListRowControl>
          <Dialog onOpenChange={onInspect}>
            <DialogTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="ui-touch-target text-muted-foreground"
                />
              }
              aria-label={inspect + ' · ' + title}
              title={inspect}
            >
              <Info aria-hidden="true" />
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto">
              <DialogTitle className="pe-8 wrap-anywhere">
                <bdi lang={row.labelLanguage}>{title}</bdi>
              </DialogTitle>
              {children}
            </DialogContent>
          </Dialog>
        </ListRowControl>
      </div>
      {row.notes.map((note, i) =>
        numbered && note === position?.text ? null : (
          <p key={i} className="text-sm text-muted-foreground wrap-anywhere">
            {note}
          </p>
        ),
      )}
    </ContentItemFrame>
  );
}
