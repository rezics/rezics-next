import { classificationHandoffSearch } from './classification-handoff-search';
import { screenSeriesId, seasonType } from './screen-episode-membership.ts';

export function screenCreateSearch(input: Record<string, unknown>) {
  const series = screenSeriesId(input.series);
  return {
    series,
    part: series && input.part === 'season' ? ('season' as const) : undefined,
    classificationHandoff: classificationHandoffSearch(input),
  };
}

export function screenCreateTarget({ series, part, classificationHandoff }: ReturnType<typeof screenCreateSearch>) {
  return {
    series,
    part: part === 'season' ? seasonType : undefined,
    ...(classificationHandoff ? { classificationHandoffToken: classificationHandoff } : {}),
  } as const;
}
