import {
  documentProse,
  documentTextWithoutSpoilers,
  type DocumentProseRun,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import {
  FEED_PAGE_LIMIT,
  FEED_PROSE_LIMIT,
  FEED_SUBJECT_MENTION_LIMIT,
  type FeedContentSummary,
  type FeedSubjectMention,
  type FeedSubjectIntroduction,
} from './contract/index.ts';
import type { PostEntry } from './reads.ts';
import { routeOf } from '../route/contract.ts';
import type { AccountDiscoverySummary } from '../search/index.ts';
import type { FeedAuthor } from './feed-contract.ts';

export const FEED_EXCERPT_LIMIT = 160;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function graphemePrefix(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let excerpt = '';
  let length = 0;
  for (const { segment } of graphemes.segment(text)) {
    const width = [...segment].length;
    if (length + width > limit) break;
    excerpt += segment;
    length += width;
  }
  return excerpt;
}

function boundedText(source: string): string | undefined {
  return graphemePrefix(source.replace(/\s+/gu, ' ').trim(), FEED_EXCERPT_LIMIT) || undefined;
}

/** Search and reading progress use a compact, single-line excerpt. */
export function feedExcerpt(entry: Pick<PostEntry, 'availability' | 'body'>): string | undefined {
  if (entry.availability !== 'available' || !entry.body) return;
  return boundedText(documentTextWithoutSpoilers(entry.body));
}

type ProseSubjects = ReadonlyMap<string, { id: string; label: { value: string } | null } | null>;
type Opening = Pick<FeedSubjectIntroduction, 'text' | 'truncated' | 'subjectMentions'>;

/** Keep an omission visible between phrases. A wholly concealed post has no teaser to display. */
function opening(runs: readonly DocumentProseRun[], subjects?: ProseSubjects): Opening {
  const mentions: FeedSubjectMention[] = [];
  let source = '';
  let visible = false;
  let concealed = false;
  let references = 0;
  for (const run of runs) {
    if (run.spoiler) {
      source += '…';
      concealed = true;
    } else if (run.subjectId) {
      if (++references > FEED_SUBJECT_MENTION_LIMIT) {
        concealed = true;
        break;
      }
      const subject = subjects?.get(run.subjectId);
      const label = subject?.id === run.subjectId && (run.text || subject.label?.value.trim());
      if (!label) {
        source += '…';
        continue;
      }
      mentions.push({ subjectId: run.subjectId, offset: source.length, label });
      source += label;
      visible = true;
    } else {
      source += run.text;
      visible ||= !!run.text.trim();
    }
  }
  if (!visible) source = '';
  const text = graphemePrefix(source, FEED_PROSE_LIMIT).trimEnd();
  const links = mentions.filter(({ offset, label }) => offset + label.length <= text.length);
  return {
    ...(text ? { text } : {}),
    ...(concealed || text !== source ? { truncated: true } : {}),
    ...(links.length ? { subjectMentions: links } : {}),
  };
}

/** Resolve visible inline mentions in one bounded page. Never look up an image, quote, or concealed Subject. */
export async function readFeedProse(
  documents: Iterable<DocumentSnapshot>,
  read: (ids: readonly string[]) => Promise<ProseSubjects | undefined>,
) {
  const selected = new Map<DocumentSnapshot, DocumentProseRun[]>();
  const ids = new Set<string>();
  for (const body of documents) {
    if (selected.has(body)) continue;
    if (selected.size === FEED_PAGE_LIMIT) throw new RangeError('Too many feed posts');
    const runs = documentProse(body);
    selected.set(body, runs);
    let remaining = FEED_PROSE_LIMIT;
    let mentions = 0;
    for (const run of runs) {
      if (remaining <= 0 || mentions === FEED_SUBJECT_MENTION_LIMIT) break;
      if (run.spoiler) {
        remaining--;
        continue;
      }
      if (run.subjectId) {
        if (routeOf(run.subjectId) !== null) ids.add(run.subjectId);
        mentions++;
        // The live disclosure can reduce even a long authored label to a single omission.
        remaining--;
        continue;
      }
      remaining -= [...run.text.slice(0, remaining * 2)].length;
    }
  }
  const subjects = ids.size ? await read([...ids]) : undefined;
  const result = new Map<DocumentSnapshot, Opening>();
  for (const [body, runs] of selected) result.set(body, opening(runs, subjects));
  return result;
}

/** Replace even a previously readable Search excerpt when the selected revision is now photos alone. */
export function projectFeedPostProse(
  summary: Pick<FeedContentSummary, 'excerpt' | 'revision' | 'truncated' | 'subjectMentions'>,
  entry: Pick<Extract<PostEntry, { availability: 'available' }>, 'body' | 'id' | 'revisionId'>,
  prose = opening(documentProse(entry.body)),
) {
  summary.revision = { postId: entry.id, revisionId: entry.revisionId };
  if (prose.text) summary.excerpt = prose.text;
  else delete summary.excerpt;
  if (prose.truncated) summary.truncated = true;
  else delete summary.truncated;
  if (prose.subjectMentions) summary.subjectMentions = prose.subjectMentions;
  else delete summary.subjectMentions;
}

export function feedIntroduction(
  body: DocumentSnapshot,
  pin: { language: string; postId: string; revisionId: string },
  prose = opening(documentProse(body)),
): FeedSubjectIntroduction {
  return {
    language: pin.language,
    ...prose,
    revision: { postId: pin.postId, revisionId: pin.revisionId },
  };
}

/** A card's language and disclosure apply to the whole native document, even beyond the excerpt. */
export function feedPresentation(body: DocumentSnapshot) {
  const pending: DocumentNode[] = [body.doc];
  let language: string | null = null;
  let spoiler = false;
  while (pending.length) {
    const node = pending.pop()!;
    if (!language && typeof node.attrs?.lang === 'string') language = node.attrs.lang;
    if (node.attrs?.conceal === true || node.marks?.some((mark) => mark.type === 'spoiler')) spoiler = true;
    const children = node.content;
    if (children) for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]!);
  }
  return { language, spoiler };
}

/** Only the immediate parent carries an explicitly revealable excerpt alongside its disclosure flag. */
export function feedParentPresentation(body: DocumentSnapshot) {
  const text = documentProse(body)
    .map((run) => (run.subjectId ? '…' : run.text))
    .join('');
  return { ...feedPresentation(body), excerpt: boundedText(text) ?? null };
}

/** Account IDs and absent owner summaries never become identity labels. */
export function feedAuthor(account: AccountDiscoverySummary | null | undefined): FeedAuthor | undefined {
  if (!account) return;
  return { displayName: account.displayName, handle: account.handle, avatar: account.avatar };
}
