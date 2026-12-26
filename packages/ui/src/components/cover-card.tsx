import { CheckIcon, EllipsisIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useId,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEventHandler,
  type ReactNode,
} from 'react';
import { cn } from '../utils.ts';
import { Avatar, AvatarFallback } from '../shadcn/avatar.tsx';
import { initials } from './avatar-initials.tsx';
import { Badge } from '../shadcn/badge.tsx';
import { Button } from '../shadcn/button.tsx';
import { Checkbox } from '../shadcn/checkbox.tsx';
import { Field } from '../shadcn/field.tsx';
import { Menu, type MenuEntry } from './menu.tsx';
import {
  Cover,
  coverRadius,
  listPresentationForCover,
  listPresentationRatio,
  type CoverProps,
  type CoverRatio,
} from './cover.tsx';
import { CoverRowControls, type CoverRowNavigation } from './cover-row-navigation.tsx';
import { coverFrameStyle, coverWidths, defaultCoverRatio, ratioValue } from './cover-model.ts';
import {
  ContentItemFrame,
  ContentItemHeading,
  ContentItemTitleLink,
  type ContentItemHeadingLevel,
} from './content-item.tsx';
import { independentControlsClassName } from './content-interaction.ts';
import { ListRowControl } from './list-row.tsx';
import { ProgressRow } from './progress-row.tsx';

export type CoverDensity = 'small' | 'medium' | 'large';
const densityCoverSizes = { small: 'sm', medium: 'md', large: 'lg' } as const;
const DensityContext = createContext<CoverDensity | undefined>(undefined);

const RatioContext = createContext<CoverRatio | undefined>(undefined);

/** The frame shared by cards and tombstones in a cover collection. */
export function useCoverRatio() {
  return useContext(RatioContext);
}

/** Apply the same density and size limit to a cover tile and the frame that can replace it. */
export function useCoverTileLayout(densityOverride?: CoverDensity) {
  const contextDensity = useContext(DensityContext);
  const density = densityOverride ?? contextDensity ?? 'medium';
  const maxBlockSize = coverWidths[densityCoverSizes[density]] / ratioValue(defaultCoverRatio);
  return { density, maxBlockSize };
}

/** What the card needs of the link that carries its title: a site passes its router link here. */
export type CoverCardLink = ComponentType<{
  href: string;
  lang?: string | undefined;
  title?: string | undefined;
  onClick?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  'aria-label'?: string | undefined;
  className?: string | undefined;
  'data-slot'?: string | undefined;
  children: ReactNode;
}>;

export interface CoverCardProps {
  /** Omit for a card with no destination: its title is then plain text. */
  href?: string;
  /** The component that draws the title link, an anchor by default; a site passes its client-side router link. */
  link?: CoverCardLink;
  cover: Omit<CoverProps, 'size' | 'maxBlockSize'>;
  title: string;
  titleLang?: string;
  /** Limit a compact cover caption to two lines and keep the full title available. */
  compactTitle?: boolean;
  /** Overlay controls are positioned relative to the cover, including when its size is capped. */
  coverControls?: ReactNode;
  /** Match the surrounding page hierarchy. Cover cards default to level 3. */
  headingLevel?: ContentItemHeadingLevel;
  /** The link's accessible name when it says more than the title does ("Continue <title>"); it must contain the title. */
  linkLabel?: string;
  secondary?: ReactNode;
  state?: ReactNode;
  /** Replaces `state` with the card's progress row; a null value keeps the position label without a bar. */
  progress?: { value: number | null; label: string };
  menu?: ReactNode;
  menuEntries?: MenuEntry[];
  /** A caller-managed trigger placed at the end of the last row. */
  menuTrigger?: ReactNode;
  menuLabel?: string;
  /** Image-frame scale, inherited from its grid or row; medium by default. Large is an explicit opt-in. */
  density?: CoverDensity;
  status?: { label: string; href?: string };
  badge?: ReactNode;
  meta?: ReactNode;
  /** Essential statement metadata: a wrapping credit row with a compact cover and independent links. */
  essentialCredit?: ReactNode;
  /** Compact identity for a credited person, character or organization. */
  creditAvatar?: 'person' | 'organization' | undefined;
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean, event: MouseEvent<HTMLButtonElement>) => void;
  onSelect?: ComponentProps<typeof Checkbox>['onClick'];
  onPointerDown?: PointerEventHandler<HTMLElement>;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

/** A missing portrait uses the same initials as other identities, without a fictitious cover. */
function CreditAvatar({ cover, kind }: { cover: CoverCardProps['cover']; kind: 'person' | 'organization' }) {
  const company = kind === 'organization';
  const shape = company ? 'rounded-md' : 'rounded-full';
  if (!cover.cover)
    return (
      <Avatar aria-hidden="true" className={cn(shape, company && 'after:rounded-md')}>
        <AvatarFallback
          className={cn(
            shape,
            'text-xs font-medium',
            company ? 'bg-foreground text-background' : 'bg-accent text-accent-foreground',
          )}
        >
          {initials(cover.subject.title)}
        </AvatarFallback>
      </Avatar>
    );
  const { listPresentation: _presentation, ...portrait } = cover;
  return (
    <Cover
      {...portrait}
      size="fill"
      decorative
      ratio="1:1"
      crop={{ fit: 'cover', width: 32 }}
      frameClassName={shape}
      className={cn('w-8 shrink-0', independentControlsClassName)}
    />
  );
}

/** A subject card with a stretched title link; shadcn has no subject-cover card pattern. */
export function CoverCard({
  href,
  link,
  cover,
  title,
  titleLang,
  compactTitle = false,
  coverControls,
  headingLevel = 3,
  linkLabel,
  secondary,
  state,
  progress,
  menu,
  menuEntries,
  menuTrigger,
  menuLabel,
  density: densityProp,
  status,
  badge,
  meta,
  essentialCredit,
  creditAvatar,
  selectable = false,
  selected = false,
  onSelectedChange,
  onSelect,
  onPointerDown,
  onClick,
}: CoverCardProps) {
  const ratio = useContext(RatioContext);
  const { density, maxBlockSize } = useCoverTileLayout(densityProp);
  const small = density === 'small';
  const listPresentation = listPresentationForCover(cover.subject, cover.listPresentation);
  const Link = link ?? 'a';
  const credit = essentialCredit != null;
  const secondaryContent = meta ?? secondary;
  const titleClass = credit
    ? 'block text-base leading-snug font-medium wrap-anywhere'
    : coverControls
      ? 'block w-full text-center text-sm leading-snug font-medium wrap-anywhere'
      : 'block w-full justify-center text-center text-xs leading-snug font-semibold wrap-anywhere';
  const caption = compactTitle ? (
    <span className={cn('line-clamp-2', !coverControls && 'min-h-[2lh]')}>{title}</span>
  ) : (
    title
  );
  const image = (
    <Cover
      {...cover}
      size="fill"
      maxBlockSize={maxBlockSize}
      {...(listPresentation ? { listPresentation } : {})}
      {...(ratio ? { ratio } : {})}
      decorative
      frameClassName="bg-transparent ring-0"
      className={`w-full self-center ${independentControlsClassName}`}
    />
  );
  const previewRatio = ratio ?? cover.ratio;
  const previewCover = cover.cover && !cover.cover.withheld ? cover.cover : null;
  const linkPreview =
    previewCover || cover.subject.byline
      ? {
          title,
          lang: titleLang,
          subtitle: cover.subject.byline,
          visual: previewCover && (
            <Cover
              subject={cover.subject}
              cover={previewCover}
              src={cover.src}
              size="sm"
              maxBlockSize={144}
              {...(listPresentation ? { listPresentation } : {})}
              {...(previewRatio ? { ratio: previewRatio } : {})}
              decorative
            />
          ),
        }
      : undefined;
  const actions =
    menu != null || menuEntries != null || menuTrigger != null ? (
      <span data-slot="cover-card-actions" className="relative z-20 flex shrink-0 items-center justify-center">
        {menuTrigger ?? (
          <Menu
            title={menuLabel ?? `More actions for ${title}`}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="ui-touch-target md:pointer-fine:hitbox-0.75"
                aria-label={menuLabel ?? `More actions for ${title}`}
              >
                <EllipsisIcon aria-hidden />
              </Button>
            }
            content={menu}
            entries={menuEntries}
          />
        )}
      </span>
    ) : null;
  // Cover tiles keep the focus ring while suppressing ListRow's hover fill.
  return (
    <ContentItemFrame
      as="article"
      onPointerDown={onPointerDown}
      data-slot="cover-card"
      className={cn(
        'flex min-w-0 text-foreground focus-within:ring-2 focus-within:ring-ring',
        credit ? (small ? 'items-center gap-3' : 'items-start gap-4') : 'h-full flex-col',
      )}
    >
      {credit ? (
        creditAvatar ? (
          <CreditAvatar cover={cover} kind={creditAvatar} />
        ) : (
          <div
            className={
              small
                ? 'w-12 shrink-0'
                : listPresentation?.imageAspect === 'landscape'
                  ? 'w-24 shrink-0 sm:w-32'
                  : 'w-[72px] shrink-0 sm:w-24'
            }
          >
            {image}
          </div>
        )
      ) : coverControls ? (
        <div
          className="relative self-center"
          style={coverFrameStyle(
            'fill',
            listPresentation ? listPresentationRatio(listPresentation) : (previewRatio ?? defaultCoverRatio),
            maxBlockSize,
          )}
        >
          {image}
          {coverControls}
        </div>
      ) : (
        image
      )}
      {selectable ? (
        <Button
          type="button"
          variant="ghost"
          aria-pressed={selected}
          aria-label={title}
          title={small || compactTitle ? title : undefined}
          onClick={(event) => onSelectedChange?.(!selected, event)}
          className="absolute inset-0 z-10 size-full cursor-pointer rounded-none hover:bg-transparent focus-visible:ring-0 active:translate-y-0"
        />
      ) : null}
      {selectable ? (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute top-2 left-2 z-20 flex size-4 items-center justify-center rounded-[4px] border border-input text-primary-foreground',
            selected ? 'border-primary bg-primary' : 'dark:bg-input/30',
          )}
        >
          {selected && <CheckIcon className="size-3.5" />}
        </span>
      ) : (
        <>
          {onSelect && (
            <Field orientation="horizontal" className="absolute top-2 left-2 z-20 w-auto">
              <Checkbox aria-label={title} checked={false} data-shelf-select onClick={onSelect} />
            </Field>
          )}
        </>
      )}
      {badge != null && <div className="pointer-events-none absolute top-2 right-2 z-10">{badge}</div>}
      <div
        data-slot="cover-card-text"
        className={`flex min-w-0 flex-1 flex-col ${credit ? (small ? 'gap-0.5' : 'gap-2') : coverControls ? 'gap-0 pt-1.5 pb-4' : 'gap-1 p-2'}`}
      >
        <ContentItemHeading
          level={headingLevel}
          lang={titleLang}
          data-slot={selectable || href === undefined ? 'cover-card-title' : undefined}
          className={selectable || href === undefined ? titleClass : 'min-w-0'}
        >
          {selectable || href === undefined ? (
            caption
          ) : (
            <ContentItemTitleLink
              as={Link}
              href={href}
              lang={titleLang}
              aria-label={linkLabel}
              title={!linkPreview && (small || compactTitle) ? title : undefined}
              linkPreview={linkPreview}
              onClick={onClick}
              data-slot="cover-card-title"
              // Anchor the stretched link to the tile even inside a row's independent controls.
              className={`${titleClass} static! before:bg-transparent outline-none ${credit ? 'hover:text-destination focus-visible:outline-2 focus-visible:outline-ring' : ''}`}
            >
              {caption}
            </ContentItemTitleLink>
          )}
        </ContentItemHeading>
        {secondaryContent != null && (
          <div
            data-slot="cover-card-secondary"
            className={`min-w-0 text-center text-[11px] leading-4 text-muted-foreground whitespace-normal wrap-anywhere empty:hidden ${independentControlsClassName}`}
          >
            {secondaryContent}
          </div>
        )}
        {credit && (
          <ListRowControl className="z-20">
            <div
              data-slot="cover-card-essential-credit"
              className={`min-w-0 whitespace-normal text-sm leading-6 wrap-anywhere ${independentControlsClassName}`}
            >
              {essentialCredit}
            </div>
          </ListRowControl>
        )}
        {status != null && (
          <ListRowControl className="z-20">
            <div data-slot="cover-card-status-row" className="flex min-w-0 justify-center pt-0.5">
              <Badge
                variant="secondary"
                aria-label={status.label}
                data-slot="cover-card-status"
                className={cn(
                  'relative z-20 h-auto max-w-full overflow-visible whitespace-normal text-muted-foreground wrap-anywhere',
                  status.href !== undefined && 'ui-touch-target',
                  status.href === undefined ? 'min-h-5' : small ? 'min-h-6' : 'min-h-7',
                )}
                {...(status.href !== undefined ? { render: <a href={status.href} /> } : {})}
              >
                {status.label}
              </Badge>
            </div>
          </ListRowControl>
        )}
      </div>
      {(progress != null || state != null || actions != null) && (
        <div
          data-slot="cover-card-actions-row"
          className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-1 pt-0.5 pb-2 text-xs text-muted-foreground"
        >
          {(progress != null || state != null) && (
            <div data-slot="cover-card-state" className="min-w-0 flex-1 basis-20 pt-0.5 wrap-anywhere">
              <div data-slot="cover-card-state-content" className={independentControlsClassName}>
                {progress != null ? <ProgressRow value={progress.value} label={progress.label} /> : state}
              </div>
            </div>
          )}
          {actions != null && <div className="ml-auto">{actions}</div>}
        </div>
      )}
    </ContentItemFrame>
  );
}

/** A responsive subject grid; shadcn does not provide this layout. */
const densityClasses: Record<CoverDensity, string> = {
  small: 'grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))]',
  medium: 'grid-cols-[repeat(auto-fill,minmax(min(100%,8.75rem),1fr))]',
  large: 'grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))]',
};
const fixedDensityClasses: Record<CoverDensity, string> = {
  small: 'grid-cols-4 sm:grid-cols-[repeat(auto-fill,6rem)]',
  medium: 'grid-cols-3 sm:grid-cols-[repeat(auto-fill,7.5rem)]',
  large: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,9rem)]',
};

export function CoverGrid({
  ratio,
  density,
  fixedDensity = false,
  children,
}: {
  ratio: CoverRatio;
  density?: CoverDensity;
  fixedDensity?: boolean;
  children: ReactNode;
}) {
  return (
    <RatioContext.Provider value={ratio}>
      <DensityContext.Provider value={density}>
        <div className="@container min-w-0">
          <div
            data-slot="cover-grid"
            className={`grid min-w-0 gap-2 ${(fixedDensity ? fixedDensityClasses : densityClasses)[density ?? 'medium']}`}
          >
            {children}
          </div>
        </div>
      </DensityContext.Provider>
    </RatioContext.Provider>
  );
}

const coverRowDensityClasses: Record<CoverDensity, string> = {
  small: '[&>*]:w-[calc((100%-1.5rem)/4)] sm:[&>*]:w-[6rem]',
  medium: '[&>*]:w-[calc((100%-1rem)/3)] sm:[&>*]:w-[7.5rem]',
  large: '[&>*]:w-[calc((100%-0.5rem)/2)] sm:[&>*]:w-[9rem]',
};
const coverRowContainerClasses =
  'gap-3 @md:gap-4 [&>*]:basis-[44%] @md:[&>*]:basis-[calc((100%_-_2rem)/3)] @xl:[&>*]:basis-[calc((100%_-_3rem)/4)] @3xl:[&>*]:basis-[calc((100%_-_4rem)/5)] @5xl:[&>*]:basis-[calc((100%_-_5rem)/6)]';

function scrollToCoverRowEdge(event: KeyboardEvent<HTMLDivElement>) {
  const row = event.currentTarget;
  if (
    event.defaultPrevented ||
    event.target !== row ||
    (event.key !== 'Home' && event.key !== 'End') ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;

  const distance = row.scrollWidth - row.clientWidth;
  if (distance <= 0) return;

  event.preventDefault();
  const direction = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
  row.scrollTo({ left: event.key === 'Home' ? 0 : distance * direction, behavior: 'instant' });
}

/** A keyboard-reachable, snapping shelf of works. Callers supply the loaded cards. */
export function CoverRow({
  ratio,
  label,
  role = 'region',
  density = 'medium',
  layout = 'density',
  navigation,
  children,
}: {
  ratio: CoverRatio;
  label: string;
  role?: 'region' | 'group';
  density?: CoverDensity;
  layout?: 'density' | 'container';
  navigation?: CoverRowNavigation;
  children: ReactNode;
}) {
  const rowId = useId();
  const rowRef = useRef<HTMLDivElement>(null);
  const row = (
    <div
      ref={rowRef}
      role={role}
      aria-label={label}
      tabIndex={0}
      data-slot="cover-row"
      id={navigation ? rowId : undefined}
      onKeyDown={scrollToCoverRowEdge}
      className={cn(
        'flex min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-ring [&>*]:min-w-0 [&>*]:shrink-0 [&>*]:snap-start',
        coverRadius,
        layout === 'container' ? coverRowContainerClasses : ['gap-2', coverRowDensityClasses[density]],
      )}
    >
      {children}
    </div>
  );
  const controls = navigation && <CoverRowControls {...navigation} rowRef={rowRef} rowId={rowId} />;
  return (
    <RatioContext.Provider value={ratio}>
      <DensityContext.Provider value={density}>
        {navigation || layout === 'container' ? (
          <div className="@container min-w-0 space-y-2">
            {navigation?.placement === 'before' && controls}
            {row}
            {navigation && navigation.placement !== 'before' && controls}
          </div>
        ) : (
          row
        )}
      </DensityContext.Provider>
    </RatioContext.Provider>
  );
}

const narrowCoverPreview = '(width < 40rem)';

function subscribeToNarrowCoverPreview(onChange: () => void) {
  const media = window.matchMedia(narrowCoverPreview);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** One named list of cover cards, with a keyboard-scrollable preview row below the grid breakpoint. */
export function CoverPreview({ ratio, label, children }: { ratio: CoverRatio; label: string; children: ReactNode }) {
  const narrow = useSyncExternalStore(
    subscribeToNarrowCoverPreview,
    () => window.matchMedia(narrowCoverPreview).matches,
    () => false,
  );
  return (
    <RatioContext.Provider value={ratio}>
      <DensityContext.Provider value="medium">
        <div
          role="list"
          aria-label={label}
          tabIndex={narrow ? 0 : undefined}
          onKeyDown={narrow ? scrollToCoverRowEdge : undefined}
          data-slot="cover-preview"
          className={cn(
            'grid min-w-0 gap-2',
            densityClasses.medium,
            coverRadius,
            'focus-visible:outline-2 focus-visible:outline-ring',
            'max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:overflow-x-auto max-sm:overscroll-x-contain',
            'max-sm:[&>*]:w-[calc((100%-1rem)/3)] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start',
          )}
        >
          {children}
        </div>
      </DensityContext.Provider>
    </RatioContext.Provider>
  );
}
