import { chooseLabel } from '@rezics/definitions/language';
import { BOOK_TAG_LIMIT, readNativeSpoilerLevel } from '@rezics/filter';
import type { Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import type { CopyWorkListFact, CopyWorkWorkContext, SubjectIntroduction } from '../../semantic/index.ts';
import { FEED_PAGE_LIMIT, type FeedBookTag, type FeedItem, type FeedWorkAuthor } from '../contract/index.ts';
import { readFeedPostPhotos } from '../feed-post-photos.ts';
import { feedIntroduction, readFeedProse } from '../feed-summary.ts';
import {
  languagePreferences,
  prepareIntroductions,
  type IntroductionCapabilities,
  type IntroductionDependencies,
} from './about-text.ts';
import type { FeedProducerCapabilities } from './feed-capabilities.ts';
import { createFeedPhotoRead } from './feed-photos.ts';

type SubjectRow = Extract<FeedItem, { destination: { kind: 'subject' }; source: 'following' | 'discovery' }>;

function recommendedSubject(item: FeedItem): item is SubjectRow {
  return (
    item.source !== 'continue' &&
    item.key.owner === 'semantic' &&
    item.destination.kind === 'subject' &&
    item.destination.id === item.key.id &&
    'type' in item.summary &&
    item.key.id === item.summary.id &&
    item.key.kind === item.summary.type &&
    item.key.route === routeOf(item.key.id)
  );
}

/** Credits keep the selected Work order. An editor or an unrelated creator cannot fill a missing author. */
function authorByline(id: string, context: CopyWorkWorkContext | undefined, languages: readonly string[]) {
  const authors = new Map<string, FeedWorkAuthor>();
  if (context?.state === 'current' && context.subjectId === id && context.creators.state === 'current') {
    for (const { property, sourceId, value, qualifiers } of context.creators.items) {
      if (sourceId !== id || property.id !== 'schema:author' || value.state !== 'value' || value.kind !== 'item')
        continue;
      if (
        qualifiers.state !== 'empty' &&
        (qualifiers.state !== 'current' ||
          qualifiers.items.some(
            (q) =>
              q.property.id === 'rezics:spoilerLevel' &&
              (q.value.state !== 'value' || q.value.kind !== 'quantity' || readNativeSpoilerLevel(q.value) !== '0'),
          ))
      )
        continue;
      const label = chooseLabel(value.labels, languages);
      if (label?.value.trim()) authors.set(value.id, { id: value.id, label });
    }
  }
  return [...authors.values()];
}

function bookTags(values: readonly CopyWorkListFact[], languages: readonly string[]) {
  return values.slice(0, BOOK_TAG_LIMIT).flatMap((value): FeedBookTag[] => {
    if (value.kind !== 'item') return [];
    const label = chooseLabel(value.labels, languages);
    return label?.value.trim() ? [{ id: value.id, label }] : [];
  });
}

/** Filter a bounded discovery window before merging. Nothing from this read grants publication of a body. */
export async function readFeedIntroductionPins(
  deps: IntroductionDependencies,
  capabilities: IntroductionCapabilities,
  ids: readonly string[],
  actor: Actor,
  languages: readonly string[],
  deadline: number,
): Promise<ReadonlyMap<string, SubjectIntroduction>> {
  const visit = await prepareIntroductions(deps, capabilities, ids, actor, languages, deadline);
  return visit.finish();
}

/** Only the selected page reads Post bodies, photos and optional work credits and tags. */
export async function prepareFeedRecommendations(
  deps: IntroductionDependencies,
  capabilities: FeedProducerCapabilities,
  items: readonly FeedItem[],
  actor: Actor,
  languages: readonly string[],
  deadline: number,
  classifyFailure: (error: unknown) => void,
  onIntroductionsUnavailable?: (error: unknown) => void,
) {
  if (items.length > FEED_PAGE_LIMIT) throw new RangeError('Too many Feed Subjects');
  const subjects = items.filter(recommendedSubject);
  const selected = new Map(subjects.map((item) => [item.id, item.key.id]));
  if (!selected.size) return;
  const ids = [...new Set(selected.values())];
  const works = [...new Set(subjects.filter((item) => item.summary.creativeWork).map((item) => item.key.id))];
  const { pool, access, routeKey } = deps;
  const semantic = { pool, access, routeKey, actor, deadline };
  // Following retains its own reason to display a Subject. Discovery checks the final placement separately.
  const optional = async <T>(read: () => Promise<T>, unavailable?: (error: unknown) => void) => {
    try {
      return await read();
    } catch (error) {
      classifyFailure(error);
      unavailable?.(error);
    }
  };
  const [credits, introductions] = await Promise.all([
    works.length
      ? optional(() =>
          capabilities.prepareListPresentationFacts({ ...semantic, coLocatedHomes: true }, works, {
            recommendation: 'authors',
            ...languagePreferences(languages),
          }),
        )
      : undefined,
    optional(async () => {
      const visit = await prepareIntroductions(deps, capabilities, ids, actor, languages, deadline);
      const posts = await visit.readPosts?.();
      const [photos, prose] = await Promise.all([
        posts && readFeedPostPhotos(posts.values(), createFeedPhotoRead(deps, actor, deadline)),
        readFeedProse(posts ? [...posts.values()].map((post) => post.body) : [], (ids) =>
          optional(() => capabilities.enrichment.readSubjectSummaries(semantic, ids, { languages })),
        ),
      ]);
      return { visit, posts, photos, prose };
    }, onIntroductionsUnavailable),
  ]);
  return async (admitted: FeedItem[]): Promise<FeedItem[]> => {
    if (!admitted.some((item) => selected.has(item.id))) return admitted;
    const [facts, pins] = await Promise.all([
      credits && optional(() => credits.finish()),
      introductions && optional(introductions.visit.finish, onIntroductionsUnavailable),
    ]);
    return admitted.map((item) => {
      if (!recommendedSubject(item) || selected.get(item.id) !== item.key.id) return item;
      const id = item.key.id;
      const work = item.summary.creativeWork ? facts?.get(id) : null;
      const authors = authorByline(id, work?.id === id ? work.workContext : undefined, languages);
      const pin = pins?.get(id);
      const post = introductions?.posts?.get(id);
      const about = pin && post ? feedIntroduction(post.body, pin, introductions?.prose.get(post.body)) : undefined;
      const photos = about && introductions?.photos?.get(about.revision.revisionId);
      const summary = { ...item.summary };
      delete summary.authors;
      delete summary.bookTags;
      delete summary.about;
      if (authors.length) summary.authors = authors;
      if (summary.type === 'schema:Book' && work?.id === id) {
        const tags = bookTags(work.facts['schema:keywords'] ?? [], languages);
        if (tags.length) summary.bookTags = tags;
      }
      if (about) {
        summary.about = photos?.length ? { ...about, photos } : about;
        if (photos?.some(({ image }) => image.id === summary.cover?.media)) summary.cover = null;
      }
      return { ...item, summary };
    });
  };
}
