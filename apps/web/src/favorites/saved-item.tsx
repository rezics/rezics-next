import { isCatalogueTarget, isLibraryCollectionTarget } from '@rezics/operations/resource';
import { BylinePortrait } from '../threads/byline-portrait';
import { postAuthorName } from './post';
import { Folder, Globe, MapPin, MessageCircle, MessagesSquare, Notebook, Unlink } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { SubjectCover } from '../library/subject-row';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { FavoriteTarget as Target, SavedIdentity } from './saved-source';
import { resourceHref } from '../shell/resource-href';

function kind(target: Target | null) {
  if (!target) return { label: null, Icon: Unlink };
  if (target.family === 'post' || target.family === 'thread')
    return target.family === 'post'
      ? { label: null, Icon: MessageCircle }
      : { label: m.own_drafts_thread(), Icon: MessagesSquare };
  switch (target.family) {
    case 'subject':
      if (isLibraryCollectionTarget(target)) return { label: m.library_following_kind_collection(), Icon: Folder };
      return { label: target.subject?.typeLabel ?? m.library_entry_review_subject(), Icon: Notebook };
    case 'realm':
      return { label: m.library_following_kind_realm(), Icon: Globe };
    case 'zone':
      return { label: m.library_following_kind_zone(), Icon: MapPin };
    case 'conversation':
      return { label: m.conversation_title(), Icon: MessagesSquare };
  }
}

export function SaveDetails({ identity }: { identity: SavedIdentity }) {
  return (
    <>
      <span>{identity.saved}</span>
      {identity.reference && <bdi className="font-mono tabular-nums">{identity.reference}</bdi>}
    </>
  );
}

export function SavedItem({
  target,
  identity,
  onVisit,
  detail,
  children,
}: {
  target: Target | null;
  identity: SavedIdentity;
  onVisit?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  const { label } = kind(target);
  const { title, saved, post, lastSave } = identity;
  return (
    <div className="flex min-w-0 flex-1 items-start gap-3">
      <SavedItemVisual target={target} />
      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
        {target ? (
          <a
            data-saved-source=""
            aria-label={saved || lastSave ? identity.label : undefined}
            href={resourceHref(getLocale(), target) ?? undefined}
            onClick={onVisit}
            className="inline-block max-w-full rounded-sm font-semibold leading-6 underline-offset-4 hover:underline focus-visible:underline"
            dir="auto"
          >
            <bdi>{title}</bdi>
            {post && (
              <>
                <bdi className="block font-normal">{post.thread}</bdi>
                <time
                  className="block text-sm font-normal tabular-nums text-muted-foreground"
                  dateTime={post.createdAt}
                >
                  {post.time}
                </time>
              </>
            )}
          </a>
        ) : (
          <p className="font-medium text-muted-foreground">{title}</p>
        )}
        {(label || detail || saved || lastSave) && (
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
            {lastSave && <span className="font-medium text-foreground">{lastSave}</span>}
            {label && <span>{label}</span>}
            {saved && <SaveDetails identity={identity} />}
            {detail}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function SavedItemVisual({ target }: { target: Target | null }) {
  const { Icon } = kind(target);
  if (target && target.family === 'post' && target.post && target.author && postAuthorName(target.author))
    return (
      <span className="flex w-12 shrink-0 justify-center">
        <BylinePortrait author={target.author} size="lg" />
      </span>
    );
  const subject = target?.subject;
  return subject && isCatalogueTarget(target) && subject.id === target.id ? (
    <SubjectCover subject={subject} ratio="2:3" size="xs" />
  ) : (
    <span
      aria-hidden
      className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
    >
      <Icon className="size-5" />
    </span>
  );
}
