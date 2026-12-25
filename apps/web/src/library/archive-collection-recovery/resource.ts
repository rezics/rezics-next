import type { RecoveryOccurrence } from './contract';
import { m } from '../../paraglide/messages.js';

/** Only the uploaded identity is known here. Current titles come from native reads. */
export function archivedResourceLabel(target: RecoveryOccurrence['sourceTarget']): string {
  switch (target.family) {
    case 'subject':
      return m.library_entry_review_subject();
    case 'post':
      return m.own_media_container_post();
    case 'thread':
      return m.own_media_container_thread();
    case 'realm':
      return m.library_following_kind_realm();
    case 'collection':
      return m.library_following_kind_collection();
    case 'zone':
      return m.library_following_kind_zone();
    case 'conversation':
      return m.library_archive_recovery_conversation();
  }
}
