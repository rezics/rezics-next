import { isCatalogueTarget, isLibraryCollectionTarget } from '@rezics/operations/resource';
import { BylinePortrait } from '../threads/byline-portrait';
import { postAuthorName, savedPostByline } from './post';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Folder, Globe, MapPin, MessageCircle, MessagesSquare, Notebook, Unlink } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { SubjectCover } from '../library/subject-row';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { FavoriteTarget } from './contract';
import { resourceHref } from '../shell/resource-href';

type Target = FavoriteTarget;
type Entry = { target: Target | null; id?: string | undefined; addedAt?: string; savedAt?: string | undefined };
export type SavedIdentity = {
  title: string;
  label: string;
  saved?: string;
  reference?: string;
  lastSave?: string;
  post?: { thread: string; time: string; createdAt: string };
};
function savedTime(entry: Entry) {
  const time = entry.addedAt ?? entry.savedAt;
  return time
    ? new Date(time).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
    : null;
}

function name(target: Target | null) {
  if (!target) return m.favorites_content_unavailable();
  if (target.family === 'post' || target.family === 'thread') {
    const title = target.title || m.threads_untitled();
    return target.family === 'post' ? m.favorites_post_in({ title }) : title;
  }
  return target.title || m.subject_value_unlabelled();
}
function source({ target, id }: Entry) {
  if (!target) return id;
  return target.id;
}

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

function postIdentity(target: Target | null) {
  if (!target || target.family !== 'post' || !target.post) return null;
  const { title, time } = savedPostByline(target.post, postAuthorName(target.author));
  const thread = target.title || m.threads_untitled();
  return { title, label: [title, thread, time].join(' · '), post: { thread, time, createdAt: target.post.createdAt } };
}

// Group once across loaded saves, before a local filter can hide a namesake.
// Only the owner receives a save ID and time. Never recover a withdrawn source.
export function savedIdentities(rows: readonly Entry[], lastSavedId?: string) {
  const unavailable = rows.flatMap((entry) =>
    !entry.target && entry.id ? [{ id: entry.id, time: savedTime(entry) }] : [],
  );
  const details = new Map<string, { saved: string; reference?: string }>();
  if (unavailable.length > 1) {
    const peers = identityPeers(
      unavailable,
      (row) => row.id,
      (row) => [row.time],
    );
    for (const { id, time } of unavailable) {
      const matches = peers.get(id);
      details.set(id, {
        saved: time ?? shortenIdentifier(id, matches),
        ...(time && matches ? { reference: shortenIdentifier(id, matches) } : {}),
      });
    }
  }
  return (entry: Entry): SavedIdentity => {
    const identity = sourceIdentity(entry, rows, lastSavedId);
    const detail = !entry.target && entry.id ? details.get(entry.id) : undefined;
    if (detail) {
      identity.saved = detail.saved;
      identity.label += ' · ' + detail.saved;
      if (detail.reference) {
        identity.reference = detail.reference;
        identity.label += ' · ' + detail.reference;
      }
    }
    if (lastSavedId && entry.id === lastSavedId) {
      identity.lastSave = m.favorites_last_save();
      identity.label += ' · ' + identity.lastSave;
    }
    return identity;
  };
}

// Add a suffix only when two visible sources would otherwise be indistinguishable.
function sourceIdentity(entry: Entry, rows: readonly Entry[], lastSavedId?: string): SavedIdentity {
  const title = name(entry.target);
  const key = (value: string) => value.normalize().trim().replace(/\s+/gu, ' ').toLowerCase();
  const id = source(entry);
  if (!entry.target || !id) return { title, label: title };
  const identity = postIdentity(entry.target);
  if (identity) {
    const same = rows.filter((other) => {
      const target = other.target;
      return (
        source(other) !== id &&
        target &&
        target.family === 'post' &&
        target.post?.createdAt.slice(0, 19) === identity.post.createdAt.slice(0, 19) &&
        postIdentity(target)?.label === identity.label
      );
    });
    if (!same.length) return identity;
    const suffix =
      ' · ' +
      shortenIdentifier(
        id,
        same.flatMap((other) => source(other) ?? []),
      );
    return { ...identity, title: identity.title + suffix, label: identity.label + suffix };
  }
  // The receipt already distinguishes one row. Leave its namesake unchanged if this source closes.
  const peers = rows.filter(
    (other) =>
      (!lastSavedId || (entry.id !== lastSavedId && other.id !== lastSavedId)) &&
      source(other) !== id &&
      key(name(other.target)) === key(title),
  );
  if (!peers.length && (!entry.target || entry.target.title)) return { title, label: title };
  // Only the owner receives the save time. A visitor or a same-minute collision needs an exact reference.
  const time = savedTime(entry);
  if (time && !peers.some((other) => savedTime(other) === time)) {
    const saved = m.favorites_saved() + ' · ' + time;
    return { title, label: title + ' · ' + saved, saved };
  }
  const distinct =
    title +
    ' · ' +
    shortenIdentifier(
      id,
      peers.flatMap((other) => source(other) ?? []),
    );
  return { title: distinct, label: distinct };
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
