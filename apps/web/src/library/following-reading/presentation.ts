import { pagePositions, type PageOrder } from '../../features/page-order';
import { m } from '../../paraglide/messages.js';
import { isLocale, type Locale } from '../../paraglide/runtime.js';
import type { MineFollow, MineFollowingPage } from '../mine-following';
import type { FollowingKind } from '../following-kind-navigation/address';
import { followReferences } from '../follow-references';
import { displayLibraryTitle } from '../title';
import { suppliedDestination, type FollowingDestination } from './destinations';

function followingTargetKind(follow: MineFollow, destination: FollowingDestination | null, locale: Locale): string {
  if (follow.targetType === 'realm_category') {
    const options = { locale };
    if (destination?.kind !== 'realm_category') return m.rwcatfollow_category({}, options);
    if (destination.category === 'characters') return m.subject_characters({}, options);
    if (destination.category === 'works') return m.subject_works({}, options);
    return m.rwcatfollow_concepts({}, options);
  }
  const label = {
    subject: m.library_follow_count_context_subject,
    collection: m.library_following_kind_collection,
    zone: m.library_following_kind_zone,
    realm: m.library_following_kind_realm,
    page: m.blog_admin_page,
  }[follow.targetType];
  return label({}, { locale });
}

function followingKind(follow: MineFollow, targetKind: string, filter: FollowingKind): string {
  if (follow.targetType !== 'subject') return targetKind;
  const account = follow.target ? follow.target.accountKind : filter;
  if (account === 'actor') return m.home_card_kind_account();
  if (account === 'organization') return m.home_card_organization();
  return follow.target?.typeLabel ?? targetKind;
}
export function followingReason(follow: MineFollow): string {
  return follow.reason === 'library'
    ? m.library_follow_reason_library()
    : follow.reason === 'membership'
      ? m.library_follow_reason_membership()
      : m.following_reading_reason_explicit();
}

/** One native page in native order, one exact-ID index. No point reads or accumulated pages. */
export function prepareFollowing(page: MineFollowingPage, locale: string, filter: FollowingKind = 'all') {
  const language = isLocale(locale) ? locale : 'en';
  const rows = page.signedIn
    ? page.follows
        .filter((follow) => follow.state === 'following')
        .map((follow) => {
          const { target } = follow;
          const handle = target?.accountHandle ? '@' + target.accountHandle : undefined;
          const label = !target
            ? { text: m.library_subject_unavailable(), lang: undefined }
            : target.accountKind && typeof target.label === 'string' && !target.label.trim()
              ? { text: handle ?? m.discovery_unnamed_account(), lang: undefined }
              : displayLibraryTitle(target.label, locale);
          const destination = suppliedDestination(follow, label.text, locale);
          const targetKind = followingTargetKind(follow, destination, language);
          const concealed = (follow.targetType === 'realm_category' || follow.targetType === 'page') && !destination;
          const title = concealed
            ? { text: m.library_subject_unavailable({}, { locale: language }), lang: undefined }
            : label;
          // FULL names the Realm. Several independently removable categories can share that name.
          const name =
            destination?.kind === 'realm_category'
              ? m.rwcatfollow_name({ realm: title.text, category: targetKind }, { locale: language })
              : handle && title.text !== handle
                ? title.text + ' · ' + handle
                : title.text;
          return {
            follow: concealed ? { ...follow, target: null } : follow,
            title,
            handle: title.text === handle ? undefined : handle,
            name,
            targetKind,
            kind: followingKind(follow, targetKind, filter),
            reason: followingReason(follow),
            destination,
          };
        })
    : [];
  const references = followReferences(
    rows.map((row) => ({ id: row.follow.targetId, name: row.name, unavailable: !row.follow.target })),
  );
  const named = rows.map((row, index) => {
    const reference = references[index];
    const linkTitle = reference ? row.name + ' · ' + reference : row.name;
    const actionTitle = reference ? row.kind + ' · ' + linkTitle : linkTitle;
    return { ...row, reference, linkTitle, actionTitle };
  });
  return { rows: named, byId: new Map(named.map((row) => [row.follow.targetId, row])) };
}
export type FollowingRow = ReturnType<typeof prepareFollowing>['rows'][number];

export type FollowingPageView = { query: string; order: PageOrder; unavailableOnly?: boolean };
export const originalPageView: FollowingPageView = { query: '', order: 'original' };

/** This projection never changes the page used for cursor movement, review or reading across Realms. */
export function displayedFollows(rows: FollowingRow[], view: FollowingPageView, locale: string) {
  const fold = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(locale);
  const query = fold(view.query);
  // Match the owner's current reference exactly. A former name can now belong to someone else.
  const reference = query.replace(/^\.{3}/u, '');
  const matches = view.unavailableOnly
    ? rows.filter((row) => !row.follow.target)
    : query
      ? rows.filter(
          (row) =>
            (row.follow.target && fold(row.name).includes(query)) ||
            (reference.length === 36 && row.follow.targetId === reference) ||
            (row.reference && fold(row.reference).replace(/^\.{3}/u, '') === reference),
        )
      : rows;
  if (view.order === 'original') return matches;
  const positions = pagePositions(
    matches.map((row) => (row.follow.target ? row.name : undefined)),
    view.order,
    locale,
  );
  return positions.map((index) => matches[index]!);
}
