import { m } from '../../../paraglide/messages.js';
import { galleryPurpose } from './placement';
import type { SubjectGalleryMessages } from './view';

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
