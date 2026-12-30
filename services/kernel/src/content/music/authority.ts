import { MUSIC_LICENSES, type MusicDraft, type MusicRelease } from '@rezics/operations/music';
import type { AuthoritativeTime, CommandTransaction } from '../../command/command.ts';
import { readSnapshotPartitions } from '../../database/read-snapshot.ts';
import type { AccessCheck, AccountActor, Actor, ReadDecisions } from '../../request/access.ts';
import { partitionOf } from '../../route/route.ts';
import { globalContextAnchor, publicContextEligibility } from '../../semantic/context.ts';
import { relatedReadDecisionEligibility } from '../../semantic/eligibility.ts';
import { readMusicVersions, type MusicVersion } from '../../semantic/music.ts';
import { accessCheck, activeContentActors, prepareReadDecisions } from '../access-port.ts';
import { withTime } from '../video/authority.ts';
import { read } from '../video/database.ts';
import { route, type VideoDependencies } from '../video/model.ts';

export type Details = Omit<MusicRelease, keyof MusicDraft | 'id'>;
type Selection = { owner_id: string; draft: MusicDraft & { rightsConfirmed: true }; details: Details | null };
type Select = (candidates: Selection[]) => Promise<Map<Selection, MusicVersion>>;

function matches({ draft, details }: Selection, version: MusicVersion) {
  if (
    !draft.rightsConfirmed ||
    draft.recordingId !== version.recordingId ||
    (version.encodingFormat !== undefined && version.encodingFormat !== draft.mediaType) ||
    (version.licenseName !== undefined && version.licenseName !== draft.license) ||
    (version.license !== undefined && version.license !== MUSIC_LICENSES[draft.license])
  )
    return false;
  return (
    !details ||
    ((version.sampleRate === undefined || details.sampleRate === version.sampleRate) &&
      (version.channels === undefined || details.channels === version.channels) &&
      version.loopMode === details.loopMode &&
      version.loopStartFrame === details.loopStartFrame &&
      version.loopEndFrame === details.loopEndFrame &&
      version.bpm === details.bpm)
  );
}

/** Prepare the account and public grants once per page. The file state,
 * owner, identity epoch and selected facts then share one read snapshot. */
export function readMusic<T>(
  deps: VideoDependencies,
  actor: AccountActor,
  deadline: number,
  run: (db: CommandTransaction, select: Select) => Promise<T>,
  supplied?: AuthoritativeTime,
) {
  return withTime(deps, deadline, supplied, async (time) => {
    const context = { pool: deps.pool, deadline, time };
    const point = globalContextAnchor.resource;
    const readers: Actor[] = [actor, { kind: 'anonymous' }];
    const action = 'subject:read',
      resourceType = 'semantic.subject';
    const actions = new Set([action]);
    const checks: { global: AccessCheck; subjects: ReadDecisions }[] = [];
    for (const reader of readers) {
      const global = await accessCheck(
        deps.access,
        reader,
        'context:read',
        {
          ...point,
          eligibility: publicContextEligibility(point),
        },
        context,
      );
      const subjects = await prepareReadDecisions(deps.access, {
        actor: reader,
        actions,
        typeActions: new Map([[resourceType, actions]]),
        context,
        time,
      });
      checks.push({ global, subjects });
    }
    return read(deps.pool, deadline, (db) =>
      run(db, async (candidates) => {
        const accepted = new Map<Selection, MusicVersion>();
        if (!candidates.length) return accepted;
        const ids = [...new Set(candidates.flatMap(({ draft }) => [draft.recordingId, draft.versionId]))];
        const owners = [...new Set(candidates.map((entry) => entry.owner_id))];
        const homes = [point.id, ...ids, ...owners].map((id) => partitionOf(route(id)));
        const partitions = await readSnapshotPartitions(db, homes);
        if (!(await globalContextAnchor.validate(db, time))) return accepted;
        const eligible = new Set(ids);
        for (const { global, subjects } of checks) {
          if (!(await global(db, time))) return accepted;
          const decisions = await subjects.decide(
            db,
            { action, resourceType, ids, eligibility: relatedReadDecisionEligibility() },
            time,
          );
          for (const id of ids) if (!decisions[id]?.allowed) eligible.delete(id);
        }
        const active = await activeContentActors(db, owners);
        const targets = candidates
          .map(({ draft }) => draft)
          .filter(({ versionId, recordingId }) => eligible.has(versionId) && eligible.has(recordingId));
        const versions = await readMusicVersions(db, { targets, routeKey: deps.routeKey, partitions });
        for (const entry of candidates) {
          const version = versions.get(entry.draft);
          if (version && active.has(entry.owner_id) && matches(entry, version)) accepted.set(entry, version);
        }
        return accepted;
      }),
    );
  });
}
