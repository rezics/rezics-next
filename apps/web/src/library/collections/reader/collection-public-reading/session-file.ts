import {
  finishedReadingStop,
  isCollectionTarget,
  readingStop,
  sameReadingLocation,
  sameReadingStop,
} from '@rezics/operations/resource';
import { isNotFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { memberTarget, memberTitle } from '../../collection-resource';
import { readingTarget, type ReadingTarget } from '../../reading-schedule';
import { readSharedCollectionMember, type SharedCollectionMember } from './guide-start-query';
import { questionLimit, sessionNote, type Session, type SessionNote } from './session-notes';

const format = 'https://rezics.com/formats/club-reading';
export const portableReading = v.strictObject({
  ...sessionNote.entries,
  target: v.pipe(
    sessionNote.entries.target,
    v.check((value) => {
      const parts = value.split('/');
      const subjectOwner = parts.length === 3 ? parts.shift() : undefined;
      const [family, id] = parts;
      return parts.length === 2 && isCollectionTarget({ family, id, subjectOwner });
    }),
  ),
  chapter: v.pipe(
    sessionNote.entries.chapter,
    v.check((value) => !!value.trim() && !/[\r\n]/.test(value)),
  ),
});
const fileSchema = v.strictObject({
  format: v.literal(format),
  version: v.literal(1),
  reading: v.strictObject({
    ...portableReading.entries,
    question: v.optional(sessionNote.entries.question),
  }),
});

export function sessionFile(row: SessionNote, include: boolean) {
  const { question, ...reading } = row;
  const file = v.parse(fileSchema, { format, version: 1, reading: include && question ? row : reading });
  return new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
}

export async function readSessionFile(file: File): Promise<SessionNote> {
  if (!file.size || file.size > 65536) throw new Error('Invalid preparation size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const { reading } = v.parse(fileSchema, JSON.parse(text), { abortEarly: true });
  return { ...reading, question: reading.question ?? '' };
}

export function readingSession(
  { collection, member, readingWorkId }: SharedCollectionMember,
  target: ReadingTarget,
): Session | undefined {
  const stop = readingStop(collection.id, { ...member, target: memberTarget(member) }, target, readingWorkId);
  if (!stop || (stop.placement && !v.is(sessionNote.entries.placement, stop.placement))) return;
  return { ...stop, guide: collection.title, title: memberTitle(member), day: target.day };
}

// The anonymous check sends only the public guide and occurrence IDs.
export async function currentSession({ collectionId, id }: Pick<Session, 'collectionId' | 'id'>, signal: AbortSignal) {
  try {
    const page = await readSharedCollectionMember({ data: { collectionId, memberId: id }, signal });
    const target = readingTarget(page.member.note);
    return target && readingSession(page, target);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

// Import cannot replace a local answer or change its completion. Only append to the same assignment.
export function proposedSession(
  file: SessionNote,
  current: Session,
  local: SessionNote | undefined,
  include: boolean,
): SessionNote | undefined {
  if (!sameReadingLocation(file, current)) return;
  const question = include ? file.question : '';
  if (local) {
    if (
      !sameReadingStop(local, current) ||
      local.day !== current.day ||
      !question ||
      ('\n' + local.question + '\n').includes('\n' + question + '\n')
    )
      return;
    const combined = [local.question, question].filter(Boolean).join('\n');
    if (combined.length > questionLimit) return;
    return { ...local, question: combined };
  }
  if (current.chapter !== file.chapter && !question) return;
  return { ...current, question, finished: finishedReadingStop(current, file) };
}
