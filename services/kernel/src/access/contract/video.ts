/** Each hosted operation borrows only its own client scope for admission on Global. */
export const VIDEO_EXPOSURE_GROUPS = Object.freeze({
  'video:view': 'video_view',
  'video:upload': 'video_upload',
  'video:master': 'video_master',
  'video:review': 'video_review',
  'video:publish': 'video_publish',
  'video:moderate': 'video_moderate',
} as const);

export type VideoAuthorityAction = keyof typeof VIDEO_EXPOSURE_GROUPS;
