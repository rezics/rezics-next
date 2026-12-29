import type { View } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { isLocale, type Locale } from '../../paraglide/runtime.js';

type LabelOptions = { locale: Locale };

/** Generated-message options for an explicit locale; unsupported values keep the ambient fallback. */
export function presentationMessageOptions(locale?: string) {
  return locale !== undefined && isLocale(locale) ? { locale } : undefined;
}

// Keep Composition view order. Translate on demand in the current request or editor locale.
const labels: Record<View, (options?: LabelOptions) => string> = {
  overview: (options) => m.subject_overview({}, options),
  gallery: (options) => m.subject_gallery({}, options),
  requirements: (options) => m.subject_requirements({}, options),
  releases: (options) => m.subject_releases({}, options),
  editions: (options) => m.subject_editions({}, options),
  contents: (options) => m.subject_contents({}, options),
  characters: (options) => m.subject_characters({}, options),
  appearances: (options) => m.subject_appearances({}, options),
  credits: (options) => m.subject_credits({}, options),
  works: (options) => m.subject_works({}, options),
  relations: (options) => m.subject_relations({}, options),
  posts: (options) => m.subject_posts({}, options),
  reviews: (options) => m.subject_reviews({}, options),
  discussion: (options) => m.subject_discussion({}, options),
  lists: (options) => m.subject_lists({}, options),
  collections: (options) => m.subject_collections({}, options),
  details: (options) => m.subject_details({}, options),
};
const views = Object.keys(labels) as View[];

export function viewLabel(view: View, options?: LabelOptions): string {
  return labels[view](options);
}

export function viewNames(options?: LabelOptions): Record<View, string> {
  const names = {} as Record<View, string>;
  for (const view of views) names[view] = viewLabel(view, options);
  return names;
}

export function presentationViewNames(locale?: string): Record<View, string> {
  return viewNames(presentationMessageOptions(locale));
}
