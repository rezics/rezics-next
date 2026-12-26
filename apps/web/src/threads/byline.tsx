import { ActivityTime } from '@rezics/ui/relative-time';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { AccountPreview } from '../accounts/preview/account-preview';
import { MetaLine } from '@rezics/ui/meta-line';
import { initials } from '@rezics/ui/avatar-initials';
import { cn } from '@rezics/ui/utils';
import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { PageAuthor, PageAuthors } from '../identity/read';
import { isMentionHandle } from '../kernel/mention-handles';
import { accountHref } from '../subject/subject-href';
import { avatarSrc } from '../media/cover-src';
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

function publicIdentity(author: BylineAuthor | undefined) {
  if (!author || author.state === 'deleted') return;
  const handle = isMentionHandle(author.handle) ? author.handle : null;
  const name = author.displayName?.trim() || (handle && `@${handle}`);
  if (!name) return;
  return { name, handle };
}

export function bylineIdentity(author: BylineAuthor | undefined, peers?: PageAuthors) {
  const person = publicIdentity(author);
  if (!person) return;
  const secondaryHandle = person.handle && person.name !== `@${person.handle}` ? `@${person.handle}` : undefined;
  const sharedName =
    secondaryHandle &&
    peers &&
    Object.values(peers).some((peer) => peer.id !== author?.id && publicIdentity(peer)?.name === person.name);
  return { ...person, secondaryHandle, sharedName };
}

export function BylinePortrait({ author, size }: { author: BylineAuthor | undefined; size: 'default' | 'sm' | 'lg' }) {
  const person = publicIdentity(author);
  if (!author || !person) {
    return (
      <AccountAvatar accountId={null} size={size}>
        <UserRound className="size-1/2" />
      </AccountAvatar>
    );
  }
  return (
    <AccountAvatar
      accountId={author.id}
      organization={author.kind === 'organization'}
      size={size}
      src={'avatar' in author ? avatarSrc(author.avatar) : undefined}
    >
      {initials(person.name)}
    </AccountAvatar>
  );
}

const personLink =
  'ui-touch-target flex min-w-11 items-center gap-2.5 rounded-sm font-medium text-foreground text-start group/author underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Keep the author and time together. Show a handle only to identify the author. */
export function Byline({
  author,
  peers,
  createdAt,
  revisedAt,
  publishedByDelegate,
  now,
  showAuthor = true,
  showTime = true,
  review,
  previewAction,
  size = 'default',
  className,
  children,
  historical = false,
  locale = getLocale(),
}: {
  author: BylineAuthor | undefined;
  /** Other admitted authors in this window, for distinguishing duplicate display names. */
  peers?: PageAuthors;
  createdAt: string;
  revisedAt?: string | null | undefined;
  publishedByDelegate?: boolean | undefined;
  now: string;
  showAuthor?: boolean;
  showTime?: boolean;
  review?: { stats: string[] };
  previewAction?: ReactNode;
  size?: 'default' | 'sm';
  className?: string;
  locale?: string;
  /** Further facts that follow the time, such as when a post was edited. */
  children?: ReactNode;
  historical?: boolean;
}) {
  const options = { locale: locale as never };
  const identityWidth = 'max-w-full min-w-0';
  // A deleted account is known by `state` and `kind` alone; whatever else the read carries is not shown.
  const deleted = author?.state === 'deleted';
  const person = showAuthor ? bylineIdentity(author, peers) : undefined;
  const profile = person?.handle ? accountHref(locale, person.handle) : null;
  const edited = showTime && revisedAt && Date.parse(revisedAt) > Date.parse(createdAt) ? revisedAt : undefined;
  const portrait = (size: 'default' | 'sm' | 'lg') => <BylinePortrait author={author} size={size} />;

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground', className)}>
      {showAuthor && !profile ? portrait(size) : null}
      <p className={cn('flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 leading-snug', review && 'w-full')}>
        {showAuthor &&
          (!person ? (
            <span>
              {!deleted
                ? m.thread_author_unknown({}, options)
                : author?.kind === 'organization'
                  ? m.thread_author_deleted_organization({}, options)
                  : m.thread_author_deleted({}, options)}
            </span>
          ) : profile ? (
            <AccountPreview
              beside={!!review}
              previewOnTouch={!review && !!previewAction}
              id={author!.id}
              name={person.name}
              handle={person.handle!}
              href={profile}
              organization={author?.kind === 'organization'}
              avatar={author && 'avatar' in author ? author.avatar : null}
              bio={author && 'bio' in author && typeof author.bio === 'string' ? author.bio : null}
              stats={review?.stats.map((stat) => (
                <span key={stat}>{stat}</span>
              ))}
              action={previewAction}
            >
              <a
                aria-label={review?.stats.length && !person.sharedName ? person.name : undefined}
                className={cn(
                  personLink,
                  identityWidth,
                  review &&
                    'w-full max-w-full basis-full @min-[38rem]/review:flex-col @min-[38rem]/review:items-start @min-[38rem]/review:gap-2',
                )}
                href={profile}
              >
                {portrait(size)}
                <span className="min-w-0 max-w-full">
                  <bdi
                    className={cn(
                      'block group-hover/author:underline group-focus-visible/author:underline',
                      'wrap-anywhere',
                      review && 'line-clamp-2 text-[15px] font-semibold',
                    )}
                  >
                    {person.name}
                  </bdi>
                  {person.sharedName && (
                    <bdi dir="ltr" className="block wrap-anywhere text-xs font-normal text-muted-foreground">
                      {person.secondaryHandle}
                    </bdi>
                  )}
                  {review && review.stats.length > 0 && (
                    <span
                      data-slot="subject-review-profile-stats"
                      className="mt-1 block text-xs leading-relaxed font-normal text-muted-foreground wrap-anywhere @min-[38rem]/review:text-sm"
                    >
                      {review.stats.map((stat, i) => (
                        <span
                          key={stat}
                          className={cn('@min-[38rem]/review:block', i > 0 && '@max-[21rem]/review:hidden')}
                        >
                          {i > 0 && (
                            <span aria-hidden className="@min-[38rem]/review:hidden">
                              {' '}
                              ·{' '}
                            </span>
                          )}
                          {stat}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </a>
            </AccountPreview>
          ) : (
            <bdi className={cn(identityWidth, 'wrap-anywhere font-medium text-foreground')} title={person.name}>
              {person.name}
            </bdi>
          ))}
        {person && author && 'automated' in author && author.automated && (
          <span>{m.home_card_automated({}, options)}</span>
        )}
        {showTime &&
          (historical ? (
            <time className="text-xs" dateTime={createdAt} title={fullDateTime(createdAt, locale)}>
              {timeText(createdAt, now, locale)}
            </time>
          ) : (
            <ActivityTime
              className="inline-block max-w-full text-xs"
              value={createdAt}
              now={Date.parse(createdAt) > Date.parse(now) ? undefined : now}
              locale={locale}
              inspect
            />
          ))}
        {(edited || publishedByDelegate || children) && (
          <MetaLine
            className="max-w-full text-xs"
            items={[
              edited ? (
                <time dateTime={edited} title={fullDateTime(edited, locale)}>
                  {m.thread_post_edited({}, options)}
                </time>
              ) : null,
              publishedByDelegate && m.publishing_byline({}, options),
              children,
            ]}
          />
        )}
      </p>
    </div>
  );
}
