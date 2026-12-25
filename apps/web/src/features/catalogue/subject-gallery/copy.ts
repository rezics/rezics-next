import { m } from '../../../paraglide/messages.js';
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
  return names[purpose];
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
    play: m.asset_media_play({}, options),
    pause: m.asset_media_pause({}, options),
    seek: m.asset_media_position({}, options),
    mute: m.subject_gallery_mute({}, options),
    unmute: m.subject_gallery_unmute({}, options),
    volume: m.asset_media_volume({}, options),
    loadingVideo: m.subject_gallery_loading({}, options),
    videoUnavailable: m.subject_gallery_failed({}, options),
    retry: m.subject_section_retry({}, options),
    watchOnYouTube: m.subject_gallery_watch_youtube({}, options),
    watchOnSource: (host) => m.subject_gallery_watch_source({ host }, options),
    entryTitle: (purpose, index) => m.subject_gallery_entry({ kind: galleryPurpose(purpose, locale), index }, options),
    imageLabel: (purpose) => galleryPurpose(purpose, locale),
  };
}
