import { m } from '../../../paraglide/messages.js';
import { workRoles } from '../work-roles';
import type { GalleryPurpose } from './model';
import type { SubjectGalleryMessages } from './view';

export function galleryPurpose(purpose: GalleryPurpose, locale: string) {
  const options = { locale: locale as never };
  const names = {
    image: m.subject_gallery_image({}, options),
    screenshot: m.subject_gallery_screenshot({}, options),
    video: m.subject_gallery_video({}, options),
    trailer: m.subject_gallery_trailer({}, options),
    artwork: m.subject_gallery_artwork({}, options),
    opening: m.subject_gallery_opening({}, options),
    ending: m.subject_gallery_ending({}, options),
    mv: m.subject_gallery_mv({}, options),
    promo: m.subject_gallery_promo({}, options),
    clip: m.subject_gallery_clip({}, options),
  };
  if (Object.hasOwn(names, purpose)) return names[purpose as keyof typeof names];
  return workRoles('rezics:galleryVideoPurpose', locale)?.find(({ value }) => value === purpose)?.label ?? names.video;
}

export function galleryCopy(locale: string): SubjectGalleryMessages {
  const options = { locale: locale as never };
  return {
    label: m.subject_gallery({}, options),
    choose: m.subject_gallery_choose({}, options),
    previous: m.subject_gallery_previous({}, options),
    next: m.subject_gallery_next({}, options),
    empty: m.subject_gallery_empty({}, options),
    fullscreen: m.subject_gallery_fullscreen({}, options),
    exitFullscreen: m.subject_gallery_exit_fullscreen({}, options),
    entryTitle: (purpose, index) => m.subject_gallery_entry({ kind: galleryPurpose(purpose, locale), index }, options),
    imageLabel: (purpose) => galleryPurpose(purpose, locale),
  };
}
