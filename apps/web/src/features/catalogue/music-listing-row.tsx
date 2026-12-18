import { cn } from '@rezics/ui/utils';
import { ChevronDown } from 'lucide-react';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { CandidateValue } from '../pages/data';
import type { LinkProps } from '../pages/shared';
import type { PartRow, PartStream } from './work-parts';

// Listing qualifiers identify a slot. Navigation stays with the admitted occurrence inspector.
function SlotText({ children, lang }: LinkProps) {
  return <span lang={lang}>{children}</span>;
}

export function MusicListingRow({
  row,
  page,
  locale,
  kind,
  expanded,
  inspectionId,
  busy,
  onInspect,
  onClose,
  children,
}: {
  row: PartRow;
  page: {
    stream?: PartStream;
    labels: Record<string, PartStream['label']>;
    types: Record<string, PartStream['label']>;
  };
  locale: string;
  kind: 'album' | 'release';
  expanded: boolean;
  inspectionId: string;
  busy: boolean;
  onInspect: (event: MouseEvent<HTMLButtonElement>) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  const description = useId();
  const summary = row.summary;
  const type = summary && page.types[summary.type];
  const title = summary?.label?.value || m.work_parts_unresolved({}, o);
  const qualifiers = summary ? (row.statement?.qualifiers ?? []) : [];
  const positions = qualifiers.filter((part) => part.property.id === 'schema:position');
  const slots = qualifiers.filter(
    (part) => part.property.id !== 'schema:position' && part.property.id === page.stream?.slotKey,
  );
  const inspect = kind === 'album' ? m.album_tracks_inspect({}, o) : m.music_release_inspect({}, o);
  return (
    <ContentItemFrame
      as="div"
      className="min-w-0 py-1.5 [overflow-wrap:anywhere]"
      onKeyDown={(event) => {
        if (!expanded || event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div
        className={cn(
          'grid min-w-0 items-center gap-x-3 sm:gap-x-4',
          positions.length
            ? 'grid-cols-[minmax(0,2.25rem)_minmax(0,1fr)_fit-content(38%)]'
            : 'grid-cols-[minmax(0,1fr)_fit-content(38%)]',
        )}
      >
        <div id={description} className="contents">
          {positions.length > 0 && (
            <div className="text-center text-sm text-muted-foreground tabular-nums">
              {positions.map((part, index) => (
                <div key={index} data-slot="music-listing-position">
                  <span className="sr-only">{page.labels[part.property.id]?.text || m.music_release_slot({}, o)} </span>
                  <CandidateValue snak={part} related={row.related} locale={locale} link={SlotText} />
                </div>
              ))}
            </div>
          )}
          <div className="min-w-0 py-1">
            <p className="font-medium leading-snug" lang={summary?.label?.language}>
              {title}
            </p>
            <div className="mt-0.5 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {kind === 'album' && type?.text && type.text !== summary?.type && (
                <span lang={type.lang ?? undefined}>{type.text}</span>
              )}
              {slots.map((part, index) => (
                <span key={index}>
                  <span className="sr-only" lang={page.labels[part.property.id]?.lang ?? undefined}>
                    {page.labels[part.property.id]?.text || m.music_release_slot({}, o)}
                  </span>{' '}
                  <CandidateValue snak={part} related={row.related} locale={locale} link={SlotText} />
                </span>
              ))}
            </div>
          </div>
        </div>
        <Button
          type="button"
          data-slot={kind === 'album' ? 'album-track-inspect' : 'music-release-inspect'}
          variant={expanded ? 'secondary' : 'ghost'}
          className="ui-control min-w-0 justify-self-end gap-1 px-1 text-start text-sm text-muted-foreground sm:px-2"
          disabled={busy}
          aria-label={`${expanded ? m.candidate_close({}, o) : inspect}: ${title}`}
          aria-describedby={description}
          aria-expanded={expanded}
          aria-controls={expanded ? inspectionId : undefined}
          onClick={(event) => (expanded ? onClose() : onInspect(event))}
        >
          <DisclosureLabels moreLabel={inspect} lessLabel={m.candidate_close({}, o)} />
          <ChevronDown aria-hidden="true" className={expanded ? 'size-4 shrink-0 rotate-180' : 'size-4 shrink-0'} />
        </Button>
      </div>
      {children}
    </ContentItemFrame>
  );
}
