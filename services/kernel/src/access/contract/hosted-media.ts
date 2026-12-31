/** Each hosted operation borrows only its own client scope for admission on Global. */
export const HOSTED_MEDIA_EXPOSURE_GROUPS = Object.freeze({
  'drive:read': 'drive_read',
  'drive:write': 'drive_write',
  'drive:upload': 'drive_upload',
  'drive:share': 'drive_share',
  'drive:publish': 'drive_publish',
  'drive:transfer': 'drive_transfer',
  'drive:review': 'drive_review',
  'drive:admin': 'drive_admin',
  'drive:download': 'drive_download',
  'drive:anonymous': 'drive_anonymous',
  'music:view': 'music_view',
  'music:upload': 'music_upload',
  'music:review': 'music_review',
  'video:view': 'video_view',
  'video:upload': 'video_upload',
  'video:master': 'video_master',
  'video:review': 'video_review',
  'video:publish': 'video_publish',
  'video:moderate': 'video_moderate',
} as const);

export type HostedMediaAuthorityAction = keyof typeof HOSTED_MEDIA_EXPOSURE_GROUPS;
export type VideoAuthorityAction = Extract<HostedMediaAuthorityAction, `video:${string}`>;
export type MusicAuthorityAction = Extract<HostedMediaAuthorityAction, `music:${string}`>;

/** Pilot audiences and execution have distinct direct grants even on the same Post read scope. */
export const INTERACTIVE_POST_SCOPES = Object.freeze({
  interactive_post_read: 'post:read',
  interactive_post_run: 'post:read',
  interactive_post_author: 'post:revise',
  interactive_post_review: 'moderation:takedown',
} as const);
export type InteractivePostGate = keyof typeof INTERACTIVE_POST_SCOPES;

export function isInteractivePostGate(group: string): group is InteractivePostGate {
  return Object.hasOwn(INTERACTIVE_POST_SCOPES, group);
}
