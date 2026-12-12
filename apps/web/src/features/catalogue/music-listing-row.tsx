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
      className="min-w-0 py-2 [overflow-wrap:anywhere]"
      onKeyDown={(event) => {
        if (!expanded || event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,3.5rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,4rem)_minmax(0,1fr)_fit-content(36%)] sm:gap-x-5">
        <div id={description} className="contents">
          <div className="self-start pt-1 text-center font-medium tabular-nums">
            {positions.map((part, index) => (
              <div key={index} data-slot="music-listing-position">
                <span className="sr-only">{page.labels[part.property.id]?.text || m.music_release_slot({}, o)} </span>
                <CandidateValue snak={part} related={row.related} locale={locale} link={SlotText} />
              </div>
            ))}
          </div>
          <div className="min-w-0 py-1">
            <p className="font-semibold leading-snug" lang={summary?.label?.language}>
              {title}
            </p>
            <div className="mt-0.5 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {summary && <span lang={type?.lang ?? undefined}>{type?.text || summary.type}</span>}
              {slots.map((part, index) => (
                <span key={index}>
                  <span lang={page.labels[part.property.id]?.lang ?? undefined}>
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
          className="col-start-2 h-auto min-h-11 min-w-0 max-w-full justify-self-start whitespace-normal px-2 py-1.5 text-start text-sm [overflow-wrap:anywhere] sm:col-start-3 sm:min-h-9 sm:justify-self-end"
          disabled={busy}
          aria-label={`${expanded ? m.candidate_close({}, o) : inspect}: ${title}`}
          aria-describedby={description}
          aria-expanded={expanded}
          aria-controls={expanded ? inspectionId : undefined}
          onClick={(event) => (expanded ? onClose() : onInspect(event))}
        >
          <DisclosureLabels moreLabel={inspect} lessLabel={m.candidate_close({}, o)} />
        </Button>
      </div>
      {children}
    </ContentItemFrame>
  );
}
