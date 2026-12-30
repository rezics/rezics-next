import { readingBoundary } from '@rezics/ui/utils';
import { realmHomePath } from '../../community/realm-destination';
import { accountLookupHref, subjectHref } from '../../subject/subject-href';
import { graphemePrefix } from '../../threads/prose-prefix';
import { threadLocation } from '../../threads/thread-href';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedItem } from '../pages/home-feed-read';

type FollowingCollection = Extract<FeedItem, { source: 'following'; destination: { kind: 'collection' } }>;

export function isHomeFollowingCollection(item: FeedItem): item is FollowingCollection {
  const { key, destination, summary } = item;
  return (
    item.source === 'following' &&
    key.owner === 'library' &&
    key.kind === 'collection' &&
    destination.kind === 'collection' &&
    key.id === destination.id &&
    summary.id === destination.id &&
    'title' in summary &&
    summary.title === destination.title
  );
}

export function homeFollowingCollectionCover(item: FeedItem) {
  if (!isHomeFollowingCollection(item)) return;
  const summary = item.summary;
  if (summary.cover && (summary.coverSource === 'owner' || summary.coverSource === 'member')) return summary;
}

/** A selected Post belongs to one Subject, independently of its catalogue type and Library capabilities. */
export function feedSubjectAbout({ source, destination, key, summary }: FeedItem) {
  if (
    source === 'continue' ||
    destination.kind !== 'subject' ||
    key.owner !== 'semantic' ||
    key.id !== destination.id ||
    summary.id !== destination.id ||
    !('type' in summary) ||
    key.kind !== summary.type ||
    !summary.about?.revision
  )
    return;
  return summary.about;
}

export function homeSubjectTitleLanguage(item: FeedItem) {
  if (!('label' in item.summary)) return;
  if (item.summary.label?.value.trim()) return item.summary.label.language;
  const about = feedSubjectAbout(item);
  return about?.text ? about.language : undefined;
}

export function homeFeedTitle(item: FeedItem, locale: string): string {
  if ('label' in item.summary) {
    const label = item.summary.label?.value.trim();
    if (label) return label;
    const about = feedSubjectAbout(item);
    const options = { locale: locale as Locale };
    if (!about) return m.subject_value_unlabelled({}, options);
    const firstLine = about.text?.trim().split('\n', 1)[0] ?? '';
    if (!firstLine) return m.inbox_notice_open_subject({}, options);
    const limit = graphemePrefix(firstLine, 80).length;
    return firstLine.length > limit ? firstLine.slice(0, readingBoundary(firstLine, limit)).trimEnd() + '…' : firstLine;
  }
  if ('displayName' in item.summary)
    return (
      item.summary.displayName ||
      (item.summary.handle ? `@${item.summary.handle}` : m.discovery_unnamed_account({}, { locale: locale as Locale }))
    );
  return item.summary.title || m.threads_untitled({}, { locale: locale as Locale });
}

/** Canonical local owner addresses, independent of source-provided URL strings. */
export function homeFeedDestination(item: FeedItem, locale: string): string | undefined {
  const destination = item.destination;
  // Public owner links must name the exact disclosed owner, including retained activity rows.
  if (
    (destination.kind === 'collection' || destination.kind === 'realm') &&
    (item.key.id !== destination.id || item.summary.id !== destination.id)
  )
    return;
  if (destination.kind === 'collection' && 'card' in item.summary && item.summary.card.id !== destination.id) return;
  if (
    destination.kind === 'realm' &&
    (item.key.owner !== 'community' ||
      item.key.kind !== 'realm' ||
      !('address' in item.summary) ||
      destination.address !== item.summary.address)
  )
    return;
  switch (destination.kind) {
    case 'subject':
      // The accessible opening of an unnamed Subject must never become its public slug.
      return subjectHref(
        { id: destination.id, label: 'label' in item.summary ? (item.summary.label?.value.trim() ?? '') : '' },
        locale,
      ).href;
    case 'account': {
      const handle = 'handle' in item.summary ? item.summary.handle : null;
      return accountLookupHref(locale, handle);
    }
    case 'thread':
      return threadLocation(locale, destination);
    case 'post':
      // A fragment alone only selects posts already on the rendered page.
      // Let Content locate this post before reading its bounded page.
      return threadLocation(
        locale,
        { id: destination.threadId, title: destination.title },
        undefined,
        destination.postId,
      );
    case 'collection':
      return `/${encodeURIComponent(locale)}/collections/${encodeURIComponent(destination.id)}`;
    case 'realm':
      return `/${encodeURIComponent(locale)}${realmHomePath(destination.id, destination.address)}`;
  }
}
