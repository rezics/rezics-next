import { isCollectionTarget } from '@rezics/operations/resource';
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
      const [family, id, ...extra] = value.split('/');
      return !extra.length && isCollectionTarget({ family, id });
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
  { collection, member }: SharedCollectionMember,
  target: ReadingTarget,
): Session | undefined {
  const source = memberTarget(member);
  if (!member.id || !source) return;
  return {
    id: member.id,
    collectionId: collection.id,
    guide: collection.title,
    title: memberTitle(member),
    chapter: target.chapter,
    day: target.day,
    target: source.family + '/' + source.id,
  };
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
  if (file.collectionId !== current.collectionId || file.id !== current.id || file.target !== current.target) return;
  const question = include ? file.question : '';
  if (local) {
    if (
      local.id !== current.id ||
      local.collectionId !== current.collectionId ||
      local.target !== current.target ||
      local.chapter !== current.chapter ||
      local.day !== current.day ||
      !question ||
      ('\n' + local.question + '\n').includes('\n' + question + '\n')
    )
      return;
    const combined = [local.question, question].filter(Boolean).join('\n');
    if (combined.length > questionLimit) return;
    return { ...local, question: combined };
  }
  const same = current.chapter === file.chapter;
  if (!same && !question) return;
  return { ...current, question, finished: same && file.finished };
}
