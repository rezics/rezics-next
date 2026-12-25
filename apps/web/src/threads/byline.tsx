import { AccountAvatar } from '@rezics/ui/account-avatar';
import { ResourcePreview } from '@rezics/ui/resource-preview';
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

// Let long names yield to the date. In a deep reply the date can move below the link.
const identityWidth = 'max-w-max grow basis-16';
const personLink =
  'ui-touch-target flex min-w-11 items-center gap-2.5 rounded-sm font-medium text-foreground text-start group/author underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Keep the author and time together. Show a handle only to identify the author. */
export function Byline({
  author,
  peers,
  createdAt,
  revisedAt,
  now,
  showAuthor = true,
  showTime = true,
  size = 'default',
  className,
  children,
  action,
  locale = getLocale(),
}: {
  author: BylineAuthor | undefined;
  /** Other admitted authors in this window, for distinguishing duplicate display names. */
  peers?: PageAuthors;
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
  action?: ReactNode;
}) {
  const options = { locale: locale as never };
  // A deleted account is known by `state` and `kind` alone; whatever else the read carries is not shown.
  const deleted = author?.state === 'deleted';
  const person = showAuthor ? bylineIdentity(author, peers) : undefined;
  const profile = person?.handle ? accountHref(locale, person.handle) : null;
  const portrait = (size: 'default' | 'sm' | 'lg') => <BylinePortrait author={author} size={size} />;

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground', className)}>
      {showAuthor && !profile ? portrait(size) : null}
      <p className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 leading-snug">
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
            <ResourcePreview
              presentation="identity"
              title={person.name}
              subtitle={person.secondaryHandle}
              visual={portrait('lg')}
            >
              <a className={cn(personLink, identityWidth)} href={profile}>
                {portrait(size)}
                <span className="min-w-0 group-hover/author:underline group-focus-visible/author:underline">
                  <bdi className="block truncate">{person.name}</bdi>
                  {person.sharedName && (
                    <bdi dir="ltr" className="block truncate text-xs font-normal text-muted-foreground">
                      {person.secondaryHandle}
                    </bdi>
                  )}
                </span>
              </a>
            </ResourcePreview>
          ) : (
            <bdi className={cn(identityWidth, 'truncate font-medium text-foreground')} title={person.name}>
              {person.name}
            </bdi>
          ))}
        {person && author && 'automated' in author && author.automated && (
          <span>{m.home_card_automated({}, options)}</span>
        )}
        {(showTime || children) && (
          <MetaLine
            className="max-w-full text-xs"
            items={[
              showTime && (
                <time className="inline-block max-w-full" dateTime={createdAt} title={fullDateTime(createdAt, locale)}>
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
      </p>
      {action}
    </div>
  );
}
