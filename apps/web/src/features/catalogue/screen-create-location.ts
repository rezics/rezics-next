import { isScreenType } from './contract/media-types';
import { classificationHandoffSearch } from './classification-handoff-search';
import { screenSeriesId, seasonType } from './screen-episode-membership.ts';

export function screenCreatePath(type?: string) {
  return '/catalogue/screen' + (type && isScreenType(type) ? '?' + new URLSearchParams({ type }) : '');
}

export function screenCreateSearch(input: Record<string, unknown>) {
  const series = screenSeriesId(input.series);
  const classificationHandoff = classificationHandoffSearch(input);
  const type =
    !series && !classificationHandoff && typeof input.type === 'string' && isScreenType(input.type)
      ? input.type
      : undefined;
  return {
    series,
    type,
    part: series && input.part === 'season' ? ('season' as const) : undefined,
    classificationHandoff,
  };
}

export function screenCreateTarget({
  series,
  part,
  classificationHandoff,
  type,
}: ReturnType<typeof screenCreateSearch>) {
  return {
    series,
    initialType: type,
    part: part === 'season' ? seasonType : undefined,
    ...(classificationHandoff ? { classificationHandoffToken: classificationHandoff } : {}),
  } as const;
}
