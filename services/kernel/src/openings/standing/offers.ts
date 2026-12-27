import { standingRegionKey, standingVersionKey, type StandingPreferences } from '@rezics/openings';
import { jsonArrayParameter } from '../../database/json.ts';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import type { AccessClient } from '../../request/access.ts';
import type { Venue } from '../store.ts';
import indexSql from './index-offers.sql';

export function target(p: StandingPreferences) {
  return {
    subject_id: p.subjectId,
    region_key: standingRegionKey(p.region),
    version_key: standingVersionKey(p.experienceVersion),
  };
}

export async function indexStandingVenue(db: AccessClient, head: Venue): Promise<void> {
  const { region, activities } = head.definition;
  const targets =
    head.listed && !head.retired && region
      ? activities.flatMap((a) =>
          a.subjectId
            ? [
                {
                  subject_id: a.subjectId,
                  region_key: standingRegionKey(region),
                  version_key: standingVersionKey(a.version),
                },
              ]
            : [],
        )
      : [];
  await nativeSourceQuery(db, indexSql, { id: head.id, targets: jsonArrayParameter(targets) });
}
