import { chapterKindScheme } from '@rezics/definitions/reviewed-vocabulary';
import { readReviewedChoices, type ChoiceDependencies } from './reviewed-choices.ts';

export function readChapterKinds(deps: ChoiceDependencies, deadline: number) {
  return readReviewedChoices(
    deps,
    chapterKindScheme,
    (release) => release.properties['rezics:chapter']?.qualifiers.includes('rezics:chapterKind') === true,
    deadline,
  );
}
