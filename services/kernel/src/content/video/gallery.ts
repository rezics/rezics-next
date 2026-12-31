import { videoGalleryPurpose, type VideoDraft, type VideoRequest, type VideoResponse } from '@rezics/definitions/video';
import type { AuthoritativeTime, CommandTransaction } from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { lockVideoSubjects, type VideoSelection } from '../../semantic/video.ts';
import { readSubjectCapacity } from '../files/subject.ts';
import { prepareVideoGallery, requireHostedMedia, withTime } from './authority.ts';
import { read, requireVideoHomes } from './database.ts';
import { conflict, missing, type VideoDependencies } from './model.ts';
import { checkDraft } from './rules.ts';

function classify(selection: VideoSelection | true | null) {
  if (!selection || selection === true || selection.type !== 'rezics:VideoWork' || !selection.holderType) return null;
  const purpose = videoGalleryPurpose(selection.holderType, selection.purpose ?? undefined);
  return purpose ? { type: selection.holderType, purpose } : null;
}

export type GalleryClass = NonNullable<ReturnType<typeof classify>>;
export type GalleryCheck = (db: CommandTransaction, home: string) => Promise<GalleryClass>;

/** This is an estimate, never a reservation or permission to charge the holder. */
export function galleryEligibility(
  deps: VideoDependencies,
  actor: AccountActor,
  { subjectId, occurrence }: VideoRequest['eligibility'],
  deadline: number,
): Promise<VideoResponse['eligibility']> {
  return withTime<VideoResponse['eligibility']>(deps, deadline, undefined, async (time) => {
    await requireHostedMedia(deps, actor, 'video:upload', deadline, time);
    const evaluate = await prepareVideoGallery(deps, actor, subjectId, occurrence, deadline, time);
    if (!evaluate) return { eligible: false };
    return read<VideoResponse['eligibility']>(deps.pool, deadline, async (db) => {
      const gallery = classify(await evaluate(db));
      if (!gallery) return { eligible: false };
      const capacity = await readSubjectCapacity(db, occurrence.subjectId, gallery.type);
      const rule = capacity?.purposes.find((r) => r.purpose === gallery.purpose);
      if (!capacity || !rule) return { eligible: false };
      const availableFiles = Math.max(0, rule.limitFiles - rule.files - rule.reservedFiles);
      const remaining = Math.min(
        capacity.limitBytes - capacity.usedBytes - capacity.reservedBytes,
        rule.limitBytes - rule.usedBytes - rule.reservedBytes,
      );
      return {
        eligible: true,
        purpose: gallery.purpose,
        limitBytes: capacity.limitBytes,
        availableBytes: availableFiles && rule.maxFileBytes ? Math.max(0, remaining) : 0,
        maxFileBytes: rule.maxFileBytes,
        availableFiles,
      };
    });
  });
}

/** Check the public placement before accessing a receipt, then again under
 * subject locks when committing. Byte reservations never traverse the graph. */
export async function prepareGalleryStorage(
  deps: VideoDependencies,
  actor: AccountActor,
  draft: VideoDraft,
  deadline: number,
  time: AuthoritativeTime,
): Promise<GalleryCheck> {
  checkDraft(draft);
  const work = draft.subjectId!;
  const occurrence = draft.galleryStorage!;
  const evaluate = await prepareVideoGallery(deps, actor, work, occurrence, deadline, time);
  if (!evaluate) missing();
  const selected = await read(deps.pool, deadline, async (db) => classify(await evaluate(db)));
  if (!selected) missing();
  return async (db, home) => {
    for (const id of [GLOBAL_CONTEXT, work, occurrence.subjectId]) await requireVideoHomes(db, home, id);
    if (!(await lockVideoSubjects(db, work, occurrence.subjectId))) missing();
    const current = classify(await evaluate(db));
    if (!current || selected.type !== current.type || selected.purpose !== current.purpose)
      conflict('The Gallery placement has changed');
    return current;
  };
}
