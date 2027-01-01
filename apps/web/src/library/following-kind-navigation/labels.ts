import { m } from '../../paraglide/messages.js';
import type { FollowingKind } from './address';

export function followingKindLabel(kind: FollowingKind) {
  switch (kind) {
    case 'all':
      return m.following_kind_all();
    case 'actor':
      return m.character_person_people();
    case 'organization':
      return m.managed_organizations_title();
    case 'subject':
      return m.following_kind_subject();
    case 'collection':
      return m.following_kind_collection();
    case 'realm':
      return m.following_kind_realm();
    case 'zone':
      return m.following_kind_zone();
    case 'page':
      return m.blog_admin_pages();
    case 'realm_category':
      return m.rwcatfollow_categories();
  }
}

export function followingHeading(kind: FollowingKind) {
  if (kind === 'all' || kind === 'realm_category') return m.library_following_heading();
  if (kind === 'zone') return m.rw_zones_all();
  if (kind === 'realm') return m.realm_directory_all();
  return followingKindLabel(kind);
}
