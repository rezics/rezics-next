/** The first line of an occurrence note. Both the dated member read and the guide use this grammar. */
export type ReadingTarget = {
  day: string;
  chapter: string;
  prompt: string;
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
    /^\[readalong (\d{4}-\d{2}-\d{2})(?: ([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?)?\] ([^\r\n]+)(?:\r?\n([\s\S]*))?$/.exec(
      note,
    );
  if (!match) return;
  const [, day, thread, post, chapter, prompt = ''] = match;
  if (!day || !readingDay(day) || !chapter?.trim()) return;
  const routed = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if ((thread && !routed.test(thread)) || (post && !routed.test(post))) return;
  return { day, chapter, prompt, ...(thread ? { discussion: { thread, ...(post ? { post } : {}) } } : {}) };
}

export function readingNote({ day, chapter, prompt, discussion }: ReadingTarget) {
  const address = discussion ? ' ' + discussion.thread + (discussion.post ? '/' + discussion.post : '') : '';
  return `[readalong ${day}${address}] ${chapter}${prompt ? '\n' + prompt : ''}`;
}
