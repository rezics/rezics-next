import { pagePositions, type PageOrder } from '../../features/page-order';
import { m } from '../../paraglide/messages.js';
import { isLocale, type Locale } from '../../paraglide/runtime.js';
import type { MineFollow, MineFollowingPage } from '../mine-following';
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
  return follow.targetType === 'subject'
    ? m.library_follow_count_context_subject()
    : follow.targetType === 'collection'
      ? m.library_following_kind_collection()
      : follow.targetType === 'zone'
        ? m.library_following_kind_zone()
        : m.library_following_kind_realm();
}

function followingKind(follow: MineFollow, targetKind: string): string {
  if (follow.targetType !== 'subject') return targetKind;
  if (follow.target?.accountKind === 'actor') return m.home_card_kind_account();
  if (follow.target?.accountKind === 'organization') return m.home_card_organization();
  return follow.target?.typeLabel ?? m.library_following_subjects();
}
export function followingReason(follow: MineFollow): string {
  return follow.reason === 'library'
    ? m.library_follow_reason_library()
    : follow.reason === 'membership'
      ? m.library_follow_reason_membership()
      : m.following_reading_reason_explicit();
}

/** One native page in native order, one exact-ID index. No point reads or accumulated pages. */
export function prepareFollowing(page: MineFollowingPage, locale: string) {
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
          const concealed = follow.targetType === 'realm_category' && !destination;
          const title = concealed
            ? { text: m.library_subject_unavailable({}, { locale: language }), lang: undefined }
            : label;
          // FULL names the Realm. Several independently removable categories can share that name.
          const actionTitle =
            destination?.kind === 'realm_category'
              ? m.rwcatfollow_name({ realm: title.text, category: targetKind }, { locale: language })
              : handle && title.text !== handle
                ? title.text + ' · ' + handle
                : title.text;
          return {
            follow: concealed ? { ...follow, target: null } : follow,
            title,
            handle: title.text === handle ? undefined : handle,
            actionTitle,
            targetKind,
            kind: followingKind(follow, targetKind),
            reason: followingReason(follow),
            destination,
          };
        })
    : [];
  const references = followReferences(rows.map((row) => ({ id: row.follow.targetId, name: row.actionTitle })));
  const named = rows.map((row, index) => {
    const reference = references[index];
    return { ...row, reference, actionTitle: reference ? row.actionTitle + ' · ' + reference : row.actionTitle };
  });
  return { rows: named, byId: new Map(named.map((row) => [row.follow.targetId, row])) };
}
export type FollowingRow = ReturnType<typeof prepareFollowing>['rows'][number];

export type FollowingPageView = { query: string; order: PageOrder };
export const originalPageView: FollowingPageView = { query: '', order: 'original' };

/** This projection never changes the page used for cursor movement, review or reading across Realms. */
export function displayedFollows(rows: FollowingRow[], view: FollowingPageView, locale: string) {
  const fold = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(locale);
  const query = fold(view.query);
  const matches = query ? rows.filter((row) => row.follow.target && fold(row.actionTitle).includes(query)) : rows;
  if (view.order === 'original') return matches;
  const positions = pagePositions(
    matches.map((row) => (row.follow.target ? row.actionTitle : undefined)),
    view.order,
    locale,
  );
  return positions.map((index) => matches[index]!);
}
