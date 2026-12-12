import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { MetaLine } from '@rezics/ui/meta-line';
import { initials } from './initials';
import { cn } from '@rezics/ui/utils';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthor } from '../identity/read';
import { isMentionHandle } from '../kernel/mention-handles';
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

const personLink =
  'inline-flex max-w-full items-center rounded-sm text-start whitespace-normal [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** The author of a post or thread: avatar with initials, display name and handle linked to the person, and the time. */
export function Byline({
  author,
  createdAt,
  revisedAt,
  now,
  showAuthor = true,
  showTime = true,
  size = 'default',
  className,
  children,
  locale = getLocale(),
}: {
  author: BylineAuthor | undefined;
  createdAt: string;
  revisedAt?: string | null | undefined;
  now: string;
  showAuthor?: boolean;
  showTime?: boolean;
  size?: 'default' | 'sm';
  className?: string;
  locale?: string;
  /** Further facts that follow the time, such as when a post was edited. */
  children?: ReactNode;
}) {
  const options = { locale: locale as never };
  // A deleted account is known by `state` and `kind` alone; whatever else the read carries is not shown.
  const deleted = author?.state === 'deleted';
  const handle = !deleted && author && isMentionHandle(author.handle) ? author.handle : null;
  const unknown = showAuthor && !deleted && !author?.displayName && !handle;
  const person = handle ? `/${encodeURIComponent(locale)}/@${encodeURIComponent(handle)}` : null;
  // Only a summary supplied by the existing identity batch can supply an image. Never read a profile per row.
  const avatar = !deleted && !unknown && author && 'avatar' in author ? author.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 48) ?? avatar?.variants[0];
  const identityTitle =
    deleted || unknown
      ? undefined
      : [author?.displayName, handle ? `@${handle}` : null].filter(Boolean).join(' ');

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground', className)}>
      {showAuthor ? (
        <Avatar aria-hidden="true" size={size === 'sm' ? 'sm' : 'default'}>
          {avatar && variant ? (
            <AvatarImage src={coverSrc(avatar.media, variant.format, variant.width)} alt="" loading="lazy" />
          ) : null}
          <AvatarFallback>
            {deleted || unknown ? '?' : initials(author?.displayName ?? handle ?? '')}
          </AvatarFallback>
        </Avatar>
      ) : null}
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="block min-w-0">
          {showAuthor ? (
            <span className="inline min-w-0 whitespace-normal [overflow-wrap:anywhere]" title={identityTitle}>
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
                  {author?.displayName ? (
                    person ? (
                      <a className={cn('font-medium text-foreground', personLink)} href={person}>
                        {author.displayName}
                      </a>
                    ) : (
                      <span className="font-medium text-foreground">{author.displayName}</span>
                    )
                  ) : null}
                  {author?.displayName && handle ? ' ' : null}
                  {handle ? (
                    !author?.displayName && person ? (
                      <a className={cn('font-medium text-foreground', personLink)} href={person}>
                        @{handle}
                      </a>
                    ) : (
                      <span>@{handle}</span>
                    )
                  ) : null}
                  {author && 'automated' in author && author.automated === true ? (
                    <span> · {m.home_card_automated({}, options)}</span>
                  ) : null}
                </>
              )}
            </span>
          ) : null}
          {showAuthor && showTime ? (
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
          ) : null}
          {(showTime || children) && (
            <MetaLine
              className="inline text-xs"
              items={[
                showTime && (
                  <time dateTime={createdAt} title={fullDateTime(createdAt, locale)}>
                    {timeText(createdAt, now, locale)}
                  </time>
                ),
                showTime && revisedAt && new Date(revisedAt).getTime() > new Date(createdAt).getTime() ? (
                  <time dateTime={revisedAt} title={fullDateTime(revisedAt, locale)}>
                    {m.thread_post_edited({}, options)}
                  </time>
                ) : null,
                children,
              ]}
            />
          )}
        </span>
      </p>
    </div>
  );
}
