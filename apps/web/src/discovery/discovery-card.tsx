import { ListRow, ListRowControl } from '@rezics/ui/list-row';
import { ContentItemTitleLink, ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { MediaImage, type MediaImageProps } from '@rezics/ui/media-image';
import { ResourcePreview } from '@rezics/ui/resource-preview';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { coverSrc } from '../media/cover-src';

type DiscoveryText = Readonly<{ text: string; lang?: string }>;
type DiscoveryAvatar = Readonly<{
  initials: string;
  fallbackDataSlot?: string;
  image?: Pick<MediaImageProps, 'media' | 'width' | 'height' | 'variants' | 'placeholder'> & {
    focalPoint?: Readonly<{ x: number; y: number }> | null;
  };
}>;

export type DiscoveryCardProps = Readonly<{
  title: DiscoveryText;
  titleDataSlot?: string;
  kindLabel?: string;
  introduction?: DiscoveryText;
  avatar?: DiscoveryAvatar;
  actions?: ReactNode;
}> &
  (
    | Readonly<{
        layout: 'row';
        href: string;
        reference?: string;
        metadata?: ReactNode;
        visual?: ReactNode;
        className?: string;
      }>
    | Readonly<{
        layout: 'tile';
        titleLink: ReactElement;
        sections?: Readonly<{
          label: string;
          links: readonly Readonly<{ text: string; href: string; lang?: string }>[];
        }>;
      }>
  );

function avatarVisual(avatar: DiscoveryAvatar | undefined) {
  if (!avatar) return;
  const { image, initials, fallbackDataSlot } = avatar;
  if (!image)
    return (
      <span
        data-slot={fallbackDataSlot}
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold text-muted-foreground"
      >
        {initials}
      </span>
    );

  const { focalPoint, ...summary } = image;
  return (
    <MediaImage
      {...summary}
      src={({ media, format, width }) => coverSrc(media, format, width)}
      alt={initials}
      aria-hidden="true"
      sizes="44px"
      frame={1}
      className="size-11 shrink-0 rounded-full [&_img]:[object-position:inherit]"
      style={{ objectPosition: focalPoint ? `${focalPoint.x * 100}% ${focalPoint.y * 100}%` : undefined }}
    />
  );
}

/** A card for opening an already disclosed public destination. */
export function DiscoveryCard(props: DiscoveryCardProps) {
  const { title, titleDataSlot, introduction, avatar, layout, actions } = props;
  const id = useId();
  const description = introduction?.text.trim();
  const portrait = avatarVisual(avatar);
  const linkPreview = {
    title: title.text,
    lang: title.lang,
    subtitle: props.layout === 'row' && props.reference ? props.reference : props.kindLabel,
    description,
    descriptionLang: introduction?.lang,
    visual: portrait,
  };
  const summary =
    description && description !== title.text.trim() ? (
      <div lang={introduction?.lang} data-slot={layout === 'tile' ? 'card-description' : undefined}>
        <p
          className={
            layout === 'row'
              ? 'line-clamp-1 text-xs text-muted-foreground'
              : 'line-clamp-3 wrap-anywhere text-sm/6 text-muted-foreground'
          }
        >
          {description}
        </p>
      </div>
    ) : undefined;

  if (layout === 'row')
    return (
      <ListRow
        data-discovery-card="row"
        className={cn('flex min-w-0 flex-wrap items-center gap-3 py-3 sm:gap-4', props.className)}
      >
        {props.visual ?? portrait}
        <div className="min-w-0 flex-1 wrap-anywhere">
          <ContentItemHeading
            level={3}
            lang={title.lang}
            data-slot={titleDataSlot}
            className="text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
          >
            <ContentItemTitleLink href={props.href} linkPreview={linkPreview} data-slot="list-row-link">
              {title.text}
              {props.reference && (
                <>
                  {' '}
                  <bdi
                    dir="ltr"
                    className="inline-block max-w-full ps-1 align-baseline text-sm wrap-anywhere font-medium text-muted-foreground"
                  >
                    {props.reference}
                  </bdi>
                </>
              )}
            </ContentItemTitleLink>
          </ContentItemHeading>
          {props.metadata && <div className="mt-1 flex min-w-0">{props.metadata}</div>}
          {summary && (
            <div data-content-item-slot="preview" className="mt-2">
              {summary}
            </div>
          )}
        </div>
        {actions && (
          <ListRowControl className="content-item-controls has-[[data-slot=content-action-feedback]]:contents">
            {actions}
          </ListRowControl>
        )}
      </ListRow>
    );

  const titleId = `${id}-title`;
  const { titleLink, sections } = props;
  return (
    <ContentItemFrame
      role="article"
      aria-labelledby={titleId}
      data-discovery-card="tile"
      className="flex h-full min-w-0 flex-col gap-2 py-3 text-sm"
    >
      <div className="flex min-w-0 items-center gap-3">
        {portrait}
        <ContentItemHeading
          id={titleId}
          lang={title.lang}
          data-slot={titleDataSlot}
          className="min-w-0 flex-1 wrap-anywhere text-lg/6 font-semibold [&_a]:underline-offset-4 [&_a:hover]:underline [&_a:focus-visible]:underline"
        >
          <ResourcePreview {...linkPreview}>{cloneElement(titleLink, {}, title.text)}</ResourcePreview>
        </ContentItemHeading>
        {actions}
      </div>
      {summary}
      {sections && sections.links.length > 0 ? (
        <ul aria-label={sections.label} className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {sections.links.map(({ href, lang, text }) => (
            <li key={href} className="min-w-0 max-w-full">
              <Button
                variant="link"
                size="lg"
                nativeButton={false}
                className="ui-control-lg underline"
                render={<a role="link" href={href} lang={lang} />}
              >
                {text}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </ContentItemFrame>
  );
}
