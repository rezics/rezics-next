import {
  useId,
  type ComponentPropsWithRef,
  type ComponentType,
  type HTMLAttributes,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../utils.ts';
import { ResourcePreview, type ResourcePreviewData } from './resource-preview.tsx';
import { ListRow, ListRowControl, ListRowLink, listRowFrameClassName } from './list-row.tsx';
import { independentControlsClassName } from './content-interaction.ts';

export type ContentItemHeadingLevel = 2 | 3 | 4;

/** A shared semantic heading for row and tile titles. */
export interface ContentItemHeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  level?: ContentItemHeadingLevel;
}

export function ContentItemHeading({ level = 2, ...props }: ContentItemHeadingProps) {
  const Heading = `h${level}` as 'h2' | 'h3' | 'h4';
  return <Heading {...props} data-content-item-slot="title" />;
}

type ContentItemLinkProps = {
  href: string;
  lang?: string | undefined;
  title?: string | undefined;
  'aria-label'?: string | undefined;
  onClick?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  className?: string | undefined;
  'data-slot'?: string | undefined;
  children: ReactNode;
};

export type ContentItemLinkComponent = 'a' | ComponentType<ContentItemLinkProps>;

/** A real primary title link; tile mode stretches its hit area without wrapping any controls. */
export interface ContentItemTitleLinkProps extends ContentItemLinkProps {
  as?: ContentItemLinkComponent;
  stretch?: boolean;
  linkPreview?: ResourcePreviewData | undefined;
}

export function ContentItemTitleLink({
  as: Link = 'a',
  stretch = true,
  linkPreview,
  className,
  ...props
}: ContentItemTitleLinkProps) {
  const link = (
    <Link
      {...props}
      className={cn(
        stretch && "list-row-overlay after:absolute after:inset-0 after:z-[1] after:content-['']",
        className,
      )}
    />
  );
  return linkPreview ? <ResourcePreview {...linkPreview}>{link}</ResourcePreview> : link;
}

/** A reading frame supplies layout and semantics. Only a stretched link gives it a primary target. */
export interface ContentItemFrameProps extends HTMLAttributes<HTMLElement> {
  as?: 'article' | 'div';
  forceOverlay?: boolean;
}

export function ContentItemFrame({
  as: Frame = 'article',
  forceOverlay = false,
  className,
  ...props
}: ContentItemFrameProps) {
  return (
    <Frame
      {...props}
      data-overlay={forceOverlay ? 'visible' : undefined}
      className={cn(listRowFrameClassName, className)}
    />
  );
}

/** Use a div when the owner supplies the list item that groups the row and its details. */
type ContentItemElement =
  | (Omit<HTMLAttributes<HTMLLIElement>, 'title' | 'children'> & { as?: 'li' })
  | (Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'children'> & { as: 'div' });

export type PrimaryLinkProps = Omit<ComponentPropsWithRef<'a'>, 'children' | 'href'> & {
  [key: `data-${string}`]: string | number | boolean | undefined;
};

export type ContentItemProps = ContentItemElement & {
  title: string;
  /** Render matching terms in the heading, retaining an unmarked link name. */
  titleContent?: ReactNode;
  href?: string;
  /** Native link behavior belongs to the destination owner, including return focus. */
  primaryLinkProps?: PrimaryLinkProps | undefined;
  /** Additional information for the existing primary link on hover or keyboard focus. */
  linkPreview?: ResourcePreviewData | undefined;
  /** Optional exact accessible name for the primary link when its supplied summary needs more context. */
  primaryLinkLabel?: string;
  /** Selector for a consumer that must restore focus to a specific primary link. */
  primaryLinkDataSlot?: string;
  titleLang?: string;
  /** Optional adapter selector on the visible heading. */
  titleDataSlot?: string;
  headingLevel?: ContentItemHeadingLevel;
  visual?: ReactNode;
  /** A compact row may compose its semantic heading into the identity line. */
  context?: ReactNode | ((heading: ReactElement) => ReactNode);
  /** Facts that describe this item or the reader's relationship to it, such as progress or a personal score. */
  metadata?: ReactNode;
  /** Align a final line of facts with the foot of a portrait when the preview is short. */
  metadataPlacement?: 'footer';
  preview?: ReactNode;
  /** A portrait can introduce the title alone, leaving the full row for reading below it. */
  previewPlacement?: 'body' | 'below';
  /** Feedback and state associated with the controls in the rail. */
  state?: ReactNode;
  actions?: ReactNode;
  /** Place compact controls beside the content at every width, or keep expansive controls below it. */
  railPlacement?: 'responsive' | 'beside' | 'below';
  /** Compact rows fit nested previews in an existing content list. */
  density?: 'compact';
  trailing?: ReactNode;
  forceOverlay?: boolean;
};

function hasSlot(value: ReactNode): boolean {
  return value !== null && value !== undefined && typeof value !== 'boolean';
}

/** A semantic content-list item built on the shared hover, focus and press behavior. */
export function ContentItem({
  title,
  titleContent,
  href,
  primaryLinkProps,
  linkPreview,
  primaryLinkLabel,
  primaryLinkDataSlot,
  titleLang,
  titleDataSlot,
  headingLevel = 2,
  visual,
  context,
  metadata,
  metadataPlacement,
  preview,
  previewPlacement,
  state,
  actions,
  railPlacement = 'responsive',
  density,
  trailing,
  forceOverlay = false,
  className,
  ...liProps
}: ContentItemProps) {
  const titleId = useId();
  const heading = (
    <ContentItemHeading
      level={headingLevel}
      id={titleId}
      dir="auto"
      lang={titleLang}
      data-slot={titleDataSlot}
      className={cn(
        'whitespace-normal leading-snug font-semibold wrap-anywhere',
        density === 'compact' ? 'text-sm' : 'text-[17px] sm:text-lg md:text-xl',
      )}
    >
      {titleContent ?? title}
    </ContentItemHeading>
  );
  const hasRail = hasSlot(state) || hasSlot(actions) || hasSlot(trailing);
  const widePreview = previewPlacement === 'below' && hasSlot(visual);
  const footer = metadataPlacement === 'footer' && !widePreview;
  const fullWidthRail = (widePreview || (hasRail && railPlacement === 'below')) && hasSlot(visual);
  const previewSlot = hasSlot(preview) && (
    <div
      data-content-item-slot="preview"
      className={cn(
        'min-w-0 text-sm leading-relaxed empty:hidden',
        widePreview ? 'col-span-full' : 'mt-2',
        independentControlsClassName,
      )}
    >
      {preview}
    </div>
  );
  const linkName =
    primaryLinkLabel?.trim() || primaryLinkProps?.['aria-label'] || (titleContent != null ? title : undefined);

  // Keep the preview trigger over positioned artwork but below independent controls.
  const link = href !== undefined && (
    <ListRowLink
      {...primaryLinkProps}
      href={href}
      className={cn(linkPreview && 'z-[2]', primaryLinkProps?.className)}
      data-content-item-link={primaryLinkDataSlot}
      lang={primaryLinkProps?.lang ?? titleLang}
      aria-label={linkName}
      aria-labelledby={linkName ? undefined : (primaryLinkProps?.['aria-labelledby'] ?? titleId)}
    >
      {typeof context === 'function' ? null : title}
    </ListRowLink>
  );

  return (
    <ListRow
      {...liProps}
      forceOverlay={forceOverlay}
      className={cn(
        '@container/content-item min-w-0 items-start gap-3 sm:gap-4',
        fullWidthRail ? 'grid grid-cols-[auto_minmax(0,1fr)] sm:gap-y-3' : 'flex',
        density === 'compact' ? 'py-2' : 'py-3 sm:py-4',
        className,
      )}
    >
      {link && linkPreview ? <ResourcePreview {...linkPreview}>{link}</ResourcePreview> : link}
      {hasSlot(visual) && (
        <div data-content-item-slot="visual" className={cn('shrink-0', independentControlsClassName)}>
          {visual}
        </div>
      )}
      <div
        className={cn(
          fullWidthRail ? 'contents' : 'min-w-0 flex-1 wrap-anywhere',
          footer && !fullWidthRail && 'flex flex-col self-stretch',
          hasRail &&
            railPlacement === 'responsive' &&
            '@min-[40rem]/content-item:grid @min-[40rem]/content-item:grid-cols-[minmax(0,1fr)_fit-content(40%)] @min-[40rem]/content-item:items-start @min-[40rem]/content-item:gap-x-4',
          hasRail &&
            railPlacement === 'beside' &&
            'grid grid-cols-[minmax(0,1fr)_fit-content(40%)] items-start gap-x-3 sm:gap-x-4',
        )}
      >
        <div
          className={cn(
            'min-w-0 wrap-anywhere',
            widePreview && 'self-center',
            footer && 'flex flex-1 flex-col self-stretch',
          )}
        >
          {(typeof context === 'function' || hasSlot(context)) && (
            <div
              data-content-item-slot="context"
              className={cn(
                'mb-2 min-w-0 whitespace-normal text-[13px] leading-snug text-muted-foreground sm:text-sm',
                independentControlsClassName,
              )}
            >
              {typeof context === 'function' ? context(heading) : context}
            </div>
          )}
          {typeof context !== 'function' && heading}
          {footer && previewSlot}
          {hasSlot(metadata) && (
            <div
              data-content-item-slot="metadata"
              className={cn(
                'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 empty:hidden whitespace-normal text-[13px] leading-snug text-muted-foreground sm:text-sm [&>*]:min-w-0 [&>*]:max-w-full',
                footer ? 'mt-auto pt-1.5' : 'mt-2',
                independentControlsClassName,
              )}
            >
              {metadata}
            </div>
          )}
          {!widePreview && !footer && previewSlot}
        </div>
        {widePreview && previewSlot}
        {hasRail && (
          <div
            className={cn(
              'flex min-w-0 flex-wrap items-center gap-2 [&>*]:max-w-full',
              fullWidthRail ? 'col-span-full' : railPlacement === 'beside' ? 'justify-end' : 'mt-3',
              railPlacement === 'responsive' &&
                '@min-[40rem]/content-item:col-start-2 @min-[40rem]/content-item:row-start-1 @min-[40rem]/content-item:mt-0 @min-[40rem]/content-item:justify-end',
            )}
          >
            {hasSlot(state) && (
              <ListRowControl
                data-content-item-slot="state"
                className={cn('min-w-0 whitespace-normal', independentControlsClassName)}
              >
                {state}
              </ListRowControl>
            )}
            {hasSlot(actions) && (
              <ListRowControl
                data-content-item-slot="actions"
                className={cn(
                  'flex min-w-0 flex-wrap items-center gap-2',
                  railPlacement === 'below' && 'flex-auto',
                  independentControlsClassName,
                )}
              >
                {actions}
              </ListRowControl>
            )}
            {hasSlot(trailing) && (
              <ListRowControl
                data-content-item-slot="trailing"
                className={cn('flex min-w-0 flex-wrap items-center gap-2', independentControlsClassName)}
              >
                {trailing}
              </ListRowControl>
            )}
          </div>
        )}
      </div>
    </ListRow>
  );
}
