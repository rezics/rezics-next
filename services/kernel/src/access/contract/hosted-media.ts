/** Each hosted operation borrows only its own client scope for admission on Global. */
export const HOSTED_MEDIA_EXPOSURE_GROUPS = Object.freeze({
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
