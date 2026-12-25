import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ResourcePreview } from '@rezics/ui/resource-preview';
import { MetaLine } from '@rezics/ui/meta-line';
import { initials } from './initials';
import { cn } from '@rezics/ui/utils';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthor } from '../identity/read';
import { isMentionHandle } from '../kernel/mention-handles';
import { accountHref } from '../subject/subject-href';
import { coverSrc } from '../media/cover-src';
import { fullDateTime, timeText } from './byline-time';
export { fullDateTime, timeText } from './byline-time';

type BoardBylineAuthor = Readonly<{
  state: 'available';
  id: string;
  kind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  automated: boolean;
}>;
type BylineAuthor = PageAuthor | BoardBylineAuthor;

export function BylinePortrait({ author, size }: { author: BylineAuthor | undefined; size: 'default' | 'sm' | 'lg' }) {
  const handle = isMentionHandle(author?.handle) ? author.handle : null;
  const unknown = author?.state === 'deleted' || (!author?.displayName && !handle);
  // Only a summary supplied by the existing identity batch can supply an image. Never read a profile per row.
  const avatar = !unknown && author && 'avatar' in author ? author.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 48) ?? avatar?.variants[0];
  return (
    <Avatar aria-hidden="true" size={size}>
      {avatar && variant ? (
        <AvatarImage src={coverSrc(avatar.media, variant.format, variant.width)} alt="" loading="lazy" />
      ) : null}
      <AvatarFallback>{unknown ? '?' : initials(author?.displayName ?? handle ?? '')}</AvatarFallback>
    </Avatar>
  );
}

const personLink =
  'ui-touch-target inline-flex max-w-full items-center gap-2.5 rounded-sm align-middle font-medium text-foreground text-start whitespace-normal [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The author of a post or thread: avatar with initials, display name and handle linked to the person, and the time. */
export function Byline({
  author,
  createdAt,
  revisedAt,
  now,
  showAuthor = true,
  showTime = true,
  size = 'default',
  compact = false,
  className,
  children,
  action,
  locale = getLocale(),
}: {
  author: BylineAuthor | undefined;
  createdAt: string;
  revisedAt?: string | null | undefined;
  now: string;
  showAuthor?: boolean;
  showTime?: boolean;
  size?: 'default' | 'sm';
  compact?: boolean;
  className?: string;
  locale?: string;
  /** Further facts that follow the time, such as when a post was edited. */
  children?: ReactNode;
  action?: ReactNode;
}) {
  const options = { locale: locale as never };
  // A deleted account is known by `state` and `kind` alone; whatever else the read carries is not shown.
  const deleted = author?.state === 'deleted';
  const handle = showAuthor && !deleted && author && isMentionHandle(author.handle) ? author.handle : null;
  const unknown = showAuthor && !deleted && !author?.displayName && !handle;
  const person = handle ? accountHref(locale, handle) : null;
  const name = handle ? author?.displayName || `@${handle}` : '';
  const portrait = (size: 'default' | 'sm' | 'lg') => <BylinePortrait author={author} size={size} />;

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground', className)}>
      {showAuthor && !person ? portrait(size) : null}
      <p className={cn('min-w-0 leading-relaxed', !compact && !action && 'flex-1')}>
        <span className={compact ? 'flex min-w-0 flex-wrap items-center gap-x-2' : 'block min-w-0'}>
          {showAuthor ? (
            <span className="inline min-w-0 whitespace-normal [overflow-wrap:anywhere]">
              {deleted ? (
                <span>
                  {author?.kind === 'organization'
                    ? m.thread_author_deleted_organization({}, options)
                    : m.thread_author_deleted({}, options)}
                </span>
              ) : unknown ? (
                <span>{m.thread_author_unknown({}, options)}</span>
              ) : (
                <>
                  {person ? (
                    <ResourcePreview title={name} subtitle={`@${handle}`} visual={portrait('lg')}>
                      <a className={personLink} href={person}>
                        {portrait(size)}
                        <span className="min-w-0">{name}</span>
                      </a>
                    </ResourcePreview>
                  ) : (
                    <span className="font-medium text-foreground">{author?.displayName}</span>
                  )}
                  {!compact && author?.displayName && handle ? (
                    <>
                      {' '}
                      <span>@{handle}</span>
                    </>
                  ) : null}
                  {author && 'automated' in author && author.automated === true ? (
                    <span> · {m.home_card_automated({}, options)}</span>
                  ) : null}
                </>
              )}
            </span>
          ) : null}
          {showAuthor && showTime && !compact ? (
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
          ) : null}
          {(showTime || children) && (
            <MetaLine
              className="inline min-w-0 text-xs"
              items={[
                showTime && (
                  <time
                    className="inline-block max-w-full"
                    dateTime={createdAt}
                    title={fullDateTime(createdAt, locale)}
                  >
                    {timeText(createdAt, now, locale)}
                  </time>
                ),
                showTime && revisedAt && new Date(revisedAt).getTime() > new Date(createdAt).getTime() ? (
                  <time dateTime={revisedAt} title={fullDateTime(revisedAt, locale)}>
                    {m.thread_post_edited({}, options)}
                  </time>
                ) : null,
                !compact && children,
              ]}
            />
          )}
        </span>
      </p>
      {compact && children}
      {action}
    </div>
  );
}
