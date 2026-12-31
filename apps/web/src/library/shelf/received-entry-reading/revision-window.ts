import { recordRevisionLinks, type RecordChanges } from '../../../features/catalogue/recent-subject-changes';

type RevisionLink = NonNullable<ReturnType<typeof recordRevisionLinks>>[number];
export type RevisionWindow = {
  subject: string;
  after: number;
  through: number;
  latest: number;
  rows: RevisionLink[];
  added: number;
  gap: boolean;
  truncated: boolean;
  cursors: string[];
  next: string | null;
};

const maxRevision = 2147483647;
const valid = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= maxRevision;

export function revisionAfter(input: string) {
  const text = input.trim();
  if (!text) return 0;
  if (/^[1-9][0-9]{0,9}$/.test(text) && valid(Number(text))) return Number(text);
}

/** Keep a fixed upper bound while older pages are read. A hidden row cannot prove an unchanged range. */
export function revisionWindow(
  read: RecordChanges,
  id: string,
  locale: string,
  after: number,
  previous?: RevisionWindow,
):
  | { state: 'ready'; page: RevisionWindow }
  | { state: 'denied' | 'retry' | 'restart' }
  | { state: 'ahead'; head: number } {
  if (read.kind !== 'ready') {
    if (read.kind === 'denied' || read.kind === 'missing') return { state: 'denied' };
    if (read.kind === 'invalid' || read.kind === 'conflict') return { state: 'restart' };
    return { state: 'retry' };
  }
  const { head, next } = read.page;
  const links = recordRevisionLinks(read.page, id, locale);
  if (
    !links ||
    !valid(head) ||
    (after !== 0 && !valid(after)) ||
    (previous && (!previous.next || previous.subject !== id || previous.after !== after || previous.latest > head)) ||
    (next !== null && (typeof next !== 'string' || !next || next.length > 4096 || previous?.cursors.includes(next)))
  )
    return { state: 'restart' };

  const through = previous?.through ?? head;
  let last = previous?.rows.at(-1)?.revision ?? through + 1;
  if (links.some(({ revision }) => !valid(revision) || revision >= last)) return { state: 'restart' };
  if (after > through) return { state: 'ahead', head };
  const added = links.filter(({ revision }) => revision > after);
  let gap = previous?.gap ?? false;
  for (const { revision } of added) {
    gap ||= revision !== last - 1;
    last = revision;
  }
  const more = last > after + 1 && added.length === links.length ? next : null;
  const rows = [...(previous?.rows ?? []), ...added];
  return {
    state: 'ready',
    page: {
      subject: id,
      after,
      through,
      latest: head,
      rows: rows.slice(-15),
      added: added.length,
      gap: gap || (!more && last > after + 1),
      truncated: rows.length > 15 || !!previous?.truncated,
      cursors: more ? [...(previous?.cursors ?? []), more].slice(-5) : [],
      next: more,
    },
  };
}
