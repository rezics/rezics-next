import { pickText } from '@rezics/composition/display';
import type { LibraryProfile } from '@rezics/definitions';
import { m } from '../../paraglide/messages.js';
import type { AudiencePage } from './work-audience-action';

export type AudienceGroup = AudiencePage['groups'][number];

const reading = {
  active: [m.work_audience_reading, m.work_audience_reading_one],
  planned: [m.work_audience_want_to_read, m.work_audience_want_to_read_one],
} as const;
const playing = {
  active: [m.work_audience_playing, m.work_audience_playing_one],
  planned: [m.work_audience_want_to_play, m.work_audience_want_to_play_one],
} as const;
const watching = {
  active: [m.work_audience_watching, m.work_audience_watching_one],
  planned: [m.work_audience_want_to_watch, m.work_audience_want_to_watch_one],
} as const;
const cooking = {
  active: [m.work_audience_cooking, m.work_audience_cooking_one],
  planned: [m.work_audience_want_to_cook, m.work_audience_want_to_cook_one],
} as const;

const activities = new Map([
  ['book.reading', reading],
  ['book.edition', reading],
  ['game.playing', playing],
  ['game.release', playing],
  ['game.addon', playing],
  ['anime.series', watching],
  ['anime.film', watching],
  ['video.work', watching],
  ['anime.season', watching],
  ['anime.episode', watching],
  ['recipe.cooking', cooking],
]);

export function isPlayingGroup(profile: LibraryProfile, group?: AudienceGroup) {
  return activities.get(profile.id) === playing && group?.role === 'active';
}

/** The sentence describes a population, distinct from a person's released state label. */
export function audienceLabel(profile: LibraryProfile, group: AudienceGroup, locale: string) {
  const count = new Intl.NumberFormat(locale).format(group.count);
  const labels = activities.get(profile.id)?.[group.role];
  if (labels) return labels[group.count === 1 ? 1 : 0]({ count }, { locale: locale as never });
  const stateLabels = profile.entryStateSet?.states.find((state) => state.role === group.role)?.labels;
  const label = stateLabels && pickText(stateLabels, locale);
  return label?.text && label.lang !== null ? `${label.text} · ${count}` : count;
}
