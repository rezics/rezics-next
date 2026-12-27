import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import readTarget from './question-target-read.sql';
import type { QuestionGrain } from './question-authoring.ts';
import { VoteInvalidError } from './own-votes-review.ts';

// Exact catalogue identities. CreativeWork inheritance alone also includes editions,
// arcs, chapters and game components. Unknown and unsupported types fail closed.
export function ratingTargetGrain(type: string): QuestionGrain | undefined {
  switch (type) {
    case 'schema:Book':
    case 'schema:VideoGame':
    case 'wd:Q689445':
    case 'wd:Q209163':
    case 'schema:TVSeries':
    case 'schema:TVSeason':
    case 'schema:Movie':
    case 'rezics:CreativeAsset':
    case 'rezics:DocumentWork':
    case 'rezics:VideoWork':
    case 'schema:MusicAlbum':
    case 'schema:MusicComposition':
    case 'schema:MusicRecording':
    case 'schema:SoftwareApplication':
    case 'schema:Recipe':
      return 'work';
    case 'bf:Instance':
    case 'rezics:SoftwareRelease':
    case 'wd:Q20631656':
    case 'rezics:AnimeRelease':
    case 'rezics:GameEdition':
    case 'rezics:AssetVersion':
    case 'rezics:PackageRelease':
    case 'schema:MusicRelease':
      return 'release';
    case 'schema:Episode':
      return 'episode';
    case 'wd:Q95074':
      return 'character';
  }
}

export function requireRatingTarget(grain: QuestionGrain, type: string, units: number | null) {
  if (units !== null && ratingTargetGrain(type) !== grain) throw new VoteInvalidError('targetId');
}

/** A repaired count is a new placement. A clear carries no score and can still displace an older answer. */
export async function canCountAt(tx: CommandTransaction, questionId: string, subjectId: string) {
  const row = await readTarget.run(tx, {
    route: routeOf(subjectId)!,
    subject_id: subjectId,
    question_id: questionId,
  });
  return !!row && ratingTargetGrain(row.type) === row.grain;
}
