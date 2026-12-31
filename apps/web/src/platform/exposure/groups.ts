import { m } from '../../paraglide/messages.js';

// Display vocabulary only. The management read owns the inventory and current state.
const names = new Map<string, () => string>([
  ['account_authenticator', m.exposure_group_account_authenticator],
  ['account_erasure', m.erasure_title],
  ['achievements', m.rwearned_title],
  ['agent_verification', m.exposure_group_agent_verification],
  ['application_data', m.exposure_group_application_data],
  ['collections', m.library_nav_collections],
  ['content_favorites', m.favorites_heading],
  ['contribution_progress', m.contribution_track_title],
  ['definition_publication', m.exposure_group_definition_publication],
  ['device_authorization', m.exposure_group_device_authorization],
  ['economy', m.economy_navigation],
  ['interactive_post_author', m.exposure_group_interactive_post_author],
  ['interactive_post_read', m.exposure_group_interactive_post_read],
  ['interactive_post_review', m.exposure_group_interactive_post_review],
  ['interactive_post_run', m.exposure_group_interactive_post_run],
  ['library_portability', m.exposure_group_library_portability],
  ['messaging', m.nav_messages],
  ['platform_agent', m.ai_platform_agent],
  ['payment_methods', m.payment_methods_title],
  ['personal_library', m.library_team_personal],
  ['private_files', m.exposure_group_private_files],
  ['profile_search', m.exposure_group_profile_search],
  ['purchases', m.exposure_group_purchases],
  ['reading_progress', m.book_reader_library_progress],
  ['realm_book_labels', m.exposure_group_realm_book_labels],
  ['realm_discussion_classification', m.exposure_group_realm_discussion_classification],
  ['realm_discussion_directory', m.exposure_group_realm_discussion_directory],
  ['search', m.nav_search],
  ['search_advanced', m.exposure_group_search_advanced],
  ['selling', m.exposure_group_selling],
  ['subject_identity', m.exposure_group_subject_identity],
  ['drive_read', m.drive_permission_read],
  ['drive_write', m.drive_permission_write],
  ['drive_upload', m.drive_permission_upload],
  ['drive_share', m.drive_permission_share],
  ['drive_publish', m.drive_permission_publish],
  ['drive_transfer', m.drive_permission_transfer],
  ['drive_review', m.drive_permission_review],
  ['drive_admin', m.drive_permission_admin],
  ['drive_download', m.drive_permission_download],
  ['drive_anonymous', m.drive_permission_anonymous],
  ['music_view', m.exposure_group_music_view],
  ['music_upload', m.exposure_group_music_upload],
  ['music_review', m.exposure_group_music_review],
  ['video_view', m.exposure_group_video_view],
  ['video_upload', m.exposure_group_video_upload],
  ['video_master', m.exposure_group_video_master],
  ['video_review', m.exposure_group_video_review],
  ['video_publish', m.exposure_group_video_publish],
  ['video_moderate', m.exposure_group_video_moderate],
]);

export function exposureGroupLabel(group: string) {
  return names.get(group)?.();
}

/** Space the words of an unfamiliar code without assigning it a localized meaning. */
export function exposureGroupName(group: string) {
  if (!/^[a-z]+(?:_[a-z]+)*$/.test(group)) return group;
  return exposureGroupLabel(group) ?? group.charAt(0).toUpperCase() + group.slice(1).replaceAll('_', ' ');
}
