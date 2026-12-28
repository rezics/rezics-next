import type { ResourceSummary } from '@rezics/operations/resource';
import { identityPeers, shortenIdentifier } from '@rezics/ui/identifier-text';
import type { PageAuthor } from '../identity/read';
import type { LibrarySubject } from '../library/subject-summary';
import { m } from '../paraglide/messages.js';
import { postAuthorName, savedPostByline } from './post';

export type FavoriteTarget = ResourceSummary & {
  subject?: LibrarySubject | undefined;
  author?: PageAuthor;
};
type Entry = { target: FavoriteTarget | null; id?: string | undefined; addedAt?: string; savedAt?: string | undefined };
export type SavedIdentity = {
  title: string;
  label: string;
  saved?: string;
  reference?: string;
  lastSave?: string;
  post?: { thread: string; time: string; createdAt: string };
};
function formatSavedTime(entry: Entry, locale: string) {
  const time = entry.addedAt ?? entry.savedAt;
  return time
    ? new Date(time).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
    : null;
}

function name(target: FavoriteTarget | null) {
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

function postIdentity(target: FavoriteTarget | null, locale: string) {
  if (!target || target.family !== 'post' || !target.post) return null;
  const { title, time } = savedPostByline(target.post, postAuthorName(target.author), locale);
  const thread = target.title || m.threads_untitled();
  return { title, label: [title, thread, time].join(' · '), post: { thread, time, createdAt: target.post.createdAt } };
}

function group<T>(groups: Map<string, T[]>, key: string, value: T) {
  const members = groups.get(key) ?? [];
  members.push(value);
  groups.set(key, members);
  return members;
}

function titleKey(title: string) {
  return title.normalize().trim().replace(/\s+/gu, ' ').toLowerCase();
}

// Group the full disclosure before local filters hide a namesake. A fresh read
// or locale change must never borrow a byline or a time from the previous one.
export function savedIdentities(rows: readonly Entry[], locale: string, lastSavedId?: string) {
  const titles = new Map<string, Entry[]>();
  const posts = new Map<Entry, { identity: NonNullable<ReturnType<typeof postIdentity>>; ids: string[] }>();
  const pending = new Map<string, Entry[]>();
  const times = new Map<Entry, string | null>();

  for (const row of rows) {
    if (!lastSavedId || row.id !== lastSavedId) group(titles, titleKey(name(row.target)), row);
    if (row.target?.family === 'post' && row.target.post) group(pending, row.target.post.createdAt.slice(0, 19), row);
  }

  // Compare exact bylines within a second. No need to format groups the filter hides entirely.
  function byline(entry: Entry) {
    const target = entry.target;
    if (target?.family !== 'post' || !target.post) return;
    const second = target.post.createdAt.slice(0, 19);
    const batch = pending.get(second);
    if (batch) {
      const labels = new Map<string, string[]>();
      for (const row of batch) {
        const identity = postIdentity(row.target, locale);
        if (row.target && identity) posts.set(row, { identity, ids: group(labels, identity.label, row.target.id) });
      }
      pending.delete(second);
    }
    return posts.get(entry);
  }

  function savedTime(entry: Entry) {
    if (!times.has(entry)) times.set(entry, formatSavedTime(entry, locale));
    return times.get(entry) ?? null;
  }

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

  function sourceIdentity(entry: Entry): SavedIdentity {
    const id = entry.target?.id;
    const post = byline(entry);
    if (post && id) {
      const { identity, ids } = post;
      if (!ids.some((other) => other !== id)) return { ...identity };
      const suffix = ' · ' + shortenIdentifier(id, ids);
      return { ...identity, title: identity.title + suffix, label: identity.label + suffix };
    }

    const title = name(entry.target);
    if (!entry.target || !id) return { title, label: title };
    // A receipt already distinguishes a non-Post row from its namesake.
    const peers =
      lastSavedId && entry.id === lastSavedId
        ? []
        : (titles.get(titleKey(title)) ?? []).filter((other) => source(other) !== id);
    if (!peers.length && entry.target.title) return { title, label: title };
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

  return (entry: Entry): SavedIdentity => {
    const identity = sourceIdentity(entry);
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
