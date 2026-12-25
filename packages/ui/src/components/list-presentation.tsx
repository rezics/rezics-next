import { ChevronDownIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import {
  Cover,
  listPresentationForCover,
  type CoverProps,
  type CoverRatio,
  type CoverSubject,
  type CoverSummary,
  type ListPresentation,
} from './cover.tsx';
import { ContentItem, ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from './content-item.tsx';
import { independentControlsClassName } from './content-interaction.ts';
import { ListRow, ListRowControl } from './list-row.tsx';
import { CoverCard, type CoverCardProps } from './cover-card.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

/** A member row keeps its actual Type, cover, title and bounded supplied details together. */
export function MemberListRow({
  href,
  subject,
  cover,
  src,
  title,
  titleLang,
  listPresentation,
  ratio,
  suitability,
  labels,
  storyOverlay = false,
  trailing,
  className,
  children,
}: {
  href: string;
  subject: CoverSubject;
  cover: CoverSummary | null;
  src: CoverProps['src'];
  title: string;
  titleLang?: string;
  /** A resolved release value when the current reader already has one. */
  listPresentation?: ListPresentation;
  /** Composition fallback for an unknown Type; never replaces a known member's presentation. */
  ratio?: CoverRatio;
  suitability?: CoverProps['suitability'];
  labels?: CoverProps['labels'];
  storyOverlay?: boolean;
  trailing?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const presentation = listPresentationForCover(subject, listPresentation);
  const hasChildren = children !== null && children !== undefined && typeof children !== 'boolean';
  return (
    <ContentItem
      href={href}
      title={title}
      {...(titleLang ? { titleLang } : {})}
      titleDataSlot="member-list-row-title"
      forceOverlay={storyOverlay}
      className={className}
      visual={
        <div
          data-slot="member-list-row-cover"
          className={cn('shrink-0', presentation?.imageAspect === 'landscape' ? 'w-32 sm:w-48' : 'w-[72px] sm:w-24')}
        >
          <Cover
            subject={subject}
            cover={cover}
            size="fill"
            src={src}
            decorative
            {...(presentation ? { listPresentation: presentation } : {})}
            {...(ratio ? { ratio } : {})}
            {...(suitability ? { suitability } : {})}
            {...(labels ? { labels } : {})}
          />
        </div>
      }
      {...(hasChildren ? { metadata: <div className="w-full space-y-1">{children}</div> } : {})}
      {...(trailing != null ? { trailing } : {})}
    />
  );
}

export interface MemberReadingItemProps {
  layout: 'list' | 'grid';
  /** The sole visible occurrence can use the entire reading width. */
  standalone?: boolean;
  href?: string;
  title: string;
  titleLang?: string;
  cover?: CoverCardProps['cover'];
  /** An item without catalogue artwork can provide its own visual. */
  visual?: ReactNode;
  /** Exact native occurrence identity. Omit for projections without one. */
  occurrenceId?: string;
  occurrenceLabel: string;
  position: ReactNode;
  metadata: ReactNode;
  /** Full note for a standalone occurrence, separate from the summary and optional disclosure. */
  note?: ReactNode;
  evidence?: ReactNode;
  /** The one selected occurrence's supplied detail; rendered after its opener in normal flow. */
  detail?: ReactNode;
  detailId: string;
  expanded: boolean;
  inspectLabel: string;
  onInspect: (opener: HTMLButtonElement) => void;
  /** Escape at the expanded opener closes its local detail without moving focus. */
  onClose?: () => void;
}

/**
 * Compact subject reading in either layout. Shadcn has no subject reading composition.
 * The selected detail follows its opener inside this occurrence, outside the compact summary and card action row.
 */
export function MemberReadingItem({
  layout,
  standalone,
  href,
  title,
  titleLang,
  cover,
  visual,
  occurrenceId,
  occurrenceLabel,
  position,
  metadata,
  note,
  evidence,
  detail,
  detailId,
  expanded,
  inspectLabel,
  onInspect,
  onClose,
}: MemberReadingItemProps) {
  const opener = (
    <Button
      type="button"
      variant="link"
      aria-label={`${inspectLabel}: ${occurrenceLabel}`}
      aria-expanded={expanded}
      aria-controls={detailId}
      data-collection-detail-opener
      size="sm"
      className="ui-control-sm justify-start gap-1 px-0 text-start text-muted-foreground aria-expanded:text-foreground hover:text-foreground"
      onClick={(event) => (expanded && onClose ? onClose() : onInspect(event.currentTarget))}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded && onClose && !event.defaultPrevented) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      {inspectLabel}
      <ChevronDownIcon aria-hidden className={cn('size-4', expanded && 'rotate-180')} />
    </Button>
  );
  const identity = {
    id: occurrenceId ? `collection-member-${occurrenceId}` : undefined,
    tabIndex: -1,
    'aria-label': occurrenceLabel,
    'data-collection-member-id': occurrenceId,
    'data-collection-occurrence-availability': href || cover ? 'available' : 'unavailable',
  };
  const focus =
    'min-w-0 scroll-my-20 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
  if (layout === 'grid' && !standalone) {
    const gridDetails = (
      <div className="min-w-0 space-y-2 text-left">
        {metadata}
        <p data-slot="collection-member-position" className="text-xs text-muted-foreground">
          {position}
        </p>
        {evidence}
        {opener}
      </div>
    );
    return (
      <div
        {...identity}
        role="listitem"
        data-slot="collection-member-card"
        className={cn(focus, 'row-span-2 grid grid-rows-subgrid')}
      >
        {cover ? (
          <CoverCard
            {...(href ? { href } : {})}
            title={title}
            {...(titleLang ? { titleLang } : {})}
            cover={cover}
            meta={gridDetails}
          />
        ) : (
          <div className="min-w-0 space-y-2 py-3 [overflow-wrap:anywhere]">
            {href ? (
              <a href={href} className="grid gap-2 hover:underline focus-visible:underline">
                {visual}
                <h3 className="text-sm font-semibold">{title}</h3>
              </a>
            ) : (
              <h3 className="text-sm font-semibold">{title}</h3>
            )}
            {gridDetails}
          </div>
        )}
        {detail != null && <GridReadingDetail>{detail}</GridReadingDetail>}
      </div>
    );
  }
  const presentation = cover && listPresentationForCover(cover.subject, cover.listPresentation);
  const landscape = presentation?.imageAspect === 'landscape';
  const featured = layout === 'grid';
  const className = cn(
    focus,
    'max-w-4xl py-3',
    featured && 'col-span-full',
    standalone && href && 'focus-visible:outline-hidden focus:[&_[data-slot=member-list-row-title]]:underline',
  );
  const content = (
    <>
      <div
        data-slot="member-reading-summary"
        className={cn(
          'min-w-0 items-start gap-3 sm:gap-4',
          note ? 'grid' : 'flex',
          note && (cover || visual) && 'grid-cols-[auto_minmax(0,1fr)] sm:grid-rows-[auto_1fr]',
          featured && 'gap-4 sm:gap-6',
        )}
      >
        {(cover || visual) && (
          <div
            data-content-item-slot="visual"
            className={cn('shrink-0', note && 'sm:row-span-2', independentControlsClassName)}
          >
            <div
              data-slot="member-list-row-cover"
              className={cn(
                'shrink-0',
                landscape ? 'w-32 sm:w-48' : 'w-[72px] sm:w-[84px]',
                featured && (landscape ? 'w-32 sm:w-60' : 'w-24 sm:w-44'),
              )}
            >
              {cover ? <Cover {...cover} size="fill" decorative /> : visual}
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <ContentItemHeading
                lang={titleLang}
                data-slot="member-list-row-title"
                className={cn(
                  'whitespace-normal leading-snug font-semibold wrap-anywhere',
                  standalone ? 'text-xl sm:text-2xl' : 'text-[17px] sm:text-lg md:text-xl',
                )}
              >
                {href ? (
                  <ContentItemTitleLink
                    href={href}
                    lang={titleLang}
                    data-slot="list-row-link"
                    className="focus-visible:underline"
                  >
                    {title}
                  </ContentItemTitleLink>
                ) : (
                  title
                )}
              </ContentItemHeading>
              {position != null && (
                <span data-slot="collection-member-position" className="text-xs text-muted-foreground tabular-nums">
                  {position}
                </span>
              )}
            </div>
            <div
              data-content-item-slot="metadata"
              className={cn(
                'mt-1 min-w-0 text-[13px] leading-snug text-muted-foreground sm:text-sm',
                independentControlsClassName,
              )}
            >
              <div className="line-clamp-4 min-w-0 w-full space-y-1">{metadata}</div>
            </div>
            {evidence != null && (
              <div className={cn('mt-2 min-w-0 wrap-anywhere empty:hidden', independentControlsClassName)}>
                {evidence}
              </div>
            )}
          </div>
          {!note && (
            <ListRowControl data-content-item-slot="actions" className="mt-1 flex w-fit max-w-full">
              {opener}
            </ListRowControl>
          )}
        </div>
        {note && (
          <ListRowControl className={cn('col-span-full min-w-0 space-y-2', (cover || visual) && 'sm:col-start-2')}>
            {note}
            {opener}
          </ListRowControl>
        )}
      </div>
      {detail != null && <ListRowControl className="mt-5 min-w-0">{detail}</ListRowControl>}
    </>
  );
  return featured ? (
    <ContentItemFrame as="div" role="listitem" data-slot="collection-member-card" {...identity} className={className}>
      {content}
    </ContentItemFrame>
  ) : (
    <ListRow {...identity} className={className}>
      {content}
    </ListRow>
  );
}

/** Subgrid keeps all covers in place. Only the opened detail reaches across the second track under the cards. */
function GridReadingDetail({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const detail = ref.current;
    const card = detail?.parentElement;
    const grid = card?.parentElement;
    if (!detail || !card || !grid) return;
    const align = () => {
      const bounds = grid.getBoundingClientRect();
      const item = card.getBoundingClientRect();
      detail.style.marginLeft = `${bounds.left - item.left}px`;
      detail.style.marginRight = `${item.right - bounds.right}px`;
    };
    // Reordering can move an occurrence to another column without changing its dimensions.
    align();
    const observer = new ResizeObserver(align);
    observer.observe(grid);
    observer.observe(card);
    return () => observer.disconnect();
  });
  return (
    <div ref={ref} className="relative z-10 min-w-0 bg-background pb-4">
      {children}
    </div>
  );
}

/** A local reading region: opening preserves focus and viewport; explicit close returns to its opener. */
export function MemberReadingDetail({
  id,
  title,
  closeLabel,
  opener,
  onClose,
  children,
}: {
  id: string;
  title: string;
  closeLabel: string;
  opener: HTMLButtonElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  function close() {
    onClose();
    opener.focus({ preventScroll: true });
  }
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={titleId}
      data-slot="member-reading-detail"
      className="max-w-4xl min-w-0 space-y-5 border-t border-border pt-5 text-left text-sm leading-normal font-normal text-foreground [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <h3 id={titleId} className="min-w-0 text-lg font-semibold">
          {title}
        </h3>
        <Button
          type="button"
          variant="ghost"
          className="ui-touch-target h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
          onClick={close}
        >
          {closeLabel}
        </Button>
      </div>
      {children}
    </section>
  );
}
