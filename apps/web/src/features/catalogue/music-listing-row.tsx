import { cn } from '@rezics/ui/utils';
import { ChevronDown } from 'lucide-react';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { PlayRecording } from './music-playback';
import { MusicEvidenceValue, MusicFact, MusicQualifierLabel } from './music-overview';
import { pageText, type LinkProps } from '../pages/shared';
import type { PartRow, PartStream } from './work-parts';

// Listing qualifiers identify a slot. Navigation stays with the admitted occurrence inspector.
function SlotText({ children, lang }: LinkProps) {
  return <span lang={lang}>{children}</span>;
}

type Listing = { stream?: PartStream; rows: readonly PartRow[] };

/** A page index is never a track number. Only a disclosed qualifier can identify its position or slot. */
export function musicListingPlacement(row: PartRow, page: Listing, locale: string) {
  const o = { locale: locale as never };
  const parts: string[] = [];
  for (const part of row.summary ? (row.statement?.qualifiers ?? []) : []) {
    if (part.value.type !== 'value' || typeof part.value.content !== 'string') continue;
    const value = part.value.content.trim();
    if (!value) continue;
    if (part.property.id === 'schema:position' && part.property.data_type === 'string') {
      parts.unshift(
        page.stream?.property === 'schema:track'
          ? m.music_listing_track({ position: value }, o)
          : m.music_reader_position({}, o) + ' ' + value,
      );
    } else if (part.property.id === page.stream?.slotKey && part.property.data_type === 'wikibase-item') {
      const slot = pageText(row.related[value]?.labels, locale).text.trim();
      if (slot) parts.push(slot);
    }
  }
  return parts.join(' · ');
}

export function musicListingIdentity(row: PartRow, page: Listing, locale: string) {
  return (
    musicListingPlacement(row, page, locale) ||
    m.music_listing_entry({ number: page.rows.indexOf(row) + 1 }, { locale: locale as never })
  );
}

export function MusicListingRow({
  row,
  page,
  locale,
  kind,
  expanded,
  inspectionId,
  busy,
  href,
  onInspect,
  onClose,
  children,
}: {
  row: PartRow;
  page: Listing & {
    labels: Record<string, PartStream['label']>;
    types: Record<string, PartStream['label']>;
  };
  locale: string;
  kind: 'album' | 'release';
  expanded: boolean;
  inspectionId: string;
  busy: boolean;
  href: string | undefined;
  onInspect: (event: MouseEvent<HTMLButtonElement>) => void;
  onClose: (opener: HTMLButtonElement | null) => void;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  const opener = useRef<HTMLButtonElement>(null);
  const summary = row.summary;
  const type = summary && page.types[summary.type];
  const title = summary?.label?.value || m.work_parts_unresolved({}, o);
  const qualifiers = summary ? (row.statement?.qualifiers ?? []) : [];
  const positions = qualifiers.filter((part) => part.property.id === 'schema:position');
  const slots = qualifiers.filter(
    (part) => part.property.id !== 'schema:position' && part.property.id === page.stream?.slotKey,
  );
  const identity = musicListingIdentity(row, page, locale);
  const inspect =
    kind === 'album' && page.stream?.property !== 'schema:track'
      ? m.album_tracks_inspect({}, o)
      : m.music_release_inspect({}, o);
  return (
    <MusicFact statement={row.statement} locale={locale}>
      <ContentItemFrame
        as="div"
        className="min-w-0 py-1.5 [overflow-wrap:anywhere]"
        onKeyDown={(event) => {
          if (!expanded || event.key !== 'Escape' || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          onClose(opener.current);
        }}
      >
        <div
          className={cn(
            'grid min-w-0 items-center gap-x-2 sm:gap-x-4',
            positions.length
              ? 'grid-cols-[1.75rem_minmax(0,1fr)_fit-content(38%)]'
              : 'grid-cols-[minmax(0,1fr)_fit-content(38%)]',
          )}
        >
          <div className="contents">
            {positions.length > 0 && (
              <div className="text-center text-sm text-muted-foreground tabular-nums">
                {positions.map((part, index) => (
                  <div key={index} data-slot="music-listing-position">
                    <span className="sr-only">{m.music_reader_position({}, o)} </span>
                    <MusicEvidenceValue snak={part} related={row.related} locale={locale} link={SlotText} />
                  </div>
                ))}
              </div>
            )}
            <div className="min-w-0 py-1">
              {href && summary?.label?.value.trim() ? (
                <a
                  href={href}
                  className="ui-touch-target inline-flex max-w-full items-center gap-1.5 font-medium text-destination leading-snug underline-offset-4 hover:underline"
                >
                  <span lang={summary.label.language} className="min-w-0">
                    {title}
                  </span>
                  <span className="sr-only"> · {identity}</span>
                </a>
              ) : (
                <p className="font-medium leading-snug" lang={summary?.label?.language}>
                  {title}
                </p>
              )}
              <div className="mt-0.5 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {(page.stream?.property !== 'schema:track' || summary?.type === 'schema:MusicComposition') &&
                  type?.text &&
                  type.text !== summary?.type && <span lang={type.lang ?? undefined}>{type.text}</span>}
                {slots.map((part, index) => (
                  <span key={index}>
                    <span className="sr-only">
                      <MusicQualifierLabel
                        property={part.property.id}
                        locale={locale}
                        fallback={page.labels[part.property.id] ?? { text: m.music_release_slot({}, o) }}
                      />
                    </span>{' '}
                    <MusicEvidenceValue snak={part} related={row.related} locale={locale} link={SlotText} />
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-1">
            <PlayRecording occurrence={row.statementId} />
            <Button
              type="button"
              ref={opener}
              data-slot={kind === 'album' ? 'album-track-inspect' : 'music-release-inspect'}
              variant={expanded ? 'secondary' : 'ghost'}
              className="ui-control min-w-10 justify-self-start gap-1 px-1 text-start text-sm text-muted-foreground sm:justify-self-end sm:px-2"
              disabled={busy}
              aria-label={`${expanded ? m.music_listing_hide({}, o) : inspect} · ${identity} · ${title}`}
              aria-expanded={expanded}
              aria-controls={expanded ? inspectionId : undefined}
              onClick={(event) => (expanded ? onClose(event.currentTarget) : onInspect(event))}
            >
              <span className="hidden sm:inline">{expanded ? m.music_listing_hide({}, o) : inspect}</span>
              <ChevronDown aria-hidden="true" className={expanded ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
            </Button>
          </div>
        </div>
        {children}
      </ContentItemFrame>
    </MusicFact>
  );
}
