import { m } from '../../../paraglide/messages.js';
import { canonicalMediaId } from '../subject-artwork/read';
import { workRoles } from '../work-roles';
import type { GalleryPurpose } from './model';

export function galleryItemHref(href: string, id: string) {
  return canonicalMediaId(id) ? href.split('#')[0] + '#media-' + id : href;
}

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
