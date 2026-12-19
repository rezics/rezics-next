import { ContentItem, ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { MediaImage, type MediaImageProps } from '@rezics/ui/media-image';
import { ResourcePreview } from '@rezics/ui/resource-preview';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight } from 'lucide-react';
import { useId, type ReactElement, type ReactNode } from 'react';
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
    | Readonly<{ layout: 'row'; href: string; visual?: ReactNode; className?: string }>
    | Readonly<{
        layout: 'tile';
        open: Readonly<{ label: string; link: ReactElement }>;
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
    subtitle: props.kindLabel,
    description,
    descriptionLang: introduction?.lang,
    visual: portrait,
  };
  const summary = description && description !== title.text.trim() ? (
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
      <ContentItem
        data-discovery-card="row"
        title={title.text}
        {...(title.lang ? { titleLang: title.lang } : {})}
        {...(titleDataSlot ? { titleDataSlot } : {})}
        headingLevel={3}
        href={props.href}
        className={cn('items-center', props.className)}
        linkPreview={linkPreview}
        visual={props.visual ?? portrait}
        preview={summary}
        {...(actions ? { trailing: actions, railPlacement: 'beside' } : {})}
      />
    );

  const titleId = `${id}-title`;
  const actionId = `${id}-open`;
  const { open, sections } = props;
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
          className="min-w-0 flex-1 wrap-anywhere text-lg/6 font-semibold"
        >
          {title.text}
        </ContentItemHeading>
        <ResourcePreview {...linkPreview}>
          <Button
            className="ui-control-lg"
            variant="secondary"
            size="lg"
            nativeButton={false}
            role="link"
            render={open.link}
            aria-labelledby={`${actionId} ${titleId}`}
          >
            <span id={actionId}>{open.label}</span>
            <ArrowRight data-icon="inline-end" aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </ResourcePreview>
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
