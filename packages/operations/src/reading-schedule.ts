import { readingPassage, readingPassageKey, type ReadingPassage } from './reading-passage.ts';
import { validReadingChallenge, type ReadingChallenge } from './reading-challenge.ts';

/** The first line of an occurrence note. Both the dated member read and the guide use this grammar. */
export type ReadingTarget = {
  day: string;
  chapter: string;
  prompt: string;
  passage?: ReadingPassage;
  challenge?: ReadingChallenge;
  discussion?: { thread: string; post?: string };
};

export function readingDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function readingTarget(note: string | undefined | null): ReadingTarget | undefined {
  if (!note?.startsWith('[readalong ')) return;
  const match =
    /^\[readalong (\d{4}-\d{2}-\d{2})(?: ([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?)?(?: challenge=([1-9]|1[0-2])\/([0-9a-f,-]{36,443}))?(?: passage=([^\s\]]{1,600}))?\] ([^\r\n]+)(?:\r?\n([\s\S]*))?$/.exec(
      note,
    );
  if (!match) return;
  const [, day, thread, post, minimum, ids, address, chapter, prompt = ''] = match;
  if (!day || !readingDay(day) || !chapter?.trim()) return;
  const routed = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if ((thread && !routed.test(thread)) || (post && !routed.test(post))) return;
  const challenge = ids ? { minimum: Number(minimum), members: ids.split(',') } : undefined;
  if (challenge && !validReadingChallenge(challenge)) return;
  const passage = address && readingPassage(address);
  if (address && !passage) return;
  return {
    day,
    chapter,
    prompt,
    ...(passage ? { passage } : {}),
    ...(challenge ? { challenge } : {}),
    ...(thread ? { discussion: { thread, ...(post ? { post } : {}) } } : {}),
  };
}

export function readingNote({ day, chapter, prompt, discussion, challenge, passage }: ReadingTarget) {
  const address = discussion ? ' ' + discussion.thread + (discussion.post ? '/' + discussion.post : '') : '';
  if (challenge && !validReadingChallenge(challenge)) throw new Error('Invalid reading challenge');
  const rule = challenge ? ' challenge=' + challenge.minimum + '/' + challenge.members.join(',') : '';
  const citation = passage ? ' passage=' + readingPassageKey(passage) : '';
  return `[readalong ${day}${address}${rule}${citation}] ${chapter}${prompt ? '\n' + prompt : ''}`;
}
